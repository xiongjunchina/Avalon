import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {PracticeSession} from '../src/screens/practice.js';
import {gameScreen} from '../src/screens/game.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import {ROUND_TABLE_ASPECT_RATIO,PERSPECTIVE_TABLE_ASPECT_RATIO,fitRoundTableScene,convexPolygonIntersectsRect} from '../../web/src/round-table-layout.js';

test('the player orbit and table use one horizontal aspect and centre at every viewport',()=>{
 for(const width of [296,369,406,676])for(const count of [5,6,8,10,12])for(const ended of [false,true]){
  const cardHeight=width<320?(ended?48:44):(ended?66:54);
  const scene=fitRoundTableScene(count,{width,maxHeight:700,cardHeight,preferredCardWidth:width<320?60:88,minCardWidth:width<320?(ended?44:46):48,gap:2});
  assert.ok(scene,`${width}/${count}/${ended}: readable cards must fit`);
  assert.equal(scene.positions.length,count);
  assert.ok(Math.abs(scene.orbit.width/scene.orbit.height-ROUND_TABLE_ASPECT_RATIO)<1e-6);
  assert.ok(Math.abs(scene.table.width/scene.table.height-ROUND_TABLE_ASPECT_RATIO)<1e-6);
  assert.ok(Math.abs(scene.table.x+scene.table.width/2-scene.orbit.centerX)<1e-6);
  assert.ok(Math.abs(scene.table.y+scene.table.height/2-scene.orbit.centerY)<1e-6);
  assert.ok(scene.orbit.width>scene.orbit.height,'never consume spare portrait height by rotating the orbit vertically');
  const boxes=scene.positions.map(p=>({x:p.left/100*scene.width-scene.cardWidth/2,y:p.top/100*scene.height-cardHeight/2}));
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
   const a=boxes[i]!,b=boxes[j]!;
   assert.ok(Math.abs(a.x-b.x)>=scene.cardWidth-1e-4||Math.abs(a.y-b.y)>=cardHeight-1e-4);
  }
 }
});

test('native twelve-player practice aligns its tilted clockwise ring with the gently rotated perspective painting',()=>{
 const practice=new PracticeSession({...defaultSettings,playerCount:12,brawlModeEnabled:true},'微信仙友7962'),model=gameScreen(practice.view(),practice.user,{privateRoleVisible:false,ballotVisible:false});
 model.web!.practice=true;
 for(const [width,height]of [[320,568],[393,844],[430,932],[1280,800]]){
  const viewport={width:width!,height:height!,top:88,bottom:34};
  const layout=layoutWebScreen(model,viewport),nodes=layout.nodes;
  const table=nodes.find(n=>n.id==='pantao-table')!,seats=nodes.filter(n=>n.skin==='orbit-seat'),arena=nodes.find(n=>n.id==='arena-frame')!;
  const frame=JSON.parse(arena.detail!),ellipse=frame.ellipse,radiusX=ellipse.radiusX,radiusY=ellipse.radiusY,rotation=ellipse.rotation*Math.PI/180;
  assert.ok(radiusX>0&&radiusY>0);
  if(arena.width>=320)assert.equal(ellipse.rotation,35);else assert.ok([35,25,15,0].includes(ellipse.rotation));
  // R13 locks the actual seat span for a given width, including when the
  // visible viewport grows. The overflow budget is independent of that span.
  assert.equal(frame.stable,true);
  assert.equal(frame.originalHeight,arena.height);
  assert.equal(frame.targetHeight,arena.height);
  assert.equal(frame.overflow,arena.height>(arena.width>=560?510:380));
  const footprint=(items:typeof nodes)=>items
   .filter(n=>n.id==='arena-frame'||n.id==='pantao-table'||n.skin==='orbit-seat')
   .map(n=>[n.id,n.x,n.y,n.width,n.height,n.rotation,n.avatarSize,n.collisionRegions]);
  const taller=layoutWebScreen(model,{...viewport,height:viewport.height+160});
  assert.deepEqual(footprint(taller.nodes),footprint(nodes));
  assert.equal(seats.length,12);
  const span=Math.max(...seats.map(s=>s.y+s.height))-Math.min(...seats.map(s=>s.y));
  assert.ok(Math.abs(span-arena.height)<=1,'the actual card span fills the arena apart from its one-pixel height rounding');
  assert.ok(Math.abs(table.width/table.height-PERSPECTIVE_TABLE_ASPECT_RATIO)<.002,'the perspective painting retains its independent natural aspect');
  assert.equal(table.rotation,ellipse.rotation-45);assert.equal(table.image,'scenes/pantao-table-perspective.png');
  const polygon=JSON.parse(table.detail!).entityPolygon.map((p:{x:number;y:number})=>({x:p.x+arena.x,y:p.y+arena.y}));
  let previous=-1,start=0;
  for(const [index,seat]of seats.entries()){
   assert.equal(seat.count,index+1);
   assert.ok(seat.collisionRegions&&seat.collisionRegions.length>=2);
   for(const part of seat.collisionRegions)assert.ok(!convexPolygonIntersectsRect(polygon,{...part,x:seat.x+part.x,y:seat.y+part.y},2.99),'keep all visible player content outside the opaque table; transparent host corners are not content');
   const dx=seat.x+seat.width/2-arena.x-ellipse.centerX,dy=seat.y+seat.height/2-arena.y-ellipse.centerY,x=(dx*Math.cos(rotation)+dy*Math.sin(rotation))/radiusX,y=(-dx*Math.sin(rotation)+dy*Math.cos(rotation))/radiusY;
   assert.ok(Math.abs(x*x+y*y-1)<1e-6);
   if(index===0)start=Math.atan2(y,x);
   const angle=(Math.atan2(y,x)-start+Math.PI*2)%(Math.PI*2);
   assert.ok(angle>previous+1e-6,'one top seat followed clockwise by the remaining numbers');previous=angle;
   assert.equal(seat.rotation,undefined,'avatar and text remain horizontal');
  }
  const menu=nodes.filter(n=>n.badge==='utility');assert.equal(menu.length,5);
  assert.ok(menu.every(n=>!n.fixed&&n.y>=viewport.top&&n.y+n.height<=viewport.height-viewport.bottom));
  assert.ok(seats.every(n=>n.avatarSize!>=44&&n.fontSize!>=12),'preserve readable faces and names at every width');
 }
});

test('fractional CSS measurements still try the exact readable minimum footprint',()=>{
 const scene=fitRoundTableScene(12,{width:296,maxHeight:300,cardHeight:44,preferredCardWidth:59.5,minCardWidth:46,gap:2});
 assert.ok(scene,'do not stop at an unusable 47.5px nameplate when the 46px minimum fits');
 assert.equal(scene.cardWidth,46);
});
