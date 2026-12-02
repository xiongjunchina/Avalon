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
 const avatar=seat.avatarSize!,status=seat.statusHeight??0,required=[{x:(seat.width-avatar)/2,y:status,width:avatar,height:avatar},{x:(seat.width-avatar)/2-4,y:status+avatar-11,width:22,height:12},{x:0,y:status+avatar+1,width:seat.width,height:17},...(seat.roleText?[{x:0,y:seat.height-14,width:seat.width,height:14}]:[])];
 for(const part of required)assert.ok(regions.some(r=>r.x<=part.x+.001&&r.y<=part.y+.001&&r.x+r.width>=part.x+part.width-.001&&r.y+r.height>=part.y+part.height-.001),'portrait, seat number, full nameplate and terminal identity cannot be omitted from collisions');
 if(status)assert.ok(regions.some(r=>r.y<status&&r.width===28&&r.height===16),'visible badge rows are part of collision geometry');
 return regions.map(r=>({...r,x:seat.x+r.x,y:seat.y+r.y}));
}

test('long phone shortens the actual player arena from its top and moves the adjacent controls upward',()=>{
 for(const phase of ['role_reveal','team_vote','finished'] as const)for(const captainSeat of phase==='finished'?[1]:[1,4,8,12]){
  const f=fixture(phase),game=f.room.game!,captain=game.players.find(player=>player.seat===captainSeat)!;
  game.captainId=captain.id;game.rounds[0]!.captainId=captain.id;
  if(phase==='team_vote')game.rounds[0]!.team=[captain.id,...game.players.filter(player=>player.id!==captain.id).slice(0,2).map(player=>player.id)];
  const nodes=layoutWebScreen(f.model(),viewport).nodes;
  const arena=nodes.find(n=>n.id==='arena-frame')!,table=nodes.find(n=>n.id==='pantao-table')!,dock=nodes.find(n=>n.id==='action-dock')!,seats=nodes.filter(n=>n.skin==='orbit-seat'),menus=nodes.filter(n=>n.badge==='utility');
  const geometry=JSON.parse(arena.detail!),heading=nodes.find(n=>n.id==='result-hero')??nodes.find(n=>n.id==='ribbon')??nodes.find(n=>n.id==='current-round')!;
  assert.equal(arena.y,heading.y+heading.height+4,'shortening does not move the player region down or add top padding');
  assert.ok(Math.abs(geometry.targetHeight-geometry.originalHeight*.8)<.001);
  assert.equal(geometry.overflow,arena.height>geometry.targetHeight+.01,'any readable-card growth beyond the target remains explicit');
  assert.ok(arena.height>=geometry.targetHeight*.9&&arena.height<=geometry.originalHeight*.86,'the actual region stays near four fifths while allowing bounded growth for dense badges');
  assert.ok(Math.max(...seats.map(s=>s.y+s.height))-Math.min(...seats.map(s=>s.y))>=arena.height-1);
  assert.ok(Math.abs(dock.y-arena.y-arena.height-4)<.001,'actions follow the shorter region rather than a retained empty host');
  assert.ok(Math.max(...menus.map(n=>n.y+n.height))<=viewport.height-viewport.bottom-(geometry.originalHeight-arena.height)+1,'menus inherit the height saved above them');
  assert.ok(menus.every(n=>n.y+n.height<=viewport.height-viewport.bottom));
  assert.equal(table.rotation,-10);assert.equal(geometry.ellipse.rotation,35);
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

test('mission uses two moderate parallel choices and a matching separate submit row',()=>{
 const f=fixture('mission'),nodes=layoutWebScreen(f.model(),viewport).nodes;
 const a=nodes.find(n=>n.id==='mission-choice:success')!,b=nodes.find(n=>n.id==='mission-choice:fail')!,submit=nodes.find(n=>n.id==='submitMission')!;
 assert.equal(a.y,b.y);assert.ok(a.x+a.width<b.x);
 assert.equal(a.height,48);assert.equal(b.height,48);assert.equal(submit.height,48);
 for(const n of [a,b,submit]){assert.equal(n.fontSize,16);assert.equal(n.weight,'700');assert.equal(n.fontFace,'sans');}
 assert.ok(submit.y>=a.y+a.height+6);assert.ok(submit.width>a.width*1.9);assert.equal(submit.skin,'compact-mission-submit');
 assert.ok(nodes.filter(n=>n.badge==='utility').every(n=>n.y+n.height<=viewport.height-viewport.bottom));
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
 assert.equal(table.rotation,geometry.ellipse.rotation-45,'narrow responsive straightening keeps the table aligned');
 assert.ok([35,25,15,0].includes(geometry.ellipse.rotation));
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

test('mission progress directly follows the five menus without a viewport-sized blank',()=>{
 for(const phase of ['role_reveal','proposing','discussion','mission','finished'] as const){
  const f=fixture(phase),model=f.model(),nodes=layoutWebScreen(model,viewport).nodes;
  const menuBottom=Math.max(...nodes.filter(n=>n.badge==='utility').map(n=>n.y+n.height));
  const heading=nodes.find(n=>n.id==='mission-overview-heading')!;
  assert.equal(heading.y-menuBottom,8,'progress is contiguous with the menus, including after scroll');
  const firstQuest=nodes.find(n=>n.kind==='quest')!;assert.ok(firstQuest.y<=heading.y+heading.height+4);
  model.scroll=100;
  const scrolled=layoutWebScreen(model,viewport).nodes,h=scrolled.find(n=>n.id==='mission-overview-heading')!;
  assert.equal(h.y-Math.max(...scrolled.filter(n=>n.badge==='utility').map(n=>n.y+n.height)),8);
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
