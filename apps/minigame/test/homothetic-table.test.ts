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

test('actual twelve-player practice contains the perspective painting inside a horizontal clockwise ring',()=>{
 const practice=new PracticeSession({...defaultSettings,playerCount:12,brawlModeEnabled:true},'微信仙友7962'),model=gameScreen(practice.view(),practice.user,{privateRoleVisible:false,ballotVisible:false});
 model.web!.practice=true;
 for(const [width,height]of [[320,568],[393,844],[430,932],[1280,800]]){
  const layout=layoutWebScreen(model,{width:width!,height:height!,top:88,bottom:34}),nodes=layout.nodes;
  const table=nodes.find(n=>n.id==='pantao-table')!,seats=nodes.filter(n=>n.skin==='orbit-seat'),arena=nodes.find(n=>n.id==='arena-frame')!;
  const frame=JSON.parse(arena.detail!),radiusX=frame.orbit.width/2,radiusY=frame.orbit.height/2;
  assert.ok(radiusX>radiusY,`${width}x${height}: the player ring stays horizontal`);
  assert.ok(Math.abs(table.width/table.height-PERSPECTIVE_TABLE_ASPECT_RATIO)<.002,'the perspective painting retains its independent natural aspect');
  assert.equal(table.rotation,0);assert.equal(table.image,'scenes/pantao-table-perspective.png');
  const polygon=JSON.parse(table.detail!).entityPolygon.map((p:{x:number;y:number})=>({x:p.x+arena.x,y:p.y+arena.y}));
  for(const seat of seats)assert.ok(!convexPolygonIntersectsRect(polygon,seat,2.99),'keep the complete card outside the opaque table');
  const menu=nodes.filter(n=>n.badge==='utility');assert.equal(menu.length,5);assert.ok(menu.every(n=>n.y+n.height<=height!-34));
 }
});

test('fractional CSS measurements still try the exact readable minimum footprint',()=>{
 const scene=fitRoundTableScene(12,{width:296,maxHeight:300,cardHeight:44,preferredCardWidth:59.5,minCardWidth:46,gap:2});
 assert.ok(scene,'do not stop at an unusable 47.5px nameplate when the 46px minimum fits');
 assert.equal(scene.cardWidth,46);
});
