import {hitTest} from '../src/ui/layout.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameScreen,handleGameOverlay,syncGameUi,type GameUiState} from '../src/screens/game.js';
import {layoutWebScreen,type WebNode} from '../src/ui/web-layout.js';
import {convexPolygonIntersectsRect,TABLE_ART_ASPECT_RATIO} from '../../web/src/round-table-layout.js';

function fixture(phase:'role_reveal'|'proposing'|'discussion'|'team_vote'|'mission'|'finished'){
 const practice=new PracticeSession({...defaultSettings,playerCount:12,brawlModeEnabled:true},'微信仙友7962');
 const room=practice.view(),game=room.game!,ui:GameUiState={privateRoleVisible:false,ballotVisible:false};
 game.phase=phase;game.captainId=practice.user.id;
 game.rounds=[{number:1,mission:1,captainId:practice.user.id,direction:'clockwise',team:game.players.slice(0,3).map(p=>p.id)}];
 if(phase==='finished'){
  game.result={winner:'blue',reason:'merlin_survived'};
  game.revealedRoles=Object.fromEntries(practice.perspectives().map(p=>[p.id,p.role]));
  game.brawl!.replayTimeline=Array.from({length:25},(_,i)=>({id:'record-'+i,roundNumber:i+1,mission:1,phase:'team_building' as const,actorId:practice.user.id,actorSeat:1,actorNickname:practice.user.nickname,roleId:'rulai_fozu',roleName:'如来佛祖',skillName:'五行山',outcome:'success' as const,detail:'完整法宝记录'+i,timestamp:new Date().toISOString()}));
 }
 const model=()=>{const m=gameScreen(room,practice.user,ui);m.web!.practice=true;return m;};
 return {practice,room,ui,model};
}
const viewport={width:393,height:852,top:47,bottom:34,menuButton:{left:295,right:383,top:44,bottom:76,width:88,height:32}};
function visibleParts(seat:WebNode){
 const regions=seat.collisionRegions!;assert.ok(regions?.length>=2,'collision data must include the real portrait and name');
 for(const r of regions)assert.ok(r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.x+r.width<=seat.width+.001&&r.y+r.height<=seat.height+.001,'visible blocks remain inside their card host');
 const avatar=seat.avatarSize!,required=[{x:(seat.width-avatar)/2,y:0,width:avatar,height:avatar},{x:(seat.width-avatar)/2,y:avatar-12,width:22,height:12},{x:0,y:avatar+2,width:seat.width,height:18},{x:0,y:avatar+22,width:seat.width,height:18}];
 for(const part of required)assert.ok(regions.some(r=>r.x<=part.x+.001&&r.y<=part.y+.001&&r.x+r.width>=part.x+part.width-.001&&r.y+r.height>=part.y+part.height-.001),'portrait, seat number, full nameplate and terminal identity cannot be omitted from collisions');
 assert.equal(seat.statusHeight,0,'status changes cannot push the avatar');
 return regions.map(r=>({...r,x:seat.x+r.x,y:seat.y+r.y}));
}

test('one stable player arena keeps the same table and card coordinates across live and terminal states',()=>{
 let baseline:unknown;
 for(const phase of ['role_reveal','team_vote','finished'] as const)for(const captainSeat of phase==='finished'?[1]:[1,4,8,12]){
  const f=fixture(phase),game=f.room.game!,captain=game.players.find(player=>player.seat===captainSeat)!;
  game.captainId=captain.id;game.rounds[0]!.captainId=captain.id;
  if(phase==='team_vote')game.rounds[0]!.team=[captain.id,...game.players.filter(player=>player.id!==captain.id).slice(0,2).map(player=>player.id)];
  const layout=layoutWebScreen(f.model(),viewport),nodes=layout.nodes;
  const arena=nodes.find(n=>n.id==='arena-frame')!,table=nodes.find(n=>n.id==='pantao-table')!,dock=nodes.find(n=>n.id==='action-dock')!,seats=nodes.filter(n=>n.skin==='orbit-seat'),menus=nodes.filter(n=>n.badge==='utility');
  const geometry=JSON.parse(arena.detail!),heading=nodes.find(n=>n.id==='current-round')!;
  assert.equal(geometry.stable,true);
  assert.equal(arena.y,heading.y+20+34,'the fixed phase/result slot keeps the same upper anchor');
  const footprint={arena:[arena.x,arena.y,arena.width,arena.height],table:[table.x,table.y,table.width,table.height,table.rotation],seats:seats.map(s=>[s.count,s.x,s.y,s.width,s.height,s.avatarSize,s.collisionRegions])};
  if(baseline)assert.deepEqual(footprint,baseline,'phase, captain and statuses cannot refit the scene');else baseline=footprint;
  assert.ok(Math.max(...seats.map(s=>s.y+s.height))-Math.min(...seats.map(s=>s.y))>=arena.height-1);
  assert.ok(Math.abs(dock.y-arena.y-arena.height-4)<.001,'actions follow the fixed arena without another retained host');
  assert.ok(menus.every(n=>n.y+n.height<=viewport.height-viewport.bottom+layout.maxScroll+1),'all menus remain reachable by scrolling');
  assert.notEqual(geometry.orbitShape,'rounded-perimeter');assert.equal(geometry.ellipse.rotation,35);assert.equal(table.rotation,-10);
  assert.ok(Math.abs(table.width/table.height-TABLE_ART_ASPECT_RATIO)<1e-6);
  const polygon=JSON.parse(table.detail!).entityPolygon.map((p:{x:number;y:number})=>({x:p.x+arena.x,y:p.y+arena.y}));
  for(const [i,s]of seats.entries()){
   assert.ok(s.avatarSize!>=44);assert.ok(s.fontSize!>=12&&s.roleFontSize!>=11);
   for(const part of visibleParts(s)){
    assert.ok(!convexPolygonIntersectsRect(polygon,part,2.99),'all visible player content stays outside the table');
    for(const other of seats.slice(i+1))for(const block of visibleParts(other))assert.ok(part.x+part.width<=block.x||block.x+block.width<=part.x||part.y+part.height<=block.y||block.y+block.height<=part.y,'visible blocks cannot overlap even when empty host corners intersect');
   }
   if(phase==='finished'){assert.ok(!s.badge?.includes('胜利'));assert.ok(s.roleText&&s.team,'terminal cards retain identities and camps without repeating a victory badge');}
  }
 }
});

test('mobile mission uses one entry and keeps moderate choices and submission in its actual mission modal',()=>{
 const f=fixture('mission'),nodes=layoutWebScreen(f.model(),viewport).nodes,entry=nodes.find(n=>n.id==='openMission')!;
 assert.ok(entry);assert.equal(entry.height,48);assert.ok(!nodes.find(n=>n.id==='mission-choice:success'));
 assert.equal(handleGameOverlay(f.ui,f.room,'openMission',f.practice.user.id),true);
 const modal=f.model();assert.equal(modal.web!.document!.kind,'mission');const choices=layoutWebScreen(modal,viewport).nodes;
 const a=choices.find(n=>n.id==='mission-choice:success')!,b=choices.find(n=>n.id==='mission-choice:fail')!,submit=choices.find(n=>n.id==='submitMission')!;
 assert.equal(a.y,b.y);assert.ok(a.x+a.width<b.x);for(const n of [a,b,submit]){assert.equal(n.height,48);assert.equal(n.fontSize,16);assert.equal(n.weight,'700');assert.equal(n.fontFace,'sans');}
 assert.ok(submit.y>=a.y+a.height+6);assert.ok(submit.width>a.width*1.9);assert.equal(submit.skin,'compact-mission-submit');
 assert.ok(nodes.filter(n=>n.badge==='utility').every(n=>n.fixed&&n.y+n.height<=viewport.height-viewport.bottom));
});

test('terminal records default to collapsed, expand without deleting rows, and reset for a new game',()=>{
 const f=fixture('finished'),first=f.model(),records=first.rows.filter(r=>r.id.startsWith('brawl-public:timeline:'));
 assert.equal(records.length,25);
 assert.ok(!first.rows.some(r=>r.id==='brawl-public:treasure-status'));
 let nodes=layoutWebScreen(first,viewport).nodes;
 assert.equal(nodes.find(n=>n.id==='toggleGameRecords')?.text,'对局记录 ▸');
 assert.ok(!nodes.some(n=>n.id.startsWith('brawl-public:timeline:')));
 assert.equal(handleGameOverlay(f.ui,f.room,'toggleGameRecords'),true);
 nodes=layoutWebScreen(f.model(),viewport).nodes;
 assert.deepEqual(nodes.filter(n=>n.id.startsWith('brawl-public:timeline:')).map(n=>n.id),records.map(r=>r.id));
 f.room.game!.id+='-new';syncGameUi(f.ui,f.room,false,f.practice.user.id);
 assert.equal(f.ui.recordsExpanded,false);
});

test('short native screens keep complete readable cards and clip scrolling below the second toolbar row',()=>{
 const f=fixture('team_vote');
 f.room.game!.teamVote={votedIds:[f.practice.user.id],ballots:{[f.practice.user.id]:false}};
 f.room.settings.anonymousTeamVote=true;
 const model=f.model(),v={...viewport,width:320,height:568,menuButton:{left:222,right:310,top:44,bottom:76,width:88,height:32}};
 const first=layoutWebScreen(model,v),seats=first.nodes.filter(n=>n.skin==='orbit-seat');
 const arena=first.nodes.find(n=>n.id==='arena-frame')!,table=first.nodes.find(n=>n.id==='pantao-table')!,geometry=JSON.parse(arena.detail!),polygon=JSON.parse(table.detail!).entityPolygon.map((p:{x:number;y:number})=>({x:p.x+arena.x,y:p.y+arena.y}));
 assert.equal(table.rotation,geometry.ellipse.rotation-45,'the true ellipse and table keep the approved directional relationship');
 assert.notEqual(geometry.orbitShape,'rounded-perimeter');
 assert.equal(seats.find(n=>n.selfPlayer)?.detail,'已投');
 assert.ok(seats.every(n=>n.avatarSize!>=40&&n.fontSize!>=12));
 assert.ok(seats.every(n=>n.x>=0&&n.x+n.width<=v.width&&n.y>=arena.y-.001&&n.y+n.height<=arena.y+arena.height+.001),'readable cards stay within the scrollable arena without horizontal scrolling');
 assert.ok(seats.some(n=>n.detail==='待投'));
 for(const seat of seats)for(const part of visibleParts(seat))assert.ok(!convexPolygonIntersectsRect(polygon,part,2.99));
 for(const [i,a]of seats.entries())for(const b of seats.slice(i+1))for(const pa of visibleParts(a))for(const pb of visibleParts(b))assert.ok(pa.x+pa.width<=pb.x||pb.x+pb.width<=pa.x||pa.y+pa.height<=pb.y||pb.y+pb.height<=pa.y);
 model.scroll=100;
 const scrolled=layoutWebScreen(model,v),toolbarBottom=Math.max(...scrolled.nodes.filter(n=>n.fixed&&n.badge==='table-toolbar').map(n=>n.y+n.height));
 assert.ok(scrolled.contentTop>=toolbarBottom);
 assert.ok(scrolled.nodes.filter(n=>!n.fixed).every(n=>n.clipTop!>=toolbarBottom));
});

test('fixed main menus remain in the first screen while progress follows the natural action flow',()=>{
 for(const phase of ['role_reveal','proposing','discussion','mission','finished'] as const){
  const f=fixture(phase),model=f.model(),nodes=layoutWebScreen(model,viewport).nodes,menus=nodes.filter(n=>n.badge==='utility');
  assert.ok(menus.every(n=>n.fixed&&n.y+n.height<=viewport.height-viewport.bottom));
  const heading=nodes.find(n=>n.id==='mission-overview-heading')!,dock=nodes.find(n=>n.id==='action-dock')!;assert.equal(heading.y,dock.y+dock.height+8);
  model.scroll=100;const scrolled=layoutWebScreen(model,viewport).nodes;assert.deepEqual(scrolled.filter(n=>n.badge==='utility'),menus);
 }
});

test('captain phases share the same moderate action dimensions and typography as mission',()=>{
 for(const phase of ['proposing','discussion'] as const){
  const nodes=layoutWebScreen(fixture(phase).model(),viewport).nodes;
  const a=nodes.find(n=>n.id==='direction')!,b=nodes.find(n=>n.id===(phase==='proposing'?'propose':'startTeamVote'))!;
  assert.equal(a.y,b.y);assert.equal(b.x-a.x-a.width,8);assert.ok(a.width>150);
  for(const n of [a,b]){assert.equal(n.height,48);assert.equal(n.fontSize,16);assert.equal(n.weight,'700');assert.equal(n.fontFace,'sans');assert.equal(n.skin,'core-action');}
  assert.ok(!nodes.some(n=>n.id==='dock-rule'),'the phase ribbon already supplies context, do not reserve another hint row');
  const dock=nodes.find(n=>n.id==='action-dock')!;assert.ok(dock.height<=56,'avoid an oversized backing frame');
 }
});

test('transparent card corners cannot steal taps from a neighbouring visible player',()=>{
 const a={id:'a',text:'a',x:0,y:0,width:80,height:80,collisionRegions:[{x:20,y:0,width:40,height:40},{x:0,y:50,width:80,height:20}]};
 const b={id:'b',text:'b',x:65,y:5,width:40,height:40,collisionRegions:[{x:0,y:0,width:40,height:40}]};
 assert.equal(hitTest([a,b],70,20)?.id,'b','a transparent host must not cover another avatar');
 const f=fixture('finished'),v={width:320,height:1000,top:88,bottom:34};
 const seats=layoutWebScreen(f.model(),v).nodes.filter(n=>n.skin==='orbit-seat');
 for(const seat of seats)for(const part of visibleParts(seat)){
  const cx=part.x+part.width/2,cy=part.y+part.height/2;
  if(cy>=(seat.clipTop??0)&&cy<=(seat.clipBottom??v.height))assert.equal(hitTest(seats,cx,cy)?.id,seat.id,'a visible player part resolves to its real seat');
 }
});
