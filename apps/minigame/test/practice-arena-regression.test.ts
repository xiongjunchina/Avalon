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

test('actual practice fills the player arena and contains the perspective table before core controls',()=>{
 for(const [width,height] of [[320,568],[393,650],[393,844],[430,932],[1280,800]])for(const count of [5,6,9,12])for(const brawl of [false,true]){
  const {model}=practiceModel(count,brawl),v={width:width!,height:height!,top:88,bottom:34};
  const nodes=layoutWebScreen(model,v).nodes,arena=nodes.find(n=>n.id==='arena-frame')!,table=nodes.find(n=>n.id==='pantao-table')!,dock=nodes.find(n=>n.id==='action-dock')!,seats=nodes.filter(n=>n.skin==='orbit-seat');
  const geometry=JSON.parse(arena.detail!),rx=geometry.orbit.width/2,ry=geometry.orbit.height/2,cx=arena.x+arena.width/2,cy=arena.y+arena.height/2;
  assert.equal(seats.length,count);
  assert.ok(rx>0&&ry>0,`${width}x${height}: a real ellipse uses the available player area`);
  assert.ok(Math.abs(dock.y-(arena.y+arena.height)-4)<.1);
  for(const s of seats){
   const x=(s.x+s.width/2-cx)/rx,y=(s.y+s.height/2-cy)/ry;
   assert.ok(Math.abs(x*x+y*y-1)<.00001,`${count}: ${s.id} is not on an ellipse`);
   assert.ok(s.height>=44,'live avatars must have room for at least 30px plus a readable name');
   const polygon=JSON.parse(table.detail!).entityPolygon.map((p:{x:number;y:number})=>({x:p.x+arena.x,y:p.y+arena.y}));
   assert.ok(!convexPolygonIntersectsRect(polygon,s,2.99),'opaque table must not overlap any player card');
   if(count%2===0){const x=s.x+s.width/2,y=s.y+s.height/2;assert.ok(seats.some(other=>Math.abs(other.x+other.width/2-(2*cx-x))<.01&&Math.abs(other.y+other.height/2-y)<.01),'even rooms must mirror every seat across the vertical table axis');}
  }
  const menu=nodes.filter(n=>n.badge==='utility');assert.equal(menu.length,5);
  if(width!>=393&&height!>=800)assert.ok(menu.every(n=>n.y+n.height<=v.height-v.bottom));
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
