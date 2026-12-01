import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parityFixture} from '../scripts/parity-fixture.js';
import {lobbyScreen} from '../src/screens/lobby.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import {renderWebScreen} from '../src/ui/web-render.js';
import type {Artwork} from '../src/ui/assets.js';

test('waiting seats paint separate round portraits, names and readiness without a large card backdrop',()=>{
 for(const [width,height] of [[320,568],[393,650],[393,844],[430,932]]){
  const {room,user}=parityFixture('lobby',12),model=lobbyScreen({...room,game:undefined},user),v={width:width!,height:height!,top:88,bottom:34};
  const layout=layoutWebScreen(model,v),seats=layout.nodes.filter(n=>n.kind==='seat');
  for(const source of seats){
   const node={...source,text:'玩家姓名',detail:'✓ 已准备',selected:true};
   const labels:{value:string;y:number;size:number}[]=[],images:number[][]=[],fills:number[][]=[];
   let points:number[][]=[];
   const target={font:'',
    measureText(value:string){return {width:Array.from(value).length*(Number(/([\d.]+)px/.exec(this.font)?.[1])||11)*.8};},
    fillText(value:string,_x:number,y:number){labels.push({value,y,size:Number(/([\d.]+)px/.exec(this.font)?.[1])||11});},
    drawImage(_image:unknown,x:number,y:number,w:number,h:number){images.push([x,y,w,h]);},
    beginPath(){points=[];},moveTo(x:number,y:number){points.push([x,y]);},lineTo(x:number,y:number){points.push([x,y]);},arc(x:number,y:number,r:number){points.push([x-r,y-r],[x+r,y+r]);},
    fill(){if(points.length){const xs=points.map(p=>p[0]!),ys=points.map(p=>p[1]!);fills.push([Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)]);}},
    fillRect(x:number,y:number,w:number,h:number){fills.push([x,y,w,h]);},
    createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
   };
   const ctx=new Proxy(target,{get:(o,k)=>o[k as keyof typeof target]??(()=>{})}),canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;
   const portrait={width:80,height:80},artwork={get:(path:string)=>path.startsWith('scenes/')?undefined:portrait} as Artwork;
   renderWebScreen(model,canvas,v,artwork,{...layout,nodes:[node]});
   const name=labels.find(l=>l.value==='玩家姓名')!,ready=labels.find(l=>l.value==='✓ 已准备')!,avatar=images[0]!;
   assert.ok(name&&ready&&avatar);
   assert.equal(avatar[2],avatar[3],'round portrait remains square');
   assert.ok(avatar[1]!+avatar[3]!+2<=name.y-name.size/2,`${width}: portrait touches nickname`);
   assert.ok(name.y+name.size/2+3<=ready.y-ready.size/2,`${width}: readiness touches nickname`);
   assert.ok(ready.y+ready.size/2<=node.y+node.height,`${width}: readiness leaves its cell`);
   assert.ok(!fills.some(([,y,w,h])=>y!>=node.y&&y!<node.y+node.height&&w!>=node.width-8&&h!>=node.height-8),'no large rectangular seat background');
  }
 }
});
