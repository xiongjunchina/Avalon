// Offline same-match three-state Canvas check. No HTTP, database or account writes.
import {build} from 'esbuild';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
if(process.env.ARENA_SOURCE_STABLE!=='1')throw Error('Wait for source stability; then set ARENA_SOURCE_STABLE=1.');
const root=process.cwd(),out=join(root,'docs/arena-stable-20261210/mini'),runId='stable-mini-'+randomUUID();
await mkdir(out,{recursive:true});
const modulePath=process.env.MINIGAME_PLAYWRIGHT_PATH;if(!modulePath)throw Error('Use an existing Playwright module; do not install dependencies.');
const {chromium}=await import(pathToFileURL(modulePath).href),sha=data=>createHash('sha256').update(data).digest('hex');
const paths=['apps/web/src/stable-table-layout.ts','apps/web/src/tilted-table-layout.ts','apps/web/src/round-table-layout.ts','apps/minigame/src/ui/web-layout.ts','apps/minigame/src/ui/web-render.ts','apps/minigame/src/screens/practice.ts','apps/minigame/src/screens/game.ts'];
const sourceSha256=Object.fromEntries(await Promise.all(paths.map(async p=>[p,sha(await readFile(join(root,p)))])));
const entry=`export {setWebFonts,configureDocumentMetrics} from './apps/minigame/src/ui/web-render.ts';export {renderScreen} from './apps/minigame/src/ui/widgets.ts';export {layoutWebScreen} from './apps/minigame/src/ui/web-layout.ts';export {PracticeSession} from './apps/minigame/src/screens/practice.ts';export {gameScreen,syncGameUi,handleGameOverlay} from './apps/minigame/src/screens/game.ts';export {defaultSettings} from './packages/contracts/src/index.ts';export {convexPolygonIntersectsRect} from './apps/web/src/round-table-layout.ts';`;
const bundle=(await build({stdin:{contents:entry,resolveDir:root},bundle:true,format:'iife',globalName:'ArenaPreview',write:false,logLevel:'silent'})).outputFiles[0].text;
const assets={},assetSha256={},fonts={},fontSha256={},packageRoot=join(root,'dist/minigame');
for(const folder of ['scenes','roles','avatars','emblems'])for(const name of await readdir(join(packageRoot,'art',folder))){
 if(!/\.(?:jpg|png)$/.test(name))continue;const p='art/'+folder+'/'+name,data=await readFile(join(packageRoot,p)),logical=folder+'/'+name.replace(/\.jpg$/,'.webp');assets[logical]='data:image/'+(name.endsWith('.png')?'png':'jpeg')+';base64,'+data.toString('base64');assetSha256[p]=sha(data);
 if(folder==='avatars')assets['/art/'+logical+'?v=v2']=assets[logical];if(folder==='emblems')assets['symbols/'+name]=assets[logical];
}
for(const name of ['calligraphy','sans','display','sans700','homeInterface']){const p=(name==='sans'||name==='calligraphy'?'art/fonts/':'web-fonts/')+name+'.ttf',data=await readFile(join(packageRoot,p));fonts[name]='data:font/ttf;base64,'+data.toString('base64');fontSha256[p]=sha(data);}
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'}),reports=[];
const manifest={runId,baselineCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),bundleSha256:sha(bundle),sourceSha256,fontSha256,assetSha256,resources:{accounts:[],rooms:[],games:[],databases:[],services:[]},localPracticeIds:[],browserClosed:false};
try{
 const page=await browser.newPage({viewport:{width:393,height:844},deviceScaleFactor:1}),errors=[],externalRequests=[];
 page.on('pageerror',error=>errors.push(error.message));await page.route(/^https?:\/\//,route=>{externalRequests.push(route.request().url());return route.abort();});
 await page.setContent('<style>body{margin:0}</style><canvas id="screen"></canvas>');
 await page.evaluate(async fonts=>{for(const [name,data]of Object.entries(fonts)){const face=new FontFace('Packaged-'+name,'url('+data+')');document.fonts.add(await face.load());}},fonts);await page.addScriptTag({content:bundle});
 const flow=await page.evaluate(async({assets,fonts})=>{
  const app=ArenaPreview,cache=new Map();app.setWebFonts(Object.fromEntries(Object.keys(fonts).map(name=>[name,'Packaged-'+name])));app.configureDocumentMetrics(document.querySelector('canvas'));
  await Promise.all(Object.entries(assets).map(async([name,data])=>{const image=new Image();image.src=data;await image.decode();cache.set(name,image);}));
  const trace=[],localPracticeIds=[];
  function advanceTo(p,phase){for(let i=0;i<180;i++){const before=p.view().game.phase;if(before===phase)return;if(!p.stepBot(true))throw Error('Practice stalled '+before+' -> '+phase);trace.push({before,after:p.view().game.phase});}throw Error('Practice transition limit');}
  function createPractice(){const p=new app.PracticeSession({...app.defaultSettings,playerCount:12,captainMode:'random_order',brawlModeEnabled:false,earlyAssassinationEnabled:false,treasuresEnabled:false},'微信仙友7962-Alpha');localPracticeIds.push(p.view().game.id);return p;}
  let practice=createPractice();for(let attempt=0;attempt<60;attempt++){advanceTo(practice,'proposing');const g=practice.view().game,cap=g.players.find(p=>p.id===g.captainId);if([4,12].includes(cap.seat))break;if(attempt===59)throw Error('No 4/12-seat captain state');practice=createPractice();}
  const g=practice.view().game,captain=g.players.find(p=>p.id===g.captainId),size=g.missionSizes[g.mission-1];practice.switchSeat(captain.id);
  practice.act({type:'proposeTeam',payload:{playerIds:[captain.id,...g.players.filter(p=>p.id!==captain.id).slice(0,size-1).map(p=>p.id)],direction:'clockwise'}});practice.act({type:'startTeamVote',payload:{}});
  const models={};function snapshot(name,warning){const room=practice.view(),ui={privateRoleVisible:false,ballotVisible:false};app.syncGameUi(ui,room,false,practice.user.id);if(ui.overlay)app.handleGameOverlay(ui,room,'overlayClose');if(warning){ui.warning=warning;ui.missionChoice=true;}const m=app.gameScreen(room,practice.user,ui);m.rows=m.rows.filter(r=>r.id!=='chat');m.rows.push({id:'bot',text:'电脑代操下一步'},{id:'exitPractice',text:'退出练习'});m.web.practice=true;models[name]=m;return room.game.phase;}
  if(snapshot('team_vote')!=='team_vote')throw Error('Expected real team vote');practice.act({type:'teamVote',payload:{approve:true}});if(snapshot('mission','请重新核对当前出征队伍，选择合适的任务牌后再确认提交，当前选择尚未提交。')!=='mission')throw Error('Expected real mission');advanceTo(practice,'finished');if(snapshot('finished')!=='finished')throw Error('Expected real terminal game');
  const gameIds=Object.values(models).map(m=>m.web.room.game.id);if(new Set(gameIds).size!==1)throw Error('Three states are not the same game');globalThis.stableArenaModels={models,cache};return {trace,localPracticeIds,gameId:gameIds[0],captainSeat:captain.seat,playerIds:g.players.map(p=>p.id)};
 },{assets,fonts});manifest.localPracticeIds=flow.localPracticeIds;manifest.flow=flow;
 const captures=[{phase:'team_vote',width:393,height:844},{phase:'mission',width:393,height:844},{phase:'finished',width:393,height:844},{phase:'mission',width:393,height:650},{phase:'finished',width:320,height:568}];
 for(const state of captures){await page.setViewportSize({width:state.width,height:state.height});
  const report=await page.evaluate(({state,runId})=>{
   const app=ArenaPreview,{models,cache}=stableArenaModels,model=models[state.phase],canvas=document.querySelector('canvas');canvas.width=state.width;canvas.height=state.height;model.scroll=0;app.configureDocumentMetrics(canvas);
   const viewport={width:state.width,height:state.height,top:44,bottom:34,menuButton:{left:state.width-100,right:state.width-12,top:44,bottom:76,width:88,height:32}},start=performance.now(),layout=app.layoutWebScreen(model,viewport),layoutMs=performance.now()-start;
   const arena=layout.nodes.find(n=>n.id==='arena-frame'),table=layout.nodes.find(n=>n.id==='pantao-table'),seats=layout.nodes.filter(n=>n.skin==='orbit-seat');if(!arena||!table||seats.length!==12)throw Error('Missing twelve-seat stable arena');
   const geometry=JSON.parse(arena.detail),polygon=JSON.parse(table.detail).entityPolygon.map(p=>({x:p.x+arena.x,y:p.y+arena.y})),collisions=[],parts=s=>(s.collisionRegions??[]).map(r=>({...r,x:s.x+r.x,y:s.y+r.y})),intersects=(a,b)=>a.x+a.width>b.x+.001&&b.x+b.width>a.x+.001&&a.y+a.height>b.y+.001&&b.y+b.height>a.y+.001;
   for(let i=0;i<seats.length;i++)for(const r of parts(seats[i])){if(app.convexPolygonIntersectsRect(polygon,r,2.99))collisions.push({kind:'table',player:seats[i].id});for(const other of seats.slice(i+1))for(const b of parts(other))if(intersects(r,b))collisions.push({kind:'player',a:seats[i].id,b:other.id});}
   const footprint={arena:[arena.x,arena.y,arena.width,arena.height],table:[table.x,table.y,table.width,table.height,table.rotation],players:seats.map(s=>({seat:s.count,card:[s.x,s.y,s.width,s.height],avatar:[s.x+(s.width-s.avatarSize)/2,s.y,s.avatarSize],name:[s.x,s.y+s.avatarSize+2,s.width,18],well:[s.x,s.y+s.avatarSize+22,s.width,52]}))},usedImages=[...new Set(layout.nodes.map(n=>n.image).filter(Boolean))],missingImages=usedImages.filter(name=>!cache.has(name==='emblems/cards.png'?'symbols/cards-ink.png':name)),horizontalOverflow=layout.nodes.filter(n=>n.x<-.1||n.x+n.width>state.width+.1).map(n=>n.id);
   app.renderScreen(model,canvas,viewport,{get:name=>cache.get(name)},layout);globalThis.currentStableArena={model,viewport,cache};return {runId,state,gameId:model.web.room.game.id,fontStatus:document.fonts.status,layoutMs,maxScroll:layout.maxScroll,geometry,footprint,seats,collisions,missingImages,horizontalOverflow};
  },{state,runId});const name=state.phase+'-'+state.width+'x'+state.height;await page.screenshot({path:join(out,name+'.png')});
  if(report.maxScroll>0){await page.evaluate(maxScroll=>{const {model,viewport,cache}=currentStableArena;model.scroll=maxScroll;ArenaPreview.renderScreen(model,document.querySelector('canvas'),viewport,{get:name=>cache.get(name)});},report.maxScroll);await page.screenshot({path:join(out,name+'-bottom.png')});}reports.push({...report,errors:[...errors],externalRequests:[...externalRequests]});}
 await page.close();
}finally{await browser.close();manifest.browserClosed=true;await writeFile(join(out,'canvas-results.json'),JSON.stringify(reports,null,2)+'\n');await writeFile(join(out,'run-manifest.json'),JSON.stringify(manifest,null,2)+'\n');}
const baseline=JSON.stringify(reports[0]?.footprint),invalid=reports.filter(r=>r.errors.length||r.externalRequests.length||r.fontStatus!=='loaded'||r.collisions.length||r.missingImages.length||r.horizontalOverflow.length||r.state.width===393&&JSON.stringify(r.footprint)!==baseline);
console.log(JSON.stringify(reports.map(r=>({state:r.state,gameId:r.gameId,layoutMs:r.layoutMs,tableWidth:r.footprint.table[2],arenaY:r.footprint.arena[1],arenaHeight:r.footprint.arena[3],rotation:r.geometry.ellipse.rotation,stable393:r.state.width!==393||JSON.stringify(r.footprint)===baseline,collisions:r.collisions,missingImages:r.missingImages,horizontalOverflow:r.horizontalOverflow,errors:r.errors})),null,2));if(invalid.length)throw Error('Stable Canvas validation failed: '+invalid.map(r=>r.state.phase+'-'+r.state.width+'x'+r.state.height).join(', '));
