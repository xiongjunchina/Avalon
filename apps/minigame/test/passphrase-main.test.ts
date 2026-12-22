import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {runInNewContext} from 'node:vm';

// Production main.ts with only the paint sink stubbed. No server, DB or real wx request.
test('production startup and actions cannot bypass a temporary-passphrase change',async()=>{
  const root=new URL('../src/',import.meta.url),source=await readFile(new URL('main.ts',root),'utf8');
  const bundle=await build({stdin:{contents:source+'\n;globalThis.__credentialTest={model,select};',resolveDir:new URL('.',root).pathname,sourcefile:'main.ts',loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent',
    define:{__MINIGAME_API_BASE_URL__:'"https://fixture.invalid"',__MINIGAME_PERF_HUD__:'false'},
    plugins:[{name:'paint-only',setup(b){b.onResolve({filter:/ui\/widgets\.js$/},()=>({path:'paint-only',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const hitTest=()=>undefined; export const renderScreen=(model)=>{globalThis.__painted=model;return []};',loader:'js'}));}}]});
  const user={id:'00000000-0000-4000-8000-000000000001',nickname:'本人',playerCode:'123456',avatar:'leaf',hasPassphrase:true,mustChangePassphrase:true};
  const legacyKey='A'.repeat(41)+'-_';
  const stored=new Map<string,unknown>([['avalon_minigame_session','temporary-token']]),calls:{path:string;data:any}[]=[];
  let confirm:((event:{value:string})=>void)|undefined;
  const ctx=new Proxy({measureText:(text:string)=>({width:text.length*8})} as any,{get:(target,key)=>key in target?target[key]:()=>{}});
  const runtime:any={createCanvas:()=>({getContext:()=>ctx}),getSystemInfoSync:()=>({screenWidth:393,screenHeight:844,pixelRatio:1,safeArea:{top:44,bottom:810}}),
    getStorageSync:(key:string)=>stored.get(key),setStorageSync:(key:string,value:unknown)=>stored.set(key,value),removeStorageSync:(key:string)=>stored.delete(key),
    onShow(){},onHide(){},onShareAppMessage(){},login(o:any){o.success({code:'fixture-wechat'});},
    showKeyboard(){},hideKeyboard(){},onKeyboardConfirm(fn:typeof confirm){confirm=fn;},offKeyboardConfirm(){confirm=undefined;},
    request(options:any){const path=new URL(options.url).pathname;calls.push({path,data:options.data});
      if(path.endsWith('/sessions/switch')){assert.equal(options.data.passphrase,legacyKey);assert.equal(options.data.recoveryCode,undefined);options.success({statusCode:200,data:{user:{...user},token:'legacy-restored-session'}});}
      else if(path.endsWith('/sessions/refresh'))options.success({statusCode:200,data:{user}});
      else if(path.endsWith('/system/announcement'))options.success({statusCode:200,data:{announcement:{enabled:false,text:''},freeAccessMode:true}});
      else if(path.endsWith('/me/passphrase')){assert.deepEqual(JSON.parse(JSON.stringify(options.data)),{expectedUserId:user.id,passphrase:'Chosen987'});user.mustChangePassphrase=false;options.success({statusCode:200,data:{user:{...user}}});}
      else if(path.endsWith('/me'))options.success({statusCode:200,data:{user:{...user},roomId:null}});
      else if(path.endsWith('/friends'))options.success({statusCode:200,data:{friends:[]}});
      else throw Error('Unexpected protected request '+path);
    }};
  const sandbox:any={wx:runtime,URL,console,setTimeout,clearTimeout,performance};
  runInNewContext(bundle.outputFiles[0].text,sandbox);
  await new Promise(resolve=>setTimeout(resolve,30));
  const app=sandbox.__credentialTest;
  assert.equal(app.model().web.document.kind,'passphrase');
  assert.equal(app.model().web.document.passphrase.forced,true);
  assert.ok(calls.every(c=>/\/sessions\/refresh$|\/system\/announcement$/.test(c.path)));
  for(const action of ['practice','admin','create','join','page:history','back','passphrase:cancel']){
    await app.select(action);assert.equal(app.model().web.document.kind,'passphrase',action);
  }
  for(const action of ['passphrase:input','passphrase:confirm']){const task=app.select(action);confirm!({value:'Chosen987'});await task;}
  assert.ok(!JSON.stringify(app.model()).includes('Chosen987'));
  await app.select('passphrase:submit');
  assert.equal(calls.filter(c=>c.path.endsWith('/me/passphrase')).length,1);
  assert.notEqual(app.model().web.document?.kind,'passphrase');
  assert.ok(!JSON.stringify([...stored.values()]).includes('Chosen987'));
  await app.select('switch');
  const digits=app.select('input:switch');
  for(const digit of '123456')await app.select('edit:'+digit);
  await app.select('edit:done');await digits;
  const recovery=app.select('input:recovery');confirm!({value:legacyKey});await recovery;
  assert.ok(!JSON.stringify(app.model()).includes(legacyKey));
  await app.select('login');
  assert.equal(calls.filter(c=>c.path.endsWith('/sessions/switch')).length,1);
  assert.ok(!JSON.stringify([...stored.values()]).includes(legacyKey));
});
