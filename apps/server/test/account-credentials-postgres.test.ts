import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';
import type {RoomView,ServerMessage} from '@avalon/contracts';
import {headers,origin,localSocket,service} from './helpers.js';

const cookie=(token:string)=>({cookie:`avalon_session=${token}`});
async function until(check:()=>boolean){
  const deadline=Date.now()+3000;
  while(!check()&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
  assert.ok(check(),'expected account-scoped socket update was not observed');
}
async function connect(app:FastifyInstance,roomId:string,token:string,userId:string){
  const messages:ServerMessage[]=[];
  const socket=await app.injectWS(`/api/rooms/${roomId}/socket?expectedUserId=${userId}`,{
    socket:localSocket(),headers:{...cookie(token),origin},
  },{onInit:ws=>ws.on('message',raw=>messages.push(JSON.parse(raw.toString())))});
  const snapshots=()=>messages.filter((m):m is Extract<ServerMessage,{type:'snapshot'}>=>m.type==='snapshot').map(m=>m.room);
  await until(()=>snapshots().length>0);
  return {socket,messages,snapshots};
}

test('PostgreSQL current-owner cookie cannot mask an explicitly wrong private recovery key',async t=>{
  const f=await service(t),owner=await f.store.createGuest('密钥持有人');
  const before=Number((await f.pool.query('SELECT count(*) AS n FROM sessions')).rows[0].n);
  const denied=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers:{...headers,...cookie(owner.token)},
    payload:{playerCode:owner.user.playerCode,expectedUserId:owner.user.id,recoveryCode:'explicitly-incorrect-test-key'}});
  assert.equal(denied.statusCode,403);assert.equal(denied.json().error,'ACCOUNT_RECOVERY_INVALID');
  assert.equal(Number((await f.pool.query('SELECT count(*) AS n FROM sessions')).rows[0].n),before);
  assert.equal((await f.store.authenticate(owner.token)).id,owner.user.id);
  const resumed=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers:{...headers,...cookie(owner.token)},
    payload:{playerCode:owner.user.playerCode,expectedUserId:owner.user.id}});
  assert.equal(resumed.statusCode,200);assert.equal(resumed.json().user.id,owner.user.id);
});

test('PostgreSQL stale account header cannot mutate a new identity or receive its private room view',async t=>{
  const f=await service(t),a=await f.store.createGuest('玩家甲'),b=await f.store.createGuest('玩家乙');
  const room=await f.store.createRoom(a.user);await f.store.join(b.user,room.inviteKey!);
  const stale={...headers,...cookie(b.token),'x-avalon-user':a.user.id};
  const changed=await f.app.inject({method:'PATCH',url:'/api/me',headers:stale,payload:{nickname:'不应写入',avatar:'moon'}});
  assert.equal(changed.statusCode,409);assert.equal(changed.json().error,'SESSION_IDENTITY_CHANGED');
  assert.equal((await f.pool.query('SELECT nickname FROM users WHERE id=$1',[b.user.id])).rows[0].nickname,'玩家乙');
  const refused=await f.app.inject({url:`/api/rooms/${room.id}`,headers:stale});
  assert.equal(refused.statusCode,409);assert.equal(refused.json().error,'SESSION_IDENTITY_CHANGED');assert.equal(refused.json().room,undefined);
  const own=await f.app.inject({url:`/api/rooms/${room.id}`,headers:{...cookie(b.token),'x-avalon-user':b.user.id}});
  assert.equal(own.statusCode,200);assert.equal((own.json().room as RoomView).viewerId,b.user.id);
  const socket=await f.app.inject({url:`/api/rooms/${room.id}/socket?expectedUserId=${a.user.id}`,headers:{...cookie(b.token),origin}});
  assert.equal(socket.statusCode,409);assert.equal(socket.json().error,'ACCOUNT_IDENTITY_CHANGED');
});

test('PostgreSQL stale logout cannot revoke the newly selected cookie account',async t=>{
  const f=await service(t),a=await f.store.createGuest('旧页面账号'),b=await f.store.createGuest('当前账号');
  const denied=await f.app.inject({method:'DELETE',url:'/api/sessions',headers:{...headers,...cookie(b.token),'x-avalon-user':a.user.id}});
  assert.equal(denied.statusCode,409);assert.equal(denied.json().error,'SESSION_IDENTITY_CHANGED');
  assert.equal(denied.headers['set-cookie'],undefined);
  assert.equal((await f.store.authenticate(a.token)).id,a.user.id);
  assert.equal((await f.store.authenticate(b.token)).id,b.user.id);
  const own=await f.app.inject({method:'DELETE',url:'/api/sessions',headers:{...headers,...cookie(b.token),'x-avalon-user':b.user.id}});
  assert.equal(own.statusCode,200);await assert.rejects(f.store.authenticate(b.token),/UNAUTHENTICATED/);
  assert.equal((await f.store.authenticate(a.token)).id,a.user.id);
  const anonymous=await f.app.inject({method:'DELETE',url:'/api/sessions',headers});assert.equal(anonymous.statusCode,200);
});

test('PostgreSQL recovery rotation closes revoked sockets while healthy players continue receiving updates',async t=>{
  const f=await service(t),owner=await f.store.createGuest('原玩家'),friend=await f.store.createGuest('朋友');
  const old=await f.store.switchAccount(owner.user.playerCode!,owner.user.id,owner.token);
  const room=await f.store.createRoom(owner.user);await f.store.join(friend.user,room.inviteKey!);
  const previous=await connect(f.app,room.id,old.token,owner.user.id),healthy=await connect(f.app,room.id,friend.token,friend.user.id);
  t.after(()=>{previous.socket.terminate();healthy.socket.terminate();});
  const rotated=await f.app.inject({method:'POST',url:'/api/me/recovery',headers:{...headers,...cookie(owner.token),'x-avalon-user':owner.user.id},
    payload:{expectedUserId:owner.user.id}});
  assert.equal(rotated.statusCode,200);assert.ok(typeof rotated.json().recoveryCode==='string','a new private key was issued');
  await until(()=>previous.messages.some(m=>m.type==='error'&&m.error==='UNAUTHENTICATED'));
  await until(()=>previous.socket.readyState===3);
  const oldCount=previous.snapshots().length;
  const update=await f.app.inject({method:'PATCH',url:'/api/me',headers:{...headers,...cookie(friend.token),'x-avalon-user':friend.user.id},
    payload:{nickname:'朋友更新',avatar:'leaf'}});
  assert.equal(update.statusCode,200);
  await until(()=>healthy.snapshots().some(r=>r.members.some(m=>m.id===friend.user.id&&m.nickname==='朋友更新')));
  assert.equal(healthy.socket.readyState,1);assert.equal(healthy.snapshots().at(-1)?.viewerId,friend.user.id);
  assert.equal(previous.snapshots().length,oldCount);
  await assert.rejects(f.store.authenticate(old.token),/UNAUTHENTICATED/);
  assert.equal((await f.store.authenticate(owner.token)).id,owner.user.id);
});
