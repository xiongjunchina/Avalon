import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameScreen,handleGameOverlay,type GameUiState} from '../src/screens/game.js';
import {layoutWebScreen,orbitMetadataLabels} from '../src/ui/web-layout.js';
import {attachTouchNavigation} from '../src/ui/touch.js';
import {metadataPageAfterDrag,type OrbitMetadataPages} from '../src/ui/orbit-metadata.js';
const viewport={width:393,height:650,top:44,bottom:34,menuButton:{left:293,right:381,top:44,bottom:76,width:88,height:32}};
function fixture(count:number,phase:'team_vote'|'mission'|'assassination'='team_vote'){
 const practice=new PracticeSession({...defaultSettings,playerCount:count},'执行者完整昵称Alpha123'),room=practice.view(),game=room.game!;
 game.phase=phase;game.captainId=practice.user.id;game.assassinId=phase==='assassination'?practice.user.id:undefined;
 game.rounds=[{number:1,mission:1,captainId:practice.user.id,direction:'clockwise',team:game.players.slice(0,game.missionSizes[0]).map(p=>p.id)}];
 game.teamVote={votedIds:[],ballots:{}};
 const ui:GameUiState={privateRoleVisible:false,ballotVisible:false};
 const model=()=>{const m=gameScreen(room,practice.user,ui);m.web!.practice=true;return m;};return {practice,room,ui,model};
}
test('9/11/12-player 393x650 native table retains every player, action and fixed five-menu dock in the first screen',()=>{
 for(const count of [9,11,12]){
  let baseline:unknown;
  for(const phase of ['team_vote','mission','assassination'] as const){
   const f=fixture(count,phase),layout=layoutWebScreen(f.model(),viewport),seats=layout.nodes.filter(n=>n.skin==='orbit-seat'),menus=layout.nodes.filter(n=>n.badge==='utility');
   assert.equal(seats.length,count);assert.equal(menus.length,5);
   assert.ok(seats.every(n=>n.avatarSize!>=44&&n.fontSize!>=12&&n.y>=layout.contentTop&&n.y+n.height<=layout.contentBottom));
   assert.ok(menus.every(n=>n.fixed&&n.y>=viewport.top&&n.y+n.height<=viewport.height-viewport.bottom));
   const dock=layout.nodes.find(n=>n.id==='action-dock')!;assert.ok(dock.y+dock.height<=layout.contentBottom);
   const footprint=seats.map(n=>[n.count,n.x,n.y,n.width,n.height]);if(baseline)assert.deepEqual(footprint,baseline);else baseline=footprint;
   if(phase==='assassination'){const header=layout.nodes.find(n=>n.id==='phase-summary')!;assert.ok(header.text.includes('1号 执行者完整昵称Alpha123'));assert.equal(header.lines!.join(''),header.text);assert.ok(header.lines!.length*header.lineHeight!<=header.height);}
  }
 }
});
test('metadata horizontal gesture reveals full states without scrolling the page or tapping a seat',()=>{
 const f=fixture(12),model=f.model(),first=layoutWebScreen(model,viewport),hit=first.nodes.find(n=>n.scrollMaxX)!;
 assert.ok(hit);const seat=first.nodes.find(n=>n.id===hit.id.slice('metadata:'.length))!;assert.deepEqual(orbitMetadataLabels(seat).map(v=>v.text),['队长','已选','待投']);
 const callbacks:Record<string,(event:any)=>void>={},runtime:any={onTouchStart:(f:any)=>callbacks.start=f,onTouchMove:(f:any)=>callbacks.move=f,onTouchEnd:(f:any)=>callbacks.end=f,onTouchCancel:(f:any)=>callbacks.cancel=f};
 let pageScroll=0,taps=0,horizontal=0;const pages:OrbitMetadataPages={};
 const stop=attachTouchNavigation(runtime,{scrollBy:()=>{pageScroll++;},tap:()=>{taps++;},canScrollHorizontal:(x,y)=>first.nodes.some(n=>n.scrollMaxX!==undefined&&x>=(n.clipLeft??0)&&x<=(n.clipRight??393)&&y>=n.y&&y<=n.y+n.height),scrollHorizontal:delta=>{horizontal+=delta;pages[seat.id]={key:seat.metadataKey!,page:metadataPageAfterDrag(0,horizontal,seat.width,orbitMetadataLabels(seat).length)};}});
 const x=hit.x+hit.width/2,y=hit.y+9;
 callbacks.start({touches:[{clientX:x,clientY:y}]});callbacks.move({touches:[{clientX:x-70,clientY:y}]});callbacks.end({changedTouches:[{clientX:x-70,clientY:y}]});
 assert.ok(horizontal>0);assert.equal(pageScroll,0);assert.equal(taps,0);
 const moved=layoutWebScreen({...model,web:{...model.web!,metadataPages:pages}},viewport).nodes.find(n=>n.id===seat.id)!;assert.equal(moved.metadataPage,1);assert.equal(moved.metadataOffset,seat.width);assert.deepEqual([moved.x,moved.y,moved.width,moved.height],[seat.x,seat.y,seat.width,seat.height]);
 callbacks.start({touches:[{clientX:x,clientY:y}]});callbacks.move({touches:[{clientX:x+1,clientY:y-40}]});callbacks.end({changedTouches:[{clientX:x+1,clientY:y-40}]});assert.ok(pageScroll>0);assert.equal(taps,0);stop();
});
test('mission entry opens a real mission dialog and keeps selection when closed and reopened',()=>{
 const f=fixture(12,'mission');assert.ok(layoutWebScreen(f.model(),viewport).nodes.find(n=>n.id==='openMission'));
 handleGameOverlay(f.ui,f.room,'openMission',f.practice.user.id);assert.equal(f.model().web!.document!.kind,'mission');
 handleGameOverlay(f.ui,f.room,'mission-choice:success',f.practice.user.id);assert.equal(f.ui.missionChoice,true);
 handleGameOverlay(f.ui,f.room,'overlayClose',f.practice.user.id);handleGameOverlay(f.ui,f.room,'openMission',f.practice.user.id);
 const modal=layoutWebScreen(f.model(),viewport);assert.ok(modal.nodes.find(n=>n.id==='mission-choice:success')!.selected);assert.equal(modal.nodes.find(n=>n.id==='submitMission')!.disabled,false);
});
