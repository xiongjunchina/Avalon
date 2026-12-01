import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {settingsScreen} from '../src/screens/settings.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import {renderWebScreen} from '../src/ui/web-render.js';

test('creation information and practice controls paint local paper surfaces over mode artwork',()=>{
 for(const brawl of [false,true]){
  const model=settingsScreen({...defaultSettings,brawlModeEnabled:brawl,playerCount:12});model.web!.document!.activeTab='setup';
  model.rows.push({id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'});
  const v={width:393,height:844,top:88,bottom:34},layout=layoutWebScreen(model,v);
  const ids=['setup-title','setup-voice-guide','setup-role-preview','startPractice',...(brawl?['brawlOrdealsEnabled','brawlPhantomVisionEnabled']:[])];
  for(const id of ids){const node=layout.nodes.find(n=>n.id===id)!;assert.ok(node,id);
   let points:number[][]=[];const surfaces:number[][]=[];
   const target={font:'',measureText:(value:string)=>({width:value.length*8}),
    beginPath(){points=[];},moveTo(x:number,y:number){points.push([x,y]);},lineTo(x:number,y:number){points.push([x,y]);},arc(x:number,y:number,r:number){points.push([x-r,y-r],[x+r,y+r]);},
    fill(){if(points.length){const xs=points.map(p=>p[0]!),ys=points.map(p=>p[1]!);surfaces.push([Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)]);}},
    createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})};
   const ctx=new Proxy(target,{get:(o,k)=>o[k as keyof typeof target]??(()=>{})}),canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;
   // Render a visible copy to check drawing independently of its current scroll position.
   const visible={...node,y:120,clipTop:88,clipBottom:810};
   renderWebScreen(model,canvas,v,undefined,{nodes:[visible],maxScroll:0,contentTop:88,contentBottom:810});
   assert.ok(surfaces.some(([x,y,w,h])=>x!<=visible.x+2&&y!<=visible.y+2&&x!+w!>=visible.x+visible.width-2&&h!>=visible.height-2&&h!<=visible.height+8),id+' must have its own readable local surface');
  }
 }
});
