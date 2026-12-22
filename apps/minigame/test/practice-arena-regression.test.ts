import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameScreen, syncGameUi, type GameUiState} from '../src/screens/game.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import {convexPolygonIntersectsRect} from '../../web/src/round-table-layout.js';

// Match main.model()'s real local practice branch rather than constructing a
// synthetic online game with no bot activity or public battle events.
function practiceModel(count:number,brawl:boolean){
 const practice=new PracticeSession({...defaultSettings,playerCount:count,brawlModeEnabled:brawl},'真实试玩');
 const ui:GameUiState={privateRoleVisible:false,ballotVisible:false};
 syncGameUi(ui,practice.view(),false,practice.user.id);
 const room=practice.view(),model=gameScreen(room,practice.user,ui);
 model.rows=model.rows.filter(r=>r.id!=='chat');
 model.rows.push({id:'bot',text:'电脑代操下一步'},{id:'exitPractice',text:'退出练习'});
 model.web!.practice=true;
 return {practice,room,ui,model};
}

test('actual practice uses a stable readable orbit with horizontal cards and immediately following controls',()=>{
 for(const [width,height] of [[320,568],[393,650],[393,844],[430,932],[1280,800]])for(const count of [5,6,9,12])for(const brawl of [false,true]){
  const {model}=practiceModel(count,brawl),v={width:width!,height:height!,top:88,bottom:34};
  const layout=layoutWebScreen(model,v),nodes=layout.nodes,arena=nodes.find(n=>n.id==='arena-frame')!,table=nodes.find(n=>n.id==='pantao-table')!,dock=nodes.find(n=>n.id==='action-dock')!,seats=nodes.filter(n=>n.skin==='orbit-seat');
  const geometry=JSON.parse(arena.detail!),ellipse=geometry.ellipse,rx=ellipse.radiusX,ry=ellipse.radiusY,cx=arena.x+ellipse.centerX,cy=arena.y+ellipse.centerY,angle=ellipse.rotation*Math.PI/180;
  assert.equal(seats.length,count);
  assert.ok(rx>0&&ry>0,`${width}x${height}: a real ellipse uses the available player area`);
  assert.notEqual(geometry.orbitShape,'rounded-perimeter');assert.equal(table.rotation,ellipse.rotation-45);
  assert.ok([35,25,15,0].includes(ellipse.rotation),'the initial width/count fit selects one approved angle');
  assert.equal(geometry.stable,true);
  const resized=layoutWebScreen(model,{...v,height:height!+160}),resizedArena=resized.nodes.find(n=>n.id==='arena-frame')!,resizedTable=resized.nodes.find(n=>n.id==='pantao-table')!;
  assert.deepEqual([resizedArena.x,resizedArena.y,resizedArena.width,resizedArena.height,resizedTable.x,resizedTable.y,resizedTable.width,resizedTable.height],[arena.x,arena.y,arena.width,arena.height,table.x,table.y,table.width,table.height],'same width with changed height cannot resize or move the table');
  const heading=nodes.find(n=>n.id==='current-round')!;
  const phase=nodes.find(n=>n.id==='phase-summary')??heading;
  assert.ok(arena.y>=phase.y+phase.height+8,'captain crown clears the phase');
  const span=Math.max(...seats.map(s=>s.y+s.height))-Math.min(...seats.map(s=>s.y));
  assert.ok(Math.abs(span-arena.height)<=1,'there is no empty padding above or below the actual cards');
  assert.ok(dock.y>=arena.y+arena.height+2&&dock.y<=arena.y+arena.height+10);
  for(const [index,s]of seats.entries()){
   const dx=s.x+s.width/2-cx,dy=s.y+s.height/2-cy,x=(dx*Math.cos(angle)+dy*Math.sin(angle))/rx,y=(-dx*Math.sin(angle)+dy*Math.cos(angle))/ry;
   assert.ok(Math.abs(x*x+y*y-1)<.00001,`${count}: ${s.id} is not on an ellipse`);
   const avatarCy=s.y+s.avatarSize!/2,avatarCenterY=cy+(s.avatarSize!-s.height)/2,adx=s.x+s.width/2-cx,ady=avatarCy-avatarCenterY,ax=(adx*Math.cos(angle)+ady*Math.sin(angle))/rx,ay=(-adx*Math.sin(angle)+ady*Math.cos(angle))/ry;assert.ok(Math.abs(ax*ax+ay*ay-1)<.00001,'avatar centres stay on the same mathematical ellipse');
   assert.ok(s.height>=44,'live avatars must have room for at least 30px plus a readable name');
   assert.equal(s.rotation,undefined,'rotation belongs to the orbit geometry, never to the avatar or its name');
   assert.equal(s.text,model.web!.room!.game!.players.find(player=>'player:'+player.id===s.id)!.nickname,'retain the full interaction name');
   const polygon=JSON.parse(table.detail!).entityPolygon.map((p:{x:number;y:number})=>({x:p.x+arena.x,y:p.y+arena.y}));
   const parts=s.collisionRegions;assert.ok(parts&&parts.length>=2,'retain collision blocks for both the portrait and the full nameplate');
   for(const local of parts){
    assert.ok(local.x>=0&&local.y>=0&&local.x+local.width<=s.width+.001&&local.y+local.height<=s.height+.001);
    const part={...local,x:s.x+local.x,y:s.y+local.y};
    assert.ok(!convexPolygonIntersectsRect(polygon,part,2.99),'opaque table must not overlap visible portrait, name or badge content');
    for(const other of seats.slice(index+1))for(const region of other.collisionRegions!){const block={...region,x:other.x+region.x,y:other.y+region.y};assert.ok(part.x+part.width<=block.x||block.x+block.width<=part.x||part.y+part.height<=block.y||block.y+block.height<=part.y,'visible dynamic-height blocks must not collide');}
   }
  }
  const menu=nodes.filter(n=>n.badge==='utility');assert.equal(menu.length,5);
  assert.ok(menu.every(n=>!n.fixed&&n.y+n.height<=v.height-v.bottom),'all five menus must be wholly in the first screen, never merely scroll reachable');
 }
});

test('a 344px viewport with a 320px arena can render all twelve players in both modes',()=>{
 for(const brawl of [false,true]){
  const {model}=practiceModel(12,brawl);
  const {nodes}=layoutWebScreen(model,{width:344,height:844,top:47,bottom:34});
  const arena=nodes.find(n=>n.id==='arena-frame')!;
  assert.equal(arena.width,320);
  assert.equal(JSON.parse(arena.detail!).ellipse.rotation,35);
  const seats=nodes.filter(n=>n.skin==='orbit-seat');
  assert.equal(seats.length,12);
  assert.ok(seats.every(n=>n.x>=0&&n.x+n.width<=344&&n.y>=47&&n.y+n.height<=810));
 }
});

test('public practice keeps current constraints but never repeats private skill prompts or historical events',()=>{
 const {room,practice,ui}=practiceModel(12,true),b=room.game!.brawl!;
 b.events=Array.from({length:18},(_,i)=>({id:'event-'+i,visibility:'anonymous_broadcast',summary:'旧法宝广播'+i,roleId:'rulai_fozu',roleName:'如来佛祖',skillName:'五行山',timestamp:'2026-12-01T12:00:00Z'}));
 b.imprisonedTargetId=room.game!.players[2]!.id;b.extraSeatLimit=1;
 const model=gameScreen(room,practice.user,ui),publicRows=model.rows.filter(r=>r.id.startsWith('brawl-public:'));
 assert.ok(publicRows.some(r=>r.id==='brawl-public:prison'&&r.text.includes('禁入')));
 assert.ok(publicRows.some(r=>r.id==='brawl-public:seats'));
 assert.ok(!publicRows.some(r=>r.id.startsWith('brawl-public:event:')));
 assert.ok(!model.rows.some(r=>r.id==='brawl-private-prompt'));
 assert.equal(publicRows.filter(r=>r.id==='brawl-public:treasure-status').length,0,'the redundant private-treasure instruction is removed');
 const publicCopy=publicRows.map(r=>r.text),self=room.game!.selfBrawl!;
 self.skillUsed=!self.skillUsed;self.canWagerInspect=true;
 if(self.skillControl)self.skillControl.canCast=!self.skillControl.canCast;
 assert.deepEqual(gameScreen(room,practice.user,ui).rows.filter(r=>r.id.startsWith('brawl-public:')).map(r=>r.text),publicCopy,'private skill usage and availability must never change public copy');
 assert.equal(model.web!.room!.game!.brawl!.events.length,18,'history data is retained');
 assert.ok(!model.rows.some(r=>r.id.startsWith('brawl-info:')||r.id.startsWith('brawlTarget:')));
});
