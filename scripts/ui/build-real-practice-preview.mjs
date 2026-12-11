import { build } from 'esbuild';
import { cp, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { buildMiniGame } from '../../apps/minigame/scripts/build.mjs';
import { artifactDirectory, assertExternalArtifactPath } from '../lib/artifact-output.mjs';

const root = resolve(import.meta.dirname, '../..');
const out = await artifactDirectory('previews/real-practice-ui');
const packageArg = process.argv.find(value => value.startsWith('--package-dir='))?.slice('--package-dir='.length);
const selectedPackage = packageArg || process.env.REAL_PRACTICE_PACKAGE_DIR;
const packageDir = selectedPackage ? await assertExternalArtifactPath(selectedPackage) : await mkdtemp(join(tmpdir(), 'avalon-real-practice-'));
if (packageDir === join(root, 'dist/minigame')) throw Error('Use the isolated new package, not the active DevTools preview project.');
if (!selectedPackage) await buildMiniGame({outDir:packageDir});
await mkdir(out, { recursive: true });
for (const name of ['art', 'hd-art', 'web-fonts']) await cp(join(packageDir, name), join(out, 'package', name), { recursive: true, force: true });

const expose = `
// Test-bundle append only: production main.ts remains unchanged.
import {measureWebText as qaMeasureText} from './ui/web-document-layout.js';
import {findBuiltinAvatar as qaFindAvatar} from '../../web/src/avatar-catalog.js';
const qaJournal: Array<Record<string,unknown>> = [];
const qaState = () => ({view,phase:practice?.view().game?.phase,overlay:gameUi.overlay,count:practice?.settings.playerCount,mode:practice?.settings.brawlModeEnabled?'brawl':'classic',userId:practice?.user.id,error});
async function qaAction(id:string, preferTouch=true) {
  const before=qaState();
  const hit=rows.find(row=>row.id===id&&row.y+row.height>Math.max(viewport.top,row.clipTop??viewport.top)&&row.y<Math.min(viewport.height-viewport.bottom,row.clipBottom??viewport.height));
  let method='select';
  if(preferTouch&&hit){
    const left=Math.max(hit.x,hit.clipLeft??0),right=Math.min(hit.x+hit.width,hit.clipRight??viewport.width);
    const top=Math.max(hit.y,hit.clipTop??viewport.top),bottom=Math.min(hit.y+hit.height,hit.clipBottom??viewport.height);
    if(right>left&&bottom>top){method='native-touch';(globalThis as any).RealPracticeRuntime.tap((left+right)/2,(top+bottom)/2);await new Promise(resolve=>setTimeout(resolve,0));}
    else await select(id);
  }else await select(id);
  render();qaJournal.push({id,method,before,after:qaState()});
  return qaState();
}
(globalThis as any).RealPracticeQa={
  model,select:(id:string)=>qaAction(id,false),action:qaAction,render,
  scrollTo(value:number){scroll=value;render();return qaState();},
  layout:()=>layoutWebScreen(model(),viewport),rows:()=>rows.map(row=>({...row})),
  state:qaState,viewport:()=>({...viewport}),journal:()=>qaJournal.map(item=>({...item})),
  practice:()=>practice?.view(),perspectives:()=>practice?.perspectives(),
  measure:qaMeasureText,avatarCategory:(src:string)=>qaFindAvatar(src)?.category,
  prepare(nickname='测试长昵称仙友'){
    if(practice||view!=='entry')throw Error('Reload the harness before preparing another practice case');
    user={id:'qa-local-only',nickname,avatarUrl:'/art/avatars/wx-21.webp?v=v2'};
    entrySettings={...defaultSettings,playerCount:6,autoRevealRoleEnabled:false,treasuresEnabled:true,voiceChatEnabled:false,anonymousTeamVote:true,earlyAssassinationEnabled:true};
    lobby=new LobbyController(api,user);
    editableSettings=entrySettings;guestHomeVisible=true;error='';notice='';render();return qaState();
  },
  localWaiting(mode='brawl',count=12,occupied=5){
    if(!user)throw Error('Prepare the local test user first');
    const settings={...entrySettings,playerCount:count,brawlModeEnabled:mode==='brawl'};
    const seed=new PracticeSession(settings,user.nickname,undefined,user),seedRoom=seed.view();
    room={...seedRoom,id:'qa-local-waiting',code:'507135',hostId:user.id,phase:'waiting',settings,game:undefined,
      members:seedRoom.members.slice(0,occupied).map((member,index)=>({...member,id:index===0?user!.id:member.id,ready:index>0,online:index!==2}))};
    lobby=new LobbyController(api,user);lobby.setRoom(room);reminderDismissed=room.id;auxiliary=undefined;practice=undefined;
    navigate('lobby');render();return qaState();
  },
  async advance(target:string){
    const phases:string[]=[];
    for(let index=0;index<160;index++){
      const phase=practice?.view().game?.phase;if(!phase)throw Error('Practice was not started through main');
      phases.push(phase);if(phase===target)return {steps:index,phases};
      if(phase==='finished'||phase==='aborted')throw Error('Practice ended before '+target+': '+phases.join(','));
      if(gameUi.overlay)await qaAction('overlayClose',false);
      await qaAction('bot',false);
    }
    throw Error('Real practice did not reach '+target+': '+phases.join(','));
  },
  async perspectiveForStage(){
    const game=practice?.view().game;if(!game)return;
    const blue=new Set(practice?.perspectives().filter(player=>['merlin','percival','guinevere','loyal'].includes(player.role)).map(player=>player.id));
    const team=game.rounds.at(-1)?.team;
    const id=['proposing','discussion'].includes(game.phase)?game.captainId:game.phase==='mission'?(team?.find(id=>blue.has(id))??team?.[0]):undefined;
    if(id&&id!==practice?.user.id){await qaAction('practiceSeats');await qaAction('practiceSeat:'+id);}
    if(gameUi.overlay&&game.phase!=='team_vote')await qaAction('overlayClose',false);
    render();return qaState();
  }
};
`;
const result = await build({
  entryPoints: [join(root, 'apps/minigame/src/main.ts')], bundle: true, format: 'iife', platform: 'browser', target: 'es2020', minify: false,
  define: { __MINIGAME_API_BASE_URL__: JSON.stringify('https://qa.invalid/avalon'), __MINIGAME_VOICE_ENABLED__: 'true', __MINIGAME_PERF_HUD__: 'false', __APP_BASE_PATH__: JSON.stringify('/avalon/') },
  outfile: join(out, 'main-qa.js'),
  plugins: [{ name: 'real-main-test-exports', setup(builder) {
    builder.onLoad({ filter: /\/apps\/minigame\/src\/main\.ts$/ }, async args => ({ contents: await readFile(args.path, 'utf8') + expose, loader: 'ts', resolveDir: dirname(args.path) }));
  } }]
});
const assetPath = '/@fs' + join(out, 'package');
const html = `<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Real main practice QA</title><style>html,body{margin:0;background:#fefcf5;overflow:hidden}#stage>canvas{display:block;touch-action:none}</style><body><div id="stage"></div><script type="module">
const params=new URLSearchParams(location.search),width=Number(params.get('width'))||innerWidth,height=Number(params.get('height'))||innerHeight,dpr=Number(params.get('dpr'))||2;
let seed=Number(params.get('seed'))||2401;Math.random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
const assetRoot=${JSON.stringify(assetPath)},pending=new Set(),images=[],failedAssets=[],blockedRequests=[],families={},fonts=[],storage=new Map(),callbacks={};
window.RealPracticeRuntime={width,height,dpr,assetRoot,sourcePackage:${JSON.stringify(packageDir)},pending,images,failedAssets,blockedRequests,fonts,callbacks,tap(x,y){callbacks.touchStart?.({touches:[{clientX:x,clientY:y}]});callbacks.touchEnd?.({changedTouches:[{clientX:x,clientY:y}]});}};
window.RealPracticeBoot=(async()=>{
  for(const name of ['calligraphy','sans','display','sans700','homeInterface']){const path=(['display','sans700','homeInterface'].includes(name)?'web-fonts/':'art/fonts/')+name+'.ttf',family='RealPractice-'+name,font=new FontFace(family,'url('+assetRoot+'/'+path+')');document.fonts.add(await font.load());families[path]=family;fonts.push({name,family,status:font.status});}
  let firstCanvas=true;
  window.wx={
    createCanvas(){const canvas=document.createElement('canvas');if(firstCanvas){firstCanvas=false;canvas.id='real-game';canvas.style.width=width+'px';canvas.style.height=height+'px';document.querySelector('#stage').append(canvas);canvas.addEventListener('pointerdown',e=>callbacks.touchStart?.({touches:[{clientX:e.clientX,clientY:e.clientY}]}));canvas.addEventListener('pointerup',e=>callbacks.touchEnd?.({changedTouches:[{clientX:e.clientX,clientY:e.clientY}]}));}return canvas;},
    getSystemInfoSync:()=>({screenWidth:width,screenHeight:height,pixelRatio:dpr,safeArea:{top:47,bottom:height-34}}),
    getMenuButtonBoundingClientRect:()=>({left:width-100,right:width-12,top:44,bottom:76,width:88,height:32}),
    getStorageSync:key=>key==='lunjian.sound.v1'?JSON.stringify({music:false,effects:false}):storage.get(key),setStorageSync:(key,value)=>storage.set(key,value),removeStorageSync:key=>storage.delete(key),
    loadFont:path=>families[path]||null,loadSubpackage:options=>queueMicrotask(()=>options.success()),
    createImage(){const img=new Image(),nativeSrc=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src').set;let item;
      img.addEventListener('load',()=>{pending.delete(img);if(item){item.width=img.naturalWidth;item.height=img.naturalHeight;item.loaded=true;}});
      img.addEventListener('error',()=>{pending.delete(img);failedAssets.push(item?.path||'unassigned image');});
      Object.defineProperty(img,'src',{get(){return img.getAttribute('src')||'';},set(path){item={path,width:0,height:0,loaded:false};images.push(item);pending.add(img);let url;if(path.startsWith('art/')||path.startsWith('hd-art/')||path.startsWith('web-fonts/'))url=assetRoot+'/'+path;else if(path.startsWith('data:'))url=path;else{blockedRequests.push(path);url='data:,';}nativeSrc.call(img,url);}});return img;},
    connectSocket:options=>{blockedRequests.push(options.url);throw Error('Network disabled in local practice QA');},
    onTouchStart:fn=>callbacks.touchStart=fn,onTouchMove:fn=>callbacks.touchMove=fn,onTouchEnd:fn=>callbacks.touchEnd=fn,onTouchCancel:fn=>callbacks.touchCancel=fn,
    onShow:fn=>callbacks.show=fn,onHide:fn=>callbacks.hide=fn,onShareAppMessage:fn=>callbacks.share=fn,getLaunchOptionsSync:()=>({query:{}}),
    onVoIPChatMembersChanged(){},onVoIPChatSpeakersChanged(){},onVoIPChatInterrupted(){},setPreferredFramesPerSecond(){},vibrateShort(){},
    requestAnimationFrame:fn=>requestAnimationFrame(fn)
  };
  await import('./main-qa.js?build=${Date.now()}');await document.fonts.ready;window.RealPracticeQa.render();return true;
})();window.RealPracticeBoot.catch(error=>{window.RealPracticeBootError=String(error.stack||error);document.querySelector('#stage').append(document.createTextNode(String(error)));});
</script></body></html>`;
await writeFile(join(out, 'index.html'), html);
await writeFile(join(out, 'build.json'), JSON.stringify({ sourceMain: 'apps/minigame/src/main.ts', injectedOnlyInTestBundle: true, sourcePackage: packageDir, productionBundleSha256:createHash('sha256').update(await readFile(join(packageDir,'bundle.js'))).digest('hex'), artifactDirectory: out, bootUsesNativeMain: true, network: 'disabled', errors: result.errors, packageFolders: await readdir(join(out, 'package')) }, null, 2) + '\n');
console.log(JSON.stringify({ out, page: '/@fs' + join(out, 'index.html'), sourcePackage: packageDir }));
