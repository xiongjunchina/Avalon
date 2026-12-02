import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameScreen,handleGameOverlay,syncGameUi,type GameUiState} from '../src/screens/game.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import {convexPolygonIntersectsRect,TABLE_ART_ASPECT_RATIO} from '../../web/src/round-table-layout.js';

function fixture(phase:'role_reveal'|'team_vote'|'mission'|'finished'){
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

test('long phone uses real player positions to fill the core arena through the first-screen controls',()=>{
 for(const phase of ['role_reveal','team_vote','finished'] as const){
  const f=fixture(phase),nodes=layoutWebScreen(f.model(),viewport).nodes;
  const arena=nodes.find(n=>n.id==='arena-frame')!,table=nodes.find(n=>n.id==='pantao-table')!,seats=nodes.filter(n=>n.skin==='orbit-seat'),menus=nodes.filter(n=>n.badge==='utility');
  assert.ok(arena.height>=430,`${phase}: expand the player area, not a short natural-height ring`);
  assert.ok(Math.max(...seats.map(s=>s.y+s.height))-Math.min(...seats.map(s=>s.y))>=arena.height-1);
  assert.ok(Math.max(...menus.map(n=>n.y+n.height))>=viewport.height-viewport.bottom-22);
  assert.ok(menus.every(n=>n.y+n.height<=viewport.height-viewport.bottom));
  assert.ok(Math.abs(table.width/table.height-TABLE_ART_ASPECT_RATIO)<1e-6);
  const polygon=JSON.parse(table.detail!).entityPolygon.map((p:{x:number;y:number})=>({x:p.x+arena.x,y:p.y+arena.y}));
  for(const [i,s]of seats.entries()){
   assert.ok(s.avatarSize!>=44);assert.ok(s.fontSize!>=12&&s.roleFontSize!>=11);
   assert.ok(!convexPolygonIntersectsRect(polygon,s,2.99));
   for(const other of seats.slice(i+1))assert.ok(s.x+s.width<=other.x||other.x+other.width<=s.x||s.y+s.height<=other.y||other.y+other.height<=s.y);
  }
 }
});

test('mission has two large parallel choices and a separate submit row',()=>{
 const f=fixture('mission'),nodes=layoutWebScreen(f.model(),viewport).nodes;
 const a=nodes.find(n=>n.id==='mission-choice:success')!,b=nodes.find(n=>n.id==='mission-choice:fail')!,submit=nodes.find(n=>n.id==='submitMission')!;
 assert.equal(a.y,b.y);assert.ok(a.x+a.width<b.x);
 assert.ok(a.height>=56&&b.height>=56);assert.ok(a.fontSize!>=18&&b.fontSize!>=18);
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
 assert.equal(seats.find(n=>n.selfPlayer)?.detail,'已投');
 assert.ok(seats.every(n=>n.avatarSize!>=40&&n.fontSize!>=12));
 assert.ok(seats.some(n=>n.detail==='待投'));
 for(const [i,a]of seats.entries())for(const b of seats.slice(i+1))assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
 model.scroll=100;
 const scrolled=layoutWebScreen(model,v),toolbarBottom=Math.max(...scrolled.nodes.filter(n=>n.fixed&&n.badge==='table-toolbar').map(n=>n.y+n.height));
 assert.ok(scrolled.contentTop>=toolbarBottom);
 assert.ok(scrolled.nodes.filter(n=>!n.fixed).every(n=>n.clipTop!>=toolbarBottom));
});

test('auxiliary records and mission summaries start wholly below the safe bottom',()=>{
 for(const phase of ['role_reveal','mission','finished'] as const){
  const nodes=layoutWebScreen(fixture(phase).model(),viewport).nodes;
  const auxiliary=nodes.filter(n=>n.id==='toggleGameRecords'||n.id==='mission-overview-heading'||n.id.startsWith('brawl-public:'));
  assert.ok(auxiliary.length);
  assert.ok(auxiliary.every(n=>n.y>=viewport.height-viewport.bottom+8));
 }
});
