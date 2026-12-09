import assert from 'node:assert/strict';
import test from 'node:test';

const imported = await import('./test-data-cleanup-plan.mjs').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
  throw error;
});
const { planTestDataCleanup } = imported;
const tables = ['users', 'sessions', 'rooms', 'room_members', 'games', 'game_participants', 'favorites', 'command_receipts', 'setting_presets', 'friends', 'direct_messages', 'user_memberships', 'redemption_codes', 'dedicated_rooms', 'player_code_reservations', 'player_code_audit', 'content_safety_checks', 'content_safety_reviews'];
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const created = '2026-11-01T00:00:00.000Z';
function fixture() {
  const snapshot = Object.fromEntries(tables.map(name => [name, []]));
  snapshot.users = Array.from({ length: 6 }, (_, i) => ({ id: uuid(i + 1), nickname: i < 5 ? `known-test-${i}` : 'real-player', player_code: String(100000 + i), created_at: created, wechat_openid: null, wechat_unionid: null }));
  const ids = snapshot.users.slice(0, 5).map(user => user.id);
  snapshot.rooms = [{ id: uuid(20), host_id: ids[0], phase: 'closed', current_game_id: uuid(30), dedicated_room_id: null, settings: {} }];
  snapshot.games = [{ id: uuid(30), room_id: uuid(20), created_at: created, ended_at: created, state: { phase: 'finished', players: ids.map(id => ({ id })), roles: Object.fromEntries(ids.map(id => [id, 'loyal'])) } }];
  snapshot.game_participants = ids.map(user_id => ({ game_id: uuid(30), user_id }));
  const evidence = { users: snapshot.users.slice(0, 5).map(({ id, nickname, player_code, created_at }) => ({ id, nickname, player_code, created_at })) };
  return { snapshot, evidence, ids };
}
function none(plan) {
  assert.deepEqual(plan.userIds, []);
  assert.deepEqual(plan.gameIds, []);
  assert.deepEqual(plan.roomIds, []);
  assert.ok(plan.excluded.length > 0);
}

test('plans only the evidenced pure test component and does not mutate its inputs', () => {
  assert.equal(typeof planTestDataCleanup, 'function', 'cleanup planner must be implemented');
  const { snapshot, evidence, ids } = fixture();
  const original = structuredClone({ snapshot, evidence });
  assert.deepEqual(planTestDataCleanup(snapshot, evidence), { userIds: ids, gameIds: [uuid(30)], roomIds: [uuid(20)], excluded: [] });
  assert.deepEqual({ snapshot, evidence }, original);
});

test('never treats a test-looking nickname as account evidence', () => {
  const { snapshot } = fixture();
  const plan = planTestDataCleanup(snapshot, { users: [] });
  assert.deepEqual(plan, { userIds: [], gameIds: [], roomIds: [], excluded: [] });
});

test('an identity mismatch removes the entire dependent component', () => {
  const { snapshot, evidence } = fixture();
  snapshot.users[0].nickname = 'a real person renamed this account';
  none(planTestDataCleanup(snapshot, evidence));
});

test('a mixed real-player game preserves every connected account and game', () => {
  const { snapshot, evidence } = fixture();
  snapshot.games[0].state.players.push({ id: uuid(6) });
  snapshot.game_participants.push({ game_id: uuid(30), user_id: uuid(6) });
  none(planTestDataCleanup(snapshot, evidence));
});

test('mismatched durable and JSON participation blocks cleanup', () => {
  const { snapshot, evidence } = fixture();
  snapshot.game_participants.pop();
  none(planTestDataCleanup(snapshot, evidence));
});

test('a UUID outside players in a preserved game protects its account', () => {
  const { snapshot, evidence } = fixture();
  snapshot.games.push({ id: uuid(31), room_id: uuid(21), ended_at: created, state: { phase: 'finished', players: [{ id: uuid(6) }], log: { inspectorId: uuid(1) } } });
  snapshot.game_participants.push({ game_id: uuid(31), user_id: uuid(6) });
  none(planTestDataCleanup(snapshot, evidence));
});

test('a UUID only in a preserved room JSON protects its account', () => {
  const { snapshot, evidence } = fixture();
  snapshot.rooms.push({ id: uuid(21), host_id: uuid(6), phase: 'closed', settings: { rememberedOwner: uuid(1) } });
  none(planTestDataCleanup(snapshot, evidence));
});

for (const [name, alter] of [
  ['waiting room', s => { s.rooms[0].phase = 'waiting'; }],
  ['live connection', s => { s.room_members.push({ room_id: uuid(20), user_id: uuid(1), connection_id: uuid(50) }); }],
  ['unfinished game', s => { s.games[0].ended_at = null; }],
  ['dedicated room', s => { s.rooms[0].dedicated_room_id = uuid(90); }],
  ['WeChat identity', s => { s.users[0].wechat_openid = 'opaque-not-output'; }],
  ['WeChat actor session', s => { s.sessions.push({ user_id: uuid(1), wechat_actor_openid: 'opaque-not-output' }); }],
  ['dedicated manager', s => { s.dedicated_rooms.push({ id: uuid(90), manager_id: uuid(1) }); }],
  ['cross-boundary friend', s => { s.friends.push({ user_id: uuid(1), friend_id: uuid(6), status: 'pending' }); }],
  ['cross-boundary message', s => { s.direct_messages.push({ sender_id: uuid(6), receiver_id: uuid(1) }); }],
  ['redemption', s => { s.redemption_codes.push({ redeemed_by: uuid(1) }); }],
  ['VIP', s => { s.user_memberships.push({ user_id: uuid(1), vip_until: created }); }],
  ['manual code audit', s => { s.player_code_audit.push({ user_id: uuid(1) }); }],
  ['content safety check history', s => { s.content_safety_checks.push({ user_id: uuid(1) }); }],
  ['content safety review history', s => { s.content_safety_reviews.push({ user_id: uuid(1) }); }],
  ['real room receipt actor', s => { s.command_receipts.push({ room_id: uuid(20), user_id: uuid(6), result: {} }); }],
  ['real UUID in room receipt', s => { s.command_receipts.push({ room_id: uuid(20), user_id: uuid(1), result: { oldMember: uuid(6) } }); }],
]) {
  test(`preserves component with ${name}`, () => {
    const { snapshot, evidence } = fixture();
    alter(snapshot);
    none(planTestDataCleanup(snapshot, evidence));
  });
}

test('fixed-point exclusion leaves an independent pure test account eligible', () => {
  const { snapshot, evidence } = fixture();
  const user = { ...snapshot.users[0], id: uuid(7), nickname: 'another evidenced test', player_code: '200007' };
  snapshot.users.push(user);
  evidence.users.push({ id: user.id, nickname: user.nickname, player_code: user.player_code, created_at: user.created_at });
  snapshot.users[0].wechat_unionid = 'opaque';
  const plan = planTestDataCleanup(snapshot, evidence);
  assert.deepEqual(plan.userIds, [uuid(7)]);
  assert.deepEqual(plan.gameIds, []);
  assert.deepEqual(plan.roomIds, []);
});

test('game evidence is an exact allowlist when supplied', () => {
  const { snapshot, evidence } = fixture();
  evidence.games = [];
  none(planTestDataCleanup(snapshot, evidence));
  evidence.games = [{ id: uuid(30), created_at: created }];
  assert.equal(planTestDataCleanup(snapshot, evidence).gameIds.length, 1);
  evidence.games[0].created_at = '2026-11-02T00:00:00.000Z';
  none(planTestDataCleanup(snapshot, evidence));
});

test('missing tables, duplicate evidence and incomplete identities fail closed', () => {
  const { snapshot, evidence } = fixture();
  const incomplete = structuredClone(snapshot);
  delete incomplete.direct_messages;
  assert.throws(() => planTestDataCleanup(incomplete, evidence), /direct_messages/);
  assert.throws(() => planTestDataCleanup(snapshot, { users: [evidence.users[0], evidence.users[0]] }), /duplicate/i);
  assert.throws(() => planTestDataCleanup(snapshot, { users: [{ id: uuid(1), nickname: 'known-test-0' }] }), /player_code|created_at/);
});
