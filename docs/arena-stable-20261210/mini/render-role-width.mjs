// Offline same-match three-state Canvas check. No HTTP, database or account writes.
import {build} from 'esbuild';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
if(process.env.ARENA_SOURCE_STABLE!=='1')throw Error('Wait for source stability; then set ARENA_SOURCE_STABLE=1.');
const root=process.cwd(),out=join(root,'docs/arena-stable-20261210/mini'),runId='role-width-mini-'+randomUUID();
await mkdir(out,{recursive:true});
const modulePath=process.env.MINIGAME_PLAYWRIGHT_PATH;if(!modulePath)throw Error('Use an existing Playwright module; do not install dependencies.');
const {chromium}=await import(pathToFileURL(modulePath).href),sha=data=>createHash('sha256').update(data).digest('hex');
const paths=['apps/web/src/stable-table-layout.ts','apps/web/src/tilted-table-layout.ts','apps/web/src/round-table-layout.ts','apps/minigame/src/ui/web-layout.ts','apps/minigame/src/ui/web-render.ts','apps/minigame/src/screens/practice.ts','apps/minigame/src/screens/game.ts'];
const sourceSha256=Object.fromEntries(await Promise.all(paths.map(async p=>[p,sha(await readFile(join(root,p)))])));
const entry=`export {BRAWL_ROLE_REGISTRY} from '@avalon/game-core';export {measureWebText} from './apps/minigame/src/ui/web-document-layout.ts';export {setWebFonts,configureDocumentMetrics} from './apps/minigame/src/ui/web-render.ts';export {renderScreen} from './apps/minigame/src/ui/widgets.ts';export {layoutWebScreen} from './apps/minigame/src/ui/web-layout.ts';export {PracticeSession} from './apps/minigame/src/screens/practice.ts';export {gameScreen,syncGameUi,handleGameOverlay} from './apps/minigame/src/screens/game.ts';export {defaultSettings} from './packages/contracts/src/index.ts';export {convexPolygonIntersectsRect} from './apps/web/src/round-table-layout.ts';`;
const bundle=(await build({stdin:{contents:entry,resolveDir:root},bundle:true,format:'iife',globalName:'ArenaPreview',write:false,logLevel:'silent'})).outputFiles[0].text;
const assets={},assetSha256={},fonts={},fontSha256={},packageRoot=join(root,'dist/minigame');
for(const folder of ['scenes','roles','avatars','emblems'])for(const name of await readdir(join(packageRoot,'art',folder))){
 if(!/\.(?:jpg|png)$/.test(name))continue;const p='art/'+folder+'/'+name,data=await readFile(join(packageRoot,p)),logical=folder+'/'+name.replace(/\.jpg$/,'.webp');assets[logical]='data:image/'+(name.endsWith('.png')?'png':'jpeg')+';base64,'+data.toString('base64');assetSha256[p]=sha(data);
 if(folder==='avatars')assets['/art/'+logical+'?v=v2']=assets[logical];if(folder==='emblems')assets['symbols/'+name]=assets[logical];
}
for(const name of ['calligraphy','sans','display','sans700','homeInterface']){const p=(name==='sans'||name==='calligraphy'?'art/fonts/':'web-fonts/')+name+'.ttf',data=await readFile(join(packageRoot,p));fonts[name]='data:font/ttf;base64,'+data.toString('base64');fontSha256[p]=sha(data);}
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'}),errors=[],externalRequests=[];
let result;
try{
 const page=await browser.newPage({viewport:{width:320,height:1100},deviceScaleFactor:1});page.on('pageerror',error=>errors.push(error.message));await page.route(/^https?:\/\//,route=>{externalRequests.push(route.request().url());return route.abort();});
 await page.setContent('<style>body{margin:0}</style><canvas id="screen"></canvas>');
 await page.evaluate(async fonts=>{for(const [name,data]of Object.entries(fonts)){const face=new FontFace('Packaged-'+name,'url('+data+')');document.fonts.add(await face.load());}},fonts);await page.addScriptTag({content:bundle});
 result=await page.evaluate(async({assets,fonts})=>{
  const app=ArenaPreview,canvas=document.querySelector('canvas');canvas.width=320;canvas.height=1100;app.setWebFonts(Object.fromEntries(Object.keys(fonts).map(name=>[name,'Packaged-'+name])));app.configureDocumentMetrics(canvas);
  const cache=new Map();await Promise.all(Object.entries(assets).map(async([name,data])=>{const image=new Image();image.src=data;await image.decode();cache.set(name,image);}));
  const practice=new app.PracticeSession({...app.defaultSettings,playerCount:12,brawlModeEnabled:true,brawlOrdealsEnabled:false,earlyAssassinationEnabled:false},'五字身份宽度核验');
  for(let i=0;practice.view().game.phase!=='finished'&&i<180;i++)if(!practice.stepBot(true))throw Error('Local practice stalled');
  const room=practice.view();if(room.game.phase!=='finished')throw Error('Local practice did not finish');
  // Supplemental public-result fixture: force the four five-character labels
  // and matching art, without claiming this synthetic lineup was a legal deal.
  const names=['青毛狮子怪','金翅大鹏雕','托塔李天王','哪吒三太子'],targets=[room.game.players[2],room.game.players[5],room.game.players[8],room.game.players[7]];
  room.game.revealedBrawlRoles={...room.game.revealedBrawlRoles};names.forEach((name,index)=>{const role=Object.values(app.BRAWL_ROLE_REGISTRY).find(role=>role.name===name);if(!role)throw Error('Missing role '+name);room.game.revealedBrawlRoles[targets[index].id]=role.id;});
  const model=app.gameScreen(room,practice.user,{privateRoleVisible:false,ballotVisible:false});model.web.practice=true;
  const viewport={width:320,height:1100,top:44,bottom:34,menuButton:{left:220,right:308,top:44,bottom:76,width:88,height:32}},layout=app.layoutWebScreen(model,viewport),seats=layout.nodes.filter(node=>node.skin==='orbit-seat'),roleNodes=names.map(name=>seats.find(node=>node.roleText===name));
  if(roleNodes.some(node=>!node))throw Error('Supplemental role text not mapped');
  const allRoleWidths=Object.values(app.BRAWL_ROLE_REGISTRY).map(role=>({name:role.name,width:app.measureWebText(role.name,11,'sans','600'),budget:56}));
  const measurements=roleNodes.map(node=>({name:node.roleText,seat:node.count,width:app.measureWebText(node.roleText,11,'sans','600'),budget:node.width,fontSize:11,face:'Packaged-sans',x:node.x,y:node.y+node.avatarSize+22,height:15}));
  const drawn=[],prototype=CanvasRenderingContext2D.prototype,original=prototype.fillText;prototype.fillText=function(value,...args){if(names.some(name=>String(value).startsWith(name.slice(0,4))))drawn.push(String(value));return original.call(this,value,...args);};
  try{app.renderScreen(model,canvas,viewport,{get:name=>cache.get(name)},layout);}finally{prototype.fillText=original;}
  return {kind:'supplemental synthetic public-result labels based on a locally finished brawl PracticeSession; not a legal dealt lineup',gameId:room.game.id,allRoleWidths,measurements,drawn,complete:names.every(name=>drawn.includes(name)),fontStatus:document.fonts.status};
 },{assets,fonts});
 await page.screenshot({path:join(out,'five-character-roles-320x1100.png')});
 for(const measurement of result.measurements)await page.screenshot({path:join(out,'role-'+measurement.seat+'-320.png'),clip:{x:measurement.x,y:measurement.y,width:measurement.budget,height:measurement.height}});
 await page.close();
}finally{await browser.close();await writeFile(join(out,'role-width-results.json'),JSON.stringify({runId,baselineCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceSha256,bundleSha256:sha(bundle),fontSha256,assetSha256,...result,errors,externalRequests,browserClosed:true,resources:{accounts:[],rooms:[],games:[],databases:[],services:[]}},null,2)+'\n');}
console.log(JSON.stringify(result,null,2));if(!result?.complete||result.allRoleWidths.some(value=>value.width>value.budget)||result.measurements.some(value=>value.width>value.budget)||errors.length||externalRequests.length)throw Error('Five-character role width check failed');
