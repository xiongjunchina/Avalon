import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {defaultSettings, type AdminRoomPage} from '@avalon/contracts';
import {database,headers} from './helpers.js';
import {confirm,gameFixture,mission} from './game-helpers.js';
import {SpecialManagement} from '../src/special-management.js';
import {roomCodeTaken} from '../src/room-codes.js';
import {migrate} from '../src/db.js';

const minute=60_000;

test('solo timeout, stale leases, reconnect cancellation and a concurrent locked seat',async t=>{
  const f=await database(t),s=f.store;
  const {user}=await s.createGuest('房主'),r=await s.createRoom(user);
  f.advance(5*minute-1);
  assert.deepEqual(await s.maintain(),[]);
  const conn=randomUUID();
  await s.connect(user.id,r.id,conn);
  f.advance(15*minute);
  await s.touch([conn]);
  assert.deepEqual(await s.maintain(),[]);
  f.advance(44_999);
  assert.deepEqual(await s.maintain(),[]);
  f.advance(1);
  assert.deepEqual(await s.maintain(),[r.id]);
  assert.equal((await s.snapshot(r.id))!.members[0].online,false);
  f.advance(5*minute-45_000);
  const other=await f.pool.connect();
  try {
    await other.query('BEGIN');
    await other.query('SELECT id FROM rooms WHERE id=$1 FOR UPDATE',[r.id]);
    assert.deepEqual(await s.maintain(),[]);
  } finally {await other.query('ROLLBACK');other.release();}
  await s.connect(user.id,r.id,conn);
  await s.disconnect(user.id,r.id,randomUUID());
  assert.deepEqual(await s.maintain(),[]);
  await s.disconnect(user.id,r.id,conn);
  f.advance(5*minute-1);
  assert.deepEqual(await s.maintain(),[]);
  f.advance(1);
  assert.deepEqual(await s.maintain(),[r.id]);
  assert.equal(await s.currentRoom(user.id),null);
  assert.deepEqual(await s.maintain(),[]);
});

test('admin separates live, offline and playing seats with pagination and keeps active games out of history',async t=>{
  const previousKey=process.env.ADMIN_KEY,key=randomUUID();
  process.env.ADMIN_KEY=key;
  t.after(()=>{if(previousKey===undefined)delete process.env.ADMIN_KEY;else process.env.ADMIN_KEY=previousKey;});
  const adminHeaders={...headers,'x-admin-key':key};
  const f=await gameFixture(t);
  const a=await f.store.createGuest('甲'),b=await f.store.createGuest('乙'),guest=await f.store.createGuest('丙');
  const r=await f.store.createRoom(a.user);
  await f.store.join(guest.user,r.code);
  const solo=await f.store.createRoom(b.user);
  const get=async(path:string)=>{
    const res=await f.app.inject({url:'/api/admin/'+path,headers:adminHeaders});
    assert.equal(res.statusCode,200);
    return res.json();
  };
  const rooms=async(query=''):Promise<AdminRoomPage>=>get('rooms'+query);
  assert.equal((await f.app.inject({url:'/api/admin/rooms?filter=pending'})).statusCode,401);
  for(const query of ['filter=wrong','offset=-1','limit=101']) {
    assert.equal((await f.app.inject({url:'/api/admin/rooms?'+query,headers:adminHeaders})).statusCode,400);
  }
  assert.equal((await get('overview')).activeRoomsCount,1);
  assert.equal((await rooms()).rooms[0].onlineCount,5);
  assert.equal((await rooms()).rooms[0].recycleAt,null);
  const first=await rooms('?filter=pending&limit=1'),last=await rooms('?filter=pending&limit=1&offset=1');
  assert.equal(first.hasMore,true);
  assert.equal(last.hasMore,false);
  assert.equal(first.rooms[0].id,solo.id);
  assert.equal(last.rooms[0].id,r.id);
  assert.equal(last.rooms[0].memberCount,2);
  assert.equal(last.rooms[0].onlineCount,0);
  assert.equal(Date.parse(last.rooms[0].recycleAt!)-Date.parse(last.serverTime),15*minute);
  assert.equal((await get('games')).games.length,0);
  await f.store.connect(a.user.id,r.id,randomUUID());
  const partial=(await rooms()).rooms.find(x=>x.id===r.id)!;
  assert.deepEqual([partial.onlineCount,partial.memberCount,partial.offlineSince],[1,2,null]);
  await f.restart();
  const playing=(await rooms('?filter=playing')).rooms;
  assert.equal(playing.length,1);
  assert.equal(playing[0].id,f.room.id);
  assert.equal(playing[0].onlineCount,0);
  assert.equal((await rooms()).rooms.length,0);
  assert.equal((await get('overview')).activeRoomsCount,0);
  const since=Date.parse(playing[0].offlineSince!);
  assert.equal(Date.parse(playing[0].recycleAt!),since+60*minute);
  // The deal advanced the fixture clock after the last durable heartbeat.
  assert.ok(since<f.now());
  f.advance(since+60*minute-f.now()-1);
  await f.store.maintain();
  assert.equal((await f.state()).phase,'playing');
  f.advance(1);
  await f.store.maintain();
  assert.equal((await rooms('?filter=playing')).rooms.length,0);
  const ended=(await get('games')).games[0];
  assert.equal(ended.reason,'offline_timeout');
  assert.equal((await get('games/'+ended.id+'/replay')).result.winner,null);
});

test('migration and automatic recycling leave all finished results, participants, favorites and replays intact',async t=>{
  const f=await gameFixture(t);
  await confirm(f);
  for(let i=0;i<3;i++)await mission(f);
  const views=await Promise.all(f.people.map(p=>f.state(p.user.id)));
  const role=(name:string)=>f.people[views.findIndex(v=>v.game!.self!.role===name)].user.id;
  await f.command(role('assassin'),'assassinate',{targetId:role('merlin')});
  const id=(await f.state()).game!.id;
  const auth={...headers,cookie:'avalon_session='+f.people[0].token};
  assert.equal((await f.app.inject({method:'PUT',url:'/api/me/favorites/'+id,headers:auth})).statusCode,200);
  const history=async()=>{
    const api=await Promise.all(f.people.map(async person=>Promise.all([
      '/api/me/stats','/api/me/games','/api/me/games?favorites=true','/api/games/'+id+'/replay',
    ].map(async url=>{
      const res=await f.app.inject({url,headers:{cookie:'avalon_session='+person.token}});
      assert.equal(res.statusCode,200);
      return res.json();
    }))));
    return {api,games:(await f.pool.query('SELECT * FROM games')).rows,
      roster:(await f.pool.query('SELECT * FROM game_participants ORDER BY user_id')).rows,
      favorites:(await f.pool.query('SELECT * FROM favorites')).rows};
  };
  const before=await history();
  assert.equal(before.roster.length,5);
  assert.equal(before.api[0][2].games[0].id,id);
  assert.equal(before.api[0][0].completed,1);
  await f.restart();
  // Restore only the pre-017 schema in this disposable fixture, with a real
  // completed game, then run the production upgrade twice.
  await f.pool.query(`
    DROP TRIGGER room_recycling ON rooms;
    DROP FUNCTION schedule_room_recycling();
    DROP INDEX rooms_open_created,room_members_lease,room_members_away,rooms_code_history;
    ALTER TABLE rooms DROP COLUMN recycle_at;
    DROP TABLE room_code_cooldowns;
    DELETE FROM schema_migrations WHERE version='017_room_lifecycle.sql'`);
  await migrate(f.pool);
  await migrate(f.pool);
  const {offline_since,recycle_at}=(await f.pool.query('SELECT offline_since,recycle_at FROM rooms WHERE id=$1',[f.room.id])).rows[0];
  assert.equal(recycle_at.getTime(),offline_since.getTime()+5*minute);
  f.advance(recycle_at.getTime()-f.now()-1);
  await f.store.maintain();
  assert.equal((await f.state()).phase,'finished');
  f.advance(1);
  assert.deepEqual(await f.store.maintain(),[f.room.id]);
  for(const p of f.people)assert.equal(await f.store.currentRoom(p.user.id),null);
  const special=new SpecialManagement(f.store);
  const input={code:f.room.code,managerId:f.people[0].user.id,name:'固定法坛',settings:defaultSettings,password:'3456'};
  const taken=()=>f.store.tx(c=>roomCodeTaken(c,new Date(f.now()),input.code));
  f.advance(24*60*minute-1);
  assert.equal(await taken(),true);
  await assert.rejects(special.saveRoom(input),/ROOM_CODE_TAKEN/);
  f.advance(1);
  assert.equal(await taken(),false);
  await special.saveRoom(input);
  const template=(await special.rooms())[0];
  const open=()=>f.store.createRoom(f.people[0].user,undefined,{dedicatedRoomId:template.id});
  const second=await open();
  assert.equal(second.code,f.room.code);
  assert.notEqual(second.id,f.room.id);
  const person=f.people[1].user;
  for(const key of [f.room.inviteKey!,f.room.code+'@'+f.room.id])await assert.rejects(f.store.join(person,key),/ROOM_CLOSED/);
  await assert.rejects(f.store.join(person,second.code+'@'+second.id),/ROOM_PASSWORD_REQUIRED/);
  assert.equal((await f.store.join(person,second.code,'3456')).id,second.id);
  f.advance(15*minute);
  await f.store.maintain();
  assert.deepEqual((await special.rooms())[0],template);
  assert.equal(await taken(),true);
  const third=await open();
  assert.equal(third.hasPassword,true);
  await assert.rejects(f.store.join(person,second.inviteKey!),/ROOM_CLOSED/);
  assert.equal((await f.store.join(person,third.inviteKey!)).id,third.id);
  assert.deepEqual(await history(),before);
});

test('maintenance processes due rooms in bounded batches',async t=>{
  const f=await database(t);
  // Use regular fixture accounts and sessions so all UUIDs are ledgered.
  for(let i=0;i<101;i++)await f.store.createRoom((await f.store.createGuest('玩家'+i)).user);
  f.advance(5*minute);
  assert.equal((await f.store.maintain()).length,100);
  assert.equal((await f.store.maintain()).length,1);
  assert.equal((await f.pool.query('SELECT 1 FROM room_members')).rowCount,0);
});

test('an interrupted rematch never rewrites its predecessor, including after a failed close and retry',async t=>{
  const f=await gameFixture(t);
  await confirm(f);
  for(let i=0;i<3;i++)await mission(f);
  const views=await Promise.all(f.people.map(p=>f.state(p.user.id)));
  const role=(name:string)=>f.people[views.findIndex(v=>v.game!.self!.role===name)].user.id;
  await f.command(role('assassin'),'assassinate',{targetId:role('percival')});
  const finishedId=(await f.state()).game!.id;
  const saved=async(id:string)=>(await f.pool.query('SELECT * FROM games WHERE id=$1',[id])).rows[0];
  const first=await saved(finishedId);
  const host=f.people[0].user.id;
  await f.command(host,'returnToLobby');
  for(const p of f.people)await f.command(p.user.id,'setReady',{ready:true});
  await f.command(host,'startGame');
  await f.finishDeal();
  const newId=(await f.state()).game!.id;
  assert.notEqual(newId,finishedId);
  await f.restart();
  const before=await saved(newId);
  f.advance(60*minute);
  await f.pool.query("ALTER TABLE rooms ADD CONSTRAINT simulate_close_failure CHECK (phase <> 'closed') NOT VALID");
  await assert.rejects(f.store.maintain(),/SERVICE_UNAVAILABLE/);
  assert.deepEqual(await saved(newId),before);
  assert.equal(await f.store.currentRoom(host),f.room.id);
  await f.pool.query('ALTER TABLE rooms DROP CONSTRAINT simulate_close_failure');
  assert.deepEqual(await f.store.maintain(),[f.room.id]);
  assert.deepEqual(await saved(finishedId),first);
  assert.deepEqual((await saved(newId)).state.result,{winner:null,reason:'offline_timeout'});
  assert.equal((await f.pool.query('SELECT 1 FROM game_participants')).rowCount,10);
  const stats=(await f.app.inject({url:'/api/me/stats',headers:{cookie:'avalon_session='+f.people[0].token}})).json();
  assert.deepEqual([stats.completed,stats.wins+stats.losses,stats.aborted],[1,1,1]);
});
