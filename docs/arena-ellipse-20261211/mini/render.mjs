// Offline same-match three-state Canvas check. No HTTP, database or account writes.
import {build} from 'esbuild';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
if(process.env.ARENA_SOURCE_STABLE!=='1')throw Error('Wait for source stability; then set ARENA_SOURCE_STABLE=1.');
const root=process.cwd(),out=join(root,'docs/arena-ellipse-20261211/mini'),runId='ellipse-mini-'+randomUUID();
await mkdir(out,{recursive:true});
const modulePath=process.env.MINIGAME_PLAYWRIGHT_PATH;if(!modulePath)throw Error('Use an existing Playwright module; do not install dependencies.');
const {chromium}=await import(pathToFileURL(modulePath).href),sha=data=>createHash('sha256').update(data).digest('hex');
const paths=['apps/minigame/src/ui/web-document.ts','apps/minigame/src/ui/web-document-layout.ts','apps/minigame/src/ui/touch.ts','apps/web/src/stable-table-layout.ts','apps/web/src/tilted-table-layout.ts','apps/web/src/round-table-layout.ts','apps/minigame/src/ui/web-layout.ts','apps/minigame/src/ui/web-render.ts','apps/minigame/src/screens/practice.ts','apps/minigame/src/screens/game.ts'];
const sourceSha256=Object.fromEntries(await Promise.all(paths.map(async p=>[p,sha(await readFile(join(root,p)))])));
const entry=`export {attachTouchNavigation} from './apps/minigame/src/ui/touch.ts';export {gameAction} from './apps/minigame/src/screens/game.ts';export {setWebFonts,configureDocumentMetrics} from './apps/minigame/src/ui/web-render.ts';export {renderScreen} from './apps/minigame/src/ui/widgets.ts';export {layoutWebScreen} from './apps/minigame/src/ui/web-layout.ts';export {PracticeSession} from './apps/minigame/src/screens/practice.ts';export {gameScreen,syncGameUi,handleGameOverlay} from './apps/minigame/src/screens/game.ts';export {defaultSettings} from './packages/contracts/src/index.ts';export {convexPolygonIntersectsRect} from './apps/web/src/round-table-layout.ts';`;
const bundle=(await build({stdin:{contents:entry,resolveDir:root},bundle:true,format:'iife',globalName:'ArenaPreview',write:false,logLevel:'silent'})).outputFiles[0].text;
const assets={},assetSha256={},fonts={},fontSha256={},packageRoot=join(root,'dist/minigame');
for(const folder of ['scenes','roles','avatars','emblems'])for(const name of await readdir(join(packageRoot,'art',folder))){
 if(!/\.(?:jpg|png)$/.test(name))continue;const p='art/'+folder+'/'+name,data=await readFile(join(packageRoot,p)),logical=folder+'/'+name.replace(/\.jpg$/,'.webp');assets[logical]='data:image/'+(name.endsWith('.png')?'png':'jpeg')+';base64,'+data.toString('base64');assetSha256[p]=sha(data);
 if(folder==='avatars')assets['/art/'+logical+'?v=v2']=assets[logical];if(folder==='emblems')assets['symbols/'+name]=assets[logical];
}
for(const name of ['calligraphy','sans','display','sans700','homeInterface']){const p=(name==='sans'||name==='calligraphy'?'art/fonts/':'web-fonts/')+name+'.ttf',data=await readFile(join(packageRoot,p));fonts[name]='data:font/ttf;base64,'+data.toString('base64');fontSha256[p]=sha(data);}
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'}),reports=[],errors=[],externalRequests=[];
const manifest={runId,baselineCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),sourceSha256,bundleSha256:sha(bundle),fontSha256,resources:{accounts:[],rooms:[],games:[],databases:[],services:[]},browserClosed:false};
try{
 const page=await browser.newPage({viewport:{width:393,height:650},deviceScaleFactor:1});page.on('pageerror',e=>errors.push(e.message));await page.route(/^https?:\/\//,route=>{externalRequests.push(route.request().url());return route.abort();});
 await page.setContent('<style>body{margin:0}</style><canvas id="screen"></canvas>');await page.evaluate(async fonts=>{for(const[name,data]of Object.entries(fonts)){const f=new FontFace('Packaged-'+name,'url('+data+')');document.fonts.add(await f.load());}},fonts);await page.addScriptTag({content:bundle});
 manifest.flows=await page.evaluate(async({assets,fonts})=>{
  const app=ArenaPreview,cache=new Map();app.setWebFonts(Object.fromEntries(Object.keys(fonts).map(name=>[name,'Packaged-'+name])));app.configureDocumentMetrics(document.querySelector('canvas'));
  await Promise.all(Object.entries(assets).map(async([name,data])=>{const image=new Image();image.src=data;await image.decode();cache.set(name,image);}));
  const groups={},flows=[];
  for(const count of [9,11,12]){
   let p;const attempts=[];
   for(let i=0;i<160;i++){p=new app.PracticeSession({...app.defaultSettings,playerCount:count,captainMode:'seat_order',earlyAssassinationEnabled:false,treasuresEnabled:false},'红孩儿执行者昵称Alpha123');attempts.push(p.view().game.id);if(p.perspectives().find(v=>v.role==='assassin').id===p.user.id)break;if(i===159)throw Error('Could not select a local self-assassin sample');}
   while(p.view().game.phase!=='proposing')if(!p.stepBot(true))throw Error('Initial practice stalled');
   const snapshots={},trace=[],actorId=p.user.id;
   function snapshot(phase,overlay){const room=p.view(),user={...p.user},ui={privateRoleVisible:false,ballotVisible:false};app.syncGameUi(ui,room,false,user.id);if(ui.overlay)app.handleGameOverlay(ui,room,'overlayClose');if(overlay)app.handleGameOverlay(ui,room,overlay,user.id);const model=app.gameScreen(room,user,ui);if(model.web)model.web.practice=true;snapshots[phase]={model,room,user,ui};return room.game.phase;}
   let g=p.view().game;const size=g.missionSizes[g.mission-1],blue=p.perspectives().filter(v=>!['assassin','morgana','mordred','minion','oberon'].includes(v.role));
   p.act({type:'proposeTeam',payload:{playerIds:[actorId,...blue.slice(0,size-1).map(v=>v.id)],direction:'clockwise'}});p.act({type:'startTeamVote',payload:{}});snapshot('team_vote');
   p.act({type:'teamVote',payload:{approve:true}});if(snapshot('mission')!=='mission')throw Error('Expected first real mission');
   p.act({type:'missionVote',payload:{success:true}});
   for(let i=0;i<200&&p.view().game.phase!=='assassination';i++){
    g=p.view().game;const before=g.phase;if(g.result)throw Error('All-blue path ended before assassination');
    if(['proposing','discussion'].includes(g.phase)){
     p.switchSeat(g.captainId);const good=p.perspectives().filter(v=>!['assassin','morgana','mordred','minion','oberon'].includes(v.role)).slice(0,g.missionSizes[g.mission-1]).map(v=>v.id);
     if(g.phase==='proposing')p.act({type:'proposeTeam',payload:{playerIds:good,direction:'clockwise'}});else {p.act({type:'updateTeamDraft',payload:{playerIds:good,direction:'clockwise'}});p.act({type:'startTeamVote',payload:{}});}
    }else if(g.phase==='team_vote')p.act({type:'teamVote',payload:{approve:true}});else if(g.phase==='mission'&&g.rounds.filter(r=>r.result?.passed).length>=2){p.switchSeat(actorId);p.stepBot(true);}else if(g.phase==='mission'&&g.rounds.at(-1).team.includes(p.user.id))p.act({type:'missionVote',payload:{success:true}});else if(!p.stepBot(true))throw Error('Practice stalled at '+g.phase);
    trace.push({before,after:p.view().game.phase});
   }
   if(p.view().game.phase!=='assassination')throw Error('No real assassination');
   const waitUser=p.perspectives().find(v=>v.id!==actorId&&v.role==='merlin');p.switchSeat(waitUser.id);snapshot('assassination');p.stepBot(true);snapshot('finished');
   const ids=['team_vote','mission','assassination','finished'].map(k=>snapshots[k].room.game.id);if(new Set(ids).size!==1)throw Error('Not one match');groups[count]=snapshots;flows.push({count,gameId:ids[0],localPracticeIds:attempts,actorId,actorNickname:snapshots.assassination.room.game.players.find(v=>v.id===actorId).nickname,missionFunctionRetested:false,trace});
  }
  globalThis.viewportGroups={groups,cache};return flows;
 },{assets,fonts});
 const captures=[...([9,11,12].flatMap(count=>['team_vote','mission','assassination'].map(phase=>({count,phase,width:393,height:650})))),{count:12,phase:'finished',width:393,height:650},{count:12,phase:'assassination',width:320,height:568}];
 for(const state of captures){await page.setViewportSize({width:state.width,height:state.height});
  const report=await page.evaluate(({state,runId})=>{
   const app=ArenaPreview,{groups,cache}=viewportGroups,s=groups[state.count][state.phase],model=s.model,canvas=document.querySelector('canvas');canvas.width=state.width;canvas.height=state.height;model.scroll=0;model.horizontalScroll=0;app.configureDocumentMetrics(canvas);
   const viewport={width:state.width,height:state.height,top:44,bottom:34,menuButton:{left:state.width-100,right:state.width-12,top:44,bottom:76,width:88,height:32}},layout=app.layoutWebScreen(model,viewport),seats=layout.nodes.filter(n=>n.skin==='orbit-seat'),menus=layout.nodes.filter(n=>n.badge==='utility'),arena=layout.nodes.find(n=>n.id==='arena-frame'),table=layout.nodes.find(n=>n.id==='pantao-table'),phase=layout.nodes.find(n=>n.id==='phase-summary'),actor=s.room.game.players.find(p=>p.id===s.room.game.assassinId);
   const ellipseGeometry=arena?JSON.parse(arena.detail):undefined;let ellipseError=0,avatarEllipseError=0;if(arena){const e=ellipseGeometry.ellipse,a=e.rotation*Math.PI/180,cx=arena.x+e.centerX,cy=arena.y+e.centerY;for(const seat of seats){const dx=seat.x+seat.width/2-cx,dy=seat.y+seat.height/2-cy,x=(dx*Math.cos(a)+dy*Math.sin(a))/e.radiusX,y=(-dx*Math.sin(a)+dy*Math.cos(a))/e.radiusY;ellipseError=Math.max(ellipseError,Math.abs(x*x+y*y-1));const avatarCy=seat.y+seat.avatarSize/2,centerY=cy+(seat.avatarSize-seat.height)/2,ady=avatarCy-centerY,ax=(dx*Math.cos(a)+ady*Math.sin(a))/e.radiusX,ay=(-dx*Math.sin(a)+ady*Math.cos(a))/e.radiusY;avatarEllipseError=Math.max(avatarEllipseError,Math.abs(ax*ax+ay*ay-1));}}
   const footprint=arena?{arena:[arena.x,arena.y,arena.width,arena.height],table:[table.x,table.y,table.width,table.height,table.rotation],players:seats.map(n=>[n.count,n.x,n.y,n.width,n.height,n.avatarSize])}:undefined;
   const allPlayersFirst=seats.length===state.count&&seats.every(n=>n.y>=layout.contentTop&&n.y+n.height<=layout.contentBottom),menusFirst=menus.length>0&&menus.every(n=>n.fixed&&n.y>=44&&n.y+n.height<=state.height-34),below=seats.filter(n=>n.y+n.height>layout.contentBottom).map(n=>({seat:n.count,overlap:n.y+n.height-layout.contentBottom}));
   const drawnPhase=[],proto=CanvasRenderingContext2D.prototype,original=proto.fillText;proto.fillText=function(value,...args){if(phase?.lines?.includes(value))drawnPhase.push(value);return original.call(this,value,...args);};let hits;try{hits=app.renderScreen(model,canvas,viewport,{get:name=>cache.get(name)},layout);}finally{proto.fillText=original;}
   globalThis.viewportCurrent={model,viewport,cache,layout,hits};
   return {runId,state,gameId:s.room.game.id,fontStatus:document.fonts.status,ellipseGeometry,ellipseError,avatarEllipseError,footprint,allPlayersFirst,menusFirst,below,phase:phase?{text:phase.text,lines:phase.lines,height:phase.height,lineHeight:phase.lineHeight,drawnPhase}:undefined,actor:actor?{seat:actor.seat,nickname:actor.nickname}:undefined,menus:menus.map(n=>({id:n.id,x:n.x,y:n.y,width:n.width,height:n.height})),contentTop:layout.contentTop,contentBottom:layout.contentBottom,maxScroll:layout.maxScroll,action:layout.nodes.find(n=>n.id==='action-dock'),modal:state.phase==='mission_modal'?{kind:model.web.document.kind,choices:layout.nodes.filter(n=>n.id.startsWith('mission-choice:')||n.id==='submitMission').map(n=>({id:n.id,selected:n.selected,disabled:n.disabled,x:n.x,y:n.y,width:n.width,height:n.height}))}:undefined};
  },{state,runId});const name=state.count+'-'+state.phase+'-'+state.width+'x'+state.height;await page.screenshot({path:join(out,name+'.png')});
  if(state.count===12&&state.phase==='team_vote'){
   report.metadataGesture=await page.evaluate(()=>{
    const app=ArenaPreview,{model,viewport,cache,layout,hits}=viewportCurrent,hit=hits.find(n=>n.scrollMaxX),seat=layout.nodes.find(n=>n.id===hit.id.slice('metadata:'.length)),callbacks={};let vertical=0,taps=0;
    const runtime={onTouchStart:f=>callbacks.start=f,onTouchMove:f=>callbacks.move=f,onTouchEnd:f=>callbacks.end=f,onTouchCancel:f=>callbacks.cancel=f};
    const stop=app.attachTouchNavigation(runtime,{scrollBy:()=>{vertical++;},tap:()=>{taps++;},canScrollHorizontal:(x,y)=>hits.some(r=>r.scrollMaxX!==undefined&&x>=(r.clipLeft??0)&&x<=(r.clipRight??viewport.width)&&y>=r.y&&y<=r.y+r.height),scrollHorizontal:delta=>{model.horizontalScroll=Math.max(0,Math.min(hit.scrollMaxX,model.horizontalScroll+delta));}});
    const x=hit.x+hit.width-4,y=hit.y+9;callbacks.start({touches:[{clientX:x,clientY:y}]});callbacks.move({touches:[{clientX:x-70,clientY:y}]});callbacks.end({changedTouches:[{clientX:x-70,clientY:y}]});const after=app.layoutWebScreen(model,viewport),moved=after.nodes.find(n=>n.id===seat.id);app.renderScreen(model,document.querySelector('canvas'),viewport,{get:name=>cache.get(name)},after);
    const result={offset:moved.metadataOffset,max:hit.scrollMaxX,verticalDuringHorizontal:vertical,taps,coordinatesUnchanged:[seat.x,seat.y,seat.width,seat.height].join() ===[moved.x,moved.y,moved.width,moved.height].join()};
    callbacks.start({touches:[{clientX:x,clientY:y}]});callbacks.move({touches:[{clientX:x+1,clientY:y-35}]});callbacks.end({changedTouches:[{clientX:x+1,clientY:y-35}]});result.verticalDragCalls=vertical;stop();return result;
   });await page.screenshot({path:join(out,name+'-metadata-swiped.png')});
  }
  reports.push(report);
 }
 await page.close();
}finally{await browser.close();manifest.browserClosed=true;manifest.errors=errors;manifest.externalRequests=externalRequests;await writeFile(join(out,'canvas-results.json'),JSON.stringify(reports,null,2)+'\n');await writeFile(join(out,'run-manifest.json'),JSON.stringify(manifest,null,2)+'\n');}
const baseline=new Map();for(const r of reports){if(r.state.width!==393||!r.footprint)continue;const key=r.state.count,value=JSON.stringify(r.footprint);if(baseline.has(key)&&baseline.get(key)!==value)throw Error('Match coordinates changed');baseline.set(key,value);}
// A production middle dot is painted glyph by glyph. Complete actor content
// is checked against real-font wrapped lines and their actual slot, not an
// assumption that each Canvas fillText call must contain an entire line.
const failed=reports.filter(r=>r.fontStatus!=='loaded'||r.state.phase!=='mission_modal'&&!r.menusFirst||r.state.width===393&&r.state.phase!=='mission_modal'&&!r.allPlayersFirst||r.ellipseGeometry&&(r.ellipseGeometry.orbitShape==='rounded-perimeter'||r.ellipseError>.00001||r.avatarEllipseError>.00001)||r.actor&&(!r.phase.text.includes(r.actor.seat+'号 '+r.actor.nickname)||r.phase.lines.join('')!==r.phase.text||r.phase.lines.length*r.phase.lineHeight>r.phase.height));
console.log(JSON.stringify(reports.map(({state,allPlayersFirst,menusFirst,below,actor,metadataGesture})=>({state,allPlayersFirst,menusFirst,below,actor,metadataGesture})),null,2));if(failed.length||errors.length||externalRequests.length)throw Error('Viewport acceptance failed');
