import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultSettings} from '@avalon/contracts';
import {settingsScreen} from '../src/screens/settings.js';
import {layoutWebScreen,type WebNode} from '../src/ui/web-layout.js';
import {renderWebScreen} from '../src/ui/web-render.js';
import type {SafeViewport} from '../src/ui/layout.js';

type Rect={x:number;y:number;width:number;height:number};
type Surface=Rect&{order:number;ink:unknown};
type Lettering=Rect&{order:number;value:string;ink:unknown;size:number};
const contains=(outer:Rect,inner:Rect)=>outer.x<=inner.x+.1&&outer.y<=inner.y+.1&&outer.x+outer.width>=inner.x+inner.width-.1&&outer.y+outer.height>=inner.y+inner.height-.1;

function recordingCanvas(){
 const surfaces:Surface[]=[],labels:Lettering[]=[];
 let points:number[][]=[],order=0;
 const states:{fillStyle:unknown;font:string;textAlign:CanvasTextAlign;textBaseline:CanvasTextBaseline}[]=[];
 const state={fillStyle:undefined as unknown,font:'12px sans-serif',textAlign:'left' as CanvasTextAlign,textBaseline:'middle' as CanvasTextBaseline};
 const size=()=>Number(/([\d.]+)px/.exec(state.font)?.[1]??12);
 const width=(value:string)=>Array.from(value).reduce((sum,c)=>sum+(/[\u0020-\u007e]/.test(c)?.56:1)*size(),0);
 const gradient=()=>({stops:[] as string[],addColorStop(_at:number,ink:string){this.stops.push(ink);}});
 const target={
  ...state,
  save(){states.push({...state});},restore(){Object.assign(state,states.pop());},
  measureText:(value:string)=>({width:width(value)}),
  beginPath(){points=[];},moveTo(x:number,y:number){points.push([x,y]);},lineTo(x:number,y:number){points.push([x,y]);},
  arc(x:number,y:number,r:number){points.push([x-r,y-r],[x+r,y+r]);},
  fill(){if(!points.length)return;const xs=points.map(p=>p[0]!),ys=points.map(p=>p[1]!);surfaces.push({x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys),order:++order,ink:state.fillStyle});},
  fillRect(x:number,y:number,w:number,h:number){surfaces.push({x,y,width:w,height:h,order:++order,ink:state.fillStyle});},
  fillText(value:string,x:number,y:number,maxWidth?:number){const w=Math.min(width(value),maxWidth??Infinity),s=size();labels.push({value,x:x-(state.textAlign==='center'?w/2:state.textAlign==='right'?w:0),y:y-s/2,width:w,height:s,ink:state.fillStyle,order:++order,size:s});},
  createLinearGradient:gradient,createRadialGradient:gradient,
 };
 const ctx=new Proxy(target,{get:(o,k)=>k in state?state[k as keyof typeof state]:o[k as keyof typeof target]??(()=>{}),set:(o,k,value)=>{if(k in state)Object.assign(state,{[k]:value});else Object.assign(o,{[k]:value});return true;}});
 return {canvas:{getContext:()=>ctx} as unknown as HTMLCanvasElement,surfaces,labels};
}

function lightPaper(ink:unknown){
 const colors=typeof ink==='string'?[ink]:(ink as {stops?:string[]}|undefined)?.stops??[];
 return colors.length>0&&colors.every(color=>{
  if(!/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(color))return false;
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255);
  return .2126*rgb[0]!+.7152*rgb[1]!+.0722*rgb[2]!>.75&&(color.length===7||parseInt(color.slice(7,9),16)/255>=.85);
 });
}

function textWithin(node:WebNode,labels:Lettering[],copy:string){
 const runs=labels.filter(label=>contains(node,label)&&label.value!=='');
 // Canvas may paint a line as individual glyphs for its centred dot spacing.
 const found=runs.some((_,index)=>{
  let joined='',previous:Lettering|undefined;
  for(const run of runs.slice(index)){
   if(previous&&(Math.abs(previous.y-run.y)>.1||run.x<previous.x))break;
   joined+=run.value;if(joined===copy)return true;if(!copy.startsWith(joined))break;previous=run;
  }
  return false;
 });
 assert.ok(found,node.id+' must paint its complete horizontal copy: '+copy);
 return runs;
}

test('creation text is covered by its real local paper surface, including shared notes and the native header',()=>{
 for(const brawl of [false,true])for(const width of [320,393])for(const native of [false,true]){
  const model=settingsScreen({...defaultSettings,brawlModeEnabled:brawl,playerCount:12,voiceChatEnabled:true});model.web!.document!.activeTab='setup';
  model.rows.push({id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'});
  const v:SafeViewport={width,height:844,top:native?44:88,bottom:34,...(native?{menuButton:{left:width-94,right:width-7,top:48,bottom:80,width:87,height:32}}:{})};
  const base=layoutWebScreen(model,v);
  const ids=['setup-title','setup-count-label','setup-voice-constraint','captainMode','anonymousTeamVote','earlyAssassinationEnabled','autoRevealRoleEnabled',...(brawl?['rolePreferenceEnabled','brawlOrdealsEnabled','brawlPhantomVisionEnabled']:['rejectionScope','treasuresEnabled'])];
  for(const id of ids){
   const initial=base.nodes.find(n=>n.id===id)!;assert.ok(initial,id);
   const scroll=initial.fixed?0:Math.max(0,Math.min(base.maxScroll,initial.y-base.contentTop-32));
   const visibleModel={...model,scroll},layout=layoutWebScreen(visibleModel,v),node=layout.nodes.find(n=>n.id===id)!;
   const recorded=recordingCanvas();
   // Keep the actual parent panels, clipping, fixed navigation and scroll position.
   renderWebScreen(visibleModel,recorded.canvas,v,undefined,layout);
   const copies=['setup-c-field','setup-c-toggle'].includes(node.skin??'')?[node.text,...(node.detail?[node.detail]:[])]:node.lines??[node.text];
   const runs=copies.flatMap(copy=>textWithin(node,recorded.labels,copy));
   const localSurfaces=recorded.surfaces.filter(surface=>lightPaper(surface.ink)&&surface.width<width&&surface.height<=500);
   assert.ok(runs.length,id+' paints visible text');
   for(const run of runs)assert.ok(localSurfaces.some(surface=>surface.order<run.order&&contains(surface,run)),id+' text must be inside a painted local paper surface at '+width+'px '+(native?'capsule':'legacy'));
   if(id==='setup-voice-constraint')assert.ok(layout.nodes.some(n=>n.id==='setup-voice-constraint:panel'&&contains(n,node)),'one short conditional voice constraint uses a shared note');
  }
  const practice=base.nodes.find(n=>n.id==='startPractice')!,recorded=recordingCanvas();renderWebScreen(model,recorded.canvas,v,undefined,base);
  const practiceText=textWithin(practice,recorded.labels,practice.text);
  assert.ok(practiceText.every(run=>run.size>=12.5),'practice remains a readable secondary link');
  assert.equal(practice.skin,'setup-c-practice');assert.equal(practice.height,48);const primary=base.nodes.find(n=>n.id==='createRoom')!;assert.equal(primary.y,practice.y,'practice shares the primary action row rather than lengthening the page');
 }
});
