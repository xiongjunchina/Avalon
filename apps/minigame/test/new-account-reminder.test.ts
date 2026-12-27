import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {runInNewContext} from 'node:vm';
import {hitTest} from '../src/ui/layout.js';
import {parityFixture,parityPlayerData} from '../scripts/parity-fixture.js';
import {defaultSettings} from '@avalon/contracts';

const root=new URL('../src/',import.meta.url);
async function bundleMain(realPaint=false){
  const source=await readFile(new URL('main.ts',root),'utf8');
  const testEntry=`
    globalThis.__entryTest={model,select,get room(){return room},get layout(){return lastPaintLayout},connect,
      showResult(played){connection?.stop();room=played;navigate('game');},
      async inspectReplay(id){
        await playerPanel.openReplay(id);
        await playerPanel.handle('details:metadata',async()=>undefined);
        navigate('player');
        scroll=Number.MAX_SAFE_INTEGER;
        render();
        return rows;
      }
    };
  `;
  const bundle=await build({stdin:{contents:source+'\n;'+testEntry,resolveDir:new URL('.',root).pathname,sourcefile:'main.ts',loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent',define:{__AVALON_VERSION__:'"9.8.7"',__MINIGAME_API_BASE_URL__:'"https://fixture.invalid"',__MINIGAME_PERF_HUD__:'false'},plugins:realPaint?[]:[{name:'paint-only',setup(b){b.onResolve({filter:/ui\/widgets\.js$/},()=>({path:'paint-only',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const hitTest=()=>undefined;export const renderScreen=(model)=>{globalThis.__painted=model;return []};',loader:'js'}));}}]});
  return bundle.outputFiles[0].text;
}
function fixture(source:string,{automatic=true,newlyCreated=true,invite,existing=false,hasPassphrase=false,mustChangePassphrase=false}:{automatic?:boolean;newlyCreated?:boolean;invite?:string;existing?:boolean;hasPassphrase?:boolean;mustChangePassphrase?:boolean}={}){
  const user={id:'00000000-0000-4000-8000-000000000001',nickname:'新朋友',playerCode:'123456',avatar:'leaf',hasPassphrase,mustChangePassphrase};
  const stored=new Map<string,unknown>(),calls:{path:string;data:any}[]=[];
  const room={id:'00000000-0000-4000-8000-000000000002',code:'654321',hostId:user.id,viewerId:user.id,version:1,phase:'waiting',settings:{...defaultSettings},acceptingNewMembers:true,members:[{...user,seat:1,ready:false,online:true}],game:null};
  const old={...room,id:'00000000-0000-4000-8000-000000000003',code:'111111',inviteKey:'old-key'};
  if(existing)stored.set('avalon_minigame_session','old-session');
  let confirm:((event:{value:string})=>void)|undefined;
  const gradient=()=>({addColorStop(){}});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient,measureText:(text:string)=>({width:text.length*8})} as any,{get:(target,key)=>key in target?target[key]:()=>{}});
  const runtime:any={createCanvas:()=>({getContext:()=>ctx}),getSystemInfoSync:()=>({screenWidth:393,screenHeight:844,pixelRatio:1,safeArea:{top:44,bottom:810}}),
    getStorageSync:(k:string)=>stored.get(k),setStorageSync:(k:string,v:unknown)=>stored.set(k,v),removeStorageSync:(k:string)=>stored.delete(k),
    getAccountInfoSync:()=>({miniProgram:{envVersion:'trial'}}),getLaunchOptionsSync:()=>({query:{invite}}),onShow(fn:any){runtime.show=fn;},onHide(fn:any){runtime.hide=fn;},onShareAppMessage(fn:any){runtime.friendCard=fn;},
    onShareTimeline(fn:any){runtime.timelineCard=fn;},showShareMenu(opts:any){runtime.menus=opts.menus;},
    shareAppMessage(card:any){runtime.directCard=card;},
    showKeyboard(){},hideKeyboard(){},onKeyboardConfirm(fn:typeof confirm){confirm=fn;},offKeyboardConfirm(){confirm=undefined;},
    connectSocket:()=>({onOpen(fn:any){runtime.openSocket=fn;},onMessage(fn:any){runtime.message=fn;},onClose(){},onError(){},close(){},send(){}}),
    request(o:any){const path=new URL(o.url).pathname;calls.push({path,data:o.data});let data:unknown;
      if(path.endsWith('/sessions/minigame')){
        if(newlyCreated&&o.data.nickname)user.nickname=o.data.nickname;
        data={user:{...user},token:'new-session',newlyCreated};
      }else if(path.endsWith('/me')&&o.method==='PATCH'){
        assert.equal(o.header['X-Avalon-User'],user.id);
        assert.equal(o.header.Authorization,'Bearer new-session');
        if(runtime.rejectAvatar){o.success({statusCode:400,data:{error:'INVALID_AVATAR'}});return;}
        Object.assign(user,o.data);data={user:{...user}};
      }
      else if(path.endsWith('/system/announcement'))data={announcement:{enabled:false,text:''},freeAccessMode:true};
      else if(path.endsWith('/me/passphrase')){assert.equal(o.data.expectedUserId,user.id);assert.equal(o.data.passphrase,'Chosen987!');user.hasPassphrase=true;data={user:{...user}};}
      else if(path.endsWith('/sessions/refresh'))data={user};
      else if(path.endsWith('/me'))data={user:{...user},roomId:existing?old.id:null};
      else if(runtime.created && path.endsWith('/rooms/'+runtime.created.id))data={room:runtime.created};
      else if(runtime.replay && path.endsWith('/games/'+runtime.replay.id+'/replay'))data=runtime.replay;
      else if(path.endsWith('/rooms/'+old.id) && runtime.oldClosed){o.success({statusCode:409,data:{error:'ROOM_CLOSED'}});return;}
      else if(path.endsWith('/rooms/'+old.id))data={room:old};
      else if(path.endsWith('/rooms/join') && runtime.joinError && !o.data.switchFrom?.confirmed){
        o.success({statusCode:409,data:{error:runtime.joinError}});return;
      }
      else if(path.endsWith('/friends'))data={friends:[]};
      else if(path.endsWith('/rooms/join')||path.endsWith('/rooms/'+room.id)){if(o.data?.key)Object.assign(room,{inviteKey:o.data.key});data={room};}
      else if(path.endsWith('/minigame/socket-ticket'))data={ticket:'local-fixture-ticket'};
      else throw Error('Unexpected request '+path);
      o.success({statusCode:200,data});
    }};
  const events:string[]=[];
  runtime.requirePrivacyAuthorize=(o:any)=>{events.push('privacy');o.success();};
  const enableLogin=()=>runtime.login=(o:any)=>{events.push('login');o.success({code:'fixture-wechat'});};
  if(automatic)enableLogin();
  const sandbox:any={wx:runtime,URL,console,setTimeout,clearTimeout,performance};runInNewContext(source,sandbox);
  return {old,get painted(){return sandbox.__painted;},app:sandbox.__entryTest,stored,calls,enableLogin,runtime,events,input:async(id:string,value:string)=>{const pending=sandbox.__entryTest.select(id);confirm!({value});await pending;},settle:()=>new Promise(resolve=>setTimeout(resolve,30))};
}

test('a truly new ID may skip the reminder or save/cancel setup and continue its original create/join destination once',async()=>{
  const source=await bundleMain();
  for(const [intent,action] of [['create','later'],['create','cancel'],['join','save']] as const){
    const f=fixture(source,{automatic:false});await f.settle();f.enableLogin();
    await f.app.select(intent);await f.app.select('registration:custom');
    await f.input('input:nickname','新朋友');await f.app.select('registration:confirm');
    await f.app.select('consent:toggle');await f.app.select('login');
    assert.deepEqual(f.events,['privacy','login']);
    assert.equal(f.calls.find(c=>c.path.endsWith('/sessions/minigame'))!.data.intent,'register');
    assert.equal(f.app.model().web.document.kind,'passphrase-reminder');
    assert.ok(f.app.model().rows.some((r:any)=>r.text.includes('恢复')&&r.text.includes('设备')));
    if(action==='later')await f.app.select('newAccount:later');
    else{
      await f.app.select('newAccount:now');assert.equal(f.app.model().web.document.passphrase.forced,false);
      if(action==='cancel')await f.app.select('passphrase:cancel');
      else{await f.input('passphrase:input','Chosen987!');await f.input('passphrase:confirm','Chosen987!');await f.app.select('passphrase:submit');}
    }
    assert.equal(f.app.model().web.document.kind,intent==='create'?'settings':'join');
    assert.equal(f.calls.filter(c=>c.path.endsWith('/sessions/minigame')).length,1);
    assert.equal(f.calls.filter(c=>c.path.endsWith('/me/passphrase')).length,action==='save'?1:0);
    assert.ok(!JSON.stringify([...f.stored.values()]).includes('Chosen987!'));
  }
});
async function accept(f:ReturnType<typeof fixture>,id='loginOpen'){
  await f.app.select(id);await f.app.select('consent:toggle');await f.app.select('login');
}
test('consented registration preserves an invitation and existing accounts do not receive the reminder',async()=>{
  const source=await bundleMain(),f=fixture(source,{invite:'fixture-invite'});await f.settle();
  assert.deepEqual(f.events,[]);assert.equal(f.calls.some(c=>c.path.endsWith('/rooms/join')),false);
  await accept(f,'invitation');
  assert.equal(f.app.model().web.document.kind,'passphrase-reminder');
  assert.equal(f.calls.filter(c=>c.path.endsWith('/rooms/join')).length,0);
  await f.app.select('newAccount:later');await f.settle();
  assert.equal(f.calls.filter(c=>c.path.endsWith('/rooms/join')).length,1);
  assert.equal(f.calls.find(c=>c.path.endsWith('/rooms/join'))!.data.key,'fixture-invite');
  assert.equal(f.app.model().web.page,'table');
  const practice=fixture(source);await practice.settle();await accept(practice);
  await practice.app.select('newAccount:now');await practice.app.select('passphrase:cancel');await practice.app.select('practice');
  assert.equal(practice.app.model().web.practice,true);
  assert.equal(practice.calls.filter(c=>c.path.endsWith('/sessions/minigame')).length,1);
  for(const opts of [{newlyCreated:false},{newlyCreated:true,hasPassphrase:true},{newlyCreated:true,mustChangePassphrase:true}]){
    const other=fixture(source,opts);await other.settle();await accept(other);
    assert.notEqual(other.app.model().web.document?.kind,'passphrase-reminder');
    if(opts.mustChangePassphrase)assert.equal(other.app.model().web.document?.passphrase?.forced,true);
  }
});

test('first visit, reading rules and solo play do not trigger a WeChat identity request',async()=>{
  const source=await bundleMain();
  for(const action of ['guide','practice']){
    const f=fixture(source);await f.settle();
    assert.equal(f.app.model().web.guestHome,true);
    await f.app.select(action);await f.settle();
    assert.deepEqual(f.events,[]);
    assert.ok(!f.calls.some(c=>c.path.includes('/sessions/')));
  }
});

test('unchecked, closed, unavailable and refused privacy flows cannot register or save a session',async()=>{
  const source=await bundleMain();
  for(const action of ['unchecked','close','switch','unavailable','refused']){
    const f=fixture(source);await f.settle();await f.app.select('create');
    if(action!=='unchecked')await f.app.select('consent:toggle');
    if(action==='close'){await f.app.select('authClose');await f.app.select('join');}
    if(action==='switch'){await f.app.select('auth:switch');await f.app.select('auth:create');}
    if(action==='unavailable')delete f.runtime.requirePrivacyAuthorize;
    if(action==='refused')f.runtime.requirePrivacyAuthorize=(o:any)=>o.fail({});
    await f.app.select('login');
    assert.equal(f.app.model().web.loginAccepted,false,action);
    assert.ok(f.app.model().rows.some((row:any)=>row.id==='error'),action);
    assert.deepEqual(f.events,[],action);
    assert.equal(f.calls.some(c=>c.path.includes('/sessions/')),false,action);
    assert.equal(f.stored.has('avalon_minigame_session'),false,action);
  }
});

test('switch-account dialog reflects consent and discards it on close without modifying the active session',async()=>{
  const f=fixture(await bundleMain(),{newlyCreated:false});await f.settle();await accept(f);
  await f.app.select('switch');await f.app.select('auth:create');
  assert.equal(f.app.model().web.loginAccepted,false);
  await f.app.select('consent:toggle');
  assert.equal(f.app.model().web.loginAccepted,true);
  await f.app.select('auxiliaryClose');
  assert.equal(f.app.model().web.loginAccepted,false);
  assert.equal(f.stored.get('avalon_minigame_session'),'new-session');
  assert.deepEqual(f.events,['privacy','login']);
});

test('an in-flight login cannot be sent twice or advance until WeChat approves',async()=>{
  const f=fixture(await bundleMain());await f.settle();
  let approve!:()=>void;
  f.runtime.requirePrivacyAuthorize=(o:any)=>{approve=o.success;};
  await f.app.select('join');await f.app.select('consent:toggle');
  const pending=f.app.select('login');await f.app.select('login');
  assert.deepEqual(f.events,[]);
  assert.ok(!f.calls.some(c=>c.path.includes('/sessions/')));
  approve();await pending;
  assert.equal(f.calls.filter(c=>c.path.endsWith('/sessions/minigame')).length,1);
  assert.equal(f.app.model().web.document.kind,'passphrase-reminder');
});

test('numeric legacy shares never follow a recycled number or switch the current seat',async()=>{
  const f=fixture(await bundleMain(),{existing:true,invite:'654321'});
  await f.settle();
  f.runtime.hide();f.runtime.show({query:{invite:'%36%35%34%33%32%31'}});await f.settle();
  assert.equal(f.calls.filter(c=>c.path.endsWith('/rooms/join')).length,0);
  assert.equal(f.app.room.id,f.old.id);
});

test('WeChat cold card wins over resume, warm repeat after creating a new room and same-room re-entry',async()=>{
  const f=fixture(await bundleMain(),{existing:true,invite:'friend-key'});
  const open=()=>f.runtime.show({query:{invite:'friend-key'}});
  open();await f.settle();
  const joins=()=>f.calls.filter(c=>c.path.endsWith('/rooms/join'));
  assert.equal(f.app.room.code,'654321');
  assert.equal(joins().length,1);
  assert.equal(joins()[0]!.data.switchFrom.id,f.old.id);
  assert.equal(joins()[0]!.data.switchFrom.confirmed,false);
  f.runtime.hide();open();await f.settle();
  assert.equal(joins().length,1);
  const created={...f.old,id:'00000000-0000-4000-8000-000000000004',code:'222222'};
  f.runtime.created=created;
  f.app.connect(created);
  f.runtime.hide();open();open();await f.settle();
  assert.equal(joins().length,2);
  assert.equal(joins()[1]!.data.switchFrom.id,created.id);
  assert.equal(f.app.room.code,'654321');
  f.runtime.hide();f.runtime.show({query:{}});await f.settle();
  assert.equal(joins().length,2);
});

test('a stale seat is refreshed once, and a lost success response recovers without leaving again',async()=>{
  const source=await bundleMain();
  for (const lost of [false,true]) {
    const f=fixture(source,{existing:true});
    await f.settle();
    const real=f.runtime.request.bind(f.runtime);
    const actual={...f.old,id:'00000000-0000-4000-8000-000000000005',code:'555555',inviteKey:lost?'new-key':'stale'};
    let attempts=0;
    f.runtime.request=(o:any)=>{
      const path=new URL(o.url).pathname;
      if(path.endsWith('/me'))return o.success({statusCode:200,data:{user:{id:f.old.viewerId},roomId:actual.id}});
      if(path.endsWith('/rooms/'+actual.id))return o.success({statusCode:200,data:{room:actual}});
      if(path.endsWith('/rooms/join')){
        if(++attempts===1){
          if(lost)return o.fail({errMsg:'request:fail timeout'});
          return o.success({statusCode:409,data:{error:'ALREADY_IN_ROOM'}});
        }
        assert.equal(o.data.switchFrom.id,actual.id);
        assert.equal(o.data.switchFrom.confirmed,false);
      }
      return real(o);
    };
    f.runtime.hide();f.runtime.show({query:{invite:'new-key'}});await f.settle();
    assert.equal(f.app.room.inviteKey,'new-key');
    assert.equal(attempts,lost?1:2);
  }
});

test('another occupied room offers one explicit switch and cancel keeps the original seat',async()=>{
  const f=fixture(await bundleMain(),{existing:true});
  await f.settle();
  const open=()=>f.runtime.show({query:{invite:'another-key'}});
  f.runtime.joinError='ROOM_SWITCH_CONFIRM';
  open();await f.settle();
  assert.equal(f.app.model().web.document.kind,'confirm');
  await f.app.select('confirm:no');
  assert.equal(f.app.room.id,f.old.id);
  open();await f.settle();
  await f.app.select('confirm:yes');await f.settle();
  assert.equal(f.app.room.code,'654321');
  assert.equal(f.calls.filter(c=>c.path.endsWith('/rooms/join')).at(-1)?.data.switchFrom.confirmed,true);
});

test('failed cold invite keeps the old room and explains the failure',async()=>{
  const f=fixture(await bundleMain(),{existing:true,invite:'full-key'});
  f.runtime.joinError='ROOM_FULL';await f.settle();
  assert.equal(f.app.room.id,f.old.id);
  assert.ok(f.app.model().rows.some((r:any)=>r.text.includes('已满')));
});

test('scrolled replay metadata copies the full ID only after a tap and reports clipboard success and failure',async()=>{
  const f=fixture(await bundleMain(true),{existing:true});
  await f.settle();
  const replay=f.runtime.replay=parityPlayerData().replay;
  const writes:string[]=[];
  f.runtime.setClipboardData=({data,success}:any)=>{writes.push(data);success();};
  const hits=await f.app.inspectReplay(replay.id);
  const uid=hits.find((hit:any)=>hit.id==='replay-uid');
  assert.ok(uid && uid.height>=44 && uid.width>200);
  assert.equal(hitTest(hits,uid.x+uid.width-36,uid.y+18)?.id,uid.id);
  assert.equal(hitTest(hits,uid.x+18,uid.y+40)?.id,uid.id);
  assert.equal(uid.lines.join(''),replay.id);
  assert.deepEqual(writes,[]);
  await f.app.select(uid.id);
  assert.deepEqual(writes,[replay.id]);
  const feedback=()=>f.app.model().rows.find((r:any)=>['error','notice'].includes(r.id))?.text;
  assert.match(feedback(),/对局编号已复制/);
  f.runtime.setClipboardData=({fail}:any)=>fail();
  await f.app.select(uid.id);
  assert.match(feedback(),/复制失败/);
  delete f.runtime.setClipboardData;
  await f.app.select('copyReplayId:'+replay.id);
  assert.match(feedback(),/复制失败/);
});

test('WeChat card still joins when the old room closes between session lookup and resume',async()=>{
  const f=fixture(await bundleMain(),{existing:true,invite:'friend-key'});
  f.runtime.oldClosed=true;
  await f.settle();
  assert.equal(f.app.room?.code,'654321');
  const join=f.calls.find(c=>c.path.endsWith('/rooms/join'))!;
  assert.equal(join.data.switchFrom,undefined);
});

test('room copy actions report native result, separate the invite URL and copy only QQ digits',async()=>{
  const f=fixture(await bundleMain(true),{existing:true});await f.settle();
  const writes:string[]=[];
  f.runtime.setClipboardData=({data,success}:any)=>{writes.push(data);success();};
  for(const id of ['copyRoom','copyRoomCode','copyRoomLink','copyAdminQQ'])await f.app.select(id);
  assert.deepEqual(writes.slice(0,2),['111111','111111']);
  assert.match(writes[2]!,/^https:.*old-key/);assert.equal(writes[3],'378266375');
  const feedback=()=>f.app.model().rows.find((r:any)=>['error','notice'].includes(r.id))?.text;
  assert.match(feedback(),/管理员 QQ已复制/);
  await f.app.select('copyVersion');
  assert.equal(writes[4],'嘻游 · 谁是真悟空 微信小游戏 v9.8.7 · 体验版');
  assert.match(feedback(),/版本信息已复制/);
  f.runtime.setClipboardData=({fail}:any)=>fail();await f.app.select('copyRoom');
  assert.match(feedback(),/复制失败/);
});

test('tapping the result reads the player role and verdict in Chinese',async t=>{
  const f=fixture(await bundleMain(true),{existing:true});await f.settle();
  const {room}=parityFixture('result');
  const id=f.app.room.hostId;
  room.game.revealedRoles={...room.game.revealedRoles,[id]:'merlin'};
  t.after(()=>f.runtime.hide());
  f.app.showResult(room);
  await f.app.select('ended:details');
  const copy=f.app.model().rows.map((r:any)=>r.text).join(' ');
  assert.match(copy,/蓝方获胜/);assert.match(copy,/我的底牌：孙悟空/);
  assert.doesNotMatch(copy,/merlin|survived/);
});

test('WeChat menus use the current lobby, never retain an earlier invitation and never share private game state',async()=>{
  const source=await bundleMain();
  const guest=fixture(source);await guest.settle();
  assert.deepEqual([...guest.runtime.menus],['shareAppMessage','shareTimeline']);
  assert.equal(guest.runtime.friendCard().query,undefined);
  assert.equal(guest.runtime.timelineCard().query,undefined);
  const f=fixture(source,{existing:true});await f.settle();
  assert.equal(f.runtime.friendCard().query,'invite=old-key');
  f.runtime.show({query:{invite:'next/key+123'}});await f.settle();
  const card=f.runtime.friendCard();
  assert.equal(card.query,'invite=next%2Fkey%2B123');
  assert.match(card.title,/654321/);
  await f.app.select('share');
  assert.deepEqual(f.runtime.directCard,card);
  assert.doesNotMatch(JSON.stringify(f.runtime.timelineCard()),/invite|654321|next|old-key|新朋友/);
  f.app.showResult(parityFixture('mission').room);
  assert.doesNotMatch(JSON.stringify(f.runtime.friendCard()),/invite|123456|654321|next|old-key|新朋友/);
  assert.match(f.runtime.friendCard().imageUrl,/^art\/home\/.*\.jpg$/);
});

test('live socket settlements reach the WeChat table once and hide on backgrounding', async () => {
  const source=await bundleMain();
  for (const pass of [true,false]) {
    const f=fixture(source,{existing:true});await f.settle();
    f.runtime.openSocket();
    const { room }=parityFixture('vote');
    let version=2;
    const send=()=>f.runtime.message({data:JSON.stringify({type:'snapshot',room:{
      ...room, id:f.old.id, viewerId:f.old.viewerId, version:version++,
    }})});
    send();
    assert.equal(f.painted.web.voteFrame,undefined);
    const g=room.game;
    g.phase=pass?'mission':'proposing';
    g.rounds[0].vote={approvals:pass?4:3,rejections:pass?2:3,passed:pass};
    if(!pass){g.captainId=room.members[1].id;g.rejectionCount=1;}
    send();
    const stamp=f.painted.web.voteFrame.stamp;
    assert.equal(stamp.title,pass?'组队通过':'流局');
    assert.equal(f.painted.web.page,'table');
    send();
    assert.equal(f.painted.web.voteFrame.stamp,stamp);
    f.runtime.hide();f.runtime.show();await f.settle();
    assert.equal(f.painted.web.voteFrame,undefined);
  }
});

function profileRuntime(f:ReturnType<typeof fixture>,needsPrivacy=false) {
  const buttons:{style:any;tap:(res:any)=>void;removed:boolean}[]=[];
  f.runtime.getPrivacySetting=(o:any)=>o.success({needAuthorization:needsPrivacy});
  f.runtime.createUserInfoButton=(o:any)=>{
    assert.equal(o.withCredentials,false);
    const native={style:o.style,tap:(_res:any)=>{},removed:false};
    buttons.push(native);
    return {onTap(cb:any){native.tap=cb;},destroy(){native.removed=true;}};
  };
  return buttons;
}
const avatar='https://thirdwx.qlogo.cn/fixture';
const wechatInfo={userInfo:{nickName:'云中客',avatarUrl:avatar}};
const avatarRequests=(f:ReturnType<typeof fixture>)=>f.calls.filter(c=>c.path.endsWith('/me')&&c.data?.avatar);

test('registration uses a real native button over the WeChat row, previews one profile and saves only after new login',async()=>{
  const f=fixture(await bundleMain(true),{invite:'profile-invite'});
  await f.settle();
  const buttons=profileRuntime(f,true);
  await f.app.select('invitation');
  const row=(id:string)=>f.app.layout.nodes.find((n:any)=>n.id==='registration:'+id);
  assert.equal(row('skip').selected,true);
  assert.equal(row('wechat').badge,'推荐');
  assert.equal(buttons.length,0);
  assert.deepEqual(f.events,[]);
  await f.app.select('registration:wechat');
  assert.deepEqual(f.events,['privacy']);
  const button=buttons.at(-1)!;
  assert.equal(button.style.top,row('wechat').y);
  assert.equal(button.style.left,row('wechat').x);
  assert.equal(button.style.width,row('wechat').width);
  assert.equal(button.style.height,row('wechat').height);
  button.tap(wechatInfo);
  assert.equal(row('wechat').image,avatar);
  assert.equal(row('wechat').detail,'云中客');
  assert.equal(row('wechat').selected,true);
  assert.equal(row('skip').selected,false);
  assert.equal(f.app.model().web.loginAccepted,false);
  assert.equal(f.calls.some(c=>c.path.includes('/sessions/')),false);
  assert.ok(!JSON.stringify([...f.stored]).includes('云中客'));
  await f.app.select('consent:toggle');await f.app.select('login');
  assert.equal(buttons.every(b=>b.removed),true);
  const logins=f.calls.filter(c=>c.path.endsWith('/sessions/minigame'));
  assert.equal(logins.length,1);
  assert.deepEqual(Object.keys(logins[0]!.data).sort(),['code','intent','nickname']);
  assert.equal(logins[0]!.data.nickname,'云中客');
  assert.equal(avatarRequests(f).length,1);
  assert.equal(avatarRequests(f)[0]!.data.wechatAvatarUrl,avatar);
  assert.equal(avatarRequests(f)[0]!.data.avatarUrl,null);
  assert.equal(f.app.model().web.document.user.wechatAvatarUrl,avatar);
  await f.app.select('newAccount:later');
  assert.equal(f.calls.filter(c=>c.path.endsWith('/rooms/join')).length,1);
});

test('native refusal, stale callbacks, manual edits, cancel, skip and closing do not leak a draft to another login',async()=>{
  const f=fixture(await bundleMain());await f.settle();
  const buttons=profileRuntime(f);
  await f.app.select('loginOpen');
  assert.deepEqual(f.events,[]);
  buttons.at(-1)!.tap({});
  assert.equal(f.app.model().web.document.loginSelection,undefined);
  assert.ok(f.app.model().rows.some((r:any)=>r.id==='error'));
  buttons.at(-1)!.tap(wechatInfo);
  const stale=buttons.at(-1)!;
  await f.app.select('registration:custom');
  assert.equal(stale.removed,true);
  assert.equal(f.app.model().web.document.profileDraft.nickname,'云中客');
  await f.input('input:nickname','改过的名字');
  await f.app.select('registration:cancel');
  assert.equal(f.app.model().web.document.profileDraft.nickname,'云中客');
  await f.app.select('registration:skip');
  assert.equal(f.app.model().web.document.profileDraft,undefined);
  stale.tap(wechatInfo);
  assert.equal(f.app.model().web.document.profileDraft,undefined);
  for(const close of ['auth:switch','authClose']){
    const button=buttons.at(-1)!;button.tap(wechatInfo);
    await f.app.select(close);
    assert.ok(buttons.every(b=>b.removed));
    await f.app.select(close==='auth:switch'?'auth:create':'loginOpen');
    button.tap(wechatInfo);
    assert.equal(f.app.model().web.document.profileDraft,undefined);
  }
  await f.app.select('consent:toggle');await f.app.select('login');
  assert.equal(avatarRequests(f).length,0);
  assert.equal(f.calls.find(c=>c.path.endsWith('/sessions/minigame'))!.data.nickname,undefined);
});

test('custom nickname and preset avatar are staged locally and never overwrite a returning player',async()=>{
  const source=await bundleMain();
  for(const newlyCreated of [false,true]){
    const f=fixture(source,{newlyCreated});await f.settle();
    await f.app.select('create');await f.app.select('registration:custom');
    await f.input('input:nickname','  小白龙  ');
    for(const group of ['chibi','treasures','beasts']){
      await f.app.select('profile:category:'+group);
      assert.equal(f.app.layout.nodes.filter((n:any)=>n.id.startsWith('profile:builtin:')).length,10);
    }
    const choice=f.app.layout.nodes.find((n:any)=>n.id.startsWith('profile:builtin:'));
    await f.app.select(choice.id);await f.app.select('registration:confirm');
    const selected=f.app.layout.nodes.find((n:any)=>n.id==='registration:custom');
    assert.equal(selected.selected,true);
    assert.equal(selected.image,choice.image);
    assert.equal(selected.detail,'小白龙');
    assert.deepEqual(f.events,[]);
    assert.equal(avatarRequests(f).length,0);
    await f.app.select('consent:toggle');await f.app.select('login');
    assert.equal(avatarRequests(f).length,newlyCreated?1:0);
    if(newlyCreated){
      assert.equal(avatarRequests(f)[0]!.data.avatarUrl,choice.image);
      assert.equal(avatarRequests(f)[0]!.data.wechatAvatarUrl,null);
    }else{
      assert.ok(!JSON.stringify([...f.stored]).includes('小白龙'));
      assert.equal(f.app.model().web.document.kind,'settings');
    }
  }
});

test('avatar failure after registration cannot repeat login or interrupt the original join destination',async()=>{
  const f=fixture(await bundleMain());await f.settle();
  const buttons=profileRuntime(f);f.runtime.rejectAvatar=true;
  await f.app.select('join');buttons.at(-1)!.tap(wechatInfo);
  await f.app.select('consent:toggle');await f.app.select('login');
  assert.equal(f.app.model().web.document.kind,'passphrase-reminder');
  assert.ok(f.app.layout.nodes.find((n:any)=>n.id==='newAccount:avatarWarning')?.text.includes('个人中心'));
  await f.app.select('newAccount:later');
  assert.equal(f.app.model().web.document.kind,'join');
  assert.equal(f.calls.filter(c=>c.path.endsWith('/sessions/minigame')).length,1);
  assert.equal(avatarRequests(f).length,1);
});

test('missing native support and rejected optional privacy leave a usable guest form without side effects',async()=>{
  const f=fixture(await bundleMain());await f.settle();
  await f.app.select('loginOpen');await f.app.select('registration:wechat');
  assert.ok(f.app.model().rows.some((r:any)=>r.text.includes('不支持')));
  const buttons=profileRuntime(f,true);
  f.runtime.requirePrivacyAuthorize=(o:any)=>o.fail({});
  await f.app.select('registration:wechat');
  assert.equal(buttons.length,0);
  assert.ok(f.app.model().rows.some((r:any)=>r.text.includes('取消资料授权')));
  assert.equal(f.calls.some(c=>c.path.includes('/sessions/')),false);
  await f.app.select('registration:custom');
  assert.ok(f.app.layout.nodes.some((n:any)=>n.id==='input:nickname'));
});

test('photo replaces WeChat avatar, uses returned automatic nickname and sends no image on the login route',async()=>{
  const f=fixture(await bundleMain());await f.settle();
  const buttons=profileRuntime(f);
  await f.app.select('loginOpen');buttons.at(-1)!.tap(wechatInfo);
  await f.app.select('registration:custom');
  f.runtime.createImage=()=>({width:320,height:240,onload:()=>{},set src(_path:string){this.onload();}});
  f.runtime.createCanvas=()=>({getContext:()=>({drawImage(){}}),toTempFilePathSync:()=>'fixture.jpg'});
  f.runtime.getFileSystemManager=()=>({readFileSync:()=> 'AAAA'});
  f.runtime.chooseImage=(o:any)=>o.fail({errMsg:'chooseImage:fail cancel'});
  await f.app.select('registration:upload');
  assert.equal(f.app.model().web.document.profileDraft.wechatAvatarUrl,avatar);
  f.runtime.chooseImage=(o:any)=>o.success({tempFilePaths:['fixture.png']});
  await f.app.select('registration:upload');
  await f.input('input:nickname','');
  await f.app.select('registration:confirm');
  await f.app.select('consent:toggle');await f.app.select('login');
  const login=f.calls.find(c=>c.path.endsWith('/sessions/minigame'))!;
  assert.deepEqual(Object.keys(login.data).sort(),['code','intent']);
  const saved=avatarRequests(f)[0]!.data;
  assert.equal(saved.avatarUrl,'data:image/jpeg;base64,AAAA');
  assert.equal(saved.wechatAvatarUrl,null);
  assert.equal(saved.nickname,'新朋友');
  assert.ok(!JSON.stringify([...f.stored]).includes('base64'));
});

test('an oversized WeChat nickname must be edited before login and a closed dialog ignores a late privacy callback',async()=>{
  const f=fixture(await bundleMain());await f.settle();
  const buttons=profileRuntime(f);
  let late!:()=>void;
  f.runtime.getPrivacySetting=(o:any)=>{late=()=>o.success({needAuthorization:false});};
  await f.app.select('loginOpen');await f.app.select('authClose');
  late();assert.equal(buttons.length,0);
  await f.app.select('loginOpen');late();
  buttons.at(-1)!.tap({userInfo:{nickName:'云'.repeat(21),avatarUrl:avatar}});
  await f.app.select('consent:toggle');await f.app.select('login');
  assert.ok(!f.calls.some(c=>c.path.includes('/sessions/')));
  assert.ok(f.app.model().rows.some((r:any)=>r.text.includes('20')));
  await f.app.select('registration:custom');await f.input('input:nickname','白云');
  await f.app.select('registration:confirm');await f.app.select('login');
  assert.equal(avatarRequests(f)[0]!.data.nickname,'白云');
  assert.equal(avatarRequests(f)[0]!.data.wechatAvatarUrl,avatar);
});
