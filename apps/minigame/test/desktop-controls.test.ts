import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WechatPlatform, type WxRuntime } from '../src/platform/wechat.js';
import { attachTouchNavigation } from '../src/ui/touch.js';
import { resizeCanvas } from '../src/ui/canvas.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { guideScreen } from '../src/screens/guide.js';

function input(platform = 'windows') {
  const events: Record<string,(event:any)=>void> = {};
  const runtime = {
    getSystemInfoSync: () => ({ platform, screenWidth:1920, screenHeight:1080, pixelRatio:2,
      windowWidth:840,windowHeight:680, safeArea:{top:0,bottom:1080,right:1920,left:0} }),
    ...Object.fromEntries(['Wheel','MouseDown','MouseMove','MouseUp','TouchStart','TouchMove','TouchEnd','TouchCancel']
      .map(name=>['on'+name,(cb:(e:any)=>void)=>{events[name]=cb;}])),
  } as unknown as WxRuntime;
  const state = { scroll:0, x:0, presses:0, taps:0, held:false };
  const cancel = attachTouchNavigation(runtime,{
    scrollBy:dy=>state.scroll+=dy, tap:()=>state.taps++,
    pressStart:()=>{state.held=true;state.presses++;},pressEnd:()=>{state.held=false;},
    canScrollHorizontal:(_,y)=>y>300,scrollHorizontal:dx=>state.x+=dx,
  });
  function emit(name:string,y:number,button=0){
    const point={clientX:50,clientY:y};
    events[name]!({x:50,y,button,touches:[point],changedTouches:[point]});
  }
  return {runtime, state, cancel, emit, wheel:events.Wheel};
}

test('desktop wheels keep fractional motion and horizontal rows use the cursor hit region',()=>{
  for(const platform of ['mac','windows']){
    const {wheel,state}=input(platform);
    for(const deltaY of [120,-20,.5,.25,NaN,Infinity])wheel!({deltaY,deltaX:0,x:60,y:220});
    assert.equal(state.scroll,100.75);
    wheel!({deltaX:10,deltaY:1,x:60,y:320});
    assert.equal(state.x,10);
    assert.equal(state.scroll,100.75);
    assert.equal(state.taps,0);
  }
});

test('desktop left drag, click, reverse drag, scroll during press, and window cancellation are exclusive',()=>{
  const {emit,state,wheel,cancel}=input();
  emit('MouseMove',123);
  for(const button of [1,2]){emit('MouseDown',260,button);emit('MouseMove',180);emit('MouseUp',180,button);}
  assert.equal(state.presses,0);
  emit('MouseDown',200);emit('MouseMove',140);
  assert.equal(state.scroll,60);assert.equal(state.held,false);
  emit('MouseMove',200);emit('MouseUp',200);
  assert.equal(state.taps,0);
  emit('MouseDown',200);emit('MouseUp',202);assert.equal(state.taps,1);
  emit('MouseDown',200);wheel!({deltaY:30});emit('MouseUp',200);
  assert.equal(state.scroll,30);assert.equal(state.taps,1);
  emit('MouseDown',250);cancel();emit('MouseMove',145);emit('MouseUp',145);
  assert.equal(state.held,false);assert.equal(state.scroll,30);assert.equal(state.taps,1);
});

test('desktop mirrored click and drag fire once irrespective of event order',()=>{
  for(const mouseFirst of [true,false]){
    const {emit,state}=input();
    const pair=(mouse:string,touch:string,y:number)=>{
      if(mouseFirst){emit(mouse,y);emit(touch,y);}else{emit(touch,y);emit(mouse,y);}
    };
    pair('MouseDown','TouchStart',200);pair('MouseMove','TouchMove',120);pair('MouseUp','TouchEnd',120);
    assert.equal(state.scroll,80);assert.equal(state.taps,0);
    pair('MouseDown','TouchStart',250);pair('MouseUp','TouchEnd',250);
    assert.equal(state.taps,1);assert.equal(state.presses,2);
    emit(mouseFirst?'TouchStart':'MouseDown',250);emit(mouseFirst?'TouchEnd':'MouseUp',250);
    assert.equal(state.taps,1);
  }
});

test('only desktop uses window dimensions, with fresh backing pixels and scroll bounds after resize',()=>{
  const platform=new WechatPlatform(input('mac').runtime);
  const original=platform.viewport();
  assert.equal(original.width,840);assert.equal(original.height,680);
  const next=platform.viewport({windowWidth:840,windowHeight:820});
  const scales:number[][]=[];
  const canvas={getContext:()=>({scale:(...args:number[])=>scales.push(args)})} as unknown as HTMLCanvasElement;
  resizeCanvas(canvas,next,2);
  assert.deepEqual(scales,[[2,2]]);assert.equal(canvas.width,1680);assert.equal(canvas.height,1640);
  const guide=guideScreen(undefined,'roles',false,false,0,true);
  assert.ok(layoutWebScreen(guide,original).maxScroll>layoutWebScreen(guide,next).maxScroll);
  for(const os of ['ios','android']){
    const {wheel,emit,state,runtime}=input(os);
    assert.equal(wheel,undefined);
    assert.equal(new WechatPlatform(runtime).viewport().width,1920);
    emit('TouchStart',240);emit('TouchMove',140);emit('TouchEnd',140);
    assert.equal(state.scroll,100);assert.equal(state.taps,0);
  }
});

test('mirrored starts with motion from only one stream still suppress a click after dragging back',()=>{
  for (const first of ['Mouse','Touch']) {
    const {emit,state}=input('mac');
    const second=first==='Mouse'?'Touch':'Mouse';
    const down=(source:string)=>emit(source==='Mouse'?'MouseDown':'TouchStart',200);
    const up=(source:string)=>emit(source==='Mouse'?'MouseUp':'TouchEnd',200);
    down(first);down(second);
    emit(second+'Move',150);assert.equal(state.scroll,50);
    emit(second+'Move',200);up(first);up(second);
    assert.equal(state.taps,0);assert.equal(state.held,false);assert.equal(state.scroll,0);
  }
});
