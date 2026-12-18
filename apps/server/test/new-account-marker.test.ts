import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {credentialFixture,credentialHeaders as headers} from './account-credential-fixture.js';

async function wechatFixture(t:TestContext){
  const f=await credentialFixture(t);
  const connect=f.store.pool.connect.bind(f.store.pool);
  f.store.pool.connect=(async()=>{
    const client=await connect(),query=client.query.bind(client);
    return {release:()=>client.release(),query:async(sql:string,values:unknown[]=[])=>{
      if(sql.includes('WHERE u.wechat_openid = $1')){
        const rows=[...f.users.values()].filter(u=>(u as unknown as {wechat_openid?:string}).wechat_openid===values[0]);
        return {rows,rowCount:rows.length};
      }
      return query(sql,values);
    }};
  }) as typeof f.store.pool.connect;
  return f;
}

test('guest registration reports a new account only for a real insert, not a retry or valid session',async t=>{
  const f=await credentialFixture(t),registrationId=randomUUID();
  const first=await f.store.createGuest('首次玩家',{registrationId});
  assert.equal(first.newlyCreated,true);
  const retry=await f.store.createGuest('首次玩家',{registrationId});
  assert.equal(retry.newlyCreated,false);
  assert.equal(retry.user.id,first.user.id);
  const routeRegistrationId=randomUUID();
  const request=()=>f.app.inject({method:'POST',url:'/api/sessions/guest',headers,payload:{nickname:'新朋友',registrationId:routeRegistrationId}});
  const created=await request();assert.equal(created.statusCode,200,created.body);assert.equal(created.json().newlyCreated,true);
  const retried=await request();assert.equal(retried.statusCode,200,retried.body);assert.equal(retried.json().newlyCreated,false);
  assert.equal(retried.json().user.id,created.json().user.id);
  const reused=await f.app.inject({method:'POST',url:'/api/sessions/guest',headers:{...headers,cookie:String(created.headers['set-cookie']).split(';')[0]},payload:{nickname:'继续使用'}});
  assert.equal(reused.statusCode,200,reused.body);assert.equal(reused.json().newlyCreated,false);
  assert.equal(reused.json().user.id,created.json().user.id);
  assert.equal(f.users.size,2);
});

test('WeChat store reports an actual new binding only once and preserves existing identities',async t=>{
  const f=await wechatFixture(t);
  const created=await f.store.loginWechat({openid:'isolated-new-account-marker',nickname:'新微信玩家'},true);
  assert.equal(created.newlyCreated,true);
  const repeated=await f.store.loginWechat({openid:'isolated-new-account-marker',nickname:'不应覆写'});
  assert.equal(repeated.newlyCreated,false);
  assert.equal(repeated.user.id,created.user.id);
  assert.equal(repeated.user.nickname,'新微信玩家');
  assert.equal(f.users.size,1);
});

test('minigame login preserves the new-account marker through the verified-code route',async t=>{
  const appId=process.env.WECHAT_MINIGAME_APP_ID,appSecret=process.env.WECHAT_MINIGAME_APP_SECRET;
  process.env.WECHAT_MINIGAME_APP_ID='isolated-marker-app';process.env.WECHAT_MINIGAME_APP_SECRET='isolated-marker-secret';
  t.after(()=>{
    if(appId===undefined)delete process.env.WECHAT_MINIGAME_APP_ID;else process.env.WECHAT_MINIGAME_APP_ID=appId;
    if(appSecret===undefined)delete process.env.WECHAT_MINIGAME_APP_SECRET;else process.env.WECHAT_MINIGAME_APP_SECRET=appSecret;
  });
  t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({openid:'isolated-marker-route'})));
  const f=await wechatFixture(t);
  for (const payload of [{code:'legacy'}, {code:'expired', intent:'resume'}, {code:'no-opt-in',nickname:'不应创建'}]) {
    const denied=await f.app.inject({method:'POST',url:'/api/sessions/minigame',payload});
    assert.equal(denied.statusCode,403,denied.body);
    assert.equal(denied.json().error,'WECHAT_REGISTRATION_REQUIRED');
    assert.equal(f.users.size,0);
  }
  const created=await f.app.inject({method:'POST',url:'/api/sessions/minigame',payload:{code:'first-one-time-code',intent:'register'}});
  assert.equal(created.statusCode,200,created.body);assert.equal(created.json().newlyCreated,true);
  const repeated=await f.app.inject({method:'POST',url:'/api/sessions/minigame',headers:{authorization:`Bearer ${created.json().token}`},payload:{code:'next-one-time-code'}});
  assert.equal(repeated.statusCode,200,repeated.body);assert.equal(repeated.json().newlyCreated,false);
  assert.equal(repeated.json().user.id,created.json().user.id);
  assert.equal(f.users.size,1);
});

test('same nickname never links web and WeChat accounts, repeated consent only resumes the same WeChat player',async t=>{
  const f=await wechatFixture(t);
  const web=await f.store.createGuest('同名仙友',{registrationId:randomUUID()});
  const existingSessions=f.sessions.size;
  await assert.rejects(f.store.loginWechat({openid:'wx-one',nickname:'同名仙友'}),/WECHAT_REGISTRATION_REQUIRED/);
  assert.equal(f.users.size,1);
  assert.equal(f.sessions.size,existingSessions);
  const first=await f.store.loginWechat({openid:'wx-one',nickname:'同名仙友'},true);
  assert.notEqual(first.user.id,web.user.id);
  const again=await f.store.loginWechat({openid:'wx-one',nickname:'不可改名'},true);
  assert.equal(again.newlyCreated,false);
  assert.equal(again.user.id,first.user.id);
  assert.equal(again.user.nickname,'同名仙友');
  const second=await f.store.loginWechat({openid:'wx-two',nickname:'同名仙友'},true);
  assert.notEqual(second.user.id,first.user.id);
  assert.equal(f.users.size,3);
  assert.equal(f.users.get(web.user.id)?.nickname,'同名仙友');
});
