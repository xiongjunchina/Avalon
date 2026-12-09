import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Socket} from 'node:net';
import type {FastifyInstance} from 'fastify';
import type {RoomView,ServerMessage} from '@avalon/contracts';
import {digest} from '../src/store.js';
import {verifySecret} from '../src/access-secrets.js';
import {credentialFixture,credentialHeaders as headers} from './account-credential-fixture.js';
const cookie=(token:string)=>({cookie:`avalon_session=${token}`});
async function until(check:()=>boolean){
  for(let i=0;i<100;i++){
    if(check())return;
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.ok(check(),'expected socket event was not observed');
}
async function connect(app:FastifyInstance,roomId:string,token:string){
  const messages:ServerMessage[]=[];
  const socket=await app.injectWS(`/api/rooms/${roomId}/socket`,{
    socket:Object.defineProperty(new Socket(),'remoteAddress',{value:'127.0.0.1'}),headers:{...cookie(token),origin:headers.origin},
  },{onInit:ws=>ws.on('message',raw=>messages.push(JSON.parse(raw.toString())))});
  await until(()=>messages.some(m=>m.type==='snapshot'));
  return {socket,messages,snapshots:()=>messages.filter(m=>m.type==='snapshot').map(m=>(m as {room:RoomView}).room)};
}

test('new guests get a private hashed key once; registration retries and lost responses preserve credentials',async t=>{
  const f=await credentialFixture(t),registrationId=randomUUID();
  const first=await f.store.createGuest('新道友',{registrationId});
  assert.match(first.recoveryCode??'',/^[A-Za-z0-9_-]{43}$/);
  const hash=f.users.get(first.user.id)!.recovery_hash;
  assert.notEqual(hash,first.recoveryCode);assert.equal(await verifySecret(first.recoveryCode!,hash),true);
  assert.ok(!JSON.stringify(first.user).includes('recovery'));
  const retry=await f.store.createGuest('新道友',{registrationId});
  assert.equal(retry.user.id,first.user.id);assert.equal(retry.recoveryCode,undefined);
  assert.equal(f.users.get(first.user.id)!.recovery_hash,hash);
  const response=await f.app.inject({method:'POST',url:'/api/sessions/guest',headers,payload:{nickname:'另外一位',registrationId:randomUUID()}});
  assert.equal(response.statusCode,200);assert.match(response.json().recoveryCode,/^[A-Za-z0-9_-]{43}$/);
  assert.equal(response.json().user.recoveryCode,undefined);
  const lost=await f.app.inject({method:'POST',url:'/api/sessions/guest',headers:{...headers,...cookie(retry.token)},payload:{nickname:'重试'}});
  assert.equal(lost.statusCode,200);assert.equal(lost.json().user.id,first.user.id);assert.equal(lost.json().recoveryCode,undefined);
});

test('replacing the recovery key invalidates the old registration nonce as well as old sessions',async t=>{
  const f=await credentialFixture(t),registrationId=randomUUID();
  const owner=await f.store.createGuest('原玩家',{registrationId});
  await f.store.replaceRecoveryCode(owner.user.id,owner.token);
  const replayed=await f.store.createGuest('另一位玩家',{registrationId});
  assert.notEqual(replayed.user.id,owner.user.id,'an old registration request must not recover an account after revocation');
  assert.equal((await f.store.authenticate(owner.token)).id,owner.user.id);
});

test('public player code and expected ID do not authenticate; private key or same-user session does',async t=>{
  const f=await credentialFixture(t),owner=await f.store.createGuest('房主'),other=await f.store.createGuest('朋友');
  const call=(body:object,token?:string)=>f.app.inject({method:'POST',url:'/api/sessions/switch',headers:{...headers,...(token?cookie(token):{})},payload:{playerCode:owner.user.playerCode,...body}});
  const count=f.sessions.size;
  for(const body of [{},{expectedUserId:owner.user.id}]){
    const denied=await call(body);assert.equal(denied.statusCode,403);assert.equal(denied.json().error,'ACCOUNT_RECOVERY_REQUIRED');
  }
  const wrong=await call({recoveryCode:other.recoveryCode});assert.equal(wrong.statusCode,403);assert.equal(wrong.json().error,'ACCOUNT_RECOVERY_INVALID');
  const unrelated=await call({},other.token);assert.equal(unrelated.statusCode,403);assert.equal(unrelated.json().error,'ACCOUNT_RECOVERY_REQUIRED');
  assert.equal(f.sessions.size,count);
  const expected=await call({recoveryCode:owner.recoveryCode,expectedUserId:other.user.id});assert.equal(expected.statusCode,409);assert.equal(expected.json().error,'ACCOUNT_CODE_CHANGED');
  const recovered=await call({recoveryCode:owner.recoveryCode,expectedUserId:owner.user.id});assert.equal(recovered.statusCode,200);assert.equal(recovered.json().user.id,owner.user.id);
  const ownSession=await call({},owner.token);assert.equal(ownSession.statusCode,200);assert.equal(ownSession.json().user.id,owner.user.id);
  const bearer=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers:{...headers,authorization:`Bearer ${owner.token}`},payload:{playerCode:owner.user.playerCode}});
  assert.equal(bearer.statusCode,200);assert.equal((await f.store.authenticate(bearer.json().token)).id,owner.user.id);
  f.sessions.get(digest(owner.token))!.expires_at=new Date(0);
  const expired=await call({},owner.token);assert.equal(expired.statusCode,403);assert.equal(expired.json().error,'ACCOUNT_RECOVERY_REQUIRED');
  assert.equal((await call({recoveryCode:owner.recoveryCode},owner.token)).statusCode,200);
});

test('an explicitly supplied wrong recovery key is rejected even when the current cookie belongs to that user',async t=>{
  const f=await credentialFixture(t),owner=await f.store.createGuest('原玩家');
  const response=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers:{...headers,...cookie(owner.token)},payload:{playerCode:owner.user.playerCode,recoveryCode:'wrong-private-key-that-must-not-be-saved'}});
  assert.equal(response.statusCode,403);assert.equal(response.json().error,'ACCOUNT_RECOVERY_INVALID');
  assert.equal((await f.store.authenticate(owner.token)).id,owner.user.id);
});

test('handoff participates in the account lock before inspecting its source session',async t=>{
  const f=await credentialFixture(t),owner=await f.store.createGuest('原玩家');
  const originalConnect=f.store.pool.connect.bind(f.store.pool);
  const queries:string[]=[];
  f.store.pool.connect=(async()=>{
    const client=await originalConnect();const query=client.query.bind(client);
    return {...client,query:async(sql:string,values:unknown[])=>{queries.push(sql);return query(sql,values);}};
  }) as typeof f.store.pool.connect;
  const handed=await f.store.createWebHandoffSession(owner.token,owner.user.id);
  assert.equal((await f.store.authenticate(handed.token)).id,owner.user.id);
  const userLock=queries.findIndex(sql=>sql.startsWith('SELECT id FROM users')&&sql.includes('FOR SHARE'));
  const sourceLock=queries.findIndex(sql=>sql.startsWith('SELECT user_id FROM sessions')&&sql.includes('FOR SHARE'));
  assert.ok(userLock>=0&&userLock<sourceLock,'all session-minting paths must serialize with recovery replacement before reading a source token');
});

test('forceNew keeps invited new players separate even when an existing cookie is present',async t=>{
  const f=await credentialFixture(t),owner=await f.store.createGuest('原玩家');
  const response=await f.app.inject({method:'POST',url:'/api/sessions/guest',headers:{...headers,...cookie(owner.token)},payload:{nickname:'受邀新玩家',forceNew:true,registrationId:randomUUID(),roomKey:'ordinary-invite'}});
  assert.equal(response.statusCode,200);assert.notEqual(response.json().user.id,owner.user.id);assert.equal(response.json().user.nickname,'受邀新玩家');
  assert.match(response.json().recoveryCode,/^[A-Za-z0-9_-]{43}$/);
});

test('explicit recovery replacement requires current identity and revokes old keys and other sessions',async t=>{
  const f=await credentialFixture(t),owner=await f.store.createGuest('原玩家'),other=await f.store.createGuest('另一玩家');
  const second=await f.store.switchAccount(owner.user.playerCode!,owner.user.id,owner.token);
  const call=(expectedUserId:string,token?:string)=>f.app.inject({method:'POST',url:'/api/me/recovery',headers:{...headers,...(token?cookie(token):{})},payload:{expectedUserId}});
  assert.equal((await call(owner.user.id)).statusCode,401);
  const mismatch=await call(owner.user.id,other.token);assert.equal(mismatch.statusCode,409);assert.equal(mismatch.json().error,'SESSION_IDENTITY_CHANGED');
  const hash=f.users.get(owner.user.id)!.recovery_hash;
  const response=await call(owner.user.id,owner.token);assert.equal(response.statusCode,200);assert.equal(response.json().userId,owner.user.id);
  const key=response.json().recoveryCode;assert.match(key,/^[A-Za-z0-9_-]{43}$/);assert.notEqual(key,owner.recoveryCode);
  assert.notEqual(f.users.get(owner.user.id)!.recovery_hash,hash);assert.equal(await verifySecret(key,f.users.get(owner.user.id)!.recovery_hash),true);
  assert.equal((await f.store.authenticate(owner.token)).id,owner.user.id);
  await assert.rejects(f.store.authenticate(second.token),/UNAUTHENTICATED/);
  assert.equal((await f.store.authenticate(other.token)).id,other.user.id);
  await assert.rejects(f.store.switchAccount(owner.user.playerCode!,owner.user.id,undefined,owner.recoveryCode),/ACCOUNT_RECOVERY_INVALID/);
  assert.equal((await f.store.switchAccount(owner.user.playerCode!,owner.user.id,undefined,key)).user.id,owner.user.id);
  const me=await f.app.inject({url:'/api/me',headers:cookie(owner.token)});assert.ok(!me.body.includes(key));assert.ok(!me.body.includes('recovery_hash'));
  // Existing accounts without a usable key can generate one using their still-valid session.
  f.users.get(other.user.id)!.recovery_hash=null;
  assert.equal((await call(other.user.id,other.token)).statusCode,200);
});

test('expected-user header rejects stale pages before profile mutation and private views identify their owner',async t=>{
  const f=await credentialFixture(t),a=await f.store.createGuest('玩家甲'),b=await f.store.createGuest('玩家乙');
  const roomId=f.seedRoom([a.user.id,b.user.id]);
  const changed=await f.app.inject({method:'PATCH',url:'/api/me',headers:{...headers,...cookie(b.token),'x-avalon-user':a.user.id},payload:{nickname:'不应保存',avatar:'leaf'}});
  assert.equal(changed.statusCode,409);assert.equal(changed.json().error,'SESSION_IDENTITY_CHANGED');assert.equal(f.users.get(b.user.id)!.nickname,'玩家乙');
  const expected=await f.app.inject({url:`/api/rooms/${roomId}`,headers:{...cookie(a.token),'x-avalon-user':a.user.id}});
  assert.equal(expected.statusCode,200);assert.equal(expected.json().room.viewerId,a.user.id);
  const snapshot=await f.store.snapshot(roomId,b.user.id);assert.equal(snapshot?.viewerId,b.user.id);
  assert.equal((await f.store.snapshot(roomId))?.viewerId,undefined);
  assert.ok(!JSON.stringify(snapshot).includes(a.recoveryCode!));assert.ok(!JSON.stringify(snapshot).includes('recovery_hash'));
  const socket=await f.app.inject({url:`/api/rooms/${roomId}/socket?expectedUserId=${a.user.id}`,headers:{...cookie(b.token),origin:headers.origin}});
  assert.equal(socket.statusCode,409);assert.equal(socket.json().error,'ACCOUNT_IDENTITY_CHANGED');
});

test('recovery replacement immediately closes a revoked socket without interrupting other players',async t=>{
  const f=await credentialFixture(t),owner=await f.store.createGuest('原玩家'),other=await f.store.createGuest('朋友');
  const old=await f.store.switchAccount(owner.user.playerCode!,owner.user.id,owner.token),roomId=f.seedRoom([owner.user.id,other.user.id]);
  const previous=await connect(f.app,roomId,old.token),healthy=await connect(f.app,roomId,other.token);
  const response=await f.app.inject({method:'POST',url:'/api/me/recovery',headers:{...headers,...cookie(owner.token)},payload:{expectedUserId:owner.user.id}});
  assert.equal(response.statusCode,200);
  await until(()=>previous.messages.some(m=>m.type==='error'&&m.error==='UNAUTHENTICATED'));
  await until(()=>previous.socket.readyState===3);
  const count=previous.snapshots().length,before=healthy.snapshots().length;
  const changed=await f.app.inject({method:'PATCH',url:'/api/me',headers:{...headers,...cookie(other.token)},payload:{nickname:'朋友更新',avatar:'leaf'}});
  assert.equal(changed.statusCode,200);await until(()=>healthy.snapshots().length>before);
  assert.equal(previous.snapshots().length,count);assert.equal(healthy.snapshots().at(-1)?.viewerId,other.user.id);
});

test('private broadcasts reject a revoked socket and continue delivering to the other player',async t=>{
  const f=await credentialFixture(t),owner=await f.store.createGuest('原玩家'),other=await f.store.createGuest('朋友');
  const old=await f.store.switchAccount(owner.user.playerCode!,owner.user.id,owner.token),roomId=f.seedRoom([owner.user.id,other.user.id]);
  const previous=await connect(f.app,roomId,old.token),healthy=await connect(f.app,roomId,other.token);
  // Store-level revocation simulates an in-flight socket missing the immediate route close.
  await f.store.replaceRecoveryCode(owner.user.id,owner.token);
  const count=previous.snapshots().length,before=healthy.snapshots().length;
  const changed=await f.app.inject({method:'PATCH',url:'/api/me',headers:{...headers,...cookie(other.token)},payload:{nickname:'朋友更新',avatar:'leaf'}});
  assert.equal(changed.statusCode,200);await until(()=>healthy.snapshots().length>before);
  assert.equal(previous.snapshots().length,count);
  await until(()=>previous.messages.some(m=>m.type==='error'&&m.error==='UNAUTHENTICATED'));
});
