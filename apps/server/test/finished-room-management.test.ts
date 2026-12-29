import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { defaultSettings, type AdminRoomSummary, type Command } from '@avalon/contracts';
import { DEAL_MS } from '../src/store.js';
import { SpecialManagement } from '../src/special-management.js';
import { headers, service } from './helpers.js';
import { migrate } from '../src/db.js';
import { roomCodeTaken } from '../src/room-codes.js';

process.env.ADMIN_KEY ??= 'local-test-'+randomUUID();

test('finished dedicated rooms can reopen, migrate, and reissue both public numbers without moving history', async t => {
  const f = await service(t), store = f.store, special = new SpecialManagement(store);
  const people = await Promise.all(Array.from({ length: 5 }, (_, index) => store.createGuest(`朋友${index + 1}`)));
  const manager = people[0], newcomer = await store.createGuest('新朋友');
  let fancy = '888888';
  while ((await special.availability(fancy)).status!=='available') fancy=String(Number(fancy)+1);
  await special.reserveCode(fancy,'朋友专用');
  await special.assignCode(manager.user.id,fancy,manager.user.playerCode!);
  const settings = { ...defaultSettings, playerCount: 5, voiceChatEnabled: true };
  await special.saveRoom({ code: '999999', name: '朋友专属', managerId: manager.user.id, settings, password: '5678' });
  const dedicated = (await special.rooms(manager.user.id))[0];
  const room = await store.createRoom(manager.user, undefined, { dedicatedRoomId: dedicated.id });
  const state = async (userId?: string) => (await store.snapshot(room.id, userId))!;
  const command = async (userId: string, type: Command['type'], payload: Command['payload'] = {}) => {
    await store.execute(userId, room.id, { commandId: randomUUID(), expectedVersion: (await state()).version, type, payload } as Command);
  };
  for (const person of people.slice(1)) await store.join(person.user, room.inviteKey!);
  for (const person of people) {
    await store.connect(person.user.id, room.id, randomUUID());
    await command(person.user.id, 'setReady', { ready: true });
  }
  await command(manager.user.id, 'startGame');
  const assignment=(await special.reservations()).find(r=>r.code===fancy)!;
  await assert.rejects(special.reclaimCode(manager.user.id,fancy,assignment.assignmentId!,'assigned'),/USER_IN_ACTIVE_GAME/);
  await assert.rejects(special.reclaimRoom(dedicated.id,dedicated.code,manager.user.id),/DEDICATED_ROOM_ACTIVE/);
  const join = (key: string, password?: string) => f.app.inject({ method: 'POST', url: '/api/rooms/join',
    headers: { ...headers, cookie: `avalon_session=${newcomer.token}` }, payload: { key, ...(password ? { password } : {}) } });
  const blockedLive = await join(room.inviteKey!);
  assert.equal(blockedLive.statusCode, 409); assert.equal(blockedLive.json().error, 'GAME_IN_PROGRESS');
  f.advance(DEAL_MS); await store.releaseDeal(room.id);
  for (const person of people) await command(person.user.id, 'confirmRole');
  // Complete a normal game: three successful missions followed by a missed assassination.
  for (let mission = 0; mission < 3; mission++) {
    const game = (await state()).game!, team = game.players.slice(0, game.missionSizes[game.mission - 1]).map(player => player.id);
    await command(game.captainId, 'proposeTeam', { playerIds: team, direction: 'clockwise' });
    await command(game.captainId, 'startTeamVote');
    for (const person of people) await command(person.user.id, 'teamVote', { approve: true });
    for (const userId of team) await command(userId, 'missionVote', { success: true });
  }
  const perspectives = await Promise.all(people.map(person => state(person.user.id)));
  const assassin = people[perspectives.findIndex(snapshot => snapshot.game!.self!.role === 'assassin')];
  const wrongTarget = people[perspectives.findIndex(snapshot => snapshot.game!.self!.role === 'percival')];
  await command(assassin.user.id, 'assassinate', { targetId: wrongTarget.user.id });
  const finished = await state(); assert.equal(finished.phase, 'finished');
  await assert.rejects(special.reclaimRoom(dedicated.id,dedicated.code,manager.user.id),/DEDICATED_ROOM_ACTIVE/);
  assert.equal((await store.join(manager.user, room.code)).phase, 'finished', 'existing members may reconnect without resetting the result');
  const blockedFinished = await join(room.code, '5678');
  assert.equal(blockedFinished.statusCode, 409); assert.equal(blockedFinished.json().error, 'GAME_FINISHED');
  const gameId = finished.game!.id;
  const beforeGame = (await f.pool.query('SELECT state,ended_at FROM games WHERE id=$1', [gameId])).rows[0];
  const beforeTemplate = (await f.pool.query('SELECT settings,password_hash,manager_id FROM dedicated_rooms WHERE id=$1', [dedicated.id])).rows[0];
  // The dedicated manager can leave the completed table; another member becomes its current host.
  await command(manager.user.id, 'leaveRoom');
  const handedOver = await state(); assert.notEqual(handedOver.hostId, manager.user.id);
  assert.equal((await special.rooms(manager.user.id))[0].activePhase, 'finished');
  await assert.rejects(store.createRoom(manager.user, undefined, { dedicatedRoomId: dedicated.id }), /DEDICATED_ROOM_ACTIVE/);
  const adminHeaders = { ...headers, 'x-admin-key': process.env.ADMIN_KEY! };
  const active = await f.app.inject({ url: '/api/admin/rooms', headers: adminHeaders });
  const activeRooms = active.json().rooms as AdminRoomSummary[];
  assert.equal(active.statusCode, 200); assert.equal(activeRooms.length, 1);
  assert.equal(activeRooms[0].id, room.id); assert.equal(activeRooms[0].phase, 'finished');
  assert.equal(activeRooms[0].hostId, handedOver.hostId);
  const overview = await f.app.inject({ url: '/api/admin/overview', headers: adminHeaders });
  assert.equal(overview.json().activeRoomsCount, 1);
  const killed = await f.app.inject({ method: 'POST', url: `/api/admin/rooms/${room.id}/kill`, headers: adminHeaders, payload: {} });
  assert.equal(killed.statusCode, 200, killed.body);
  assert.equal(await store.snapshot(room.id), null);
  assert.equal((await f.app.inject({ url: '/api/admin/rooms', headers: adminHeaders })).json().rooms.length, 0);
  assert.equal((await f.app.inject({ url: '/api/admin/overview', headers: adminHeaders })).json().activeRoomsCount, 0);
  assert.equal((await special.rooms(manager.user.id))[0].activeRoomId, undefined);
  assert.equal(await store.currentRoom(people[1].user.id), null);
  assert.deepEqual((await f.pool.query('SELECT state,ended_at FROM games WHERE id=$1', [gameId])).rows[0], beforeGame);
  assert.deepEqual((await f.pool.query('SELECT settings,password_hash,manager_id FROM dedicated_rooms WHERE id=$1', [dedicated.id])).rows[0], beforeTemplate);
  const history = await f.app.inject({ url: '/api/me/games', headers: { cookie: `avalon_session=${manager.token}` } });
  assert.equal(history.statusCode, 200); assert.equal(history.json().games[0].id, gameId);
  const reopened = await store.createRoom(manager.user, undefined, { dedicatedRoomId: dedicated.id });
  assert.equal(reopened.code, '999999'); assert.notEqual(reopened.id, room.id); assert.notEqual(reopened.inviteKey, room.inviteKey);
  assert.equal(reopened.hasPassword, true); assert.deepEqual(reopened.settings, settings);
  const wrongPassword = await join(reopened.code, '0000');
  assert.equal(wrongPassword.statusCode, 403); assert.equal(wrongPassword.json().error, 'ROOM_PASSWORD_INVALID');
  const joined = await join(reopened.code, '5678');
  assert.equal(joined.statusCode, 200); assert.equal(joined.json().room.id, reopened.id);
  await assert.rejects(special.reclaimRoom(dedicated.id,dedicated.code,manager.user.id),/DEDICATED_ROOM_ACTIVE/);
  await store.forceCloseRoom(reopened.id);

  const auth={...headers,cookie:'avalon_session='+manager.token};
  assert.equal((await f.app.inject({method:'PUT',url:'/api/me/favorites/'+gameId,headers:auth})).statusCode,200);
  const archive=async()=>({
    reports:await Promise.all(people.map(person=>Promise.all([
      '/api/me/stats','/api/me/games','/api/me/games?favorites=true','/api/games/'+gameId+'/replay',
    ].map(async url=>{
      const result=await f.app.inject({url,headers:{cookie:'avalon_session='+person.token}});
      assert.equal(result.statusCode,200);
      return result.json();
    })))),
    games:(await f.pool.query('SELECT * FROM games')).rows,
    participants:(await f.pool.query('SELECT * FROM game_participants ORDER BY user_id')).rows,
    favorites:(await f.pool.query('SELECT * FROM favorites')).rows,
    room:(await f.pool.query('SELECT * FROM rooms WHERE id=$1',[room.id])).rows,
  });
  const before=await archive();
  assert.equal(before.reports[0][2].games[0].id,gameId);
  // Recreate the pre-upgrade constraints only in the disposable fixture and
  // migrate a populated database, including a real finished game and grant.
  await f.pool.query(`DROP INDEX dedicated_room_current_code,dedicated_room_reclaimed_code;
    ALTER TABLE dedicated_rooms DROP CONSTRAINT dedicated_room_ownership, DROP COLUMN reclaimed_at,
      ALTER COLUMN manager_id SET NOT NULL, ADD UNIQUE(code);
    ALTER TABLE player_code_audit DROP COLUMN reclaimed_at,DROP COLUMN is_reclaim;
    DELETE FROM schema_migrations WHERE version='018_special_reclamation.sql'`);
  await migrate(f.pool);
  await migrate(f.pool);
  assert.deepEqual(await archive(),before);
  const post=(url:string,payload:object)=>f.app.inject({method:'POST',url:'/api/admin/'+url,headers:adminHeaders,payload});
  const reclaimRoom=()=>post('dedicated-rooms/'+dedicated.id+'/reclaim',{code:dedicated.code,managerId:manager.user.id});
  assert.equal((await reclaimRoom()).statusCode,200);
  assert.equal((await reclaimRoom()).statusCode,409);
  assert.deepEqual(await special.rooms(manager.user.id),[]);
  assert.deepEqual((await f.app.inject({url:'/api/admin/dedicated-rooms',headers:adminHeaders})).json().pendingCodes,[dedicated.code]);
  assert.ok(await store.tx(c=>roomCodeTaken(c,new Date(f.now()),dedicated.code)));
  await assert.rejects(store.createRoom(manager.user,undefined,{dedicatedRoomId:dedicated.id}),/FORBIDDEN/);
  const fresh={code:dedicated.code,name:'新专属房',managerId:newcomer.user.id,settings:defaultSettings};
  const raced=await Promise.all([post('dedicated-rooms',fresh),post('dedicated-rooms',fresh)]);
  assert.deepEqual(raced.map(r=>r.statusCode).sort(),[200,409]);
  const template=(await special.rooms(newcomer.user.id))[0];
  assert.notEqual(template.id,dedicated.id);
  assert.deepEqual(await special.pendingRoomCodes(),[]);
  assert.equal(template.hasPassword,false);
  const next=await store.createRoom(newcomer.user,undefined,{dedicatedRoomId:template.id});
  assert.equal(next.code,room.code);
  assert.notEqual(next.inviteKey,room.inviteKey);
  assert.equal(next.settings.playerCount,defaultSettings.playerCount);
  await assert.rejects(store.join(manager.user,room.inviteKey!),/ROOM_CLOSED/);

  const reclaim=()=>post('player-codes/'+fancy+'/reclaim',{userId:manager.user.id,assignmentId:assignment.assignmentId,state:'assigned'});
  const race=await Promise.all([reclaim(),reclaim()]);
  assert.deepEqual(race.map(r=>r.statusCode).sort(),[200,409]);
  const replacement=race.find(r=>r.statusCode===200)!.json().newCode;
  assert.match(replacement,/^[1-9]\d{5}$/);
  assert.notEqual(replacement,fancy);
  assert.equal((await store.authenticate(manager.token))!.playerCode,replacement);
  assert.equal((await special.availability(fancy)).status,'reserved');
  assert.ok(!(await special.reservations()).some(r=>r.code===replacement));
  const assigned=await post('users/'+newcomer.user.id+'/player-code',{playerCode:fancy,expectedCode:newcomer.user.playerCode});
  assert.equal(assigned.statusCode,200,assigned.body);
  assert.equal((await reclaim()).statusCode,409);
  assert.equal((await store.authenticate(newcomer.token))!.playerCode,fancy);
  assert.equal((await store.switchAccount(replacement,manager.user.id,undefined,manager.recoveryCode)).user.id,manager.user.id);
  await assert.rejects(store.switchAccount(fancy,manager.user.id,undefined,manager.recoveryCode),/ACCOUNT_CODE_CHANGED/);
  const events=(await special.allocationHistory()).history;
  assert.ok(events.find(e=>e.id===assignment.assignmentId)?.reclaimedAt);
  assert.equal(events.filter(e=>e.isReclaim&&e.newCode===replacement).length,1);
  assert.deepEqual(await archive(),before);
  const outsider={cookie:'avalon_session='+newcomer.token};
  assert.equal((await f.app.inject({url:'/api/me/games',headers:outsider})).json().games.length,0);
  assert.equal((await f.app.inject({url:'/api/games/'+gameId+'/replay',headers:outsider})).statusCode,404);
});
