import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { service } from './helpers.js';
import { MiniGameApi } from '../../minigame/src/net/api.js';
import { WechatPlatform, type WxRuntime, type WxRequestOptions } from '../../minigame/src/platform/wechat.js';
import { LobbyController } from '../../minigame/src/screens/lobby.js';

// Keep the actual JSON boundary. A stubbed join skipped strict request validation
// and let a 1.0.7 client / pre-switch server mismatch go unnoticed.
test('WeChat card from a ready solo room crosses HTTP validation and transfers exactly one seat', async t => {
  const {app,store,pool}=await service(t);
  const me=await store.loginWechat({openid:randomUUID(),nickname:'受邀人'},true);
  const friend=await store.loginWechat({openid:randomUUID(),nickname:'发起人'},true);
  const target=await store.createRoom(friend.user,undefined,{password:'1234'});
  const key=target.inviteKey!;
  const calls:string[]=[];
  const platform=new WechatPlatform({
    getStorageSync:()=>me.token,
    async request(o:WxRequestOptions){
      const path=new URL(o.url).pathname.replace(/^\/avalon/,'');
      calls.push(path);
      const reply=await app.inject({method:o.method as 'GET'|'POST',url:path,
        headers:o.header,payload:JSON.stringify(o.data)});
      o.success({statusCode:reply.statusCode,data:reply.json()});
    },
  } as unknown as WxRuntime);
  const api=new MiniGameApi(platform,'https://fixture.invalid/avalon');
  const lobby=new LobbyController(api,me.user);
  assert.equal((await api.request<{roomSwitch:string}>('/health')).roomSwitch,'atomic-v1');
  assert.equal((await api.refresh()).id,me.user.id);
  const original=await lobby.create();
  await store.execute(me.user.id,original.id,{type:'setReady',payload:{ready:true},
    expectedVersion:original.version,commandId:randomUUID()});
  const from={id:original.id,confirmed:false};
  await assert.rejects(lobby.join('expired-key',undefined,from),/ROOM_NOT_FOUND/);
  await assert.rejects(lobby.join(target.code,undefined,from),/ROOM_PASSWORD_REQUIRED/);
  assert.equal((await lobby.resume())?.members[0]?.ready,true);
  const [a,b]=await Promise.all([lobby.join(key,undefined,from),lobby.join(key,undefined,from)]);
  assert.equal(a.id,target.id);
  assert.equal(b.code,target.code);
  assert.equal(await store.currentRoom(me.user.id),target.id);
  assert.equal((await store.snapshot(original.id)),null);
  assert.deepEqual((await pool.query('SELECT room_id FROM room_members WHERE user_id=$1',[me.user.id])).rows,[{room_id:target.id}]);
  assert.equal((await lobby.resume())?.id,target.id);
  assert.ok(!calls.some(p=>p.includes('leave')));
  const second=await store.createRoom((await store.createGuest('另一位房主')).user);
  await assert.rejects(lobby.join(second.inviteKey!,undefined,from),/ALREADY_IN_ROOM/);
  await assert.rejects(lobby.join(second.inviteKey!,undefined,{id:target.id,confirmed:false}),/ROOM_SWITCH_CONFIRM/);
  assert.equal(await store.currentRoom(me.user.id),target.id);
  assert.equal((await lobby.join(second.inviteKey!,undefined,{id:target.id,confirmed:true})).id,second.id);
  assert.equal((await store.snapshot(target.id))?.members.length,1);
});

test('a rejected destination insert rolls back source dismissal and host transfer',async t=>{
  const {store,pool}=await service(t);
  const {user}=await store.createGuest('原房主');
  const source=await store.createRoom(user);
  await store.join((await store.createGuest('同伴')).user,source.code);
  const dest=await store.createRoom((await store.createGuest('朋友')).user);
  // Schema-local constraint installed only after creating this fixture.
  await pool.query('ALTER TABLE room_members ADD CONSTRAINT simulate_failure CHECK (seat <> 2) NOT VALID');
  await assert.rejects(store.joinOrSwitch(user,dest.inviteKey!,undefined,{id:source.id,confirmed:true}),{code:'SERVICE_UNAVAILABLE'});
  assert.equal(await store.currentRoom(user.id),source.id);
  const room=await store.snapshot(source.id);
  assert.equal(room?.hostId,user.id);
  assert.equal(room?.members.length,2);
  assert.equal((await store.snapshot(dest.id))?.members.length,1);
});
