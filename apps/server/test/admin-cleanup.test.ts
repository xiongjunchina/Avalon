import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { confirmCleanup, defaultCleanupExclusions, type AdminCleanupPreview } from '@avalon/contracts';
import { headers, service } from './helpers.js';

const endpoint = '/api/admin/users/batch-delete-empty';
async function fixture(t: TestContext) {
  const previous = process.env.ADMIN_KEY;
  const key = randomUUID();
  process.env.ADMIN_KEY = key;
  t.after(() => { if (previous === undefined) delete process.env.ADMIN_KEY; else process.env.ADMIN_KEY = previous; });
  const f = await service(t);
  const call = (payload: object, url = endpoint) => f.app.inject({
    method: 'POST', url, headers: { ...headers, 'x-admin-key': key }, payload,
  });
  async function preview() {
    const response = await call({}, endpoint + '/preview');
    assert.equal(response.statusCode, 200, response.body);
    return response.json<AdminCleanupPreview>();
  }
  return { f, call, preview };
}

test('admin cleanup previews exact accounts regardless of passphrases, protects game, room and manager records and only consumes a batch once', async t => {
  const { f, call, preview } = await fixture(t);
  const accounts = [];
  for (const name of ['有口令', '保留', '候场', '队员', '已完赛', '进行中', '专属管理', '无口令']) {
    accounts.push(await f.store.createGuest(name));
  }
  const [password, keep, host, member, past, playing, manager, empty] = accounts.map(a => a.user.id) as [string,string,string,string,string,string,string,string];
  await f.store.setPassphrase(password, accounts[0]!.token, 'Lotus8426');
  const waiting = await f.store.createRoom(accounts[2]!.user);
  await f.store.join(accounts[3]!.user, waiting.inviteKey!);
  const closed = await f.store.createRoom(accounts[4]!.user);
  await f.store.forceCloseRoom(closed.id);
  const gameIds = [randomUUID(), randomUUID()];
  for (const [i, id] of [past, playing].entries()) {
    await f.pool.query(`INSERT INTO games(id,room_id,ruleset_version,state,created_at,ended_at)
      VALUES ($1,$2,'cleanup-fixture',$3,now(),$4)`, [gameIds[i], i ? waiting.id : closed.id, {players:[{id}]}, i ? null : new Date()]);
    await f.pool.query('INSERT INTO game_participants (game_id,user_id) VALUES ($1,$2)', [gameIds[i], id]);
  }
  const dedicatedId = randomUUID();
  await f.pool.query(`INSERT INTO dedicated_rooms (id,code,name,manager_id,settings) VALUES ($1,'501234','专属房',$2,'{}')`, [dedicatedId, manager]);
  assert.equal((await f.app.inject({method:'POST',url:endpoint+'/preview',headers,payload:{}})).statusCode, 401);
  assert.equal((await call({})).statusCode, 400);
  const { batchId, candidates } = await preview();
  assert.deepEqual(candidates, [accounts[0]!, accounts[1]!, accounts[7]!].map(({ user }) => ({
    id: user.id, playerCode: user.playerCode, nickname: user.nickname, risks: [],
  })).sort((a, b) => a.playerCode!.localeCompare(b.playerCode!)));
  const fresh = await f.store.createGuest('新注册');
  t.diagnostic(JSON.stringify({runId: process.env.AVALON_TEST_RUN_ID ?? f.schema, userIds: [...accounts, fresh].map(a => a.user.id), roomIds: [closed.id, waiting.id], dedicatedId, gameIds}));
  const payload = { batchId, excludedIds: [keep], selectedCount: 2 };
  const response = await call(payload);
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(response.json(), {ok:true, deletedCount:2});
  assert.equal((await call(payload)).statusCode, 409);
  assert.deepEqual((await f.pool.query('SELECT id FROM users ORDER BY id')).rows.map(r => r.id),
    [keep, host, member, past, playing, manager, fresh.user.id].sort());
  assert.equal((await f.pool.query('SELECT user_id FROM sessions WHERE user_id = ANY($1::uuid[])', [[password, empty]])).rowCount, 0);
  assert.equal((await f.pool.query('SELECT * FROM game_participants')).rowCount, 2);
  assert.equal((await f.pool.query('SELECT * FROM room_members')).rowCount, 2);
});

test('admin cleanup aborts the whole batch on invalid selection, identity changes or a concurrent membership commit', async t => {
  const { f, call, preview } = await fixture(t);
  const a = await f.store.createGuest('甲'), b = await f.store.createGuest('乙'), host = await f.store.createGuest('房主');
  const room = await f.store.createRoom(host.user);
  t.diagnostic(JSON.stringify({runId:process.env.AVALON_TEST_RUN_ID ?? f.schema, userIds:[a.user.id,b.user.id,host.user.id], roomIds:[room.id], gameIds:[]}));
  assert.equal((await call({batchId:(await preview()).batchId, excludedIds:[host.user.id], selectedCount:2})).statusCode, 400);
  const first = await preview();
  await f.pool.query("UPDATE users SET nickname = '新昵称' WHERE id = $1", [a.user.id]);
  assert.equal((await call({batchId:first.batchId, excludedIds:[], selectedCount:2})).statusCode, 409);
  const { batchId } = await preview();
  const joining = await f.pool.connect();
  try {
    await joining.query('BEGIN');
    await joining.query(`INSERT INTO room_members(room_id,user_id,seat,joined_at,last_seen_at)
      VALUES ($1,$2,2,now(),now())`, [room.id, b.user.id]);
    const deleting = call({batchId, excludedIds:[], selectedCount:2}).then(response => response);
    const deadline = Date.now() + 2000;
    let blocked = false;
    do {
      blocked = !!(await f.pool.query(`SELECT 1 FROM pg_stat_activity
        WHERE application_name=$1 AND wait_event_type='Lock' AND query LIKE 'SELECT id FROM users%FOR UPDATE%'`, [f.schema])).rowCount;
      if (!blocked) await new Promise(resolve => setTimeout(resolve, 10));
    } while (!blocked && Date.now() < deadline);
    await joining.query('COMMIT');
    const response = await deleting;
    assert.ok(blocked, 'cleanup must wait for a concurrent join');
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(response.json().error, 'CLEANUP_PREVIEW_STALE');
  } finally {
    await joining.query('ROLLBACK');
    joining.release();
  }
  assert.equal((await f.pool.query('SELECT id FROM users')).rowCount, 3);
  assert.equal((await f.pool.query('SELECT * FROM room_members')).rowCount, 2);
});

test('admin cleanup keeps linked accounts by default, rejects changed impact and requires exact explicit opt-in', async t => {
  const { f, call, preview } = await fixture(t);
  const host = await f.store.createGuest('房主'), friend = await f.store.createGuest('好友'), solo = await f.store.createGuest('单人');
  const oldRoom = await f.store.createRoom(host.user);
  const joined = await f.store.join(friend.user, oldRoom.inviteKey!);
  await f.store.execute(friend.user.id, oldRoom.id, {type:'setReady',payload:{ready:true},commandId:randomUUID(),expectedVersion:joined.version});
  await f.store.forceCloseRoom(oldRoom.id);
  const currentRoom = await f.store.createRoom(friend.user);
  t.diagnostic(JSON.stringify({runId:process.env.AVALON_TEST_RUN_ID ?? f.schema, userIds:[host.user.id,friend.user.id,solo.user.id], roomIds:[oldRoom.id,currentRoom.id], gameIds:[]}));
  const earlier = await preview();
  assert.deepEqual(earlier.candidates.find(u => u.id === host.user.id)?.risks, ['sharedRoom']);
  await f.pool.query("INSERT INTO friends (user_id,friend_id,status) VALUES ($1,$2,'accepted')", [friend.user.id,host.user.id]);
  await f.pool.query("INSERT INTO direct_messages (sender_id,receiver_id,message) VALUES ($1,$2,'问候')", [host.user.id,friend.user.id]);
  assert.equal((await call(confirmCleanup(earlier, new Set()))).statusCode, 409);
  const unacknowledged = await preview();
  assert.equal((await call({batchId:unacknowledged.batchId,excludedIds:[],selectedCount:2})).statusCode, 400);
  const current = await preview();
  assert.deepEqual(current.candidates.find(u => u.id === host.user.id)?.risks, ['friends','messages','sharedRoom']);
  const keep = defaultCleanupExclusions(current);
  assert.deepEqual([...keep], [host.user.id]);
  assert.equal((await call(confirmCleanup(current, keep))).json().deletedCount, 1);
  for (const table of ['friends', 'direct_messages', 'command_receipts']) {
    assert.equal((await f.pool.query('SELECT 1 FROM ' + table)).rowCount, 1);
  }
  const explicit = confirmCleanup(await preview(), new Set());
  assert.deepEqual(explicit.acceptedRiskIds, [host.user.id]);
  assert.equal((await call(explicit)).json().deletedCount, 1);
  assert.deepEqual((await f.pool.query('SELECT id FROM users')).rows, [{id:friend.user.id}]);
  assert.deepEqual((await f.pool.query('SELECT id FROM rooms')).rows, [{id:currentRoom.id}]);
});
