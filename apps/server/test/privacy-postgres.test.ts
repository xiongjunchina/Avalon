import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { defaultSettings } from '@avalon/contracts';
import { Accounts } from '../src/accounts.js';
import { digest } from '../src/store.js';
import { PrivacyService } from '../src/privacy.js';
import { gameFixture } from './game-helpers.js';
import { headers, service } from './helpers.js';
import { delivery, encrypted, env, revoke } from './wechat-privacy-fixture.js';

const passphrase='Privacy-A9x';
const url='/api/me/privacy';
const adminUrl='/api/admin/privacy/requests';
const adminKey=randomBytes(24).toString('hex');
const adminHeaders={...headers,'x-admin-key':adminKey};
const account={action:'account',confirm:'注销账号',passphrase};
const profile={action:'profile',confirm:'删除资料',passphrase};
const messages={action:'messages',confirm:'删除消息',passphrase};
const cookie=(token:string)=>({...headers,cookie:'avalon_session='+token});
const post=(token:string,id:string,input:object)=>({
  url,method:'POST' as const,headers:cookie(token),payload:{expectedUserId:id,...input},
});
function settings(t:TestContext) {
  const values={...env,ADMIN_KEY:adminKey,WECHAT_MINIGAME_APP_SECRET:randomUUID()};
  for(const [key,value] of Object.entries(values)){
    const old=process.env[key];process.env[key]=value;
    t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
  }
}

test('strict identity, proof, confirmation and CSRF checks; only outgoing messages are removed',async t=>{
  const {app,store,pool}=await service(t);
  const a=await store.createGuest('同名'),b=await store.createGuest('同名');
  const id=a.user.id,other=b.user.id;
  assert.equal((await app.inject(post(a.token,id,account))).json().error,'PRIVACY_VERIFICATION_REQUIRED');
  await store.setPassphrase(id,a.token,passphrase);
  const second=await store.switchAccount(a.user.playerCode!,id,a.token);
  await pool.query("INSERT INTO direct_messages(sender_id,receiver_id,message) VALUES($1,$2,'发出'),($2,$1,'收到')",[id,other]);
  await pool.query("INSERT INTO content_safety_reviews(id,kind,content_hash,content,user_id) VALUES($1,'chat','one','发出',$2),($3,'profile','two','同名',$2)",[randomUUID(),id,randomUUID()]);
  assert.equal((await app.inject({...post(a.token,id,account),headers:{origin:headers.origin,cookie:cookie(a.token).cookie}})).statusCode,403);
  assert.equal((await app.inject(post(a.token,other,account))).statusCode,409);
  assert.equal((await app.inject(post(a.token,id,{...account,confirm:'删除消息'}))).statusCode,400);
  assert.equal((await app.inject(post(a.token,id,{...account,passphrase:'invalid'}))).json().error,'INVALID_CREDENTIALS');
  assert.equal((await app.inject(post(a.token,id,{...account,code:'x'}))).statusCode,400);
  assert.equal((await pool.query('SELECT 1 FROM direct_messages')).rowCount,2);
  const result=await app.inject(post(a.token,id,messages));
  assert.deepEqual(result.json(),{ok:true});
  assert.ok(result.cookies.some(c=>c.name==='avalon_session'&&!c.value));
  assert.deepEqual((await pool.query('SELECT message FROM direct_messages')).rows,[{message:'收到'}]);
  assert.deepEqual((await pool.query('SELECT kind FROM content_safety_reviews')).rows,[{kind:'profile'}]);
  for (const token of [a.token,second.token]) await assert.rejects(store.authenticate(token),/UNAUTHENTICATED/);
  assert.equal((await store.authenticate(b.token)).nickname,'同名');
});

test('profile removes historic names, preferences, pending material and only unshared images; record survives',async t=>{
  const f=await gameFixture(t);
  const [a,b]=f.people, id=a.user.id;
  await f.store.setPassphrase(id,a.token,passphrase);
  const gameId=(await f.state()).game!.id;
  await f.store.forceCloseRoom(f.room.id);
  const pictures=['private','shared','old','pending'].map(name=>({name,id:digest(name),url:'https://unit.invalid/api/avatars/'+digest(name)}));
  for(const pic of pictures)await f.pool.query("INSERT INTO content_safety_images(id,mime,data,approved) VALUES($1,'image/png',$2,true)",[pic.id,Buffer.from(pic.name)]);
  await f.pool.query("UPDATE users SET avatar='sun',avatar_url=$2,wechat_avatar_url=$3 WHERE id=$1",[id,pictures[0].url,pictures[1].url]);
  await f.pool.query('UPDATE users SET avatar_url=$2 WHERE id=$1',[b.user.id,pictures[1].url]);
  await f.pool.query("INSERT INTO privacy_avatar_uploads(user_id,image_id,source) VALUES($1,$2,'custom')",[id,pictures[3].id]);
  await f.pool.query("INSERT INTO content_safety_checks(id,kind,content_hash,decision,provider,user_id) VALUES($1,'image',$2,'pass','fixture',$3)",
    [randomUUID(),digest('data:image/png;base64,'+Buffer.from('old').toString('base64')),id]);
  await f.pool.query("INSERT INTO content_safety_reviews(id,kind,content_hash,content,user_id) VALUES($1,'image','p','private',$2)",[randomUUID(),id]);
  await f.pool.query("INSERT INTO direct_messages(sender_id,receiver_id,message) VALUES($1,$2,'保留')",[id,b.user.id]);
  const accounts=new Accounts(f.store);
  await accounts.savePreset(id,{name:'旧预设',settings:defaultSettings});
  const result=await f.app.inject(post(a.token,id,profile));
  assert.deepEqual(result.json(),{ok:true});
  assert.deepEqual((await f.pool.query('SELECT nickname,avatar,avatar_url,wechat_avatar_url FROM users WHERE id=$1',[id])).rows,
    [{nickname:'匿名仙友',avatar:'leaf',avatar_url:null,wechat_avatar_url:null}]);
  assert.deepEqual((await f.pool.query('SELECT id FROM content_safety_images')).rows,[{id:pictures[1].id}]);
  for (const table of ['setting_presets','content_safety_checks','content_safety_reviews','privacy_avatar_uploads'])
    assert.equal((await f.pool.query('SELECT 1 FROM '+table+' WHERE user_id=$1',[id])).rowCount,0);
  assert.equal((await f.pool.query('SELECT 1 FROM direct_messages')).rowCount,1);
  assert.equal((await accounts.replay(id,gameId)).self.nickname,'匿名仙友');
  assert.equal((await f.store.switchAccount(a.user.playerCode!,id,undefined,undefined,passphrase)).user.id,id);
});

test('account closure retires the number, scrubs each closed game independently and preserves other players',async t=>{
  const f=await gameFixture(t),[a,b]=f.people,id=a.user.id,other=b.user.id;
  const accounts=new Accounts(f.store);
  await f.store.setPassphrase(id,a.token,passphrase);
  assert.equal((await f.app.inject(post(a.token,id,account))).json().error,'USER_IN_ACTIVE_ROOM');
  const gameId=(await f.state()).game!.id, second=randomUUID();
  await f.store.forceCloseRoom(f.room.id);
  await f.pool.query(`INSERT INTO games(id,room_id,ruleset_version,state,created_at,ended_at)
    SELECT $2::uuid,room_id,ruleset_version,jsonb_set(state,'{id}',to_jsonb($2::uuid)),created_at,ended_at FROM games WHERE id=$1`,[gameId,second]);
  await f.pool.query('INSERT INTO game_participants SELECT $2,user_id FROM game_participants WHERE game_id=$1',[gameId,second]);
  await f.pool.query("INSERT INTO friends(user_id,friend_id,status) VALUES($1,$2,'accepted'),($2,$1,'accepted')",[id,other]);
  await f.pool.query("INSERT INTO direct_messages(sender_id,receiver_id,message) VALUES($1,$2,'发出'),($2,$1,'收到')",[id,other]);
  await f.pool.query('INSERT INTO favorites(user_id,game_id) VALUES($1,$3),($2,$3)',[id,other,gameId]);
  await f.pool.query("INSERT INTO redemption_codes(code,days,redeemed_by,redeemed_at) VALUES('unit-only',5,$1,now())",[id]);
  const before=await accounts.statistics(other);
  const result=await f.app.inject(post(a.token,id,account));
  assert.deepEqual(result.json(),{ok:true});
  assert.equal((await f.pool.query('SELECT 1 FROM users WHERE id=$1',[id])).rowCount,0);
  assert.equal((await f.pool.query('SELECT host_id FROM rooms WHERE id=$1',[f.room.id])).rows[0].host_id,null);
  assert.deepEqual((await f.pool.query('SELECT state,user_id FROM player_code_reservations WHERE code=$1',[a.user.playerCode])).rows,[{state:'retired',user_id:null}]);
  assert.deepEqual((await f.pool.query('SELECT redeemed_by,redeemed_at IS NOT NULL AS spent FROM redemption_codes')).rows,[{redeemed_by:null,spent:true}]);
  for (const table of ['sessions','account_security_audit','command_receipts','game_participants','favorites'])
    assert.equal((await f.pool.query('SELECT 1 FROM '+table+' WHERE user_id=$1',[id])).rowCount,0);
  assert.equal((await f.pool.query('SELECT 1 FROM friends UNION ALL SELECT 1 FROM direct_messages')).rowCount,0);
  const aliases=new Set<string>();
  for(const gid of [gameId,second]){
    const replay=await accounts.replay(other,gid);
    const anon=replay.players.find(p=>p.nickname==='已注销')!;
    assert.ok(anon && replay.roles[anon.id]);
    aliases.add(anon.id);
    const state=JSON.stringify((await f.pool.query('SELECT state FROM games WHERE id=$1',[gid])).rows[0]);
    assert.ok(!state.includes(id)&&!state.includes(a.user.nickname));
    assert.equal(replay.favorite,gid===gameId);
    await assert.rejects(accounts.replay(id,gid),/GAME_NOT_FOUND/);
  }
  assert.equal(aliases.size,2);
  assert.deepEqual(await accounts.statistics(other),before);
  await assert.rejects(f.store.authenticate(a.token),/UNAUTHENTICATED/);
  assert.equal((await f.store.authenticate(b.token)).id,other);
});

test('admin requires verified exact target and ticket, refuses dedicated room manager and rolls back invalid snapshot',async t=>{
  settings(t);
  const f=await gameFixture(t),a=f.people[0],id=a.user.id;
  await f.store.forceCloseRoom(f.room.id);
  const payload={action:'account',confirm:'注销账号',requestId:randomUUID(),expectedUserId:id,verified:true,playerCode:a.user.playerCode};
  const request={method:'POST' as const,url:adminUrl,headers:adminHeaders,payload};
  assert.equal((await f.app.inject({...request,headers})).statusCode,401);
  assert.equal((await f.app.inject({...request,payload:{...payload,verified:false}})).statusCode,400);
  assert.equal((await f.app.inject({...request,payload:{...payload,playerCode:f.people[1].user.playerCode}})).statusCode,409);
  await f.pool.query("INSERT INTO dedicated_rooms(id,code,name,manager_id,settings) VALUES($1,'123456','专属',$2,$3)",[randomUUID(),id,defaultSettings]);
  assert.equal((await f.app.inject(request)).json().error,'MANAGES_DEDICATED_ROOMS');
  await f.pool.query('DELETE FROM dedicated_rooms WHERE manager_id=$1',[id]);
  const previous=(await f.pool.query('SELECT state FROM games')).rows[0].state;
  await f.pool.query("UPDATE games SET state=jsonb_set(state,'{players}','[]')");
  assert.equal((await f.app.inject(request)).statusCode,503);
  assert.equal((await f.store.authenticate(a.token)).nickname,a.user.nickname);
  assert.equal((await f.pool.query('SELECT 1 FROM privacy_requests')).rowCount,0);
  await f.pool.query('UPDATE games SET state=$1',[previous]);
  assert.deepEqual((await f.app.inject(request)).json(),{ok:true});
  assert.equal((await f.app.inject(request)).statusCode,409);
});

test('a fresh WeChat proof must match the account; cancellation allows only explicit fresh registration',async t=>{
  settings(t);
  const {app,store,pool}=await service(t);
  const a=await store.loginWechat({openid:'wx-owner',nickname:'旧资料'},true);
  const b=await store.loginWechat({openid:'wx-other'},true);
  const input={...post(a.token,a.user.id,{action:'account',confirm:'注销账号',code:'new-proof'}),headers:{authorization:'Bearer '+a.token}};
  let actor='wx-other';
  t.mock.method(globalThis,'fetch',async()=>Response.json({openid:actor}));
  assert.equal((await app.inject(input)).json().error,'INVALID_CREDENTIALS');
  actor='wx-owner';
  const switched=await store.switchAccount(b.user.playerCode!,b.user.id,b.token);
  await pool.query("UPDATE sessions SET wechat_actor_openid='wx-owner' WHERE user_id=$1",[b.user.id]);
  assert.deepEqual((await app.inject(input)).json(),{ok:true});
  assert.equal((await store.authenticate(switched.token)).id,b.user.id);
  assert.equal((await pool.query("SELECT 1 FROM sessions WHERE wechat_actor_openid='wx-owner'")).rowCount,0);
  await assert.rejects(store.loginWechat({openid:actor}),/WECHAT_REGISTRATION_REQUIRED/);
  const replacement=await store.loginWechat({openid:actor},true);
  assert.notEqual(replacement.user.id,a.user.id);
  assert.notEqual(replacement.user.playerCode,a.user.playerCode);
});

test('authenticated WeChat scope is durable and idempotent after restart; unrelated users and newer edits survive',async t=>{
  settings(t);
  const f=await service(t);
  const a=await f.store.loginWechat({openid:revoke.OpenID,nickname:'微信资料',avatarUrl:'wx-image'},true);
  const b=await f.store.loginWechat({openid:'untrusted-query-user',nickname:'微信资料'},true);
  const when=Math.floor(f.now()/1000);
  const push=(RevokeInfo:string,CreateTime=when)=>delivery(encrypted({...revoke,RevokeInfo,CreateTime}));
  const tampered=push('6');
  tampered.query.msg_signature='0'.repeat(40);
  assert.equal((await f.app.inject(tampered)).statusCode,403);
  const read=async()=> (await f.pool.query('SELECT nickname,wechat_avatar_url FROM users WHERE id=$1',[a.user.id])).rows[0];
  const results=await Promise.all([f.app.inject(push('19')),f.app.inject(push('19'))]);
  assert.deepEqual(results.map(r=>r.body),['success','success']);
  assert.deepEqual(await read(),{nickname:'匿名仙友',wechat_avatar_url:'wx-image'});
  assert.equal((await f.store.authenticate(b.token)).nickname,'微信资料');
  await assert.rejects(f.store.authenticate(a.token),/UNAUTHENTICATED/);
  await f.pool.query("UPDATE users SET nickname='新资料',nickname_changed_at=now()+interval '30 seconds' WHERE id=$1",[a.user.id]);
  await f.restart();
  assert.equal((await f.app.inject(push('19'))).body,'success');
  assert.equal((await f.pool.query('SELECT 1 FROM privacy_requests')).rowCount,1);
  assert.equal((await f.app.inject(push('6',when+1))).body,'success');
  assert.deepEqual(await read(),{nickname:'新资料',wechat_avatar_url:'wx-image'});
  assert.equal((await f.pool.query("SELECT outcome FROM privacy_requests WHERE status='review'")).rows[0].outcome,'newer_profile');
  assert.equal((await f.app.inject(push('20',when+2))).body,'success');
  assert.deepEqual(await read(),{nickname:'新资料',wechat_avatar_url:null});
  assert.equal((await f.app.inject(push('19',when-100))).body,'success');
  assert.equal((await f.pool.query("SELECT 1 FROM privacy_requests WHERE status='no_match'")).rowCount,1);
  assert.ok(!JSON.stringify((await f.pool.query('SELECT * FROM privacy_requests')).rows).includes(revoke.OpenID));
});

test('an active room defers the signed request; an ambiguous event needs exact admin review and cannot cancel',async t=>{
  settings(t);
  const f=await service(t);
  const a=await f.store.loginWechat({openid:revoke.OpenID,nickname:'先不动',avatarUrl:'wx-image'},true);
  const b=await f.store.createGuest('其他玩家');
  const room=await f.store.createRoom(a.user);
  const when=Math.floor(f.now()/1000);
  const push=(RevokeInfo:string)=>delivery(encrypted({...revoke,RevokeInfo,CreateTime:when}));
  assert.equal((await f.app.inject(push('6'))).body,'success');
  assert.equal((await f.store.authenticate(a.token)).nickname,'先不动');
  assert.equal((await f.pool.query("SELECT 1 FROM privacy_requests WHERE status='deferred'")).rowCount,1);
  await f.store.forceCloseRoom(room.id);
  const worker=new PrivacyService(f.store,(_key,work)=>work(),()=>{});
  await worker.retryDeferred();
  assert.deepEqual((await f.pool.query('SELECT nickname,wechat_avatar_url FROM users WHERE id=$1',[a.user.id])).rows,[{nickname:'匿名仙友',wechat_avatar_url:null}]);
  await f.pool.query("INSERT INTO direct_messages(sender_id,receiver_id,message) VALUES($1,$2,'仅测试')",[a.user.id,b.user.id]);
  assert.equal((await f.app.inject(push('99'))).body,'success');
  assert.equal((await f.app.inject({url:adminUrl,headers})).statusCode,401);
  const list=(await f.app.inject({url:adminUrl,headers:adminHeaders})).json().requests;
  assert.equal(list.length,1);
  assert.equal(list[0].userId,a.user.id);
  assert.equal(list[0].revokeInfo,'99');
  const payload={expectedUserId:a.user.id,action:'messages',confirm:'确认已核实范围',verified:true};
  const request={method:'POST' as const,url:adminUrl+'/'+list[0].id+'/resolve',headers:adminHeaders,payload};
  assert.equal((await f.app.inject({...request,payload:{...payload,action:'account'}})).statusCode,400);
  assert.equal((await f.app.inject({...request,payload:{...payload,expectedUserId:b.user.id}})).statusCode,404);
  assert.equal((await f.pool.query('SELECT 1 FROM direct_messages')).rowCount,1);
  assert.deepEqual((await f.app.inject(request)).json(),{ok:true});
  assert.equal((await f.app.inject(request)).statusCode,404);
  assert.equal((await f.pool.query('SELECT 1 FROM direct_messages')).rowCount,0);
  assert.equal((await f.pool.query('SELECT 1 FROM users')).rowCount,2);
});

test('selected-photo and WeChat-avatar notices remove only the matched upload source',async t=>{
  settings(t);
  const f=await service(t);
  const {user}=await f.store.loginWechat({openid:revoke.OpenID,nickname:'保留姓名'},true);
  const when=Math.floor(f.now()/1000);
  const push=(RevokeInfo:string,offset:number)=>delivery(encrypted({...revoke,RevokeInfo,CreateTime:when+offset}));
  const urls=['custom','wechat'].map(k=>'https://unit.invalid/api/avatars/'+digest(k));
  for (const source of ['custom','wechat']) {
    await f.pool.query("INSERT INTO content_safety_images(id,mime,data,approved) VALUES($1,'image/png',$2,true)",[digest(source),Buffer.from(source)]);
    await f.pool.query('INSERT INTO privacy_avatar_uploads(user_id,image_id,source) VALUES($1,$2,$3)',[user.id,digest(source),source]);
  }
  await f.pool.query('UPDATE users SET avatar_url=$2,wechat_avatar_url=$3 WHERE id=$1',[user.id,...urls]);
  assert.equal((await f.app.inject(push('14',1))).body,'success');
  assert.deepEqual((await f.pool.query('SELECT nickname,avatar_url,wechat_avatar_url FROM users')).rows,
    [{nickname:'保留姓名',avatar_url:null,wechat_avatar_url:urls[1]}]);
  assert.deepEqual((await f.pool.query('SELECT id FROM content_safety_images')).rows,[{id:digest('wechat')}]);
  assert.equal((await f.app.inject(push('20',2))).body,'success');
  assert.equal((await f.pool.query('SELECT id FROM content_safety_images')).rowCount,0);
  assert.equal((await f.pool.query('SELECT wechat_avatar_url FROM users')).rows[0].wechat_avatar_url,null);
});

test('an unusable historical roster rolls back all effects but retains the signed request for review',async t=>{
  settings(t);
  const f=await gameFixture(t),a=f.people[0];
  await f.store.forceCloseRoom(f.room.id);
  await f.pool.query('UPDATE users SET wechat_openid=$1 WHERE id=$2',[revoke.OpenID,a.user.id]);
  await f.pool.query("UPDATE games SET state=jsonb_set(state,'{players}','[]')");
  const message={...revoke,CreateTime:Math.floor(f.now()/1000)};
  for(let attempt=0;attempt<2;attempt++) assert.equal((await f.app.inject(delivery(encrypted(message)))).body,'success');
  assert.deepEqual((await f.pool.query('SELECT status,outcome,user_id FROM privacy_requests')).rows,
    [{status:'review',outcome:'invalid_replay',user_id:a.user.id}]);
  assert.equal((await f.store.authenticate(a.token)).nickname,a.user.nickname);
});

test('a shared approval survives deletion without retaining the prior reviewer association',async t=>{
  const f=await service(t);
  const a=await f.store.createGuest('同名'), b=await f.store.createGuest('同名');
  await f.store.setPassphrase(a.user.id,a.token,passphrase);
  await f.pool.query(`INSERT INTO content_safety_checks(id,kind,content_hash,decision,provider,trace_id,user_id)
    VALUES($1,'profile',$2,'pass','fixture','trace',$3)`,[randomUUID(),digest(a.user.nickname),a.user.id]);
  assert.deepEqual((await f.app.inject(post(a.token,a.user.id,profile))).json(),{ok:true});
  assert.deepEqual((await f.pool.query('SELECT decision,user_id,trace_id FROM content_safety_checks')).rows,
    [{decision:'pass',user_id:null,trace_id:null}]);
  assert.equal((await f.store.authenticate(b.token)).nickname,b.user.nickname);
});
