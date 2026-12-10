// Operator-only legacy recovery. Never imported by the HTTP application.
// Run audit first; only the verified owner/operator should run --apply manually.
import { randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { openSync, writeFileSync, closeSync, lstatSync, unlinkSync, fsyncSync, realpathSync } from 'node:fs';
import { resolve, dirname, isAbsolute, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const derive = promisify(scrypt);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function target(input) {
  if (!uuid.test(input.expectedUserId ?? '') || !/^[1-9][0-9]{5}$/.test(input.expectedPlayerCode ?? ''))
    throw new Error('Exact expected user UUID and six-digit player code are required.');
  return input;
}
function check(row, expected) {
  if (!row || row.id !== expected.expectedUserId || row.player_code !== expected.expectedPlayerCode)
    throw new Error('Account identity changed; no recovery was applied.');
  if (row.has_recovery) throw new Error('Account already has a recovery key; legacy recovery refused.');
  if (row.has_wechat) throw new Error('Account has a WeChat binding; separate ownership review is required.');
}
const accountSql = `SELECT id, player_code, nickname, created_at,
  recovery_hash IS NOT NULL AS has_recovery,
  (wechat_openid IS NOT NULL OR wechat_unionid IS NOT NULL) AS has_wechat
  FROM users WHERE id=$1`;
async function noActivePlay(client, userId) {
  const active = (await client.query(`SELECT EXISTS (
    SELECT 1 FROM rooms r WHERE r.phase<>'closed' AND
      (r.host_id=$1 OR EXISTS (SELECT 1 FROM room_members m WHERE m.room_id=r.id AND m.user_id=$1))
    ) OR EXISTS (
    SELECT 1 FROM games g WHERE g.ended_at IS NULL AND
      (EXISTS (SELECT 1 FROM game_participants gp WHERE gp.game_id=g.id AND gp.user_id=$1)
      OR g.state->'players' @> jsonb_build_array(jsonb_build_object('id',$1::text)))
    ) AS has_active_play`, [userId])).rows[0];
  if (active?.has_active_play !== false) throw new Error('Account has an active room/game or could not be checked; recovery refused.');
}

export async function auditLegacyAccount(client, input) {
  target(input);
  const row = (await client.query(accountSql, [input.expectedUserId])).rows[0];
  check(row, input);
  await noActivePlay(client, input.expectedUserId);
  return { userId: row.id, playerCode: row.player_code, eligible: true };
}

/** Caller supplies a newly generated private key. This function never prints it.
 * Only account credentials and this account's sessions change; game/history rows
 * are never written. All session-minting recovery/handoff paths lock users first.
 */
export async function recoverLegacyAccount(client, input) {
  target(input);
  if (!/^[A-Za-z0-9_-]{43}$/.test(input.recoveryCode ?? '')) throw new Error('A new 256-bit recovery key is required.');
  const salt = randomBytes(16).toString('hex');
  const hash = `${salt}:${(await derive(input.recoveryCode, salt, 32)).toString('hex')}`;
  await client.query('BEGIN');
  let commitAttempted = false;
  try {
    await client.query("SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='15s'");
    const row = (await client.query(`${accountSql} FOR NO KEY UPDATE`, [input.expectedUserId])).rows[0];
    check(row, input);
    await noActivePlay(client, input.expectedUserId);
    const changed = await client.query(`UPDATE users SET recovery_hash=$2, guest_registration_id=NULL
      WHERE id=$1 AND player_code=$3 AND recovery_hash IS NULL AND wechat_openid IS NULL AND wechat_unionid IS NULL`,
    [input.expectedUserId, hash, input.expectedPlayerCode]);
    if (changed.rowCount !== 1) throw new Error('Account preconditions changed; no recovery was applied.');
    const removed = await client.query('DELETE FROM sessions WHERE user_id=$1', [input.expectedUserId]);
    commitAttempted = true;
    await client.query('COMMIT');
    return { userId: input.expectedUserId, playerCode: input.expectedPlayerCode, revokedSessions: removed.rowCount };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Original failure is kept private below. */ }
    if (commitAttempted) {
      const uncertain = new Error('Commit outcome uncertain. Keep the private key file and verify account state before retrying.');
      uncertain.code = 'COMMIT_OUTCOME_UNCERTAIN';
      throw uncertain;
    }
    throw error;
  }
}

export function privateOutputPath(keyFile) {
  if (!isAbsolute(keyFile ?? '')) throw new Error('Output file must be an absolute path outside the repository.');
  const keyPath = resolve(keyFile), parent = lstatSync(dirname(keyPath));
  const repositoryRoot = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '../..'));
  const realParent = realpathSync(dirname(keyPath));
  if (realParent === repositoryRoot || realParent.startsWith(repositoryRoot + sep)) throw new Error('Keep the private key outside the repository.');
  if (!parent.isDirectory() || parent.isSymbolicLink() || (parent.mode & 0o077) !== 0
    || (typeof process.getuid === 'function' && parent.uid !== process.getuid()))
    throw new Error('Output parent must be an existing private directory owned by the current operator (0700).');
  return keyPath;
}

export async function main(argv = process.argv.slice(2)) {
  const apply = argv[0] === '--apply';
  const args = apply ? argv.slice(1) : argv;
  const [expectedUserId, expectedPlayerCode, outputFlag, keyFile, ...extra] = args;
  if (extra.length || (apply ? outputFlag !== '--output-file' || !keyFile : outputFlag !== undefined))
    throw new Error('Usage: recover-legacy-account.mjs UUID PLAYER_CODE | --apply UUID PLAYER_CODE --output-file /private/new-key.json');
  const input = target({ expectedUserId, expectedPlayerCode });
  const keyPath = apply ? privateOutputPath(keyFile) : undefined;
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required; its value must remain private.');
  const { Client } = await import('pg');
  const client = new Client({ connectionString: process.env.DATABASE_URL, application_name: 'avalon-legacy-recovery' });
  await client.connect();
  let keyCreated = false, committed = false;
  try {
    await client.query('BEGIN READ ONLY');
    try { await auditLegacyAccount(client, input); }
    finally { await client.query('ROLLBACK'); }
    if (!apply) {
      console.log(JSON.stringify({ status: 'eligible-no-writes', playerCode: '****' + expectedPlayerCode.slice(-2) }));
      return;
    }
    // The user executes this step themselves. Save before touching the DB so a
    // lost response cannot strand the account with an undisclosed new key.
    const recoveryCode = randomBytes(32).toString('base64url');
    const fd = openSync(keyPath, 'wx', 0o600);
    keyCreated = true;
    try {
      writeFileSync(fd, JSON.stringify({ format: 1, userId: expectedUserId, playerCode: expectedPlayerCode, recoveryCode }, null, 2) + '\n');
      fsyncSync(fd);
    }
    finally { closeSync(fd); }
    const result = await recoverLegacyAccount(client, { ...input, recoveryCode });
    committed = true;
    console.log(JSON.stringify({ status: 'recovered', playerCode: '****' + expectedPlayerCode.slice(-2), revokedSessions: result.revokedSessions, keyFile: keyPath }));
  } catch (error) {
    if (keyCreated && !committed && error.code !== 'COMMIT_OUTCOME_UNCERTAIN') {
      try { unlinkSync(keyPath); }
      catch {
        const cleanup = new Error('Recovery failed and the new private key file could not be removed.');
        cleanup.code = 'PRIVATE_KEY_CLEANUP_FAILED'; cleanup.keyPath = keyPath; throw cleanup;
      }
    }
    if (committed) { error.code = 'RECOVERED_OUTPUT_FAILED'; error.keyPath = keyPath; }
    throw error;
  } finally {
    // Closing the transport cannot undo a commit or replace its outcome/error.
    try { await client.end(); } catch { /* The transaction result is authoritative. */ }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch(error => {
    if (error.code === 'COMMIT_OUTCOME_UNCERTAIN') console.error('Commit outcome uncertain. Keep the private key file and audit the account before retrying.');
    else if (error.code === 'RECOVERED_OUTPUT_FAILED') console.error('Recovery committed. Private key remains at: ' + error.keyPath);
    else if (error.code === 'PRIVATE_KEY_CLEANUP_FAILED') console.error('Recovery failed; remove the unused private key file manually: ' + error.keyPath);
    else console.error('Recovery failed. No credentials are printed. Check the audit prerequisites and private output file cleanup.');
    process.exitCode = 1;
  });
