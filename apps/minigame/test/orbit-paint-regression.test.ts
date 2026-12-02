import test from 'node:test';
import assert from 'node:assert/strict';
import {parityFixture} from '../scripts/parity-fixture.js';
import {gameScreen} from '../src/screens/game.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import {renderWebScreen} from '../src/ui/web-render.js';
import type {Artwork} from '../src/ui/assets.js';
import {PERSPECTIVE_TABLE_ASPECT_RATIO} from '../../web/src/round-table-layout.js';

function paintNode(model:ReturnType<typeof gameScreen>,viewport:{width:number;height:number;top:number;bottom:number},id:string){
 const layout=layoutWebScreen(model,viewport),node=layout.nodes.find(n=>n.id===id)!;
 const labels:{value:string;y:number;size:number}[]=[],images:number[][]=[],rotations:number[]=[];
 const target={font:'',measureText(value:string){return {width:Array.from(value).length*(Number(/([\d.]+)px/.exec(this.font)?.[1])||11)};},
  fillText(value:string,_x:number,y:number){labels.push({value,y,size:Number(/([\d.]+)px/.exec(this.font)?.[1])||11});},
  drawImage(_img:unknown,x:number,y:number,w:number,h:number){images.push([x,y,w,h]);},
  rotate(angle:number){rotations.push(angle);},
  createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})};
 const ctx=new Proxy(target,{get:(o,k)=>o[k as keyof typeof target]??(()=>{})}),canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;
 const artwork={get:(path:string)=>path===node.image?(node.skin==='pantao-table'?{width:PERSPECTIVE_TABLE_ASPECT_RATIO*1000,height:1000}:{width:80,height:80}):undefined} as Artwork;
 renderWebScreen(model,canvas,viewport,artwork,{...layout,nodes:[node]});
 return {node,labels,images,rotations};
}

test('online end-of-game return is painted as a room action rather than an anonymous back arrow',()=>{
 const {room,user}=parityFixture('result',12),model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
 for(const width of [320,393]){
  const viewport={width,height:width===320?568:844,top:88,bottom:34};model.scroll=0;
  const initial=layoutWebScreen(model,viewport),target=initial.nodes.find(n=>n.id==='rematch')!;
  if(width===320)model.scroll=Math.max(0,target.y+target.height-(viewport.height-viewport.bottom)+8);
  else assert.ok(target.y+target.height<=viewport.height-viewport.bottom,'ordinary phone terminal actions stay on the first screen');
  const {labels}=paintNode(model,viewport,'rematch');
  assert.ok(labels.some(l=>l.value==='返回房间'),'retain the actual action label on both phone sizes');
  assert.ok(!labels.some(l=>l.value==='‹'||l.value==='‹ 返回'));
 }
});

test('orbit portraits remain readable and painted names and identities stay in separate rows',()=>{
 for(const ended of [false,true])for(const width of [320,393]){
  const {room,user}=parityFixture(ended?'result':'game',12),model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
  const result=paintNode(model,{width,height:width===320?568:844,top:88,bottom:34},'player:'+user.id),{node,labels,images}=result;
  const avatar=images.at(-1)!,minimum=width<360?38:42;
  assert.ok(avatar&&avatar[2]!>=minimum,'keep the readable portrait size when the player region shortens');assert.equal(avatar[2],avatar[3]);
  const name=labels.find(l=>l.value===node.text)!;assert.ok(name);assert.equal(name.size,12);
  assert.ok(avatar[1]!+avatar[3]!<=name.y-name.size/2);
  if(ended){const role=labels.find(l=>l.value===node.roleText)!;assert.ok(role);assert.ok(name.y+name.size/2<=role.y-role.size/2);assert.ok(role.y+role.size/2<=node.y+node.height);assert.ok(node.team);assert.ok(!labels.some(l=>l.value==='胜利'),'keep identities and camps without repeating a victory badge on each card');}
  assert.deepEqual(result.rotations,[],'player images and labels remain horizontal');
 }
});

test('only the perspective table receives the ten degree tilt while portraits and labels remain horizontal',()=>{
 const {room,user}=parityFixture('game',12),model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false}),v={width:393,height:844,top:88,bottom:34};
 const table=paintNode(model,v,'pantao-table'),draw=table.images.at(-1)!;
 assert.equal(table.node.rotation,-10);assert.equal(table.node.image,'scenes/pantao-table-perspective.png');assert.equal(table.rotations.length,1);assert.ok(Math.abs(table.rotations[0]!+Math.PI/18)<1e-9);
 assert.ok(Math.abs(draw[2]!/draw[3]!-PERSPECTIVE_TABLE_ASPECT_RATIO)<1e-6,'do not stretch the independent perspective painting');
 assert.ok(Math.abs(draw[2]!-table.node.width)<1e-6&&Math.abs(draw[3]!-table.node.height)<1e-6,'source fits its final table bounds');
 const player=paintNode(model,v,'player:'+user.id);assert.deepEqual(player.rotations,[]);assert.ok(player.images.at(-1)![2]!>=36);
});
