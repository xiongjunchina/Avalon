import {test} from 'node:test';
import assert from 'node:assert/strict';
import {entryScreen} from '../src/screens/entry.js';
import {lobbyScreen} from '../src/screens/lobby.js';
import {gameScreen} from '../src/screens/game.js';
import {settingsScreen} from '../src/screens/settings.js';
import {parityFixture} from '../scripts/parity-fixture.js';
import {layoutWebScreen,type WebNode} from '../src/ui/web-layout.js';
import {renderScreen,type ScreenModel} from '../src/ui/widgets.js';
import {hitTest,type SafeViewport} from '../src/ui/layout.js';
import type {Artwork} from '../src/ui/assets.js';

function recordingCanvas(){
 const images:unknown[][]=[],labels:string[]=[],fills:{x:number;y:number;width:number;height:number}[]=[];
 let points:number[][]=[];
 const methods={
  measureText:(text:string)=>({width:Array.from(text).length*10}),
  createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}}),
  drawImage:(...args:unknown[])=>images.push(args),fillText:(text:string)=>labels.push(text),
  beginPath:()=>{points=[];},moveTo:(x:number,y:number)=>points.push([x,y]),lineTo:(x:number,y:number)=>points.push([x,y]),
  arc:(x:number,y:number,r:number)=>points.push([x-r,y-r],[x+r,y+r]),
  fill:()=>{if(points.length){const xs=points.map(p=>p[0]!),ys=points.map(p=>p[1]!);fills.push({x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)});}},
 };
 const ctx=new Proxy(methods,{get:(target,key)=>target[key as keyof typeof methods]??(()=>{})});
 const canvas={getContext:()=>ctx} as unknown as HTMLCanvasElement;
 return {canvas,images,labels,fills};
}

test('tall native home retains both image edges and undistorted monkey portraits',()=>{
 const img={width:640,height:1280},artwork={get:(path:string)=>path==='home/duel-mobile.jpg'?img:undefined} as Artwork;
 for(const [width,height] of [[320,568],[390,844],[390,915],[430,932]]){
  const viewport={width:width!,height:height!,top:88,bottom:34},model=entryScreen({id:'u',nickname:'行者'});
  const layout=layoutWebScreen(model,viewport),duel=layout.nodes.find(n=>n.id==='home-duel')!;
  const recorded=recordingCanvas();
  renderScreen(model,recorded.canvas,viewport,artwork,{...layout,nodes:[duel]});
  assert.equal(recorded.images.length,3);
  for(const call of recorded.images){assert.equal(call[1],0);assert.equal(call[3],640);assert.equal(call[5],0);assert.equal(call[7],width);}
  const portrait=recorded.images[1]!;
  assert.equal(portrait[2],192);assert.equal(portrait[4],640);
  assert.equal(Number(portrait[7])/640,Number(portrait[8])/640,'portrait proportions must not change');
  assert.equal(recorded.images[0]![6],0);
  assert.ok(Math.abs(Number(recorded.images[2]![6])+Number(recorded.images[2]![8])-height!)<.001);
 }
});

test('home sound setting is an icon-only square with a state label retained for interaction metadata',()=>{
 for(const width of [320,390,430])for(const enabled of [false,true]){
  const model=entryScreen({id:'u',nickname:'行者'});model.web!.soundPreferences={music:!enabled,effects:enabled};
  const viewport={width,height:844,top:88,bottom:34},layout=layoutWebScreen(model,viewport),sound=layout.nodes.find(n=>n.id==='sound')!;
  assert.equal(sound.width,sound.height);
  assert.equal(sound.text,enabled?'声音已开':'已静音');
  const recorded=recordingCanvas();renderScreen(model,recorded.canvas,viewport,undefined,{...layout,nodes:[sound]});
  assert.deepEqual(recorded.labels,[],'sound state is drawn using speaker arcs/cross, not text');
 }
});

test('back controls paint exactly inside their layout boxes without stretching into the next row',()=>{
 const model:ScreenModel={title:'测试',rows:[],web:{page:'sheet'}};
 for(const [width,height] of [[26,26],[32,32],[38,38],[84,32],[94,48]]){
  const node:WebNode={id:'back',kind:'button',text:width!<55?'‹':'返回法坛',x:16,y:100,width:width!,height:height!,fixed:true};
  const recorded=recordingCanvas();renderScreen(model,recorded.canvas,{width:390,height:844,top:88,bottom:34},undefined,{nodes:[node],maxScroll:0,contentTop:88,contentBottom:810});
  assert.deepEqual(recorded.fills,[{x:node.x,y:node.y,width:node.width,height:node.height}]);
 }
});

test('navigation paints a centred 32px circle with an independent 44px touch target',()=>{
 const model:ScreenModel={title:'测试',rows:[],web:{page:'sheet'}};
 for(const [w,h] of [[32,32],[38,40],[44,44]] as const){
  const node:WebNode={id:'back',kind:'button',text:'返回',skin:'nav-back',x:16,y:100,width:w,height:h,fixed:true};
  const recorded=recordingCanvas();
  const hits=renderScreen(model,recorded.canvas,{width:390,height:844,top:44,bottom:34},undefined,{nodes:[node],maxScroll:0,contentTop:44,contentBottom:810});
  assert.deepEqual(recorded.labels,[]);
  assert.deepEqual(recorded.fills,[{x:node.x+w/2-15.5,y:node.y+h/2-15.5,width:31,height:31}]);
  assert.equal(hitTest(hits,node.x+w/2-21,node.y+h/2+21)?.id,'back');
 }
});

test('lobby, live game, practice and setup keep back controls within their core header geometry',()=>{
 const {user,room}=parityFixture('game',10);
 const live=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
 const practice={...live,web:{...live.web!,practice:true}};
 const waiting=lobbyScreen({...room,game:undefined,phase:'waiting'},user);
 for(const width of [320,390,430]){
  const viewport:SafeViewport={width,height:width===320?568:932,top:88,bottom:34};
  for(const model of [waiting,live,practice]){
   const {nodes}=layoutWebScreen(model,viewport),frame=nodes.find(n=>n.id==='table-toolbar-frame')!,back=nodes.find(n=>n.id===(model.web!.practice?'exitPractice':'leave'))!;
   assert.equal(back.skin,'nav-back');
   assert.equal(back.width,back.height);
   assert.ok(back.x>=frame.x&&back.x+back.width<=frame.x+frame.width);
   assert.ok(back.y>=frame.y&&back.y+back.height<=frame.y+frame.height);
  }
  const setup=settingsScreen(room.settings);setup.web={page:'setup',document:{kind:'settings',settings:room.settings,activeTab:'setup'}};
  const {nodes}=layoutWebScreen(setup,viewport),back=nodes.find(n=>n.id==='cancelSettings')!,title=nodes.find(n=>n.id==='setup-title')!;
  assert.equal(back.skin,'nav-back');
  assert.equal(back.width,back.height);assert.ok(back.width>=36);
  assert.ok(back.x+back.width<title.x,'heading wraps without shrinking the back control');
 }
});

test('room toolbar keeps the rules button inside the rounded end and clear of the WeChat capsule',()=>{
 const {user,room}=parityFixture('game',10);
 const live=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
 const practice={...live,web:{...live.web!,practice:true}};
 const waiting=lobbyScreen({...room,game:undefined,phase:'waiting'},user);
 for(const width of [393,320,360,378,430,1280,1440])for(const withMenu of [true,false]){
  const viewport:SafeViewport={width,height:844,top:withMenu?44:88,bottom:34,
   menuButton:withMenu?{left:width-100,right:width-12,top:48,bottom:80,width:88,height:32}:undefined};
  for(const model of [live,waiting,practice]){
   const layout=layoutWebScreen(model,viewport);
   const frame=layout.nodes.find(n=>n.id==='table-toolbar-frame')!;
   const controls=layout.nodes.filter(n=>n.fixed&&n.badge==='table-toolbar');
   const guide=controls.find(n=>n.id==='guide')!;
   const right=frame.x+frame.width,r=frame.height/2;
   // Check the arc at the button's top and bottom, not just the outer bounding box.
   for(const y of [guide.y,guide.y+guide.height]){
    const edge=right-r+Math.sqrt(r*r-(y-frame.y-r)**2);
    assert.ok(guide.x+guide.width+1<=edge,`rules border crosses the toolbar curve at ${width}px`);
   }
   if(withMenu&&width<=760)assert.ok(frame.y>=Math.max(viewport.top,viewport.menuButton!.bottom)+4);
   else if(withMenu)assert.ok(right<=viewport.menuButton!.left);
   else assert.ok(frame.y>=viewport.top);
   assert.ok(right<=width-10);
   const hits=renderScreen(model,recordingCanvas().canvas,viewport,undefined,layout);
   let previous=frame.x;
   for(const n of controls){
    assert.ok(n.x>=previous&&n.x+n.width<=right&&n.y>=frame.y&&n.y+n.height<=frame.y+frame.height,n.id);
    assert.equal(hitTest(hits,n.x+n.width/2,n.y+n.height/2)?.id,n.id);
    previous=n.x+n.width;
   }
   const back=controls[0]!,copy=controls.find(n=>n.id==='copyRoom')!;
   assert.equal(back.width,back.height);
   if(!model.web!.practice)assert.ok(copy.width>=38,'reserve six digits and padding');
  }
 }
});

test('home and setup right-hand actions clear the capsule and its left platform badge',()=>{
 const {room}=parityFixture('waiting',10);
 for(const width of [320,393,430]){
  const menuButton={left:width-100,right:width-12,top:48,bottom:80,width:88,height:32};
  const viewport:SafeViewport={width,height:844,top:44,bottom:34,menuButton};
  const home=entryScreen({id:'u',nickname:'老X'});
  const homeButtons=layoutWebScreen(home,viewport).nodes.filter(n=>n.fixed&&n.kind==='button');
  for(const n of homeButtons){
   assert.ok(n.y>=menuButton.bottom+6||n.x+n.width<=menuButton.left-56,`${width}px home ${n.id} clears capsule and left badge`);
  }
  const setup=settingsScreen(room.settings);
  setup.web={page:'setup',settings:room.settings,document:{kind:'settings',settings:room.settings,activeTab:'setup'}};
  const setupButtons=layoutWebScreen(setup,viewport).nodes.filter(n=>n.fixed&&n.kind==='button');
  for(const n of setupButtons){
   assert.ok(n.y>=menuButton.bottom+6,`${width}px setup ${n.id} sits below capsule`);
  }
 }
});

test('match header keeps the amber back target clear of the room info and four equal tools',()=>{
 for(const [width,height] of [[320,568],[393,650],[393,844],[430,932],[1280,800]] as const){
  for(const practice of [true,false]){
   const {room,user}=parityFixture('game',12);
   const model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
   model.web!.practice=practice;
   const viewport={width,height,top:88,bottom:34};
   const layout=layoutWebScreen(model,viewport);
   const back=layout.nodes.find(n=>n.skin==='nav-back')!;
   const info=layout.nodes.find(n=>n.skin==='match-id')!;
   const tools=layout.nodes.filter(n=>n.skin==='match-tool');
   assert.equal(back.width,32);
   assert.equal(back.height,32);
   const hit=renderScreen(model,recordingCanvas().canvas,viewport,undefined,layout)
     .find(n=>n.id===back.id && n.y<info.y+info.height)!;
   assert.ok(hit.width>=44&&hit.height>=44&&hit.x+hit.width<=info.x);
   assert.equal(tools.length,4);
   assert.ok(tools.every(n=>n.width===tools[0]!.width&&n.height===tools[0]!.height));
   assert.ok(info.x+info.width<=tools[0]!.x);
   assert.equal(info.detail!.includes('复制'),!practice);
   if(width<500)assert.ok(layout.nodes.filter(n=>n.badge==='utility').every(n=>n.y+n.height<=height-34),width+'px utility row');
  }
 }
});

test('five mission titles have inset space and the active selection follows each mission',()=>{
 const {room,user}=parityFixture('game',11);
 for(const width of [320,360,393,430,1280]){
  for(const mission of [1,2,3,4,5]){
   const model=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false,overlay:'history',reportMission:mission});
   const v={width,height:568,top:88,bottom:34};
   const layout=layoutWebScreen(model,v);
   const tabs=layout.nodes.filter(n=>n.skin==='mission-tab');
   assert.equal(tabs.length,5);
   assert.deepEqual(tabs.filter(n=>n.selected).map(n=>n.id),['historyMission:'+mission]);
   const hits=renderScreen(model,recordingCanvas().canvas,v,undefined,layout);
   let right=0;
   for(const tab of tabs){
    assert.equal(tab.text.length,4);
    assert.ok(tab.x>=right&&tab.width>=4*tab.fontSize!+8);
    assert.equal(hitTest(hits,tab.x+tab.width/2,tab.y+tab.height/2)?.id,tab.id);
    right=tab.x+tab.width;
   }
   assert.ok(right<=width);
  }
 }
});
