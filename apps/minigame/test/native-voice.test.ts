import {test} from 'node:test';import assert from 'node:assert/strict';
import {NativeVoice,type NativeVoiceRuntime} from '../src/platform/native-voice.js';
const privacyGranted:Pick<NativeVoiceRuntime,'requirePrivacyAuthorize'>={requirePrivacyAuthorize:o=>o.success()};
test('disabled release never registers voice listeners, obtains a ticket or invokes microphone APIs',async()=>{
 let called=false;const forbidden=()=>{called=true;throw Error('unexpected native voice call');};
 const v=new NativeVoice({authorize:forbidden,joinVoIPChat:forbidden,onVoIPChatMembersChanged:forbidden,onVoIPChatSpeakersChanged:forbidden,onVoIPChatInterrupted:forbidden},async()=>{forbidden();return {} as any;},()=>{},false);
 v.syncRoom('r',5);await assert.rejects(v.join(),/不支持实时语音/);assert.equal(called,false);
 assert.equal(v.rows().length,1);assert.match(v.rows()[0].text,/不支持实时语音/);
});
function fixture(){let joins=0,exits=0,muted=true;let members:(e:{openIdList:string[]})=>void=()=>{};const runtime:NativeVoiceRuntime={...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>{joins++;o.success({openIdList:['a']});},exitVoIPChat:o=>{exits++;o.success();},updateVoIPChatMuteConfig:o=>{assert.deepEqual(Object.keys(o.muteConfig).sort(),['muteEarphone','muteMicrophone']);muted=o.muteConfig.muteMicrophone;o.success();},onVoIPChatMembersChanged:cb=>{members=cb;}};const v=new NativeVoice(runtime,async()=>({groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'}),()=>{});return {v,get joins(){return joins;},get exits(){return exits;},get muted(){return muted;},members:(ids:string[])=>members({openIdList:ids})};}
test('voice starts with live microphone, updates controls and exits when room changes',async()=>{const f=fixture();f.v.syncRoom('r',5);await f.v.join();assert.equal(f.v.joined,true);assert.equal(f.v.microphoneMuted,false);assert.equal(f.muted,false);await f.v.toggleMicrophone();assert.equal(f.muted,true);f.members(['a','b']);assert.equal(f.v.members,2);f.v.syncRoom(undefined,0);await new Promise(r=>setTimeout(r,0));assert.equal(f.exits,1);assert.equal(f.v.joined,false);});
test('11 and 12 player games offer whole-room web voice guidance and cannot attempt native voice',async()=>{for(const count of [11,12]){const f=fixture();f.v.syncRoom('r',count);await assert.rejects(f.v.join(),/最多10人/);assert.equal(f.joins,0);assert.ok(!f.v.rows().some(row=>row.id==='voice:join'));assert.match(f.v.rows()[0].text,/全员转到网页版/);}});
test('room departure while ticket is pending does not open microphone or join',async()=>{let done:(v:any)=>void=()=>{},joins=0;const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:()=>{joins++;},exitVoIPChat:o=>o.success()},()=>new Promise(r=>{done=r;}),()=>{});v.syncRoom('r',5);const p=v.join();await new Promise(r=>setTimeout(r,0));v.syncRoom(undefined,0);done({groupId:'g'});await p;assert.equal(joins,0);assert.equal(v.joined,false);});
test('microphone denial never requests a signature or joins',async()=>{
 let requested=false;const v=new NativeVoice({...privacyGranted,authorize:o=>o.fail?.({}),joinVoIPChat:()=>{throw Error('must not join');}},async()=>{requested=true;throw Error('must not request');},()=>{});
 v.syncRoom('r',5);await assert.rejects(v.join(),/麦克风/);assert.equal(requested,false);assert.equal(v.joined,false);
});
test('privacy, microphone and ticket failures before native join can be retried without native exit',async()=>{
 for(const stage of ['privacy','microphone','ticket']){
  let fail=true,joins=0,exits=0;
  const v=new NativeVoice({
   requirePrivacyAuthorize:o=>fail&&stage==='privacy'?o.fail?.({errMsg:'privacy denied'}):o.success(),
   authorize:o=>fail&&stage==='microphone'?o.fail?.({errMsg:'microphone denied'}):o.success(),
   joinVoIPChat:o=>{joins++;o.success({});},
   exitVoIPChat:o=>{exits++;o.fail?.({errMsg:'not in room'});},
  },async()=>{if(fail&&stage==='ticket')throw Error('WECHAT_VOICE_IDENTITY');return {groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'};},()=>{});
  v.syncRoom('r',5);await assert.rejects(v.join(),stage==='ticket'?/WECHAT_VOICE_IDENTITY/:/denied/);
  assert.equal(joins,0,stage);assert.equal(exits,0,stage);assert.equal(v.joined,false,stage);
  fail=false;await v.join();assert.equal(joins,1,stage);assert.equal(v.joined,true,stage);assert.equal(v.microphoneMuted,false,stage);
 }
});
test('cancelling before native join does not call exit or lock the next attempt',async()=>{
 let resolveTicket:(ticket:any)=>void=()=>{},first=true,joins=0,exits=0;
 const ticket={groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'};
 const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>{joins++;o.success({});},exitVoIPChat:o=>{exits++;o.fail?.({errMsg:'not in room'});}},()=>first?new Promise(resolve=>{resolveTicket=resolve;}):Promise.resolve(ticket),()=>{});
 v.syncRoom('r',5);const joining=v.join();await new Promise(resolve=>setTimeout(resolve,0));
 v.syncRoom(undefined,0);resolveTicket(ticket);await joining;
 assert.equal(joins,0);assert.equal(exits,0);assert.equal(v.joined,false);
 first=false;v.syncRoom('next',5);await v.join();assert.equal(joins,1);assert.equal(v.joined,true);
});
test('a native join failure still requires confirmed exit before retry',async()=>{
 let joins=0,exits=0;
 const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>{joins++;o.fail?.({errMsg:'native join failed'});},exitVoIPChat:o=>{exits++;o.fail?.({errMsg:'native exit failed'});}},async()=>({groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'}),()=>{});
 v.syncRoom('r',5);await assert.rejects(v.join(),/native join failed/);
 assert.equal(joins,1);assert.equal(exits,1);await assert.rejects(v.join(),/尚未确认/);assert.equal(joins,1);
});
test('ticket rate limiting keeps its cooldown without creating a native cleanup failure',async t=>{
 t.mock.timers.enable({apis:['Date'],now:1_000});let requests=0,joins=0,exits=0;
 const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>{joins++;o.success({});},exitVoIPChat:o=>{exits++;o.fail?.({errMsg:'not in room'});}},async()=>{if(++requests===1)throw Error('RATE_LIMITED');return {groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'};},()=>{});
 v.syncRoom('r',5);await assert.rejects(v.join(),/RATE_LIMITED/);assert.equal(exits,0);
 await v.join();assert.equal(requests,1);assert.match(v.message,/1分钟/);
 t.mock.timers.tick(60_001);await v.join();assert.equal(requests,2);assert.equal(joins,1);assert.equal(v.joined,true);
});
test('late native join completion after departure is followed by exit',async()=>{
 let complete:((v:{openIdList:string[]})=>void)|undefined;let exits=0;
 const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>{complete=o.success;},exitVoIPChat:o=>{exits++;o.success();}},async()=>({groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'}),()=>{});
 v.syncRoom('r',5);const joining=v.join();await new Promise(r=>setTimeout(r,0));v.syncRoom(undefined,0);complete!({openIdList:['x']});await joining;await new Promise(r=>setTimeout(r,0));assert.equal(v.joined,false);assert.ok(exits>=2);
});
test('increasing capacity to twelve immediately ends native voice',async()=>{const f=fixture();f.v.syncRoom('r',10);await f.v.join();f.v.syncRoom('r',12);await new Promise(r=>setTimeout(r,0));assert.equal(f.v.joined,false);assert.equal(f.exits,1);});
test('mute timeout exits and late success cannot silently reopen voice',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let complete:(()=>void)|undefined;let exits=0,updates=0;
 const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>o.success({}),updateVoIPChatMuteConfig:o=>{if(++updates===1)o.success();else complete=()=>o.success();},exitVoIPChat:o=>{exits++;o.success();}},async()=>({groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'}),()=>{});
 v.syncRoom('r',5);await v.join();const pending=v.toggleMicrophone();const rejected=assert.rejects(pending,/超时/);t.mock.timers.tick(15001);await rejected;
 assert.equal(v.joined,false);await assert.rejects(v.join(),/尚未确认/);complete!();await Promise.resolve();await Promise.resolve();assert.ok(exits>=2);assert.equal(v.joined,false);
});
test('failed exit remains visible after leaving room and offers retry',async()=>{
 let fail=true;const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>o.success({}),exitVoIPChat:o=>fail?o.fail?.({}):o.success()},async()=>({groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'}),()=>{});
 v.syncRoom('r',5);await v.join();await v.leave();v.syncRoom(undefined,0);await v.leave();assert.ok(v.rows().some(r=>r.id==='voice:leave'));assert.match(v.rows()[0].text,/退出未确认/);fail=false;await v.leave();assert.ok(!v.rows().some(r=>r.id==='voice:leave'));
});

test('joining explicitly enables microphone and playback in both native requests',async()=>{
 const configs:any[]=[];const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>{configs.push(o.muteConfig);o.success({openIdList:['a','b']});},updateVoIPChatMuteConfig:o=>{configs.push(o.muteConfig);o.success();},exitVoIPChat:o=>o.success()},async()=>({groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'}),()=>{});
 v.syncRoom('r',6);await v.join();assert.deepEqual(configs,[{muteMicrophone:false,muteEarphone:false},{muteMicrophone:false,muteEarphone:false}]);assert.equal(v.members,2);
});
test('hide preserves a live call and interrupted background calls restore previous mute choices',async()=>{
 let interrupted=()=>{},exits=0;const configs:any[]=[];
 const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>{configs.push(o.muteConfig);o.success({});},updateVoIPChatMuteConfig:o=>o.success(),exitVoIPChat:o=>{exits++;o.success();},onVoIPChatInterrupted:f=>interrupted=f},async()=>({groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'}),()=>{});
 v.syncRoom('r',6);await v.join();await v.foreground(false);assert.equal(v.joined,true);assert.equal(exits,0);await v.foreground(true);assert.equal(configs.length,1);
 await v.toggleMicrophone();await v.toggleSpeaker();await v.foreground(false);interrupted();assert.equal(v.joined,false);await v.foreground(true);
 assert.equal(v.joined,true);assert.deepEqual(configs[1],{muteMicrophone:true,muteEarphone:true});assert.equal(v.microphoneMuted,true);
 await v.foreground(false);interrupted();await v.leave();await v.foreground(true);assert.equal(configs.length,2,'explicit departure must cancel automatic recovery');
});
test('post-join audio configuration failure stays visible and does not claim joined',async()=>{
 const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>o.success({}),updateVoIPChatMuteConfig:o=>o.fail?.({errMsg:'audio config rejected'}),exitVoIPChat:o=>o.success()},async()=>({groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'}),()=>{});
 v.syncRoom('r',6);await assert.rejects(v.join(),/audio config rejected/);assert.equal(v.joined,false);assert.match(v.message,/audio config rejected/);
});

const legacyTicket={groupId:'g',nonceStr:'n',timeStamp:1,signature:'s',members:{'wx-a':'do-not-use','wx-z':'absent'}};
const waitTurn=()=>new Promise(resolve=>setImmediate(resolve));

test('the room and sound panel report the confirmed microphone state independently of playback',async()=>{
  const {v}=fixture();
  const check=(muted:boolean)=>{
    const status=muted?'已加入微信语音 · 麦克风已关闭':'已加入微信语音 · 麦克风已开启';
    assert.equal(v.microphoneMuted,muted);
    assert.equal(v.message,status);
    assert.equal(v.rows().find(row=>row.id==='guide:voice')?.text,status);
    assert.equal(v.rows().find(row=>row.id==='voice:microphone')?.text,muted?'开启麦克风':'关闭麦克风');
  };
  v.syncRoom('r',10);
  await v.join();check(false);
  await v.toggleMicrophone();check(true);
  await v.toggleSpeaker();check(true);
  await v.toggleMicrophone();check(false);
  await v.toggleSpeaker();check(false);
  await v.leave();
  assert.equal(v.message,'未加入微信语音');
});

test('a pending or failed mute never claims silence or hides an unconfirmed exit',async()=>{
  let failMute=()=>{};
  const v=new NativeVoice({
    ...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>o.success({}),
    updateVoIPChatMuteConfig:o=>{
      if(o.muteConfig.muteMicrophone)failMute=()=>o.fail?.({errMsg:'mute failed'});
      else o.success();
    },
    exitVoIPChat:o=>o.fail?.({errMsg:'exit failed'}),
  },async()=>legacyTicket,()=>{});
  v.syncRoom('r',10);
  await v.join();
  const pending=v.toggleMicrophone();
  assert.match(v.message,/麦克风已开启/);
  failMute();
  await assert.rejects(pending,/mute failed/);
  assert.equal(v.joined,false);
  assert.match(v.message,/语音退出未确认/);
});

test('native speaker identities resolve after joining and only signature fields reach WeChat',async()=>{
  let speakers=(e:{openIdList:string[]})=>{},members=(e:{openIdList:string[]})=>{};
  const requests:unknown[]=[];
  const v=new NativeVoice({
    ...privacyGranted,authorize:o=>o.success(),
    joinVoIPChat:o=>{
      assert.deepEqual(Object.keys(o).sort(),['fail','groupId','muteConfig','nonceStr','roomType','signature','success','timeStamp']);
      assert.equal(requests.length,0);
      o.success({openIdList:['wx-a','wx-b']});
    },
    exitVoIPChat:o=>o.success(),onVoIPChatSpeakersChanged:f=>speakers=f,onVoIPChatMembersChanged:f=>members=f,
  },async()=>legacyTicket,()=>{},true,async(id,body)=>{
    requests.push({id,...body});
    return body.openIdList.map(id=>id==='wx-a'?'player-a':'player-b');
  });
  v.syncRoom('r',6);await v.join();
  assert.deepEqual(requests,[{id:'r',nonceStr:'n',openIdList:['wx-a','wx-b']}]);
  assert.deepEqual(v.playerStates,{'player-a':'live','player-b':'live'});
  speakers({openIdList:['wx-b']});assert.deepEqual(v.playerStates,{'player-a':'live','player-b':'speaking'});
  speakers({openIdList:[]});assert.equal(v.playerStates['player-b'],'live');
  speakers({openIdList:['wx-b']});members({openIdList:['wx-a']});assert.deepEqual(v.playerStates,{'player-a':'live'});assert.equal(v.speakers,0);
  await v.leave();assert.deepEqual(v.playerStates,{});
  assert.deepEqual(requests.slice(1),[{id:'r',nonceStr:'n',openIdList:['wx-a']},{id:'r',nonceStr:'n',openIdList:[],leave:true}]);
});
test('member mapping coalesces changes and ignores stale roster and old room responses',async()=>{
  let members=(e:{openIdList:string[]})=>{};
  const pending:((ids:(string|null)[])=>void)[]=[];
  const v=new NativeVoice({
    ...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>o.success({openIdList:['a']}),exitVoIPChat:o=>o.success(),
    onVoIPChatMembersChanged:f=>members=f,
  },async()=>legacyTicket,()=>{},true,(_,body)=>body.leave?Promise.resolve([]):new Promise(r=>pending.push(r)));
  v.syncRoom('r',6);await v.join();
  members({openIdList:['a','b']});members({openIdList:['b','a']});
  assert.equal(pending.length,1);
  pending.shift()!(['stale']);await waitTurn();
  assert.deepEqual(v.playerStates,{});
  pending.shift()!(['friend','self']);await waitTurn();
  assert.deepEqual(v.playerStates,{friend:'live',self:'live'});
  members({openIdList:['a','b']});v.syncRoom(undefined,0);
  pending.shift()!(['self','wrong-room']);await waitTurn();
  assert.deepEqual(v.playerStates,{});
});
test('failed or legacy member resolution never trusts a ticket roster or breaks voice',async()=>{
  const v=new NativeVoice({
    ...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>o.success({openIdList:['wx-a']}),exitVoIPChat:o=>o.success(),
  },async()=>legacyTicket,()=>{},true,async()=>{throw Error('HTTP_404');});
  v.syncRoom('r',6);await v.join();assert.ok(v.joined);assert.deepEqual(v.playerStates,{});
  await v.leave();assert.equal(v.joined,false);
});
test('a late peer is resolved on one retry, then tags renew infrequently until interruption',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let interrupted=()=>{},joins=0,leaves=0;
  const v=new NativeVoice({
    ...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>o.success({openIdList:['wx-a','wx-b']}),
    onVoIPChatInterrupted:f=>interrupted=f,exitVoIPChat:o=>o.success(),
  },async()=>legacyTicket,()=>{},true,async(_,body)=>{
    if(body.leave){leaves++;return [];}
    joins++;return ['self',joins>1?'peer':null];
  });
  v.syncRoom('r',6);await v.join();
  assert.deepEqual(v.playerStates,{self:'live'});
  t.mock.timers.tick(1500);await waitTurn();
  assert.deepEqual(v.playerStates,{self:'live',peer:'live'});
  t.mock.timers.tick(44999);await waitTurn();assert.equal(joins,2);
  t.mock.timers.tick(1);await waitTurn();assert.equal(joins,3);
  interrupted();assert.equal(leaves,1);assert.deepEqual(v.playerStates,{});
  t.mock.timers.tick(45000);await waitTurn();assert.equal(joins,3);
});

test('missing privacy API blocks the microphone, signature request and voice call',async()=>{
  const calls:string[]=[];
  const v=new NativeVoice({
    authorize:o=>{calls.push('record');o.success();},
    joinVoIPChat:o=>{calls.push('join');o.success({});},
    exitVoIPChat:o=>{calls.push('exit');o.success();},
  },async()=>{calls.push('ticket');return legacyTicket;},()=>{});
  v.syncRoom('r',6);
  await assert.rejects(v.join(),/无法核验隐私授权/);
  assert.match(v.message,/无法核验隐私授权/);
  assert.deepEqual(calls,[]);
  assert.ok(!v.joined&&v.microphoneMuted&&!v.connecting);
});
test('privacy timeout and a late confirmation cannot request recording or a ticket',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let complete=()=>{},calls=0;
  const v=new NativeVoice({
    requirePrivacyAuthorize:o=>complete=o.success,
    authorize:o=>{calls++;o.success();},
    joinVoIPChat:o=>{calls++;o.success({});},
    exitVoIPChat:o=>o.success(),
  },async()=>{calls++;return legacyTicket;},()=>{});
  v.syncRoom('r',6);
  const rejected=assert.rejects(v.join(),/超时/);
  await waitTurn();t.mock.timers.tick(300001);await rejected;
  complete();await waitTurn();
  assert.equal(calls,0);assert.ok(!v.joined&&v.microphoneMuted);
});
test('voice refuses native join without an exit API and releases a late join after timeout',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let complete=()=>{},joins=0,exits=0;
  const wx:NativeVoiceRuntime={
    ...privacyGranted,authorize:o=>o.success(),
    joinVoIPChat:o=>{joins++;complete=()=>o.success({});},
  };
  const v=new NativeVoice(wx,async()=>legacyTicket,()=>{});
  v.syncRoom('r',6);
  await assert.rejects(v.join(),/无法安全退出/);
  assert.equal(joins,0);
  wx.exitVoIPChat=o=>{exits++;o.success();};
  const rejected=assert.rejects(v.join(),/超时/);
  await waitTurn();t.mock.timers.tick(15001);await rejected;
  assert.equal(exits,1);assert.ok(!v.joined&&v.microphoneMuted);
  complete();await waitTurn();
  assert.equal(exits,2);assert.ok(!v.joined&&v.microphoneMuted);
});

test('stale server voice presence re-attests without rejoining VoIP and preserves tags across transient errors',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:10_000});
  let tickets=0,joins=0,rejectMode:'none'|'network'|'identity'='none';
  const nonces:string[]=[];
  const v=new NativeVoice({
    ...privacyGranted,authorize:o=>o.success(),
    joinVoIPChat:o=>{joins++;o.success({openIdList:['wx-a','wx-b']});},
    exitVoIPChat:o=>o.success(),
  },async()=>{
    tickets++;
    return {groupId:'g',nonceStr:'n'+tickets,timeStamp:1,signature:'s'};
  },()=>{},true,async(_,body)=>{
    if(body.leave)return [];
    nonces.push(body.nonceStr);
    if(rejectMode==='network')throw Error('NETWORK_TIMEOUT');
    if(rejectMode==='identity'&&body.nonceStr==='n1')throw Error('WECHAT_VOICE_IDENTITY');
    return ['player-a','player-b'];
  });
  v.syncRoom('r',6);await v.join();
  assert.equal(joins,1);assert.equal(tickets,1);
  assert.deepEqual(v.playerStates,{'player-a':'live','player-b':'live'});

  // Transient network failure must keep resolved badges alive and retry in 5s.
  rejectMode='network';
  t.mock.timers.tick(45_000);await waitTurn();
  assert.deepEqual(v.playerStates,{'player-a':'live','player-b':'live'});
  assert.equal(tickets,1);
  rejectMode='none';
  t.mock.timers.tick(5_000);await waitTurn();
  assert.deepEqual(v.playerStates,{'player-a':'live','player-b':'live'});

  // Expired/restarted server presence (403 WECHAT_VOICE_IDENTITY) must re-attest
  // a fresh nonce via ticket() without rejoining wx.joinVoIPChat and recover tags immediately.
  rejectMode='identity';
  t.mock.timers.tick(45_000);await waitTurn();await waitTurn();
  assert.equal(joins,1);
  assert.equal(tickets,2);
  assert.deepEqual(nonces.slice(-2),['n1','n2']);
  assert.deepEqual(v.playerStates,{'player-a':'live','player-b':'live'});
  await v.leave();
});

test('rebind on WECHAT_VOICE_IDENTITY obeys a 60s cooldown and clears badges on persistent refusal',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:10_000});
  let tickets=0,failIdentity=false;
  const v=new NativeVoice({
    ...privacyGranted,authorize:o=>o.success(),
    joinVoIPChat:o=>o.success({openIdList:['wx-a','wx-b']}),
    exitVoIPChat:o=>o.success(),
  },async()=>{
    tickets++;
    return {groupId:'g',nonceStr:'n'+tickets,timeStamp:1,signature:'s'};
  },()=>{},true,async(_,body)=>{
    if(body.leave)return [];
    if(failIdentity)throw Error('WECHAT_VOICE_IDENTITY');
    return ['player-a','player-b'];
  });
  v.syncRoom('r',6);await v.join();
  assert.deepEqual(v.playerStates,{'player-a':'live','player-b':'live'});
  failIdentity=true;
  t.mock.timers.tick(45_000);await waitTurn();await waitTurn();
  assert.equal(tickets,2);
  assert.deepEqual(v.playerStates,{});
  // Next 45s retry is still inside the 60s cooldown window — must not call ticket() again.
  t.mock.timers.tick(45_000);await waitTurn();
  assert.equal(tickets,2);
  await v.leave();
});

test('delayed native unmute cannot outlive release, interruption or host mute',async()=>{
 for(const stop of ['release','host','hide']){
  const writes:boolean[]=[];
  let ack=()=>{};
  const v=new NativeVoice({...privacyGranted,authorize:o=>o.success(),joinVoIPChat:o=>o.success({}),
   updateVoIPChatMuteConfig:o=>{
    writes.push(o.muteConfig.muteMicrophone);
    if(o.muteConfig.muteMicrophone)o.success();else ack=()=>o.success();
   },exitVoIPChat:o=>o.success()},async()=>({groupId:'g',nonceStr:'n',timeStamp:1,signature:'s'}),()=>{});
  v.syncRoom('r',6);await v.setMicMode('hold');await v.join();
  await assert.rejects(v.toggleMicrophone(),/按住/);
  const pressed=v.setMicrophoneMuted(false);
  const released=stop==='host'?v.setMicMode('listen'):stop==='hide'?v.foreground(false):v.setMicrophoneMuted(true);
  ack();await Promise.all([pressed,released]);
  assert.equal(v.microphoneMuted,true,stop);
  if(stop!=='hide')assert.deepEqual(writes,[true,false,true]);
  if(stop==='host'){
   await assert.rejects(v.toggleMicrophone(),/收听/);
   await v.setMicrophoneMuted(false);assert.equal(v.microphoneMuted,true);
  }
  await v.leave();
 }
});
