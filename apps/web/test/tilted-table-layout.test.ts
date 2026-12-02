import test from 'node:test';
import assert from 'node:assert/strict';
import {fitTiltedTableScene} from '../src/tilted-table-layout.js';
import {convexPolygonIntersectsRect,TABLE_ART_ASPECT_RATIO,type TableRect} from '../src/round-table-layout.js';

function check(count:number,heights:number[],maxHeight:number,width=369,cardRegions?:TableRect[][]){
 const scene=fitTiltedTableScene(count,{width,maxHeight,cardWidth:62,cardHeights:heights,avatarSize:44,cardRegions});
 assert.ok(scene);assert.equal(scene.positions.length,count);
 assert.equal(scene.ellipse.rotation,35);assert.equal(scene.table.rotation,-10);
 assert.equal(scene.avatarSize,44);assert.ok(Math.abs(scene.table.width/scene.table.height-TABLE_ART_ASPECT_RATIO)<1e-7);
 const boxes=scene.positions.map((p,i)=>({x:p.cx-31,y:p.cy-heights[i]!/2,width:62,height:heights[i]!}));
 const visible=boxes.map((box,i)=>(scene.cardRegions?.[i]??[{x:0,y:0,width:62,height:heights[i]!}]).map(part=>({...part,x:part.x+box.x,y:part.y+box.y})));
 assert.ok(Math.abs(Math.min(...boxes.map(b=>b.y)))<.001,'no top padding inside the arena');
 assert.ok(scene.height-Math.max(...boxes.map(b=>b.y+b.height))<1.001,'no old-height empty host below the players');
 for(const [i,b]of boxes.entries()){
  assert.ok(b.x>=-.001&&b.x+b.width<=width+.001&&b.y>=-.001&&b.y+b.height<=scene.height+.001);
  for(const part of visible[i]!)assert.ok(!convexPolygonIntersectsRect(scene.table.entityPolygon,part,2.9),'the rotated opaque table stays outside every actual avatar, name, role and badge');
  const p:{cx:number;cy:number}=scene.positions[i]!;
  const dx:number=p.cx-scene.ellipse.centerX;
  const dy:number=p.cy-scene.ellipse.centerY;
  const r:number=35*Math.PI/180;
  const x:number=dx*Math.cos(r)+dy*Math.sin(r);
  const y:number=-dx*Math.sin(r)+dy*Math.cos(r);
  assert.ok(Math.abs((x/scene.ellipse.radiusX)**2+(y/scene.ellipse.radiusY)**2-1)<1e-7,'real tilted ellipse, horizontal card');
  for(const part of visible[i]!)for(const other of visible.slice(i+1).flat())assert.ok(part.x+part.width+1.99<=other.x||other.x+other.width+1.99<=part.x||part.y+part.height+1.99<=other.y||other.y+other.height+1.99<=part.y);
 }
 return scene;
}

test('twelve real status cards use the selected compact tilted composition independent of captain seat',()=>{
 for(const captain of [0,4,9,11]){
  const heights=Array(12).fill(66);heights[captain]=83;
  const scene=check(12,heights,398);
  assert.ok(scene.height<=414,'stay near the requested 4/5 height instead of restoring the old 498px host');
 }
});

test('revealed roles and three simultaneous status badges remain complete without hiding rows',()=>{
 const ended=Array(12).fill(80);
 const a=check(12,ended,424);assert.ok(a.height<=424,'terminal identity rows remain complete without repeating the victory badge');
 const counts=[3,2,2,1,1,1,1,1,1,1,1,1],votes=counts.map(n=>66+Math.ceil(n/2)*17);
 const regions=votes.map((height,i)=>{
  const status=Math.ceil(counts[i]!/2)*17,parts:TableRect[]=[{x:9,y:status,width:44,height:44},{x:5,y:status+33,width:22,height:12},{x:0,y:status+45,width:62,height:17}];
  for(let j=0;j<counts[i]!;j++){const row=Math.floor(j/2),items=Math.min(2,counts[i]!-row*2);parts.push({x:(62-(items*28+(items-1)*2))/2+(j%2)*30,y:row*17+.5,width:28,height:16});}
  assert.equal(height,status+66);return parts;
 });
 const b=check(12,votes,398,369,regions);assert.ok(b.height<=414,'one actual captain may have three badges, while the remaining players keep their real status rows');
});

test('five and six seats keep actual count, level cards, a rotated safe table and cached geometry',()=>{
 for(const count of [5,6]){
  const heights=Array(count).fill(66);heights[count-1]=83;
  const scene=check(count,heights,398);
  assert.equal(scene.overflow,false);
  assert.deepEqual(fitTiltedTableScene(count,{width:369,maxHeight:398,cardWidth:62,cardHeights:heights,avatarSize:44}),scene);
 }
});
