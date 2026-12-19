import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';
import {AccountPrivacy} from '../src/screens/account-privacy.js';
import {KnownAccounts} from '../src/net/known-accounts.js';
import {createArtwork} from '../src/ui/assets.js';
import type {WxRuntime} from '../src/platform/wechat.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import type {ScreenModel} from '../src/ui/widgets.js';

const owner = {id:'11111111-1111-4111-8111-111111111111',playerCode:'123456',nickname:'长昵称Monkey西行路上的小行者'};
const sessionKey='avalon_minigame_session', accountsKey='avalon_minigame_known_accounts';
const other={id:'unrelated-id',playerCode:'654321',nickname:'另一位',recoveryCode:'private-other-recovery-fixture'};
const phrase=' 例子A1#混合口令 ';
const choices={account:'注销账号',messages:'删除消息',profile:'删除资料'};

// Run the real startup, event handler and API with a private wx runtime. Stub only painting.
async function bundleMain(){
  const source=await readFile(new URL('../src/main.ts',import.meta.url),'utf8');
  const result=await build({
    stdin:{contents:source+'\n;globalThis.app={model,select};',resolveDir:new URL('../src/',import.meta.url).pathname,loader:'ts'},
    bundle:true,write:false,format:'cjs',platform:'node',logLevel:'silent',
    define:{__MINIGAME_API_BASE_URL__:'"https://fixture.invalid"',__MINIGAME_PERF_HUD__:'false'},
    plugins:[{name:'paint-only',setup(b){
      b.onResolve({filter:/ui\/widgets\.js$/},()=>({path:'paint',namespace:'fixture'}));
      b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const hitTest=()=>undefined;export const renderScreen=()=>[];'}));
    }}],
  });
  return result.outputFiles[0].text;
}

async function fixture(source:string,hasPassphrase:boolean){
  const user={...owner,hasPassphrase,avatar:'leaf'};
  const old=[{...owner,recoveryCode:'private-owner-recovery-fixture'},other];
  const storage=new Map<string,unknown>([[sessionKey,'fixture-token'],[accountsKey,JSON.stringify(old)]]);
  const paths:string[]=[],requests:any[]=[],errors:string[]=[];
  let loginCalls=0,hide!:()=>void,show!:()=>void,confirm!: (event:{value:string})=>void;
  const ctx={measureText:(value:string)=>({width:value.length*8}),scale(){},fillRect(){},fillText(){},save(){},restore(){}};
  const runtime={
    createCanvas:()=>({getContext:()=>ctx}),getSystemInfoSync:()=>({screenWidth:320,screenHeight:568,pixelRatio:1,safeArea:{top:44,bottom:534}}),
    getStorageSync:(key:string)=>storage.get(key),setStorageSync:(key:string,val:unknown)=>storage.set(key,val),removeStorageSync:(key:string)=>storage.delete(key),
    onHide(fn:typeof hide){hide=fn;},onShow(fn:typeof show){show=fn;},onShareAppMessage(){},
    showKeyboard(){queueMicrotask(()=>confirm({value:phrase}));},hideKeyboard(){},onKeyboardConfirm(fn:typeof confirm){confirm=fn;},
    login(o:any){o.success({code:'fresh-'+(++loginCalls)});},
    request(o:any){
      const path=new URL(o.url).pathname;paths.push(path);
      if(path==='/api/me/privacy'){
        requests.push(o);const error=errors.shift();
        return o.success(error?{statusCode:409,data:{error}}:{statusCode:200,data:{ok:true}});
      }
      const data:Record<string,unknown>={
        '/api/sessions/refresh':{user},'/api/friends':{friends:[]},'/api/me':{user,roomId:null},
        '/api/me/stats':{byRole:{},byTeam:{}},'/api/system/announcement':{announcement:{enabled:false},freeAccessMode:true},
      };
      if(!data[path])throw Error('Unexpected route '+path);
      o.success({statusCode:200,data:data[path]});
    }
  };
  const sandbox:any={wx:runtime,URL,setTimeout,clearTimeout,performance};
  runInNewContext(source,sandbox);
  await new Promise(resolve=>setImmediate(resolve));
  const {select,model}=sandbox.app as {select(id:string):Promise<void>;model():ScreenModel};
  await select('account');await select('privacy:open');
  assert.equal(model().web?.document?.kind,'privacy');
  return {select,model,storage,paths,requests,errors,loginCalls:()=>loginCalls,hide,show};
}

test('only explicit confirmation sends the selected operation, and success returns to guest without registration',async()=>{
  const source=await bundleMain();
  for(const hasPassphrase of [true,false])for(const [action,confirm] of Object.entries(choices)){
    const f=await fixture(source,hasPassphrase);
    await f.select('privacy:'+action);
    const rows=f.model().rows;
    assert.ok(rows.some(r=>r.text.includes(owner.playerCode)&&r.text.includes(owner.nickname)));
    assert.ok(rows.some(r=>r.text.includes('不可撤销')));
    await f.select('privacy:submit');
    await f.select('privacy:verify');await f.select('privacy:cancel');await f.select('privacy:submit');
    await f.select('privacy:'+action);await f.select('privacy:verify');f.hide();f.show();await f.select('privacy:submit');
    assert.equal(f.requests.length,0);assert.equal(f.loginCalls(),0);
    await f.select('privacy:verify');
    assert.equal(f.model().web?.document?.privacy?.ready,true);
    assert.ok(!JSON.stringify(f.model()).includes(phrase));
    assert.ok(!JSON.stringify([...f.storage.values()]).includes(phrase));
    await Promise.all([f.select('privacy:submit'),f.select('privacy:submit')]);
    assert.equal(f.requests.length,1);assert.equal(f.loginCalls(),hasPassphrase?0:1);
    const request=f.requests[0];
    assert.equal(request.method,'POST');assert.equal(request.header['X-Avalon-User'],owner.id);
    assert.deepEqual(JSON.parse(JSON.stringify(request.data)),{expectedUserId:owner.id,action,confirm,...(hasPassphrase?{passphrase:phrase}:{code:'fresh-1'})});
    assert.equal(f.storage.has(sessionKey),false);
    assert.deepEqual(JSON.parse(String(f.storage.get(accountsKey))),[other]);
    assert.equal(f.model().web?.guestHome,true);
    assert.ok(f.model().rows.some(r=>r.id==='notice'&&r.text.includes(action==='account'?'匿名化':'已删除')));
    assert.ok(!JSON.stringify(f.model()).includes(owner.nickname));
    f.hide();f.show();
    assert.equal(f.paths.some(path=>path==='/api/sessions/minigame'),false);
  }
});

test('privacy errors preserve the current account, require fresh verification and respect the forced passphrase gate',async()=>{
  const f=await fixture(await bundleMain(),false);
  await f.select('privacy:account');
  for(const [error,copy] of [
    ['USER_IN_ACTIVE_ROOM','退出房间'],['MANAGES_DEDICATED_ROOMS','专属房间'],
    ['PRIVACY_VERIFICATION_REQUIRED','微信身份'],['INVALID_CREDENTIALS','验证失败'],
  ]){
    f.errors.push(error);await f.select('privacy:verify');await f.select('privacy:submit');
    assert.ok(f.model().rows.some(r=>r.id==='error'&&r.text.includes(copy)));
    assert.equal(f.model().web?.document?.privacy?.ready,false);
    assert.equal(f.storage.get(sessionKey),'fixture-token');
    assert.ok(String(f.storage.get(accountsKey)).includes(owner.id));
  }
  assert.deepEqual(f.requests.map(o=>o.data.code),['fresh-1','fresh-2','fresh-3','fresh-4']);
  await f.select('privacy:close');assert.equal(f.model().web?.document?.kind,'account');
  await f.select('privacy:open');await f.select('privacy:profile');
  f.errors.push('PASSPHRASE_CHANGE_REQUIRED');await f.select('privacy:verify');await f.select('privacy:submit');
  assert.equal(f.model().web?.document?.passphrase?.forced,true);
  await f.select('privacy:open');assert.equal(f.model().web?.document?.passphrase?.forced,true);
});

test('privacy controls and error text stay visible with a long nickname on desktop and phone',()=>{
  for(const [width,height] of [[320,568],[393,650],[393,844],[430,932],[1280,800],[1440,900]]){
    for(const capsule of [true,false])for(const hasPassphrase of [true,false]){
      const viewport={width,height,top:capsule?44:88,bottom:34,...(capsule?{menuButton:{top:48,bottom:80,left:width-100,right:width-12,width:88,height:32}}:{})};
      const form=new AccountPrivacy({...owner,hasPassphrase});
      for(const choice of ['menu',...Object.keys(choices)]){
        form.choose('privacy:'+choice);const model=form.model();
        if(choice!=='menu')model.rows.unshift({id:'error',text:'请使用绑定的微信身份验证，或先在个人中心设置账号口令。'});
        const layout=layoutWebScreen(model,viewport);
        const nodes=layout.nodes.filter(n=>n.kind==='button'||n.kind==='label');
        assert.ok(nodes.some(n=>n.id==='privacy:close'));
        for(const n of nodes){
          assert.ok(n.x>=0&&n.x+n.width<=width,n.id);
          assert.ok(n.y>=88&&n.y+n.height<=height-34,n.id);
          assert.ok(n.y>=(n.clipTop??88)-.01&&n.y+n.height<=(n.clipBottom??height-34)+.01,n.id+' clipped at '+width);
          for(const other of nodes)if(n!==other)assert.ok(n.x+n.width<=other.x+.01||other.x+other.width<=n.x+.01||n.y+n.height<=other.y+.01||other.y+other.height<=n.y+.01,n.id+' overlaps '+other.id);
        }
      }
    }
  }
});

test('cache cleanup drops player images and only the targeted UUID, even for stale shortcuts',()=>{
  const others=Array.from({length:6},(_,i)=>({...other,id:'legacy-'+i}));
  let raw=JSON.stringify([owner,...others,owner]);
  const known=new KnownAccounts({get:()=>raw,set:(_,value)=>{raw=String(value);}});
  known.forget(owner.id);
  assert.deepEqual(JSON.parse(raw),others);
  const failed=new KnownAccounts({get(){throw Error('read failed');},set(){assert.fail('must not overwrite other users');}});
  assert.throws(()=>failed.forget(owner.id),/read failed/);
  let created=0;
  const artwork=createArtwork({createImage(){created++;return {};}} as WxRuntime,()=>{});
  const request=()=>{artwork.get('https://fixture.invalid/avatar');artwork.get('data:image/png;base64,YQ==');artwork.get('scenes/dawn.webp');};
  request();request();assert.equal(created,3);
  artwork.clearPlayerImages!();request();assert.equal(created,5);
});
