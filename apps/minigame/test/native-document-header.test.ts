import assert from 'node:assert/strict';
import test from 'node:test';
import { replayScreen } from '../src/screens/replay.js';
import { parityFixture, parityPlayerData } from '../scripts/parity-fixture.js';
import { guideScreen } from '../src/screens/guide.js';
import { lobbyScreen } from '../src/screens/lobby.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { createScrollLayoutCache } from '../src/ui/scroll-layout-cache.js';
import { measureWebText } from '../src/ui/web-document-layout.js';
import type { SafeViewport } from '../src/ui/layout.js';
import type { ScreenModel } from '../src/ui/widgets.js';

const viewport=(width:number):SafeViewport=>({width,height:844,top:44,bottom:34,menuButton:{left:width-94,right:width-7,top:48,bottom:80,width:87,height:32}});
const rounded=(value:unknown)=>JSON.parse(JSON.stringify(value,(_key,v)=>typeof v==='number'?Math.round(v*1e6)/1e6:v));
const intersects=(a:{x:number;y:number;width:number;height:number},b:{x:number;y:number;width:number;height:number})=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
function fixtures(){
  const {room,user}=parityFixture('waiting',12),underlay=lobbyScreen(room,user);
  const setup:ScreenModel={title:'创建游戏房间',rows:[],web:{page:'setup',settings:room.settings,document:{kind:'settings',activeTab:'setup',settings:room.settings}}};
  const tools={...underlay,title:'房间工具',web:{page:'sheet',backId:'auxiliaryClose',document:{kind:'tools',modal:true},underlay}} as ScreenModel;
  return {setup,classic:guideScreen(),classicRoles:guideScreen(undefined,'roles'),classicRole:guideScreen('merlin'),brawl:guideScreen(undefined,'rules',false,false,0,true),brawlRoles:guideScreen(undefined,'roles',false,false,0,true),brawlRole:guideScreen('brawl:sun_wukong'),brawlArt:guideScreen('brawl:sun_wukong','roles',true),tools};
}

test('native document navigation uses the capsule row while preserving its full rectangle',()=>{
  for(const width of [320,393,430])for(const [name,model] of Object.entries(fixtures())){
    const v=viewport(width),menu=v.menuButton!,capsule={x:menu.left,y:menu.top,width:menu.width,height:menu.height};
    const layout=layoutWebScreen(model,v),controls=layout.nodes.filter(n=>n.fixed&&n.kind==='button');
    if(name==='setup')assert.ok(controls.every(n=>n.y>=menu.bottom+8),name+' sits cleanly below the capsule row');
    else assert.ok(controls.some(n=>n.y===menu.top),name+' uses the available native navigation row');
    for(const n of controls){assert.ok(!intersects(n,capsule),name+' '+n.id+' must not overlap capsule');assert.ok(n.x>=0&&n.x+n.width<=width,name+' '+n.id+' horizontal bounds');}
    for(const id of ['native-nav-surface','brawl-guide-toolbar','guide-toolbar']){const panel=layout.nodes.find(n=>n.id===id);if(panel)assert.ok(!intersects(panel,capsule),name+' '+id+' must not extend behind capsule');}
    for(const [i,a] of controls.entries())for(const b of controls.slice(i+1))assert.ok(!intersects(a,b),name+' controls '+a.id+' and '+b.id+' must not overlap');
  }
});

test('native document cached and direct scroll geometry are identical including fixed chapter tabs',()=>{
  for(const width of [320,393,430])for(const [name,model] of Object.entries(fixtures())){
    const v=viewport(width),cached=createScrollLayoutCache(),base=cached(model,v);
    for(const scroll of [0,7,60,105,base.maxScroll,999999])assert.deepEqual(rounded(cached({...model,scroll},v,0,true)),rounded(layoutWebScreen({...model,scroll},v)),name+' width '+width+' scroll '+scroll);
    const end=layoutWebScreen({...model,scroll:base.maxScroll},v);
    assert.equal(end.contentTop,base.contentTop,name+' clipping remains fixed');
    assert.equal(end.maxScroll,base.maxScroll,name+' scroll range remains fixed');
  }
});

test('native compact titles update rendered lines and remain within their available width',()=>{
  for(const width of [320,393,430])for(const [name,model] of Object.entries(fixtures())){
    const layout=layoutWebScreen(model,viewport(width));
    for(const n of layout.nodes.filter(n=>['page-title','guide-title','setup-title','dialog-title'].includes(n.id))){
      if(n.lines)assert.deepEqual(n.lines,[n.text],name+' rendered lines follow compact title');
      assert.ok(measureWebText(n.text,n.fontSize??18,n.fontFace,n.weight)<=n.width+.1,name+' heading fits without a vertical or clipped title');
    }
  }
});

test('classic chapter menu stays below the native chapter tabs',()=>{
  const model=guideScreen(undefined,'rules',false,true),v=viewport(320),layout=layoutWebScreen(model,v);
  const menu=layout.nodes.find(n=>n.id==='guide-chapter-menu')!,tabs=layout.nodes.filter(n=>n.fixed&&['guide:rules','guide:roles','guide:chapters','guide:directory'].includes(n.id));
  assert.equal(tabs.length,4);
  assert.ok(tabs.every(n=>n.y>=v.menuButton!.bottom+8));
  assert.ok(menu.y>=Math.max(...tabs.map(n=>n.y+n.height)));
});

test('desktop native document headers remain aligned to the centred 720 pixel content frame',()=>{
  const width=1280,v=viewport(width),left=(width-720)/2,right=left+720;
  for(const [name,model] of Object.entries(fixtures())){
    const layout=layoutWebScreen(model,v);
    for(const n of layout.nodes.filter(n=>n.fixed&&n.y<v.menuButton!.bottom))assert.ok(n.x>=left&&n.x+n.width<=right,name+' '+n.id+' stays within centred content');
    const cached=createScrollLayoutCache();cached(model,v);
    assert.deepEqual(rounded(cached({...model,scroll:105},v,0,true)),rounded(layoutWebScreen({...model,scroll:105},v)),name+' desktop cached scroll');
  }
});

test('navigation uses the amber icon while modal and artwork dismissals keep their own controls',()=>{
  for(const width of [320,393,430,1280]){
    const v=viewport(width);
    for(const [name,model] of Object.entries(fixtures())){
      const controls=layoutWebScreen(model,v).nodes.filter(n=>n.fixed&&n.kind==='button');
      const back=controls.filter(n=>n.skin==='nav-back');
      if(name==='tools'||name==='brawlArt'){
        const dismiss=controls.find(n=>n.id===model.web!.backId);
        assert.ok(dismiss && /关闭|返回法坛/.test(dismiss.text),name);
        assert.equal(back.length,0,name);
      } else {
        assert.equal(back.length,1,name);
        assert.ok(back[0]!.x+back[0]!.width<=v.menuButton!.left-56,name);
      }
    }
  }
});

test('a changed capsule rectangle invalidates the cached geometry and keeps chapter tabs below it',()=>{
  const model=fixtures().brawl,v=viewport(393);let calls=0;
  const cache=createScrollLayoutCache((model,view)=>{calls++;return layoutWebScreen(model,view);});cache(model,v);
  const changed={...v,menuButton:{...v.menuButton!,top:96,bottom:120,height:24}},direct=layoutWebScreen({...model,scroll:105},changed);
  assert.deepEqual(rounded(cache({...model,scroll:105},changed,0,true)),rounded(direct));
  assert.equal(calls,2);
  const tabs=direct.nodes.filter(n=>n.fixed&&['guide:rules','guide:roles','guide:config'].includes(n.id));
  assert.ok(tabs.every(n=>n.y>=136),'tabs clear both the shorter capsule and the 32px navigation controls');
});

test('replay navigation, copy and favorite remain separate above results and sticky round tabs',()=>{
  const replay=parityPlayerData().replay;
  for(const [width,height] of [[320,568],[360,786],[390,844],[393,852],[412,915],[430,932],[1280,800]] as const){
    const v={...viewport(width),height};
    const model=replayScreen(replay,'page:history',true);
    for(const scroll of [0,10000]){
      const {nodes}=layoutWebScreen({...model,scroll},v);
      const bar=nodes.find(n=>n.id==='replay-toolbar')!;
      const controls=['page:history','replay-title','copyReplayId:'+replay.id,'favorite'].map(id=>nodes.find(n=>n.id===id)!);
      const back=controls[0]!;
      assert.ok(bar.y>=v.menuButton!.bottom+8);
      assert.ok(back.skin==='nav-back'&&back.width>=44&&back.height>=44);
      for(const [i,n] of controls.entries()){
        assert.ok(n.fixed&&n.y>=bar.y&&n.y+n.height<=bar.y+bar.height,n.id);
        assert.ok(n.x>=bar.x&&n.x+n.width<=bar.x+bar.width,n.id);
        if(i)assert.ok(controls[i-1]!.x+controls[i-1]!.width<=n.x,n.id);
      }
      const result=nodes.find(n=>n.id==='replay-result-panel')!;
      assert.ok((scroll?result.clipTop!:result.y)>=bar.y+bar.height);
      for(const tab of nodes.filter(n=>n.id==='round-navigation'||n.id.startsWith('round-jump:')))assert.ok(tab.y>=bar.y+bar.height);
    }
  }
});
