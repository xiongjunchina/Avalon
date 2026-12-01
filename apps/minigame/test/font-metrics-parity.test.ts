import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configureDocumentMetrics,renderWebScreen,setWebFonts} from '../src/ui/web-render.js';
import {measureWebText,setDocumentTextMeasurer} from '../src/ui/web-document-layout.js';
import type {WebNode} from '../src/ui/web-layout.js';

test('layout measurements and painted labels resolve the same family and weight',()=>{
 setWebFonts({sans:'UI-Sans',display:'UI-Kaiti',calligraphy:'UI-Kaiti',homeInterface:'UI-Home',sans500:'UI-500',sans600:'UI-600',sans700:'UI-700'});
 const measured:string[]=[],painted:string[]=[];
 const target={font:'',measureText(value:string){measured.push(this.font);return {width:value.length*(this.font.includes('Kaiti')?16:10)};},fillText(){painted.push(this.font);},createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})};
 const ctx=new Proxy(target,{get:(obj,key)=>obj[key as keyof typeof target]??(()=>{})});
 const canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement,v={width:600,height:800,top:0,bottom:0};
 try{
  for(const face of ['sans','display','calligraphy','home','system','mono'] as const)for(const weight of ['400','500','700']){
   configureDocumentMetrics(canvas);measured.length=0;painted.length=0;
   const value='测宽'+face+weight;measureWebText(value,18,face,weight);const metricFont=measured.at(-1)!;
   const node:WebNode={id:'font-label',kind:'label',skin:'text',text:value,x:20,y:80,width:500,height:30,fontFace:face,fontSize:18,weight};
   renderWebScreen({title:'',rows:[],web:{page:'sheet'}},canvas,v,undefined,{nodes:[node],maxScroll:0,contentTop:0,contentBottom:800});
   assert.equal(painted.at(-1),metricFont,`${face}/${weight}: wrap and painting must agree`);
  }
 }finally{setDocumentTextMeasurer(undefined);}
});
