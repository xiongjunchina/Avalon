import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameScreen} from '../src/screens/game.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import {fitReadableRoundTableScene,PERSPECTIVE_TABLE_ASPECT_RATIO,convexPolygonIntersectsRect} from '../../web/src/round-table-layout.js';

test('a continuous clockwise horizontal player ring leaves the complete perspective table outside every card',()=>{
 for(const width of [280,296,353,369,390,406,620])for(let count=5;count<=12;count++)for(const ended of [false,true]){
  const scene=fitReadableRoundTableScene(count,{width,maxHeight:480,ended,compact:width<300});
  assert.ok(scene,`${width}/${count}/${ended}: all readable cards must fit`);
  assert.equal(scene.orientation,'landscape');assert.equal(scene.table.rotation,0);
  assert.ok(scene.orbit.width>scene.orbit.height,'never restore a tall player ring');
  assert.ok(Math.abs(scene.table.width/scene.table.height-PERSPECTIVE_TABLE_ASPECT_RATIO)<1e-6,'contain the artwork without stretching');
  assert.ok(Math.abs(scene.table.x+scene.table.width/2-scene.orbit.centerX)<1e-6);
  assert.ok(Math.abs(scene.table.y+scene.table.height/2-scene.orbit.centerY)<1e-6);
  assert.ok(scene.avatarSize>=(width>=353?36:24));
  let previousAngle=-1;
  const boxes=scene.positions.map(p=>({x:p.left/100*scene.width-scene.cardWidth/2,y:p.top/100*scene.height-scene.cardHeight/2}));
  for(const [i,a]of boxes.entries()){
   assert.ok(a.x>=-.001&&a.x+scene.cardWidth<=scene.width+.001&&a.y>=-.001&&a.y+scene.cardHeight<=scene.height+.001);
   const x:number=(a.x+scene.cardWidth/2-scene.orbit.centerX)/(scene.orbit.width/2),y:number=(a.y+scene.cardHeight/2-scene.orbit.centerY)/(scene.orbit.height/2);
   assert.ok(Math.abs(x*x+y*y-1)<1e-6);
   const angle=(Math.atan2(y,x)+Math.PI/2+Math.PI*2)%(Math.PI*2);
   assert.ok(angle>previousAngle+1e-6,`${width}/${count}: seat ${i+1} must follow its preceding number clockwise`);previousAngle=angle;
   if(i===0)assert.ok(Math.abs(x)<1e-6&&y<-.9999,'seat 1 is at the top');
   for(const b of boxes.slice(i+1))assert.ok(Math.abs(a.x-b.x)>=scene.cardWidth||Math.abs(a.y-b.y)>=scene.cardHeight);
   assert.ok(!convexPolygonIntersectsRect(scene.table.entityPolygon!,{...a,width:scene.cardWidth,height:scene.cardHeight},2.99),'the opaque table must not cover avatar, nickname, role or badge footprint');
  }
 }
});

test('ordinary large phones and desktop give the actual twelve-player table a 55–60 percent visual width',()=>{
 for(const width of [353,369,390,406,620])for(const ended of [false,true]){
  const scene=fitReadableRoundTableScene(12,{width,maxHeight:480,ended})!;
  assert.ok(scene.table.entityWidthRatio!>=.55&&scene.table.entityWidthRatio!<=.600001,`${width}/${ended}: visible table, not transparent PNG padding, sets the scale`);
  assert.ok(scene.avatarSize>=(width>=560?52:width>=400?48:width>=369?44:36));
 }
});

test('real practice sorts seats clockwise and prioritizes readable people in the native frame',()=>{
 for(const [width,height]of [[320,568],[393,650],[393,844],[430,932],[1280,800]])for(const count of [5,12])for(const brawl of [false,true]){
  const practice=new PracticeSession({...defaultSettings,playerCount:count,brawlModeEnabled:brawl},'微信仙友7962超长昵称'),model=gameScreen(practice.view(),practice.user,{privateRoleVisible:false,ballotVisible:false});
  model.web!.practice=true;model.web!.room!.game!.players.reverse();
  const v={width:width!,height:height!,top:47,bottom:34,menuButton:{left:width!-98,right:width!-10,top:44,bottom:76,width:88,height:32}},nodes=layoutWebScreen(model,v).nodes;
  const arena=nodes.find(n=>n.id==='arena-frame')!,table=nodes.find(n=>n.id==='pantao-table')!,seats=nodes.filter(n=>n.skin==='orbit-seat'),menus=nodes.filter(n=>n.badge==='utility');
  assert.equal(table.rotation,0);assert.equal(table.image,'scenes/pantao-table-perspective.png');assert.equal(seats.length,count);
  assert.deepEqual(seats.map(s=>s.count),Array.from({length:count},(_,i)=>i+1));
  assert.ok(JSON.parse(arena.detail!).orbit.width>0&&JSON.parse(arena.detail!).orbit.height>0);
  assert.ok(seats.every(n=>n.fontSize!>=12&&n.roleFontSize!>=11));
  assert.equal(menus.length,5);if(width!>=393&&height!>=800)assert.ok(menus.every(n=>n.y+n.height<=v.height-v.bottom));
 }
});
