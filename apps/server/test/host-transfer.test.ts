import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { commandSchema, defaultSettings } from '@avalon/contracts';
import { SpecialManagement } from '../src/special-management.js';
import { database } from './helpers.js';
import { gameFixture, confirm, mission } from './game-helpers.js';

const transfer = (expectedVersion: number, userId: string) => ({
  commandId: randomUUID(), type: 'transferHost' as const, expectedVersion, payload: { userId },
});

test('host transfer requires a live, different member and keeps dedicated ownership and future password', async t => {
  const f = await database(t), s = f.store, special = new SpecialManagement(s);
  const a = (await s.createGuest('原房主')).user, b = (await s.createGuest('接任者')).user;
  await special.saveRoom({ code:'934551', name:'专属法坛', managerId:a.id, settings:defaultSettings, password:'1234' });
  const template = (await special.rooms(a.id))[0]!;
  const room = await s.createRoom(a, undefined, { dedicatedRoomId:template.id });
  await s.join(b,room.code,'1234');
  await s.connect(a.id,room.id,randomUUID());
  const version = (await s.snapshot(room.id))!.version;
  const run = (target: string) => s.execute(a.id,room.id,transfer(version,target));
  for (const id of [a.id,randomUUID(),b.id]) await assert.rejects(run(id), /HOST_TARGET_UNAVAILABLE/);
  const conn = randomUUID();
  await s.connect(b.id,room.id,conn);
  await s.disconnect(b.id,room.id,conn);
  await assert.rejects(run(b.id), /HOST_TARGET_UNAVAILABLE/);
  await s.connect(b.id,room.id,randomUUID());
  f.advance(45001);
  await assert.rejects(run(b.id), /HOST_TARGET_UNAVAILABLE/);
  await s.connect(b.id,room.id,randomUUID());
  await s.connect(a.id,room.id,randomUUID());
  const prior = await f.pool.query('SELECT manager_id,password_hash FROM dedicated_rooms WHERE id=$1',[template.id]);
  await run(b.id);
  const updated = await s.updateRoomPassword(b.id,room.id,null,version+1);
  assert.equal(updated.hasPassword,false);
  assert.deepEqual((await f.pool.query('SELECT manager_id,password_hash FROM dedicated_rooms WHERE id=$1',[template.id])).rows,prior.rows);
  assert.equal((await special.rooms(b.id)).length,0);
});

test('host transfer serializes competing requests, preserves readiness and follows automatic handover', async t => {
  const f = await gameFixture(t,false);
  const [host, b, c] = f.people.map(p=>p.user.id) as [string,string,string];
  const before = await f.state();
  const first = transfer(before.version,b);
  assert.equal(commandSchema.safeParse({ ...first, payload:{ userId:'not-an-id' } }).success,false);
  assert.equal(commandSchema.safeParse({ ...first, payload:{ userId:b, seat:2 } }).success,false);
  await assert.rejects(f.store.execute(b,before.id,transfer(before.version,c)), /FORBIDDEN/);
  const result = await Promise.allSettled([first,transfer(before.version,c)].map(cmd=>f.store.execute(host,before.id,cmd)));
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  assert.match(result.find(r=>r.status==='rejected')!.reason.message,/VERSION_CONFLICT/);
  const after = await f.state();
  assert.ok([b,c].includes(after.hostId));
  assert.equal(after.version,before.version+1);
  assert.deepEqual(after.members,before.members);
  assert.deepEqual(after.settings,before.settings);
  await assert.rejects(f.command(host,'startGame'),/FORBIDDEN/);
  const connection = randomUUID();
  await f.store.connect(after.hostId,after.id,connection);
  await f.store.disconnect(after.hostId,after.id,connection);
  f.advance(61000);
  await f.store.connect(host,after.id,randomUUID());
  assert.equal((await f.state()).hostId,host);
});

test('host transfer locked during deal and play, enabled after result, only new host returns without rewriting game',async t=>{
  const f = await gameFixture(t,false);
  const [a,b] = f.people.map(p=>p.user.id) as [string,string];
  await f.command(a,'transferHost',{userId:b});
  await f.command(b,'startGame');
  const giveBack = () => f.command(b,'transferHost',{userId:a});
  await assert.rejects(giveBack(),/HOST_TRANSFER_LOCKED/);
  await f.finishDeal();
  await assert.rejects(giveBack(),/HOST_TRANSFER_LOCKED/);
  await confirm(f);
  for(let i=0;i<3;i++) await mission(f);
  const views = await Promise.all(f.people.map(p=>f.state(p.user.id)));
  const role = (id:string)=>f.people[views.findIndex(v=>v.game?.self?.role===id)]!.user.id;
  await f.command(role('assassin'),'assassinate',{targetId:role('merlin')});
  const end = await f.state();
  assert.equal(end.phase,'finished');
  const history = async()=> (await f.pool.query('SELECT id,state,ended_at FROM games WHERE room_id=$1',[end.id])).rows;
  const saved = await history();
  await giveBack();
  const next = await f.state();
  assert.equal(next.hostId,a);
  assert.deepEqual(next.game,end.game);
  assert.deepEqual(next.members,end.members);
  await assert.rejects(f.command(b,'returnToLobby'),/FORBIDDEN/);
  await f.command(a,'returnToLobby');
  assert.equal((await f.state()).phase,'waiting');
  assert.equal((await f.state()).hostId,a);
  assert.deepEqual(await history(),saved);
});
