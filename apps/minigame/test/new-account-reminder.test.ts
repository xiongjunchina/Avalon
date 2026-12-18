import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {runInNewContext} from 'node:vm';
import {defaultSettings} from '@avalon/contracts';

const root=new URL('../src/',import.meta.url);
async function bundleMain(){
  const source=await readFile(new URL('main.ts',root),'utf8');
  const bundle=await build({stdin:{contents:source+'\n;globalThis.__entryTest={model,select};',resolveDir:new URL('.',root).pathname,sourcefile:'main.ts',loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent',define:{__MINIGAME_API_BASE_URL__:'"https://fixture.invalid"',__MINIGAME_PERF_HUD__:'false'},plugins:[{name:'paint-only',setup(b){b.onResolve({filter:/ui\/widgets\.js$/},()=>({path:'paint-only',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const hitTest=()=>undefined;export const renderScreen=(model)=>{globalThis.__painted=model;return []};',loader:'js'}));}}]});
  return bundle.outputFiles[0].text;
}
function fixture(source:string,{automatic=true,newlyCreated=true,invite,hasPassphrase=false,mustChangePassphrase=false}:{automatic?:boolean;newlyCreated?:boolean;invite?:string;hasPassphrase?:boolean;mustChangePassphrase?:boolean}={}){
  const user={id:'00000000-0000-4000-8000-000000000001',nickname:'新朋友',playerCode:'123456',avatar:'leaf',hasPassphrase,mustChangePassphrase};
  const stored=new Map<string,unknown>(),calls:{path:string;data:any}[]=[];
  const room={id:'00000000-0000-4000-8000-000000000002',code:'654321',hostId:user.id,viewerId:user.id,version:1,phase:'waiting',settings:{...defaultSettings},acceptingNewMembers:true,members:[{...user,seat:1,ready:false,online:true}],game:null};
  let confirm:((event:{value:string})=>void)|undefined;
  const ctx=new Proxy({measureText:(text:string)=>({width:text.length*8})} as any,{get:(target,key)=>key in target?target[key]:()=>{}});
  const runtime:any={createCanvas:()=>({getContext:()=>ctx}),getSystemInfoSync:()=>({screenWidth:393,screenHeight:844,pixelRatio:1,safeArea:{top:44,bottom:810}}),
    getStorageSync:(k:string)=>stored.get(k),setStorageSync:(k:string,v:unknown)=>stored.set(k,v),removeStorageSync:(k:string)=>stored.delete(k),
    getLaunchOptionsSync:()=>({query:{invite}}),onShow(){},onHide(){},onShareAppMessage(){},
    showKeyboard(){},hideKeyboard(){},onKeyboardConfirm(fn:typeof confirm){confirm=fn;},offKeyboardConfirm(){confirm=undefined;},
    connectSocket:()=>({onOpen(){},onMessage(){},onClose(){},onError(){},close(){},send(){}}),
    request(o:any){const path=new URL(o.url).pathname;calls.push({path,data:o.data});let data:unknown;
      if(path.endsWith('/sessions/minigame'))data={user:{...user},token:'new-session',newlyCreated};
      else if(path.endsWith('/system/announcement'))data={announcement:{enabled:false,text:''},freeAccessMode:true};
      else if(path.endsWith('/me/passphrase')){assert.equal(o.data.expectedUserId,user.id);assert.equal(o.data.passphrase,'Chosen987!');user.hasPassphrase=true;data={user:{...user}};}
      else if(path.endsWith('/me'))data={user:{...user},roomId:null};
      else if(path.endsWith('/friends'))data={friends:[]};
      else if(path.endsWith('/rooms/join')||path.endsWith('/rooms/'+room.id))data={room};
      else if(path.endsWith('/minigame/socket-ticket'))data={ticket:'local-fixture-ticket'};
      else throw Error('Unexpected request '+path);
      o.success({statusCode:200,data});
    }};
  const events:string[]=[];
  runtime.requirePrivacyAuthorize=(o:any)=>{events.push('privacy');o.success();};
  const enableLogin=()=>runtime.login=(o:any)=>{events.push('login');o.success({code:'fixture-wechat'});};
  if(automatic)enableLogin();
  const sandbox:any={wx:runtime,URL,console,setTimeout,clearTimeout,performance};runInNewContext(source,sandbox);
  return {app:sandbox.__entryTest,stored,calls,enableLogin,runtime,events,input:async(id:string,value:string)=>{const pending=sandbox.__entryTest.select(id);confirm!({value});await pending;},settle:()=>new Promise(resolve=>setTimeout(resolve,30))};
}

test('a truly new ID may skip the reminder or save/cancel setup and continue its original create/join destination once',async()=>{
  const source=await bundleMain();
  for(const [intent,action] of [['create','later'],['create','cancel'],['join','save']] as const){
    const f=fixture(source,{automatic:false});await f.settle();f.enableLogin();
    await f.app.select(intent);await f.input('input:nickname','新朋友');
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
