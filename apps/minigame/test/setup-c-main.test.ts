import {test} from 'node:test';
import {layoutDocument} from '../src/ui/web-document-layout.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {runInNewContext} from 'node:vm';
import {defaultSettings} from '@avalon/contracts';

async function fixture(){
  const root=new URL('../src/',import.meta.url),source=await readFile(new URL('main.ts',root),'utf8');
  const bundle=await build({stdin:{contents:source+'\n;globalThis.__setupTest={model,select};',resolveDir:new URL('.',root).pathname,sourcefile:'main.ts',loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent',define:{__MINIGAME_API_BASE_URL__:'"https://fixture.invalid"',__MINIGAME_PERF_HUD__:'false'},plugins:[{name:'paint-only',setup(b){b.onResolve({filter:/ui\/widgets\.js$/},()=>({path:'paint-only',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const hitTest=()=>undefined;export const renderScreen=()=>[];',loader:'js'}));}}]});
  const user={id:'00000000-0000-4000-8000-000000000041',nickname:'示例仙友',playerCode:'123456',avatar:'leaf',hasPassphrase:true};
  const stored=new Map<string,unknown>([['avalon_minigame_session','fixture-session']]),calls:{path:string;data:any}[]=[];
  const room={id:'00000000-0000-4000-8000-000000000042',code:'654321',hostId:user.id,viewerId:user.id,version:1,phase:'waiting',settings:{...defaultSettings},acceptingNewMembers:true,members:[{...user,seat:1,ready:false,online:true}],game:null};
  let confirm:((event:{value:string})=>void)|undefined,complete:(()=>void)|undefined;
  const ctx=new Proxy({measureText:(text:string)=>({width:text.length*8})} as any,{get:(o,k)=>k in o?o[k]:()=>{}});
  const runtime:any={createCanvas:()=>({getContext:()=>ctx}),getSystemInfoSync:()=>({screenWidth:393,screenHeight:844,pixelRatio:1,safeArea:{top:44,bottom:810}}),getStorageSync:(k:string)=>stored.get(k),setStorageSync:(k:string,v:unknown)=>stored.set(k,v),removeStorageSync:(k:string)=>stored.delete(k),onShow(){},onHide(){},onShareAppMessage(){},login:(o:any)=>o.success({code:'fixture-wechat'}),
    showKeyboard(){},hideKeyboard(){},onKeyboardConfirm(fn:typeof confirm){confirm=fn;},offKeyboardConfirm(){confirm=undefined;},onKeyboardComplete(fn:typeof complete){complete=fn;},offKeyboardComplete(){complete=undefined;},
    connectSocket:()=>({onOpen(){},onMessage(){},onClose(){},onError(){},close(){},send(){}}),
    request(o:any){const path=new URL(o.url).pathname;calls.push({path,data:o.data});let data:unknown;
      if(path.endsWith('/sessions/refresh'))data={user};
      else if(path.endsWith('/system/announcement'))data={announcement:{enabled:false,text:''},freeAccessMode:true};
      else if(path.endsWith('/me'))data={user,roomId:null};
      else if(path.endsWith('/friends'))data={friends:[]};
      else if(path.endsWith('/me/dedicated-rooms'))data={rooms:[{id:'00000000-0000-4000-8000-000000000043',code:'888888',name:'已保存专属房',settings:{...defaultSettings,playerCount:8},hasPassword:true}]};
      else if(path.endsWith('/rooms')){Object.assign(room,{settings:o.data.settings});data={room};}
      else if(path.endsWith('/minigame/socket-ticket'))data={ticket:'fixture-ticket'};
      else throw Error('Unexpected request '+path);
      o.success({statusCode:200,data});
    }};
  const timers=new Set<ReturnType<typeof setTimeout>>();
  const trackedTimeout=(fn:(...args:any[])=>void,ms?:number,...args:any[])=>{const id=setTimeout(fn,ms,...args);timers.add(id);return id;};
  const sandbox:any={wx:runtime,URL,console,setTimeout:trackedTimeout,clearTimeout:(id:ReturnType<typeof setTimeout>)=>{timers.delete(id);clearTimeout(id);},performance};runInNewContext(bundle.outputFiles[0].text,sandbox);await new Promise(r=>setTimeout(r,30));
  const app=sandbox.__setupTest;
  return {app,calls,dispose:()=>{for(const timer of timers)clearTimeout(timer);},input:async(id:string,value?:string)=>{const task=app.select(id);if(value===undefined)complete!();else confirm!({value});await task;}};
}

test('production setup tabs replace content while preserving count, settings, password and role-detail return',async t=>{
  const f=await fixture();t.after(f.dispose);await f.app.select('create');
  assert.equal(f.app.model().web.document.setupTab,'rules');
  await f.app.select('count:11');await f.app.select('earlyAssassinationEnabled');
  const chosen=f.app.model().web.document.settings.earlyAssassinationEnabled;
  await f.app.select('setupAccessToggle');assert.equal(f.app.model().web.document.kind,'setup-access');
  await f.input('creationPassword','Abc!48');await f.input('creationPassword');
  await f.app.select('auxiliaryClose');await f.app.select('setupTab:roster');
  assert.equal(f.app.model().web.document.setupTab,'roster');
  await f.app.select('setupRole:merlin');assert.equal(f.app.model().web.document.kind,'guide-role');
  await f.app.select('back');
  assert.equal(f.app.model().web.document.setupTab,'roster');
  for(const [id,label] of [['loyal','取经护法'],['minion','女妖精']]){await f.app.select('setupRole:'+id);assert.equal(f.app.model().web.document.roleItem.fullName,label);assert.ok(!f.app.model().rows.some((r:any)=>r.id==='role-story'));await f.app.select('back');}
  await f.app.select('setupTab:rules');assert.equal(f.app.model().web.document.settings.playerCount,11);
  assert.equal(f.app.model().web.document.settings.earlyAssassinationEnabled,chosen);
  await f.app.select('createRoom');
  const create=f.calls.filter(c=>c.path.endsWith('/rooms'));assert.equal(create.length,1);
  assert.equal(create[0]!.data.password,'Abc!48');assert.equal(create[0]!.data.settings.playerCount,11);
});

test('production setup keeps brawl preferences and auto-reveal editable and opens matching brawl details',async t=>{
  const f=await fixture();t.after(f.dispose);await f.app.select('create');await f.app.select('gameMode:brawl');await f.app.select('count:11');
  const prior=f.app.model().web.document.settings.rolePreferenceEnabled;
  await f.app.select('rolePreferenceEnabled');assert.equal(f.app.model().web.document.settings.rolePreferenceEnabled,!prior);
  await f.app.select('autoRevealRoleEnabled');assert.equal(f.app.model().web.document.settings.autoRevealRoleEnabled,true);
  await f.app.select('setupTab:roster');await f.app.select('setupRole:brawl:guanyin_pusa');
  assert.equal(f.app.model().web.document.brawlRoleId,'guanyin_pusa');
  await f.app.select('back');assert.equal(f.app.model().web.document.setupTab,'roster');
  assert.equal(f.app.model().web.document.settings.rolePreferenceEnabled,!prior);
});

test('dedicated selection remains available in the access modal and carries saved room settings to creation',async t=>{
  const f=await fixture();t.after(f.dispose);await f.app.select('create');await f.app.select('setupAccessToggle');await f.app.select('chooseDedicated');
  await f.app.select('dedicated:00000000-0000-4000-8000-000000000043');
  assert.equal(f.app.model().web.document.kind,'setup-access');
  await f.app.select('auxiliaryClose');assert.equal(f.app.model().web.document.settings.playerCount,8);
  await f.app.select('setupTab:roster');await f.app.select('setupTab:rules');await f.app.select('createRoom');
  const request=f.calls.find(c=>c.path.endsWith('/rooms'))!;assert.equal(request.data.dedicatedRoomId,'00000000-0000-4000-8000-000000000043');assert.equal(request.data.password,undefined);assert.equal(request.data.settings.playerCount,8);
});

test('rejudge allows only local decisions and preserves the setup draft on exit',async t=>{
  const f=await fixture();t.after(f.dispose);
  await f.app.select('create');
  await f.app.select('count:11');
  const requests=f.calls.length;
  await f.app.select('drill:open');
  const doc=()=>f.app.model().web.document;
  assert.equal(doc().kind,'rejudge');
  assert.equal(doc().drill.reveal,undefined);
  const assertReachable=(id:string)=>{
    for (const width of [320,393,1280]){
      const v={width,height:568,top:24,bottom:18};
      const model=f.app.model();
      const last=layoutDocument({...model,scroll:layoutDocument(model,v).maxScroll},v);
      const target=last.nodes.find(n=>n.id===id)!;
      assert.ok(target.y+target.height<=last.contentBottom && target.y>=last.contentTop,id);
    }
  };
  assertReachable('drill:submit');
  for(const id of ['seat:1','seat:2','seat:3','vote:true','submit'])await f.app.select('drill:'+id);
  assert.match(doc().drill.reveal.join(''),/原局队伍/);
  assertReachable('drill:next');
  await f.app.select('drill:next');
  assert.equal(doc().drill.seats.length,6);
  await f.app.select('auxiliaryClose');
  assert.equal(doc().settings.playerCount,11);
  assert.equal(f.calls.length,requests);
});
