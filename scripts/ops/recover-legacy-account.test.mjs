import test from 'node:test';
import assert from 'node:assert/strict';
import { scryptSync } from 'node:crypto';
import { mkdtempSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditLegacyAccount, recoverLegacyAccount, privateOutputPath } from './recover-legacy-account.mjs';

const userId = '00000000-0000-4000-8000-000000000001';
const otherId = '00000000-0000-4000-8000-000000000002';
const input = { expectedUserId: userId, expectedPlayerCode: '123456', recoveryCode: 'A'.repeat(43) };
function fixture(changes = {}, failDelete = false, active = false) {
  const calls = [], original = { id: userId, player_code: '123456', nickname: 'original', has_recovery: false, has_wechat: false, guest_registration_id: 'private-nonce', ...changes };
  let row = structuredClone(original), sessions = [userId, userId, otherId], before;
  const client = { async query(sql, values) {
    calls.push({ sql, values });
    if (sql === 'BEGIN') { before = { row: structuredClone(row), sessions: [...sessions] }; return {}; }
    if (sql === 'ROLLBACK') { row = before.row; sessions = before.sessions; return {}; }
    if (sql.startsWith('SET LOCAL') || sql === 'COMMIT') return {};
    if (sql.startsWith('SELECT EXISTS')) return { rows: [{ has_active_play: active }] };
    if (sql.startsWith('SELECT id,')) return { rows: [row] };
    if (sql.startsWith('UPDATE users')) { row.recovery_hash = values[1]; row.has_recovery = true; row.guest_registration_id = null; return { rowCount: 1 }; }
    if (sql.startsWith('DELETE FROM sessions')) {
      if (failDelete) throw new Error('synthetic deletion failure');
      const before = sessions.length; sessions = sessions.filter(id => id !== values[0]); return { rowCount: before - sessions.length };
    }
    throw new Error('Unexpected SQL');
  } };
  return { client, calls, state: () => ({ row, sessions }) };
}

test('audit is read only and requires the exact legacy target', async () => {
  const f = fixture();
  assert.equal((await auditLegacyAccount(f.client, input)).eligible, true);
  assert.equal(f.calls.length, 2);
  assert.ok(f.calls[0].sql.startsWith('SELECT'));
  for (const fields of [{ id: otherId }, { player_code: '654321' }, { has_recovery: true }, { has_wechat: true }])
    await assert.rejects(auditLegacyAccount(fixture(fields).client, input));
});

test('active play prevents recovery even when the public identity is correct', async () => {
  const f = fixture({}, false, true);
  await assert.rejects(auditLegacyAccount(f.client, input), /active room/);
  await assert.rejects(recoverLegacyAccount(f.client, input), /active room/);
  assert.ok(!f.calls.some(c => c.sql.startsWith('UPDATE') || c.sql.startsWith('DELETE')));
});

test('private output requires an absolute path and a private real parent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'avalon-recovery-file-'));
  try {
    assert.equal(privateOutputPath(join(dir, 'new.json')), join(dir, 'new.json'));
    assert.throws(() => privateOutputPath('new.json'));
    mkdirSync(join(dir, 'public'), { mode: 0o755 });
    assert.throws(() => privateOutputPath(join(dir, 'public', 'new.json')));
    symlinkSync(dir, join(dir, 'link'));
    assert.throws(() => privateOutputPath(join(dir, 'link', 'new.json')));
  } finally { rmSync(dir, { recursive: true }); }
});

test('recovery locks exact user before changing only its credentials and sessions', async () => {
  const f = fixture();
  assert.deepEqual(await recoverLegacyAccount(f.client, input), { userId, playerCode: '123456', revokedSessions: 2 });
  const { row, sessions } = f.state();
  assert.equal(row.nickname, 'original'); assert.equal(row.id, userId); assert.equal(row.player_code, '123456');
  assert.equal(row.guest_registration_id, null); assert.deepEqual(sessions, [otherId]);
  const [salt, hex] = row.recovery_hash.split(':');
  assert.equal(scryptSync(input.recoveryCode, salt, 32).toString('hex'), hex);
  assert.ok(f.calls.findIndex(c => c.sql.includes('FOR NO KEY UPDATE')) < f.calls.findIndex(c => c.sql.startsWith('UPDATE users')));
  assert.equal(f.calls.at(-1).sql, 'COMMIT');
  assert.ok(!JSON.stringify(await auditLegacyAccount(fixture().client, input)).includes(input.recoveryCode));
  assert.ok(f.calls.every(c => !/UPDATE (?:games|game_participants|rooms)|DELETE FROM (?!sessions)/.test(c.sql)));
});

test('preconditions and mutation failures roll back without touching other identities', async () => {
  for (const fields of [{ id: otherId }, { player_code: '654321' }, { has_recovery: true }, { has_wechat: true }]) {
    const f = fixture(fields); await assert.rejects(recoverLegacyAccount(f.client, input));
    assert.equal(f.calls.at(-1).sql, 'ROLLBACK');
    assert.ok(!f.calls.some(c => c.sql.startsWith('UPDATE') || c.sql.startsWith('DELETE')));
  }
  const f = fixture({}, true); await assert.rejects(recoverLegacyAccount(f.client, input));
  assert.equal(f.state().row.has_recovery, false); assert.equal(f.state().row.guest_registration_id, 'private-nonce');
  assert.deepEqual(f.state().sessions, [userId, userId, otherId]);
});

test('invalid target or key is rejected before opening a transaction', async () => {
  const f = fixture();
  for (const changes of [{ expectedUserId: '123456' }, { expectedPlayerCode: '000000' }, { recoveryCode: 'short' }])
    await assert.rejects(recoverLegacyAccount(f.client, { ...input, ...changes }));
  assert.equal(f.calls.length, 0);
});
