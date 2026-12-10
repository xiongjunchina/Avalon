import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { defaultSettings } from '@avalon/contracts';
import { database } from './helpers.js';
import { verifySecret } from '../src/access-secrets.js';
import { recoverLegacyAccount } from '../../../scripts/ops/recover-legacy-account.mjs';

test('PostgreSQL operator legacy recovery preserves identity/history and revokes only the target credentials', async t => {
  const f = await database(t), nonce = randomUUID();
  const owner = await f.store.createGuest('旧账号本人', { registrationId: nonce });
  const other = await f.store.createGuest('独立旁观者');
  const second = await f.store.switchAccount(owner.user.playerCode!, owner.user.id, owner.token);
  const roomId = randomUUID(), gameId = randomUUID();
  await f.pool.query('UPDATE users SET recovery_hash=NULL WHERE id=$1', [owner.user.id]);
  await f.pool.query(`INSERT INTO rooms(id,code,invite,host_id,settings,phase,closed_at,created_at)
    VALUES($1,'555555',$2,$3,$4,'closed',now(),now())`, [roomId, randomUUID(), owner.user.id, defaultSettings]);
  await f.pool.query(`INSERT INTO games(id,room_id,ruleset_version,state,created_at,ended_at)
    VALUES($1,$2,'legacy-recovery-fixture',$3,now(),now())`, [gameId, roomId,
    { phase: 'finished', players: [{ id: owner.user.id, nickname: '历史昵称', seat: 1 }, { id: other.user.id, nickname: other.user.nickname, seat: 2 }] }]);
  await f.pool.query('INSERT INTO game_participants(game_id,user_id) SELECT $1,unnest($2::uuid[])', [gameId, [owner.user.id, other.user.id]]);
  t.diagnostic(JSON.stringify({ runId: process.env.AVALON_TEST_RUN_ID ?? f.schema, userIds: [owner.user.id, other.user.id], roomIds: [roomId], gameIds: [gameId] }));
  const preserved = async () => (await f.pool.query(`SELECT
    (SELECT jsonb_agg(to_jsonb(g)) FROM games g) AS games,
    (SELECT jsonb_agg(to_jsonb(gp) ORDER BY user_id) FROM game_participants gp) AS participants,
    (SELECT jsonb_agg(to_jsonb(r)) FROM rooms r) AS rooms,
    (SELECT to_jsonb(u)-'recovery_hash'-'guest_registration_id' FROM users u WHERE id=$1) AS identity,
    (SELECT to_jsonb(u) FROM users u WHERE id=$2) AS bystander,
    (SELECT jsonb_agg(to_jsonb(s)) FROM sessions s WHERE user_id=$2) AS bystanderSessions`, [owner.user.id, other.user.id])).rows[0];
  const before = await preserved(), key = randomBytes(32).toString('base64url');
  const client = await f.pool.connect();
  try {
    await assert.rejects(recoverLegacyAccount(client, { expectedUserId: owner.user.id, expectedPlayerCode: other.user.playerCode!, recoveryCode: key }));
    assert.equal((await f.store.authenticate(owner.token)).id, owner.user.id);
    await f.pool.query("UPDATE rooms SET phase='finished',closed_at=NULL WHERE id=$1", [roomId]);
    await assert.rejects(recoverLegacyAccount(client, { expectedUserId: owner.user.id, expectedPlayerCode: owner.user.playerCode!, recoveryCode: key }), /active room/);
    await f.pool.query("UPDATE rooms SET phase='closed',closed_at=$2 WHERE id=$1", [roomId, before.rooms[0].closed_at]);
    const result = await recoverLegacyAccount(client, { expectedUserId: owner.user.id, expectedPlayerCode: owner.user.playerCode!, recoveryCode: key });
    assert.equal(result.revokedSessions, 2);
  } finally { client.release(); }
  assert.deepEqual(await preserved(), before);
  const row = (await f.pool.query('SELECT recovery_hash,guest_registration_id FROM users WHERE id=$1', [owner.user.id])).rows[0];
  assert.equal(await verifySecret(key, row.recovery_hash), true); assert.equal(row.guest_registration_id, null);
  await assert.rejects(f.store.authenticate(owner.token), /UNAUTHENTICATED/);
  await assert.rejects(f.store.authenticate(second.token), /UNAUTHENTICATED/);
  assert.equal((await f.store.authenticate(other.token)).id, other.user.id);
  assert.equal((await f.store.switchAccount(owner.user.playerCode!, owner.user.id, undefined, key)).user.id, owner.user.id);
});
