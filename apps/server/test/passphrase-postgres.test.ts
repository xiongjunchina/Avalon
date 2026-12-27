import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { database, service, headers, origin, localSocket } from './helpers.js';
import { verifySecret } from '../src/access-secrets.js';
import { MiniGameApi } from '../../minigame/src/net/api.js';
import { WechatPlatform, type WxRequestOptions, type WxRuntime } from '../../minigame/src/platform/wechat.js';

const cookie = (token:string) => ({ cookie:`avalon_session=${token}` });
const cookieFrom = (value:unknown) => String(value).split(';')[0];
const tokenFrom = (value:unknown) => decodeURIComponent(cookieFrom(value).slice('avalon_session='.length));
async function until(check:()=>boolean) {
  const deadline=Date.now()+3000;
  while(!check()&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
  assert.ok(check(),'expected revoked socket to close');
}

test('WeChat passphrase recovery works from a clean launch and after an expired token',async t=>{
  const {app,store,pool}=await service(t);
  const owner=await store.createGuest('恢复测试');
  const playerCode=owner.user.playerCode!,passphrase='Peach2468';
  await store.setPassphrase(owner.user.id,owner.token,passphrase);
  const storage=new Map<string,unknown>();
  const statuses:number[]=[];
  // Use the shipped client headers. Adding the web Origin or CSRF marker here
  // would hide failures before the switch handler even sees the passphrase.
  const api=new MiniGameApi(new WechatPlatform({
    getStorageSync:(key:string)=>storage.get(key),
    setStorageSync:(key:string,value:unknown)=>storage.set(key,value),
    removeStorageSync:(key:string)=>storage.delete(key),
    async request(o:WxRequestOptions){
      const reply=await app.inject({method:o.method as 'POST',url:new URL(o.url).pathname,
        headers:o.header,payload:JSON.stringify(o.data)});
      statuses.push(reply.statusCode);
      o.success({statusCode:reply.statusCode,data:reply.json()});
    }
  } as unknown as WxRuntime),'https://fixture.invalid');
  await assert.rejects(api.loginWithPassphrase(playerCode,'Incorrect8'),/PASSPHRASE_INVALID/);
  assert.equal(api.session.get(),undefined);
  assert.equal((await api.loginWithPassphrase(playerCode,passphrase)).id,owner.user.id);
  assert.equal((await api.refresh()).id,owner.user.id);
  assert.deepEqual(statuses,[403,200,200]);
  await store.setTemporaryPassphrase(owner.user.id,playerCode,'Lotus8642');
  const restored=await api.loginWithPassphrase(playerCode,'Lotus8642');
  assert.equal(restored.id,owner.user.id);
  assert.equal(restored.mustChangePassphrase,true);
  assert.deepEqual(statuses.slice(3),[401,200]);
  assert.deepEqual((await pool.query('SELECT id FROM users')).rows,[{id:owner.user.id}]);
});

test('WeChat recovery requires proof independently of cookies and keeps web origin checks',async t=>{
  const {app,store}=await service(t);
  const owner=await store.createGuest('入口测试');
  const playerCode=owner.user.playerCode!,passphrase='River8642';
  await store.setPassphrase(owner.user.id,owner.token,passphrase);
  const native={'x-avalon-client':'minigame'};
  const call=(h:Record<string,string>,payload:object={playerCode,passphrase})=>
    app.inject({method:'POST',url:'/api/sessions/switch',headers:h,payload});
  assert.equal((await call({})).json().error,'ORIGIN_REJECTED');
  assert.equal((await call({origin})).json().error,'CSRF_REJECTED');
  assert.equal((await call({...native,origin:'https://other.invalid'})).json().error,'ORIGIN_REJECTED');
  assert.equal((await call({...native,...cookie(owner.token)},{playerCode})).json().error,'ACCOUNT_RECOVERY_REQUIRED');
  const response=await call(native);
  assert.equal(response.statusCode,200);
  assert.equal(response.headers['set-cookie'],undefined);
  assert.equal((await store.authenticate(response.json().token)).id,owner.user.id);
  const web=await call(headers);
  assert.equal(web.statusCode,200);
  assert.ok(web.headers['set-cookie']);
  assert.equal(web.json().token,undefined);
});

test('PostgreSQL chosen passphrase preserves current session, profiles and other users while retiring old recovery paths',async t=>{
  const f=await service(t), owner=await f.store.createGuest('原玩家',{registrationId:randomUUID()}),other=await f.store.createGuest('旁观者');
  const old=await f.store.switchAccount(owner.user.playerCode!,owner.user.id,owner.token);
  t.diagnostic(JSON.stringify({runId:process.env.AVALON_TEST_RUN_ID??f.schema,userIds:[owner.user.id,other.user.id],roomIds:[],gameIds:[]}));
  const call=(userId:string,token:string,passphrase='Lotus8426')=>f.app.inject({method:'POST',url:'/api/me/passphrase',headers:{...headers,...cookie(token),'x-avalon-user':userId},payload:{expectedUserId:userId,passphrase}});
  assert.equal((await f.app.inject({method:'POST',url:'/api/me/passphrase',headers,payload:{expectedUserId:owner.user.id,passphrase:'Lotus8426'}})).statusCode,401);
  assert.equal((await call(owner.user.id,other.token)).statusCode,409);
  const set=await call(owner.user.id,owner.token);assert.equal(set.statusCode,200,set.body);
  assert.equal(set.json().user.hasPassphrase,true);assert.equal(set.json().user.mustChangePassphrase,false);
  const row=(await f.pool.query('SELECT * FROM users WHERE id=$1',[owner.user.id])).rows[0];
  assert.equal(await verifySecret('Lotus8426',row.recovery_hash),true);assert.equal(row.guest_registration_id,null);
  assert.equal((await f.store.authenticate(owner.token)).id,owner.user.id);
  await assert.rejects(f.store.authenticate(old.token),/UNAUTHENTICATED/);
  assert.equal((await f.store.authenticate(other.token)).id,other.user.id);
  await assert.rejects(f.store.switchAccount(owner.user.playerCode!,owner.user.id,undefined,owner.recoveryCode),/ACCOUNT_RECOVERY_INVALID/);
  await assert.rejects(f.store.switchAccount(owner.user.playerCode!,owner.user.id,undefined,'Lotus8426'),/ACCOUNT_RECOVERY_INVALID/);
  assert.equal((await f.store.switchAccount(owner.user.playerCode!,owner.user.id,undefined,undefined,'Lotus8426')).user.id,owner.user.id);
  const profile=await f.app.inject({method:'PATCH',url:'/api/me',headers:{...headers,...cookie(owner.token)},payload:{nickname:'修改后',avatar:'moon'}});
  assert.equal(profile.statusCode,200,profile.body);assert.equal(profile.json().user.hasPassphrase,true);assert.equal(profile.json().user.mustChangePassphrase,false);
  const audit=(await f.pool.query('SELECT * FROM account_security_audit WHERE user_id=$1',[owner.user.id])).rows;
  assert.equal(audit.length,1);assert.equal(audit[0].action,'self_passphrase');
  assert.ok(!JSON.stringify(audit).includes('Lotus8426'));assert.ok(!JSON.stringify(audit).includes(row.recovery_hash));
});

test('PostgreSQL administrator temporary passphrase revokes tickets and sockets, preserves history and enforces replacement on every private surface',async t=>{
  const previousKey=process.env.ADMIN_KEY;process.env.ADMIN_KEY='independent-pg-passphrase-admin';
  t.after(()=>{if(previousKey===undefined)delete process.env.ADMIN_KEY;else process.env.ADMIN_KEY=previousKey;});
  const f=await service(t),owner=await f.store.createGuest('原玩家',{registrationId:randomUUID()}),other=await f.store.createGuest('旁观者');
  const room=await f.store.createRoom(owner.user);await f.store.join(other.user,room.inviteKey!);
  const gameId=randomUUID();
  await f.pool.query(`INSERT INTO games(id,room_id,ruleset_version,state,created_at,ended_at) VALUES($1,$2,'passphrase-fixture',$3,now(),now())`,[gameId,room.id,{phase:'finished',players:[{id:owner.user.id,nickname:'旧昵称',seat:1},{id:other.user.id,nickname:other.user.nickname,seat:2}]}]);
  await f.pool.query('INSERT INTO game_participants(game_id,user_id) SELECT $1,unnest($2::uuid[])',[gameId,[owner.user.id,other.user.id]]);
  t.diagnostic(JSON.stringify({runId:process.env.AVALON_TEST_RUN_ID??f.schema,userIds:[owner.user.id,other.user.id],roomIds:[room.id],gameIds:[gameId]}));
  const protectedState=async()=>(await f.pool.query(`SELECT (SELECT jsonb_agg(to_jsonb(g)) FROM games g) AS games,
    (SELECT jsonb_agg(to_jsonb(gp) ORDER BY user_id) FROM game_participants gp) AS participants,
    (SELECT jsonb_agg(jsonb_build_object('id',id,'host',host_id,'settings',settings)) FROM rooms) AS rooms,
    (SELECT to_jsonb(u) FROM users u WHERE id=$1) AS otherUser,
    (SELECT jsonb_agg(to_jsonb(s)) FROM sessions s WHERE user_id=$1) AS otherSessions`,[other.user.id])).rows[0];
  const before=await protectedState();
  const handoff=await f.app.inject({method:'POST',url:'/api/sessions/web-handoff',headers:{authorization:`Bearer ${owner.token}`},payload:{roomId:room.id}});
  assert.equal(handoff.statusCode,200,handoff.body);
  const miniTicket=await f.app.inject({method:'POST',url:'/api/minigame/socket-ticket',headers:{authorization:`Bearer ${owner.token}`},payload:{roomId:room.id}});
  assert.equal(miniTicket.statusCode,200,miniTicket.body);
  let snapshotReady=false;
  const socket=await f.app.injectWS(`/api/rooms/${room.id}/socket`,{socket:localSocket(),headers:{...cookie(owner.token),origin}},
    {onInit:ws=>ws.on('message',raw=>{if(JSON.parse(raw.toString()).type==='snapshot')snapshotReady=true;})});
  t.after(()=>socket.terminate());
  await until(()=>snapshotReady);
  const reset=(expectedPlayerCode:string,temporaryPassphrase='River8642',admin='independent-pg-passphrase-admin')=>f.app.inject({method:'POST',url:`/api/admin/users/${owner.user.id}/passphrase`,headers:{...headers,'x-admin-key':admin},payload:{expectedPlayerCode,temporaryPassphrase}});
  assert.equal((await reset(owner.user.playerCode!,'River8642','wrong-key')).statusCode,401);
  assert.equal((await reset(other.user.playerCode!)).statusCode,409);
  assert.equal((await f.app.inject({method:'POST',url:`/api/admin/users/${owner.user.id}/passphrase`,headers:{...headers,origin:'https://wrong.example','x-admin-key':'independent-pg-passphrase-admin'},payload:{expectedPlayerCode:owner.user.playerCode,temporaryPassphrase:'River8642'}})).statusCode,403);
  const result=await reset(owner.user.playerCode!);assert.equal(result.statusCode,200,result.body);assert.equal(result.json().mustChangePassphrase,true);
  await until(()=>socket.readyState===3);
  await assert.rejects(f.store.authenticate(owner.token),/UNAUTHENTICATED/);
  const exchanged=await f.app.inject({method:'POST',url:'/api/sessions/web-handoff/exchange',headers,payload:{ticket:handoff.json().ticket}});
  assert.equal(exchanged.statusCode,401);assert.equal(exchanged.json().error,'HANDOFF_EXPIRED');
  const staleMini=await f.app.inject({url:`/api/rooms/${room.id}/socket?ticket=${miniTicket.json().ticket}`});
  assert.equal(staleMini.statusCode,401);assert.equal(staleMini.json().error,'UNAUTHENTICATED');
  const login=await f.app.inject({method:'POST',url:'/api/sessions/switch',headers,payload:{playerCode:owner.user.playerCode,passphrase:'River8642'}});
  assert.equal(login.statusCode,200,login.body);assert.equal(login.json().user.mustChangePassphrase,true);
  const pendingToken=tokenFrom(login.headers['set-cookie']),pendingHeaders={...headers,...cookie(pendingToken),'x-avalon-user':owner.user.id};
  await assert.rejects(f.store.authenticate(pendingToken),/PASSPHRASE_CHANGE_REQUIRED/);
  assert.equal((await f.app.inject({url:'/api/me',headers:pendingHeaders})).json().roomId,null);
  for(const url of ['/api/me/games','/api/me/stats',`/api/rooms/${room.id}`,'/api/friends']) {
    const denied=await f.app.inject({url,headers:pendingHeaders});assert.equal(denied.statusCode,403,`${url}: ${denied.body}`);assert.equal(denied.json().error,'PASSPHRASE_CHANGE_REQUIRED');
  }
  for(const [url,payload] of [['/api/me/recovery',{expectedUserId:owner.user.id}],['/api/minigame/socket-ticket',{roomId:room.id}],['/api/sessions/web-handoff',{roomId:room.id}]] as const) {
    const denied=await f.app.inject({method:'POST',url,headers:{...pendingHeaders,authorization:`Bearer ${pendingToken}`},payload});assert.equal(denied.statusCode,403,`${url}: ${denied.body}`);assert.equal(denied.json().error,'PASSPHRASE_CHANGE_REQUIRED');
  }
  const pendingSocket=await f.app.inject({url:`/api/rooms/${room.id}/socket`,headers:pendingHeaders});assert.equal(pendingSocket.statusCode,403);assert.equal(pendingSocket.json().error,'PASSPHRASE_CHANGE_REQUIRED');
  const same=await f.app.inject({method:'POST',url:'/api/me/passphrase',headers:pendingHeaders,payload:{expectedUserId:owner.user.id,passphrase:'River8642'}});
  assert.equal(same.statusCode,400);assert.equal(same.json().error,'PASSPHRASE_REUSE');
  const changed=await f.app.inject({method:'POST',url:'/api/me/passphrase',headers:pendingHeaders,payload:{expectedUserId:owner.user.id,passphrase:'Cloud7539'}});
  assert.equal(changed.statusCode,200,changed.body);assert.equal(changed.json().user.mustChangePassphrase,false);
  assert.equal((await f.store.authenticate(pendingToken)).id,owner.user.id);
  assert.equal((await f.app.inject({url:`/api/rooms/${room.id}`,headers:pendingHeaders})).statusCode,200);
  await assert.rejects(f.store.switchAccount(owner.user.playerCode!,owner.user.id,undefined,undefined,'River8642'),/PASSPHRASE_INVALID/);
  assert.equal((await reset(owner.user.playerCode!,'Cloud7539')).statusCode,400);
  assert.deepEqual(await protectedState(),before);
});

test('PostgreSQL credential resets serialize with session minting and WeChat sessions inherit the mandatory change state',async t=>{
  const f=await database(t),registrationId=randomUUID(),owner=await f.store.createGuest('并发原玩家',{registrationId});
  t.diagnostic(JSON.stringify({runId:process.env.AVALON_TEST_RUN_ID??f.schema,userIds:[owner.user.id],roomIds:[],gameIds:[]}));
  const barrier=await f.pool.connect();
  await barrier.query('BEGIN');await barrier.query('SELECT id FROM users WHERE id=$1 FOR NO KEY UPDATE',[owner.user.id]);
  const mint=f.store.switchAccount(owner.user.playerCode!,owner.user.id,undefined,owner.recoveryCode);
  const reset=f.store.setTemporaryPassphrase(owner.user.id,owner.user.playerCode!,'River8642');
  await barrier.query('COMMIT');barrier.release();
  const results=await Promise.allSettled([mint,reset]);assert.equal(results[1].status,'fulfilled');
  if(results[0].status==='fulfilled')await assert.rejects(f.store.authenticate(results[0].value.token),/UNAUTHENTICATED/);
  else assert.match(String(results[0].reason),/ACCOUNT_RECOVERY_INVALID/);
  await assert.rejects(f.store.createWebHandoffSession(owner.token,owner.user.id),/HANDOFF_EXPIRED/);
  const renewed=await f.store.createGuest('新访客',{registrationId});assert.notEqual(renewed.user.id,owner.user.id);
  t.diagnostic(JSON.stringify({runId:process.env.AVALON_TEST_RUN_ID??f.schema,additionalUserIds:[renewed.user.id]}));
  await f.pool.query('UPDATE users SET wechat_openid=$2 WHERE id=$1',[owner.user.id,'isolated-pg-passphrase-wechat']);
  const wx=await f.store.loginWechat({openid:'isolated-pg-passphrase-wechat'});assert.equal(wx.user.mustChangePassphrase,true);
  await assert.rejects(f.store.authenticate(wx.token),/PASSPHRASE_CHANGE_REQUIRED/);
  assert.equal((await f.store.authenticate(wx.token,false,true)).mustChangePassphrase,true);
});
