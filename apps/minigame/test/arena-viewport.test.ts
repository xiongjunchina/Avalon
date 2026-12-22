import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameScreen,handleGameOverlay,type GameUiState} from '../src/screens/game.js';
import {layoutWebScreen,orbitMetadataLabels} from '../src/ui/web-layout.js';
import {attachTouchNavigation} from '../src/ui/touch.js';
const viewport={width:393,height:650,top:44,bottom:34,menuButton:{left:293,right:381,top:44,bottom:76,width:88,height:32}};
function fixture(count:number,phase:'team_vote'|'mission'|'assassination'='team_vote',brawl=false){
 const practice=new PracticeSession({...defaultSettings,playerCount:count,brawlModeEnabled:brawl},'执行者完整昵称Alpha123'),room=practice.view(),game=room.game!;
 game.phase=phase;game.captainId=practice.user.id;game.assassinId=phase==='assassination'?practice.user.id:undefined;
 game.rounds=[{number:1,mission:1,captainId:practice.user.id,direction:'clockwise',team:game.players.slice(0,game.missionSizes[0]).map(p=>p.id)}];
 game.teamVote={votedIds:[],ballots:{}};
 const ui:GameUiState={privateRoleVisible:false,ballotVisible:false};
 const model=()=>{const m=gameScreen(room,practice.user,ui);m.web!.practice=true;return m;};return {practice,room,ui,model};
}
test('9/11/12-player 393x650 native table retains every player, action and inline five-menu dock in the first screen',()=>{
 for(const count of [9,11,12]){
  let baseline:unknown;
  for(const phase of ['team_vote','mission','assassination'] as const){
   const f=fixture(count,phase),layout=layoutWebScreen(f.model(),viewport),seats=layout.nodes.filter(n=>n.skin==='orbit-seat'),menus=layout.nodes.filter(n=>n.badge==='utility');
   assert.equal(seats.length,count);assert.equal(menus.length,5);
   assert.ok(seats.every(n=>n.avatarSize!>=44&&n.fontSize!>=12&&n.y>=layout.contentTop&&n.y+n.height<=layout.contentBottom));
   assert.ok(menus.every(n=>!n.fixed&&n.y>=viewport.top&&n.y+n.height<=viewport.height-viewport.bottom));
   const dock=layout.nodes.find(n=>n.id==='action-dock')!;assert.ok(dock.y+dock.height<=layout.contentBottom);
   const footprint=seats.map(n=>[n.count,n.x,n.y,n.width,n.height]);if(baseline)assert.deepEqual(footprint,baseline);else baseline=footprint;
   if(phase==='assassination'){const header=layout.nodes.find(n=>n.id==='phase-summary')??layout.nodes.find(n=>n.id==='current-round')!;assert.ok(header.text.includes('1号 执行者完整昵称Alpha123'));if(header.lines)assert.equal(header.lines.join(''),header.text);if(header.lines&&header.lineHeight)assert.ok(header.lines.length*header.lineHeight<=header.height);}
  }
 }
});
test('finished brawl seats show revealed teams even with a stale assassination target and team draft',()=>{
 const f=fixture(11,'assassination',true),game=f.room.game!,tang=game.players[0]!,assassin=game.players[1]!;
 game.assassinId=assassin.id;
 f.ui.targetId=tang.id;
 f.ui.selectedIds=[assassin.id];
 const seats=()=>layoutWebScreen(f.model(),viewport).nodes.filter(n=>n.skin==='orbit-seat');
 const target=seats().find(n=>n.id==='player:'+tang.id)!;
 assert.equal(target.selected,true);
 assert.ok(target.auxiliaryStatuses?.includes('锁定'));
 assert.ok(seats().every(n=>!n.assassinationTarget));
 game.phase='finished';
 game.assassinId=undefined;
 game.result={winner:'blue',reason:'merlin_survived',targetId:tang.id};
 game.revealedRoles={[tang.id]:'percival',[assassin.id]:'assassin'};
 game.revealedBrawlRoles={[tang.id]:'tang_seng',[assassin.id]:'hong_haier'};
 const result=seats(),blue=result.find(n=>n.id===target.id)!,red=result.find(n=>n.id==='player:'+assassin.id)!;
 assert.equal(blue.roleText,'唐三藏');
 assert.equal(blue.team,'blue');
 assert.equal(red.team,'red');
 assert.ok(result.every(n=>!n.selected));
 assert.deepEqual(result.filter(n=>n.assassinationTarget).map(n=>n.id),[blue.id]);
 const verdict=layoutWebScreen(f.model(),viewport).nodes.find(n=>n.id==='result-hero')!.assassination!;
 assert.deepEqual([verdict.actor,verdict.verb,verdict.target,verdict.targetTeam],['2号红孩儿','误刺','1号唐三藏','blue']);
});
test('classic conclusion uses only the settled assassination and preserves the original reason',()=>{
 const f=fixture(10),game=f.room.game!,merlin=game.players[4]!,assassin=game.players[2]!;
 f.ui.targetId=game.players[0]!.id;
 game.phase='finished';
 game.revealedRoles={[merlin.id]:'merlin',[assassin.id]:'assassin'};
 game.result={winner:'red',reason:'early_merlin_found',targetId:merlin.id};
 const nodes=()=>layoutWebScreen(f.model(),viewport).nodes;
 const result=nodes(),hero=result.find(n=>n.id==='result-hero')!,verdict=hero.assassination!;
 assert.deepEqual([verdict.actor,verdict.verb,verdict.target],['3号红孩儿','命中','5号孙悟空']);
 assert.equal(JSON.parse(hero.detail!).reason,'提前刺杀命中孙悟空');
 assert.deepEqual(result.filter(n=>n.assassinationTarget).map(n=>n.id),['player:'+merlin.id]);
 game.result={winner:'red',reason:'three_failures',targetId:merlin.id};
 assert.ok(nodes().every(n=>!n.assassinationTarget&&!n.assassination));
});
test('compact mission button group fits with the established player list and five menus unchanged',()=>{
 for(const [width,height]of [[360,640],[360,650],[393,650],[393,700],[1280,800]])for(const brawl of [false,true]){
  const f=fixture(12,'mission',brawl),v={width:width!,height:height!,top:47,bottom:34,menuButton:{left:width!-100,right:width!-12,top:44,bottom:76,width:88,height:32}},layout=layoutWebScreen(f.model(),v);
  const required=layout.nodes.filter(n=>n.skin==='orbit-seat'||['mission-choice:success','mission-choice:fail','submitMission'].includes(n.id));
  assert.equal(required.length,15);assert.ok(required.every(n=>n.y>=(n.clipTop??layout.contentTop)&&n.y+n.height<=(n.clipBottom??layout.contentBottom)),`${width}x${height}/${brawl?'brawl':'classic'}: complete players and direct mission controls must fit`);
  const menus=layout.nodes.filter(n=>n.badge==='utility');assert.equal(menus.length,5);assert.ok(menus.every(n=>!n.fixed&&n.y+n.height<=v.height-v.bottom));
  for(const id of ['mission-choice:success','mission-choice:fail','submitMission'])assert.equal(layout.nodes.find(n=>n.id===id)?.height,width!<560?44:48);
  const phase=layout.nodes.find(n=>n.id==='phase-summary'),header=phase??layout.nodes.find(n=>n.id==='current-round')!;
  if(phase)assert.ok(phase.lines!.length*phase.lineHeight!<=phase.height,'the established context remains fully readable');
  const arena=layout.nodes.find(n=>n.id==='arena-frame')!;
  if(width===393){assert.ok(arena.y>=header.y+header.height+8);assert.equal(arena.height,380,'the existing player list height is retained');}
 }
});
test('player metadata never captures a horizontal gesture and its detail tap remains available',()=>{
 const f=fixture(12),model=f.model(),first=layoutWebScreen(model,viewport),hit=first.nodes.find(n=>n.skin==='orbit-metadata-hitbox')!;
 assert.ok(hit);const seat=first.nodes.find(n=>n.id===hit.id.slice('metadata:'.length))!;assert.deepEqual(orbitMetadataLabels(seat).map(v=>v.text),['队长','已选','待投']);
 assert.equal(first.nodes.some(n=>n.skin==='orbit-metadata-hitbox'&&n.scrollMaxX!==undefined),false);
 const callbacks:Record<string,(event:any)=>void>={},runtime:any={onTouchStart:(f:any)=>callbacks.start=f,onTouchMove:(f:any)=>callbacks.move=f,onTouchEnd:(f:any)=>callbacks.end=f,onTouchCancel:(f:any)=>callbacks.cancel=f};
 let pageScroll=0,taps=0,horizontal=0;
 const stop=attachTouchNavigation(runtime,{scrollBy:()=>{pageScroll++;},tap:()=>{taps++;},canScrollHorizontal:(x,y)=>first.nodes.some(n=>n.scrollMaxX!==undefined&&x>=(n.clipLeft??0)&&x<=(n.clipRight??393)&&y>=n.y&&y<=n.y+n.height),scrollHorizontal:delta=>{horizontal+=delta;}});
 const x=hit.x+hit.width/2,y=hit.y+9;
 callbacks.start({touches:[{clientX:x,clientY:y}]});callbacks.move({touches:[{clientX:x-70,clientY:y}]});callbacks.end({changedTouches:[{clientX:x-70,clientY:y}]});
 assert.equal(horizontal,0);assert.equal(taps,0);
 const moved=layoutWebScreen(model,viewport).nodes.find(n=>n.id===seat.id)!;assert.equal(moved.metadataPage,0);assert.equal(moved.metadataOffset,0);assert.deepEqual([moved.x,moved.y,moved.width,moved.height],[seat.x,seat.y,seat.width,seat.height]);
 callbacks.start({touches:[{clientX:x,clientY:y}]});callbacks.move({touches:[{clientX:x+1,clientY:y-40}]});callbacks.end({changedTouches:[{clientX:x+1,clientY:y-40}]});assert.ok(pageScroll>0);assert.equal(taps,0);stop();
});
test('mission selection stays directly on the table and persists through its next layout',()=>{
 const f=fixture(12,'mission'),initial=layoutWebScreen(f.model(),viewport);assert.ok(initial.nodes.find(n=>n.id==='mission-choice:success'));assert.ok(!initial.nodes.find(n=>n.id==='openMission'));
 handleGameOverlay(f.ui,f.room,'mission-choice:success',f.practice.user.id);assert.equal(f.ui.missionChoice,true);
 const table=layoutWebScreen(f.model(),viewport);assert.equal(f.model().web!.page,'table');assert.ok(table.nodes.find(n=>n.id==='mission-choice:success')!.selected);assert.equal(table.nodes.find(n=>n.id==='submitMission')!.disabled,false);
});
