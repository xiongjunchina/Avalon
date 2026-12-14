import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Command, RoomView, ServerMessage } from '@avalon/contracts';
import type { WebSocket } from 'ws';
import type { PoolClient } from 'pg';
import { headers, origin, localSocket } from './helpers.js';
import { DomainError, ROOM_TTL_MS } from '../src/store.js';
import { gameFixture, confirm, propose, mission } from './game-helpers.js';
test('start gating, locked seats/settings, private HTTP projection and restart mid-vote preserve original deal',async t=>{
  const f=await gameFixture(t,false),host=f.people[0];
  await assert.rejects(f.command(f.people[1].user.id,'startGame'),/FORBIDDEN/);
  await f.command(host.user.id,'setReady',{ready:false});await assert.rejects(f.command(host.user.id,'startGame'),/NOT_READY/);
  await f.command(host.user.id,'setReady',{ready:true});const start=await f.command(host.user.id,'startGame');
  const first=await f.state();await f.store.execute(host.user.id,f.room.id,start);
  assert.equal((await f.state()).game!.id,first.game!.id);
  await f.finishDeal();
  const roles:Record<string,string>={};
  for(const p of f.people){
    const res=await f.app.inject({url:`/api/rooms/${f.room.id}`,headers:{cookie:`avalon_session=${p.token}`}});
    assert.equal(res.statusCode,200);const g=res.json().room.game;
    roles[p.user.id]=g.self.role;assert.equal(g.roles,undefined);assert.equal(g.revealedRoles,undefined);assert.equal(g.missionVotes,undefined);
  }
  assert.equal(new Set(Object.values(roles)).size,5);assert.equal(first.game!.self,undefined);
  const outsider=await f.store.createGuest('未入局');await assert.rejects(f.store.join(outsider.user,f.room.code),/GAME_IN_PROGRESS/);
  for(const type of ['leaveRoom','setAdmission','updateSettings'] as const){
    const payload:Command['payload']=type==='setAdmission'?{acceptingNewMembers:false}:type==='updateSettings'?first.settings:{};
    await assert.rejects(f.command(host.user.id,type,payload),/GAME_IN_PROGRESS/);
  }
  await confirm(f);await propose(f);const ballot=await f.command(host.user.id,'teamVote',{approve:true});
  await f.restart();
  const restored=await f.state(host.user.id);assert.equal(restored.game!.id,first.game!.id);assert.equal(restored.game!.self!.role,roles[host.user.id]);
  assert.equal(restored.game!.self!.teamVoted,true);assert.equal(restored.game!.progress.teamVotes,1);
  await f.store.execute(host.user.id,f.room.id,ballot);assert.equal((await f.state()).game!.progress.teamVotes,1);
  for(const p of f.people.slice(1))await f.command(p.user.id,'teamVote',{approve:true});
  assert.equal((await f.state()).game!.phase,'mission');
});
test('concurrent last cards settle once; completed game persists; same room next game retains history and clears secrets',async t=>{
  const f=await gameFixture(t);await confirm(f);const team=await propose(f);
  const proposalVersion=(await f.state()).version;
  await Promise.all(f.people.map(p=>f.store.execute(p.user.id,f.room.id,{
    type:'teamVote',payload:{approve:true},commandId:randomUUID(),expectedVersion:proposalVersion,
  })));
  const version=(await f.state()).version;
  assert.equal(version,proposalVersion+f.people.length);
  const cards=team.map(id=>({id,action:{type:'missionVote',payload:{success:true},commandId:randomUUID(),expectedVersion:version} as Command}));
  for (const stale of [proposalVersion,version+1]) {
    await assert.rejects(f.store.execute(team[0],f.room.id,{...cards[0].action,expectedVersion:stale}),/VERSION_CONFLICT/);
  }
  await Promise.all(cards.map(c=>f.store.execute(c.id,f.room.id,c.action)));
  assert.equal((await f.state()).version,version+team.length);
  await f.restart();
  for (const card of cards) await f.store.execute(card.id,f.room.id,card.action);
  assert.equal((await f.state()).version,version+team.length);
  assert.equal((await f.state()).game!.rounds.filter(r=>r.result).length,1);
  await mission(f);await mission(f);assert.equal((await f.state()).game!.phase,'assassination');
  const views=await Promise.all(f.people.map(p=>f.state(p.user.id))),assassin=f.people[views.findIndex(v=>v.game!.self!.role==='assassin')],merlin=f.people[views.findIndex(v=>v.game!.self!.role==='merlin')];
  const end=await f.command(assassin.user.id,'assassinate',{targetId:merlin.user.id});
  const ended=await f.state();assert.equal(ended.phase,'finished');assert.equal(ended.game!.result!.winner,'red');
  await f.restart();await f.store.execute(assassin.user.id,f.room.id,end);assert.deepEqual((await f.state()).game!.result,ended.game!.result);
  const saved=(await f.pool.query('SELECT state,ended_at FROM games WHERE id=$1',[ended.game!.id])).rows[0];
  assert.ok(saved.ended_at);assert.deepEqual(saved.state.missionVotes,{});assert.deepEqual(saved.state.teamVotes,{});
  const receipts=await f.pool.query('SELECT command_body,command_fingerprint FROM command_receipts WHERE room_id=$1',[f.room.id]);
  assert.ok(receipts.rows.every(r=>r.command_body===null&&r.command_fingerprint));
  await f.command(f.people[0].user.id,'returnToLobby');assert.equal((await f.state()).game,undefined);assert.ok((await f.state()).members.every(p=>!p.ready));
  for(const p of f.people)await f.command(p.user.id,'setReady',{ready:true});await f.command(f.people[0].user.id,'startGame');
  assert.notEqual((await f.state()).game!.id,ended.game!.id);assert.equal((await f.state()).game!.rounds.length,0);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM games WHERE room_id=$1',[f.room.id])).rows[0].n,2);
});
test('stale ballots are valid only for uninterrupted peer votes in the same proposal',async t=>{
  const f=await gameFixture(t);await confirm(f);await propose(f);
  const [a,b,c,d,e]=f.people.map(p=>p.user.id);
  const vote=(id:string,version:number)=>f.store.execute(id,f.room.id,{
    type:'teamVote',payload:{approve:false},commandId:randomUUID(),expectedVersion:version,
  });
  const original=(await f.state()).version;
  await vote(a,original);
  await assert.rejects(vote(a,original),/ALREADY_SUBMITTED/);
  await f.command(b,'requestAbort');
  await f.command(a,'voteAbort',{approve:false});
  const revised=(await f.state()).version;
  await vote(b,revised);
  await assert.rejects(vote(c,original),/VERSION_CONFLICT/);
  await f.restart();
  await Promise.all([c,d,e].map(id=>vote(id,revised)));
  const first=(await f.state()).game!;
  assert.equal(first.rounds[0].vote!.rejections,5);
  assert.equal(first.phase,'proposing');
  await propose(f);
  await vote(a,(await f.state()).version);
  await assert.rejects(vote(c,revised),/VERSION_CONFLICT/);
  assert.equal((await f.state()).game!.progress.teamVotes,1);
});
test('one broadcast uses a consistent room version and checks each recipient even without a version bump',async t=>{
  const f=await gameFixture(t), [a,b,c,d,e]=f.people;
  const recipients=f.people.map(p=>({userId:p.user.id,token:p.token}));
  const first=await f.store.broadcastViews(f.room.id,recipients);
  for(const [index,person] of f.people.entries())assert.deepEqual(first[index],await f.state(person.user.id));
  await f.store.revokeSession(a.token);
  recipients[1].token=c.token;
  await f.pool.query('INSERT INTO user_memberships(user_id,is_banned) VALUES($1,true) ON CONFLICT(user_id) DO UPDATE SET is_banned=true',[d.user.id]);
  const views=await f.store.broadcastViews(f.room.id,recipients);
  for(const [index,code] of [[0,'UNAUTHENTICATED'],[1,'UNAUTHENTICATED'],[3,'USER_BANNED']] as const){
    const error=views[index];assert.ok(error instanceof DomainError);assert.equal(error.code,code);
  }
  assert.deepEqual(views[2],await f.state(c.user.id));
  assert.deepEqual(views[4],await f.state(e.user.id));
});
test('12-seat broadcast batches authorization and private projections with a constant SQL budget', async t => {
  const f = await gameFixture(t, true, { playerCount: 12 });
  const recipients = f.people.map(p => ({ userId: p.user.id, token: p.token }));
  const originals = new Map<PoolClient, PoolClient['query']>();
  let statements = 0, selects = 0;
  const count = (client: PoolClient) => {
    if (originals.has(client)) return;
    originals.set(client, client.query);
    client.query = new Proxy(client.query, { apply(query, receiver, args) {
      statements++;
      if (/^\s*SELECT\b/i.test(args[0])) selects++;
      return Reflect.apply(query, receiver, args);
    } });
  };
  // Compare both paths on the same local fixture. SQL counts are deterministic,
  // latency is diagnostic only and does not include encoding or network delivery.
  const samples = { sequential: [] as number[], batched: [] as number[] };
  f.pool.on('acquire', count);
  try {
    for (let i = 0; i <= 20; i++) {
      statements = selects = 0;
      const expected = [];
      const t0 = performance.now();
      for (const recipient of recipients) {
        await f.store.authenticate(recipient.token);
        expected.push(await f.store.snapshot(f.room.id, recipient.userId));
      }
      const t1 = performance.now();
      assert.equal(selects, 60);
      assert.equal(statements, 108);
      statements = selects = 0;
      const t2 = performance.now();
      const views = await f.store.broadcastViews(f.room.id, recipients);
      const t3 = performance.now();
      assert.equal(selects, 4);
      assert.equal(statements, 6);
      assert.deepEqual(views, expected);
      if (i > 0) { samples.sequential.push(t1 - t0); samples.batched.push(t3 - t2); }
    }
  } finally {
    f.pool.off('acquire', count);
    for (const [client, query] of originals) client.query = query;
  }
  const timings = (values: number[]) => {
    values.sort((a, b) => a - b);
    return { p50ms: +values[9].toFixed(3), p95ms: +values[18].toFixed(3) };
  };
  t.diagnostic(JSON.stringify({ seats: 12, samples: 20,
    sequential: { selects: 60, statements: 108, ...timings(samples.sequential) },
    batched: { selects: 4, statements: 6, ...timings(samples.batched) },
  }));
});
test('game transaction failure rolls back state, version and receipt; retry succeeds once',async t=>{
  const f=await gameFixture(t);await confirm(f);const team=await propose(f);
  for(const p of f.people)await f.command(p.user.id,'teamVote',{approve:true});await f.command(team[0],'missionVote',{success:true});
  const before=await f.state(), action={type:'missionVote',payload:{success:true},commandId:randomUUID(),expectedVersion:before.version} as Command;
  await f.pool.query(`CREATE FUNCTION fail_game_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$; CREATE TRIGGER fail_game_write BEFORE UPDATE ON games FOR EACH ROW EXECUTE FUNCTION fail_game_write()`);
  await assert.rejects(f.store.execute(team[1],f.room.id,action),/SERVICE_UNAVAILABLE/);
  assert.deepEqual(await f.state(),before);assert.equal((await f.pool.query('SELECT 1 FROM command_receipts WHERE command_id=$1',[action.commandId])).rowCount,0);
  await f.pool.query('DROP TRIGGER fail_game_write ON games');await f.store.execute(team[1],f.room.id,action);
  assert.equal((await f.state()).game!.mission,2);
});
test('24h expiry persists interrupted game without winner',async t=>{
  const f=await gameFixture(t), id=(await f.state()).game!.id;
  await f.restart();f.advance(ROOM_TTL_MS+1);await f.store.maintain();
  assert.equal(await f.store.snapshot(f.room.id),null);
  const game=(await f.pool.query('SELECT state FROM games WHERE id=$1',[id])).rows[0].state;
  assert.equal(game.phase,'aborted');assert.deepEqual(game.result,{winner:null,reason:'offline_timeout'});
});
test('WebSocket broadcasts and HTTP reconnect expose only the authenticated player role and permitted vision',async t=>{
  const f=await gameFixture(t,false),clients:{socket:WebSocket;messages:ServerMessage[]}[]=[];
  t.after(async()=>{for(const c of clients)c.socket.terminate();});
  for(const p of f.people){
    const messages:ServerMessage[]=[];
    const socket=await f.app.injectWS(`/api/rooms/${f.room.id}/socket`,{socket:localSocket(),headers:{origin,cookie:`avalon_session=${p.token}`}},{onInit:ws=>ws.on('message',raw=>messages.push(JSON.parse(raw.toString())))});
    clients.push({socket,messages});
  }
  async function waitUntil(check:()=>boolean){for(let i=0;i<200;i++){if(check())return;await new Promise(r=>setTimeout(r,10));}assert.fail('missing game snapshot');}
  await waitUntil(()=>clients.every(c=>c.messages.some(m=>m.type==='snapshot'&&m.room.members.every(p=>p.online))));
  const room=await f.state(),cmd={type:'startGame',payload:{},commandId:randomUUID(),expectedVersion:room.version};clients[0].socket.send(JSON.stringify(cmd));
  await waitUntil(()=>clients.every(c=>c.messages.some(m=>m.type==='snapshot'&&m.room.game)));
  for(let i=0;i<clients.length;i++){
    const message=clients[i].messages.find(m=>m.type==='snapshot'&&m.room.game) as {type:'snapshot';room:RoomView};
    assert.deepEqual(message.room.game,JSON.parse(JSON.stringify((await f.state(f.people[i].user.id)).game)));
    assert.equal('roles' in message.room.game!,false);assert.equal(message.room.game!.revealedRoles,undefined);
    const res=await f.app.inject({method:'POST',url:'/api/rooms/join',headers:{...headers,cookie:`avalon_session=${f.people[i].token}`},payload:{key:f.room.code}});
    assert.deepEqual(res.json().room.game,message.room.game);
  }
  // A non-captain cannot forge another user, phase or exact role in a command.
  const before=(await f.state()).version;
  clients[1].socket.send(JSON.stringify({type:'confirmRole',commandId:randomUUID(),expectedVersion:before,payload:{userId:f.people[0].user.id,role:'merlin'}}));
  await waitUntil(()=>clients[1].messages.some(m=>m.type==='commandResult'&&!m.ok&&m.error==='INVALID_INPUT'));
  assert.equal((await f.state()).version,before);
});
test('12-player room deals Guinevere and database-backed 2-game loyal streak guarantees vision role on 3rd game',async t=>{
  const f=await gameFixture(t,false,{playerCount:12});
  const targetUserId=f.people[0].user.id;
  // Seed 2 previous games where targetUserId drew 'loyal'
  for(let i=0;i<2;i++){
    const gid=randomUUID();
    await f.pool.query(
      `INSERT INTO games (id,room_id,ruleset_version,state,created_at,ended_at) VALUES ($1,$2,'2',$3::jsonb,now() - ($4 || ' minutes')::interval,now())`,
      [gid,f.room.id,JSON.stringify({roles:{[targetUserId]:'loyal'}}),String(10-i)]
    );
    await f.pool.query(
      `INSERT INTO game_participants (game_id,user_id) VALUES ($1,$2)`,
      [gid,targetUserId]
    );
  }
  await f.command(f.people[0].user.id,'startGame');
  await f.finishDeal();
  const targetView=(await f.state(targetUserId)).game!;
  assert.notEqual(targetView.self!.role,'loyal');
  assert.notEqual(targetView.self!.role,'oberon');
  const allRoles=await Promise.all(f.people.map(async p=>(await f.state(p.user.id)).game!.self!.role));
  assert.ok(allRoles.includes('guinevere'));
  assert.equal(allRoles.filter(r=>r==='loyal').length,4);
});

test('database-backed boss cooldown prevents repeated boss in next game',async t=>{
  const f=await gameFixture(t,false,{playerCount:5});
  const bossUserId=f.people[0].user.id;

  // Seed 1 previous game where bossUserId was 'merlin'
  const gid1=randomUUID();
  await f.pool.query(
    `INSERT INTO games (id,room_id,ruleset_version,state,created_at,ended_at) VALUES ($1,$2,'2',$3::jsonb,now() - '5 minutes'::interval,now())`,
    [gid1,f.room.id,JSON.stringify({roles:{[bossUserId]:'merlin'}})]
  );
  await f.pool.query(
    `INSERT INTO game_participants (game_id,user_id) VALUES ($1,$2)`,
    [gid1,bossUserId]
  );

  await f.command(f.people[0].user.id,'startGame');
  await f.finishDeal();

  const bossView=(await f.state(bossUserId)).game!;

  // bossUserId was merlin last game, so cannot be merlin or morgana in this game
  assert.ok(!['merlin','morgana','mordred'].includes(bossView.self!.role));
});

