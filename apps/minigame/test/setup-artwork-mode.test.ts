import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {settingsScreen} from '../src/screens/settings.js';
import {renderWebScreen} from '../src/ui/web-render.js';
import type {Artwork} from '../src/ui/assets.js';

test('creation backgrounds paint the selected document mode without an opaque full-page veil',()=>{
 for(const brawl of [false,true])for(const width of [320,1280]){
  const model=settingsScreen({...defaultSettings,brawlModeEnabled:brawl});
  model.web!.document!.activeTab='setup';model.web!.settings=undefined;
  const key=brawl?'home/brawl-duel-mobile.jpg':'home/duel-mobile.jpg',portrait={width:640,height:1280};
  const requested:string[]=[],operations:{kind:string;x:number;y:number;w:number;h:number;image?:unknown}[]=[];
  const target={font:'',measureText:(text:string)=>({width:text.length*10}),
   drawImage(...args:unknown[]){const [image,...numbers]=args;const v=numbers.map(Number),dest=v.length===8?v.slice(4):v;operations.push({kind:'image',image,x:dest[0]!,y:dest[1]!,w:dest[2]!,h:dest[3]!});},
   fillRect(x:number,y:number,w:number,h:number){operations.push({kind:'fill',x,y,w,h});},
   createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})};
  const ctx=new Proxy(target,{get:(obj,k)=>obj[k as keyof typeof target]??(()=>{})}),canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;
  const artwork={get(path:string){requested.push(path);return path===key?portrait:undefined;}} as Artwork;
  const viewport={width,height:800,top:88,bottom:34};
  renderWebScreen(model,canvas,viewport,artwork,{nodes:[],maxScroll:0,contentTop:88,contentBottom:766});
  assert.ok(requested.includes(key),'selected-mode art must actually be requested');
  assert.ok(!requested.includes('scenes/library.webp'),'creation must not reuse the unrelated generic library scene');
  const first=operations.findIndex(op=>op.kind==='image');assert.ok(first>=0);
  assert.ok(operations.filter(op=>op.kind==='image').every(op=>op.image===portrait));
  assert.ok(!operations.slice(first+1).some(op=>op.kind==='fill'&&op.x===0&&op.y===0&&op.w===viewport.width&&op.h===viewport.height),'art must remain visible after background painting');
  const body=operations.filter(op=>op.kind==='image')[Math.floor(operations.filter(op=>op.kind==='image').length/2)]!;
  assert.ok(Math.abs(body.w/body.h-1)<.001,'portrait band remains proportional even on desktop');
 }
});
