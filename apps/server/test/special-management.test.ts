import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {LightMyRequestResponse} from 'fastify';
import {defaultSettings,type PlayerCodeHistoryPage} from '@avalon/contracts';
import {headers,service,database} from './helpers.js';
import {gameFixture} from './game-helpers.js';
import {SpecialManagement} from '../src/special-management.js';
import {AdminService} from '../src/admin.js';
process.env.ADMIN_KEY ??= 'local-test-'+randomUUID();
const cookie=(token:string)=>({cookie:`avalon_session=${token}`});
const adminHeaders=()=>({...headers,'x-admin-key':process.env.ADMIN_KEY!});
const vacant=async(s:SpecialManagement,start=900000)=>{for(let n=start;n<999999;n++)if((await s.availability(String(n))).status==='available')return String(n);throw Error('no test code');};

test('fixed dedicated rooms persist configuration, enforce ownership and reopen with fresh identity',async t=>{
 const f=await database(t),s=f.store,m=new SpecialManagement(s),a=await s.createGuest('房主'),b=await s.createGuest('朋友');
 const settings={...defaultSettings,playerCount:9};
 await m.saveRoom({code:'999999',name:'朋友专属',managerId:a.user.id,settings,password:'secret'});
 const template=(await m.rooms(a.user.id))[0];assert.equal((await m.rooms(b.user.id)).length,0);assert.equal(template.hasPassword,true);
 await assert.rejects(m.saveRoom({code:'999999',name:'重复',managerId:b.user.id,settings}),/ROOM_CODE_TAKEN/);
 await assert.rejects(s.createRoom(b.user,undefined,{dedicatedRoomId:template.id}),/FORBIDDEN/);
 const room=await s.createRoom(a.user,undefined,{dedicatedRoomId:template.id});assert.equal(room.code,'999999');assert.equal(room.settings.playerCount,9);
 assert.equal((await m.rooms())[0].activeRoomId,room.id);
 await assert.rejects(m.saveRoom({code:template.code,name:'修改',managerId:a.user.id,settings},template.id),/DEDICATED_ROOM_ACTIVE/);
 const ordinary=await s.createRoom(b.user);assert.notEqual(ordinary.code,'999999');
 await s.execute(a.user.id,room.id,{commandId:randomUUID(),expectedVersion:room.version,type:'leaveRoom',payload:{}});
 const next=await s.createRoom(a.user,undefined,{dedicatedRoomId:template.id});assert.equal(next.code,room.code);assert.notEqual(next.id,room.id);assert.notEqual(next.inviteKey,room.inviteKey);assert.equal(next.hasPassword,true);
 assert.equal((await s.snapshot(room.id)),null);assert.equal((await m.rooms())[0].activeRoomId,next.id);
 await assert.rejects(new AdminService(s).deleteUser(a.user.id),/MANAGES_DEDICATED_ROOMS/);
});

test('number joins require password, opaque invites bypass it and password changes rotate invitations without ejecting members',async t=>{
 const f=await database(t),s=f.store,m=new SpecialManagement(s),a=await s.createGuest('房主'),b=await s.createGuest('朋友'),c=await s.createGuest('其他');
 await m.saveRoom({code:'888888',name:'好友桌',managerId:a.user.id,settings:defaultSettings,password:'before'});
 const d=(await m.rooms())[0];let r=await s.createRoom(a.user,undefined,{dedicatedRoomId:d.id});const originalInvite=r.inviteKey!;
 await assert.rejects(s.join(b.user,r.code),/ROOM_PASSWORD_REQUIRED/);await assert.rejects(s.join(b.user,r.code,'bad'),/ROOM_PASSWORD_INVALID/);
 assert.equal((await s.snapshot(r.id))!.members.length,1);
 r=await s.join(b.user,originalInvite);assert.equal(r.members.length,2);
 await assert.rejects(s.updateRoomPassword(b.user.id,r.id,'after',r.version),/FORBIDDEN/);
 r=await s.updateRoomPassword(a.user.id,r.id,'after',r.version);assert.notEqual(r.inviteKey,originalInvite);
 await assert.rejects(s.join(c.user,originalInvite),/ROOM_NOT_FOUND/);await assert.rejects(s.join(c.user,r.code,'before'),/ROOM_PASSWORD_INVALID/);
 assert.equal((await s.join(b.user,r.code)).id,r.id);r=await s.join(c.user,r.code,'after');assert.equal(r.members.length,3);
 const serialized=JSON.stringify(r);assert.ok(!serialized.includes('password_hash'));assert.ok(!serialized.includes('after'));assert.ok(!serialized.includes('recovery_hash'));
 await assert.rejects(s.updateRoomPassword(a.user.id,r.id,null,r.version-1),/VERSION_CONFLICT/);
 await f.pool.query("UPDATE rooms SET phase='playing' WHERE id=$1",[r.id]);await assert.rejects(s.updateRoomPassword(a.user.id,r.id,null,r.version),/GAME_IN_PROGRESS/);
 await f.pool.query("UPDATE rooms SET phase='waiting' WHERE id=$1",[r.id]);r=await s.updateRoomPassword(a.user.id,r.id,null,r.version);assert.equal(r.hasPassword,false);assert.equal((await m.rooms())[0].hasPassword,false);
});

test('reserved codes reject collisions and concurrent assignment; unused old code is released without changing identity',async t=>{
 const f=await database(t),s=f.store,m=new SpecialManagement(s),a=await s.createGuest('甲'),b=await s.createGuest('乙');const old=a.user.playerCode!,code=await vacant(m);
 await m.reserveCode(code,'内测');assert.equal((await m.availability(code)).status,'reserved');await assert.rejects(m.reserveCode(code,'重复'),/PLAYER_CODE_TAKEN/);
 assert.equal((await m.availability(old,b.user.id)).status,'occupied');await assert.rejects(m.assignCode(b.user.id,old,b.user.playerCode!),/PLAYER_CODE_TAKEN/);
 const raced=await Promise.allSettled([m.assignCode(a.user.id,code,old),m.assignCode(b.user.id,code,b.user.playerCode!)]);assert.equal(raced.filter(x=>x.status==='fulfilled').length,1);
 const owner=(await f.pool.query('SELECT id FROM users WHERE player_code=$1',[code])).rows[0].id;const changed=owner===a.user.id?a:b,previous=changed.user.playerCode!;
 assert.equal((await m.availability(previous)).status,'available');assert.equal((await m.audit(changed.user.id))[0].retained,false);
 assert.equal((await s.authenticate(changed.token))!.id,changed.user.id);assert.equal((await s.authenticate(changed.token))!.playerCode,code);
 await assert.rejects(m.assignCode(changed.user.id,previous,previous),/PLAYER_CODE_CHANGED/);
 assert.equal((await s.switchAccount(code,changed.user.id,undefined,changed.recoveryCode)).user.id,changed.user.id);
 const second=owner===a.user.id?b:a;await m.assignCode(second.user.id,previous,second.user.playerCode!);
 await assert.rejects(s.switchAccount(previous,changed.user.id),/ACCOUNT_CODE_CHANGED/);
 assert.equal((await s.switchAccount(previous,second.user.id,undefined,second.recoveryCode)).user.id,second.user.id);
});

test('any started game retains its old code, active game blocks renumbering and history stays on internal user ID',async t=>{
 const f=await gameFixture(t,false),s=f.store,m=new SpecialManagement(s),p=f.people[0],other=f.people[1],old=p.user.playerCode!,code=await vacant(m);
 await f.command(p.user.id,'startGame');await assert.rejects(m.assignCode(p.user.id,code,old),/USER_IN_ACTIVE_GAME/);
 await f.command(p.user.id,'endGame');const result=await m.assignCode(p.user.id,code,old);assert.equal(result.retained,true);
 assert.equal((await m.availability(old)).status,'retired');assert.equal((await m.availability(old,p.user.id)).status,'reserved');
 await assert.rejects(m.assignCode(other.user.id,old,other.user.playerCode!),/PLAYER_CODE_RETIRED/);await assert.rejects(m.releaseReservation(old),/PLAYER_CODE_RETIRED/);
 assert.ok((await f.pool.query('SELECT 1 FROM game_participants WHERE user_id=$1',[p.user.id])).rowCount);
 await m.assignCode(p.user.id,old,code);assert.equal((await s.authenticate(p.token))!.playerCode,old);assert.equal((await m.audit(p.user.id)).length,2);
});

test('reclaiming a historical grant leaves the current code alone and never exposes ordinary or erased numbers',async t=>{
  const f=await gameFixture(t,false), m=new SpecialManagement(f.store), [a,b]=f.people;
  const ordinary=a.user.playerCode!,code=await vacant(m),second=await vacant(m,800000);
  await m.assignCode(a.user.id,code,ordinary);
  await f.command(a.user.id,'startGame');
  await f.command(a.user.id,'endGame');
  await m.assignCode(a.user.id,second,code);
  const grant=(await m.reservations()).find(r=>r.code===code)!;
  assert.equal(grant.state,'retired');
  await assert.rejects(m.reclaimCode(a.user.id,code,grant.assignmentId!,'assigned'),/PLAYER_CODE_CHANGED/);
  await assert.rejects(m.reclaimCode(a.user.id,ordinary,grant.assignmentId!,'retired'),/PLAYER_CODE_CHANGED/);
  assert.deepEqual(await m.reclaimCode(a.user.id,code,grant.assignmentId!,'retired'),{oldCode:code,newCode:null});
  assert.equal((await f.store.authenticate(a.token))!.playerCode,second);
  assert.equal((await m.availability(code)).status,'reserved');
  await m.assignCode(b.user.id,code,b.user.playerCode!);
  const retired=(await m.reservations()).find(r=>r.code===b.user.playerCode)!;
  assert.equal(retired.state,'retired');
  assert.equal(retired.assignmentId,null);
  await assert.rejects(m.reclaimCode(b.user.id,retired.code,grant.assignmentId!,'retired'),/PLAYER_CODE_CHANGED/);
  await f.pool.query("UPDATE player_code_reservations SET user_id=NULL WHERE code=$1",[retired.code]);
  assert.equal((await m.availability(retired.code)).status,'retired');
  assert.equal((await m.reservations()).find(r=>r.code===retired.code)!.assignmentId,null);
});

test('reclaim requires admin, current owner, exact grant and idle template; retry cannot revoke a later grant',async t=>{
  const f=await service(t),s=f.store,m=new SpecialManagement(s);
  const a=await s.createGuest('原主人'),b=await s.createGuest('新主人'),code=await vacant(m);
  await m.assignCode(a.user.id,code,a.user.playerCode!);
  const grant=(await m.reservations()).find(r=>r.code===code)!;
  await m.saveRoom({managerId:a.user.id,name:'专属',code,settings:defaultSettings});
  const room=(await m.rooms())[0];
  for(const [url,payload] of [
    [`/api/admin/dedicated-rooms/${room.id}/reclaim`,{code,managerId:a.user.id}],
    [`/api/admin/player-codes/${code}/reclaim`,{userId:a.user.id,assignmentId:grant.assignmentId,state:'assigned'}],
  ] as const) {
    assert.equal((await f.app.inject({method:'POST',url,headers,payload})).statusCode,401);
    assert.equal((await f.app.inject({method:'POST',url,headers:adminHeaders(),payload:{}})).statusCode,400);
  }
  await m.saveRoom({...room,managerId:b.user.id},room.id);
  await assert.rejects(m.reclaimRoom(room.id,code,a.user.id),/DEDICATED_ROOM_CHANGED/);
  assert.equal((await m.rooms())[0].managerId,b.user.id);
  await assert.rejects(m.reclaimCode(b.user.id,code,grant.assignmentId!,'assigned'),/PLAYER_CODE_CHANGED/);
  const result=await m.reclaimCode(a.user.id,code,grant.assignmentId!,'assigned');
  await m.assignCode(a.user.id,code,result.newCode!);
  await assert.rejects(m.reclaimCode(a.user.id,code,grant.assignmentId!,'assigned'),/PLAYER_CODE_CHANGED/);
  assert.equal((await s.authenticate(a.token))!.playerCode,code);
  await m.reclaimRoom(room.id,code,b.user.id);
  await assert.rejects(m.saveRoom(room,room.id),/ROOM_NOT_FOUND/);
  assert.deepEqual(await m.pendingRoomCodes(),[code]);
});

test('reissue lookup prefers an exact player code to a newer matching nickname',async t=>{
  const f=await service(t),a=await f.store.createGuest('接收人');
  f.advance(1000);
  await f.store.createGuest('昵称'+a.user.playerCode);
  const res=await f.app.inject({url:'/api/admin/users?query='+a.user.playerCode+'&limit=1',headers:adminHeaders()});
  assert.equal(res.statusCode,200);
  assert.equal(res.json().users[0].id,a.user.id);
});

test('reclaim and opening a dedicated room cannot both succeed',async t=>{
  const f=await database(t),s=f.store,m=new SpecialManagement(s),a=await s.createGuest('房主');
  await m.saveRoom({code:'777788',name:'专属',managerId:a.user.id,settings:defaultSettings});
  const room=(await m.rooms())[0];
  const results=await Promise.allSettled([m.reclaimRoom(room.id,room.code,a.user.id),s.createRoom(a.user,undefined,{dedicatedRoomId:room.id})]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  if(results[0].status==='fulfilled'){
    assert.deepEqual(await m.pendingRoomCodes(),[room.code]);
    assert.equal(await s.currentRoom(a.user.id),null);
  }else{
    assert.match(results[0].reason.message,/DEDICATED_ROOM_ACTIVE/);
    assert.equal((await m.rooms())[0].activeRoomId,await s.currentRoom(a.user.id));
  }
});

test('reclaim rolls back the replacement and reservation together if the audit write fails',async t=>{
  const f=await database(t),s=f.store,m=new SpecialManagement(s),a=await s.createGuest('持有人');
  const code=await vacant(m);
  await m.assignCode(a.user.id,code,a.user.playerCode!);
  const grant=(await m.reservations())[0];
  await f.pool.query('ALTER TABLE player_code_audit ADD CONSTRAINT fail_test_reclaim CHECK (NOT is_reclaim)');
  // The transaction wrapper intentionally does not expose PostgreSQL errors.
  await assert.rejects(m.reclaimCode(a.user.id,code,grant.assignmentId!,'assigned'),/SERVICE_UNAVAILABLE/);
  assert.equal((await s.authenticate(a.token))!.playerCode,code);
  assert.deepEqual(await m.reservations(),[grant]);
  assert.equal((await m.allocationHistory()).history[0].reclaimedAt,null);
  await f.pool.query('ALTER TABLE player_code_audit DROP CONSTRAINT fail_test_reclaim');
  assert.ok((await m.reclaimCode(a.user.id,code,grant.assignmentId!,'assigned')).newCode);
});

test('admin endpoints require configured key, validate input and account switching requires private credentials',async t=>{
 const f=await service(t),admin=new AdminService(f.store),key=process.env.ADMIN_KEY!;
 delete process.env.ADMIN_KEY;assert.equal(admin.verifyKey(key),false);process.env.ADMIN_KEY=key;
 assert.equal(admin.verifyKey(key),true);assert.equal(admin.verifyKey(key.toUpperCase()),false);assert.equal(admin.verifyKey(),false);
 assert.equal((await f.app.inject({url:'/api/admin/dedicated-rooms'})).statusCode,401);
 const p=await f.store.createGuest('管理对象');const ah=adminHeaders();
 const create=await f.app.inject({method:'POST',url:'/api/admin/dedicated-rooms',headers:ah,payload:{code:'777777',name:'内测',managerId:p.user.id,settings:defaultSettings,password:'safe'}});assert.equal(create.statusCode,200,create.body);
 const list=await f.app.inject({url:'/api/admin/dedicated-rooms',headers:ah});assert.equal(list.json().rooms.length,1);assert.ok(!list.body.includes('hash'));assert.ok(!list.body.includes('safe'));
 assert.equal((await f.app.inject({method:'POST',url:'/api/admin/player-codes',headers:ah,payload:{code:'012345'}})).statusCode,400);
 const guest=await f.app.inject({method:'POST',url:'/api/sessions/guest',headers,payload:{nickname:'新朋友'}});assert.match(guest.json().recoveryCode,/^[A-Za-z0-9_-]{43}$/);assert.ok(!guest.body.includes('recovery_hash'));
 const publicOnly=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers,payload:{playerCode:p.user.playerCode}});assert.equal(publicOnly.statusCode,403);assert.equal(publicOnly.json().error,'ACCOUNT_RECOVERY_REQUIRED');
 const resumed=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers,payload:{playerCode:p.user.playerCode,recoveryCode:p.recoveryCode}});assert.equal(resumed.statusCode,200,resumed.body);assert.equal(resumed.json().user.id,p.user.id);
 const loginCookie=String(resumed.headers['set-cookie']);assert.ok(loginCookie.includes('HttpOnly'));
 const restored=await f.app.inject({url:'/api/me',headers:{cookie:loginCookie.split(';')[0]}});assert.equal(restored.json().user.id,p.user.id);assert.equal(restored.json().user.nickname,p.user.nickname);
 const stale=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers,payload:{playerCode:p.user.playerCode,expectedUserId:randomUUID()}});assert.equal(stale.statusCode,409);assert.equal(stale.json().error,'ACCOUNT_CODE_CHANGED');
 const cached=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers,payload:{playerCode:p.user.playerCode,recoveryCode:'obsolete-value'}});assert.equal(cached.statusCode,403);assert.equal(cached.json().error,'ACCOUNT_RECOVERY_INVALID');
 await f.pool.query('INSERT INTO user_memberships(user_id,is_banned) VALUES($1,true)',[p.user.id]);
 const banned=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers,payload:{playerCode:p.user.playerCode}});assert.equal(banned.statusCode,403);assert.equal(banned.json().error,'USER_BANNED');
});

test('HTTP room access validates passwords and administrator renumbering returns explicit collision errors',async t=>{
 const f=await service(t),a=await f.store.createGuest('密码房主'),b=await f.store.createGuest('受邀玩家');
 const call=(token:string,url:string,payload:Record<string,unknown>)=>f.app.inject({method:'POST',url,headers:{...headers,...cookie(token)},payload});
 const created=await call(a.token,'/api/rooms',{password:'doorcode'});assert.equal(created.statusCode,200,created.body);const r=created.json().room;
 assert.equal((await call(b.token,'/api/rooms/join',{key:r.code})).json().error,'ROOM_PASSWORD_REQUIRED');
 assert.equal((await call(b.token,'/api/rooms/join',{key:r.code,password:'wrong'})).json().error,'ROOM_PASSWORD_INVALID');
 assert.equal((await call(b.token,'/api/rooms/join',{key:r.inviteKey})).statusCode,200);
 const status=(await f.app.inject({url:`/api/rooms/${r.id}`,headers:cookie(a.token)})).json().room;
 for(const password of ['abc','abcdefghi']) {
  assert.equal((await call(a.token,'/api/rooms',{password})).statusCode,400);
  assert.equal((await call(a.token,`/api/rooms/${r.id}/password`,{password,expectedVersion:status.version})).statusCode,400);
  assert.equal((await f.app.inject({method:'POST',url:'/api/admin/dedicated-rooms',headers:adminHeaders(),payload:{code:'767676',name:'密码长度验证',managerId:a.user.id,settings:defaultSettings,password}})).statusCode,400);
 }
 assert.equal((await call(b.token,`/api/rooms/${r.id}/password`,{password:null,expectedVersion:status.version})).statusCode,403);
 const changed=await call(a.token,`/api/rooms/${r.id}/password`,{password:'aB!1',expectedVersion:status.version});assert.equal(changed.statusCode,200);
 const cleared=await call(a.token,`/api/rooms/${r.id}/password`,{password:null,expectedVersion:changed.json().room.version});assert.equal(cleared.statusCode,200);
 // Simulate an existing room configured before the shorter creation limit: its password must still work.
 await f.store.updateRoomPassword(a.user.id,r.id,'existing-long-password',cleared.json().room.version);
 const legacyGuest=await f.store.createGuest('旧密码入房');
 assert.equal((await call(legacyGuest.token,'/api/rooms/join',{key:r.code,password:'existing-long-password'})).statusCode,200);
 const conflict=await f.app.inject({method:'POST',url:`/api/admin/users/${b.user.id}/player-code`,headers:adminHeaders(),payload:{playerCode:a.user.playerCode,expectedCode:b.user.playerCode}});assert.equal(conflict.statusCode,409);assert.equal(conflict.json().error,'PLAYER_CODE_TAKEN');
});

test('renumbering and starting a game serialize without losing history or entering a deadlock',async t=>{
 const f=await gameFixture(t,false),m=new SpecialManagement(f.store),p=f.people[0],old=p.user.playerCode!,code=await vacant(m);
 const results=await Promise.allSettled([m.assignCode(p.user.id,code,old),f.command(p.user.id,'startGame')]);
 assert.equal(results[1].status,'fulfilled');
 if(results[0].status==='rejected')assert.match(results[0].reason.message,/USER_IN_ACTIVE_GAME/);
 assert.equal((await f.state()).phase,'playing');
 assert.ok((await f.pool.query('SELECT 1 FROM game_participants WHERE user_id=$1',[p.user.id])).rowCount);
});

test('assigned codes remain visible with holder, reservation note and durable allocation history',async t=>{
 const f=await service(t),m=new SpecialManagement(f.store),a=await f.store.createGuest('内测朋友');
 const code=await vacant(m,888888),old=a.user.playerCode!;
 await m.reserveCode(code,'给内测朋友');await m.assignCode(a.user.id,code,old);
 await f.restart();
 const list=await f.app.inject({url:'/api/admin/player-codes',headers:adminHeaders()});assert.equal(list.statusCode,200);
 const assigned=list.json().codes.find((c:{code:string})=>c.code===code);
 assert.equal(assigned.state,'assigned');assert.equal(assigned.userId,a.user.id);assert.equal(assigned.nickname,'内测朋友');assert.equal(assigned.note,'给内测朋友');assert.equal(assigned.oldCode,old);assert.ok(assigned.assignedAt);
 const history=await f.app.inject({url:'/api/admin/player-codes/history',headers:adminHeaders()});assert.equal(history.statusCode,200);
 assert.equal(history.json().history[0].newCode,code);assert.equal(history.json().history[0].oldCode,old);assert.equal(history.json().history[0].note,'给内测朋友');
 assert.equal((await m.availability(old)).status,'available');
 // Existing pre-fix rows did not retain reservation notes; they must still appear without recreating a reservation.
 await f.pool.query("UPDATE player_code_audit SET reservation_note='' WHERE user_id=$1",[a.user.id]);
 assert.equal((await f.pool.query('SELECT 1 FROM player_code_reservations WHERE code=$1',[code])).rowCount,0);
 assert.equal((await m.reservations()).find(c=>c.code===code)!.state,'assigned');
 assert.equal((await f.app.inject({url:'/api/admin/player-codes/history'})).statusCode,401);
 for(const query of ['limit=0','limit=51','cursor=invalid'])assert.equal((await f.app.inject({url:'/api/admin/player-codes/history?'+query,headers:adminHeaders()})).statusCode,400);
});

test('code reassignment shows the current holder once and pages all audit records with a stable cursor',async t=>{
 const f=await service(t),m=new SpecialManagement(f.store),a=await f.store.createGuest('原持有人'),b=await f.store.createGuest('现持有人');
 const code=await vacant(m,888888),replacement=await vacant(m,900000),old=a.user.playerCode!;
 await m.reserveCode(code,'首位朋友');await m.assignCode(a.user.id,code,old);
 await m.assignCode(a.user.id,replacement,code);assert.equal((await m.availability(code)).status,'available');
 await m.reserveCode(code,'下一位朋友');await m.assignCode(b.user.id,code,b.user.playerCode!);
 const listed=(await m.reservations()).filter(c=>c.code===code);assert.equal(listed.length,1);assert.equal(listed[0].userId,b.user.id);assert.equal(listed[0].note,'下一位朋友');
 await f.pool.query("UPDATE player_code_audit SET created_at='2026-10-24T00:00:00.123456Z'");
 const expected=(await f.pool.query('SELECT id FROM player_code_audit ORDER BY created_at DESC,id DESC')).rows.map(r=>r.id);
 const ids:string[]=[];let cursor:string|null=null;
 do {
  const response:LightMyRequestResponse=await f.app.inject({url:'/api/admin/player-codes/history?limit=1'+(cursor?'&cursor='+encodeURIComponent(cursor):''),headers:adminHeaders()});assert.equal(response.statusCode,200,response.body);
  const page:PlayerCodeHistoryPage=response.json();ids.push(...page.history.map(h=>h.id));cursor=page.nextCursor;
 }while(cursor);
 assert.deepEqual(ids,expected);assert.equal(ids.length,3);
 const oldest:string[]=[];
 do {
   const response:LightMyRequestResponse=await f.app.inject({url:'/api/admin/player-codes/history?dir=asc&limit=1'+(cursor?'&cursor='+encodeURIComponent(cursor):''),headers:adminHeaders()});
   assert.equal(response.statusCode,200,response.body);
   const page:PlayerCodeHistoryPage=response.json();oldest.push(...page.history.map(row=>row.id));cursor=page.nextCursor;
 }while(cursor);
 assert.deepEqual(oldest,ids.slice().reverse());
 const history=(await m.allocationHistory()).history;assert.equal(history.filter(h=>h.newCode===code).length,2);assert.equal(history.find(h=>h.oldCode===code)!.retained,false);
});
