import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WechatPlatform } from '../src/platform/wechat.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { entryScreen } from '../src/screens/entry.js';

test('top controls share the capsule row without wasting a second navigation row', () => {
  const runtime = { getSystemInfoSync: () => ({ screenWidth: 390, screenHeight: 844, pixelRatio: 3, safeArea: { top: 47, bottom: 810 } }), getMenuButtonBoundingClientRect: () => ({ left:294,right:382,top:51,bottom:83,width:88,height:32 }) };
  const viewport = new WechatPlatform(runtime as any).viewport();
  const model = entryScreen({ id: 'self', nickname: '行者' } as any);
  const layout = layoutWebScreen(model, viewport);
  assert.equal(viewport.top,47);
  const account=layout.nodes.find(n=>n.badge==='home-avatar')!;
  assert.ok(account.y>=47&&account.y<=55,'place the account beside the native capsule');
  for(const node of layout.nodes.filter(n=>['button','tab'].includes(n.kind))) {
    const overlap=node.x<382&&node.x+node.width>294&&node.y<83&&node.y+node.height>51;
    assert.ok(!overlap,node.id+' collides with the native capsule');
  }
  assert.equal(viewport.bottom, 34);
});

test('missing or unusable capsule geometry retains a conservative top reserve', () => {
  for (const capsule of [undefined, () => ({bottom: 0}), () => { throw new Error('unavailable'); }]) {
    const runtime = { getSystemInfoSync: () => ({screenWidth:390,screenHeight:844,pixelRatio:3,safeArea:{top:47,bottom:810}}), getMenuButtonBoundingClientRect:capsule };
    assert.equal(new WechatPlatform(runtime as any).viewport().top, 91);
  }
});

test('native capsule can start above safeArea.top without invalidating its rectangle',()=>{
  // Observed in DevTools 3.18.2 on iPhone 12/13: safe top47, menu top44.
  const runtime={getSystemInfoSync:()=>({screenWidth:390,screenHeight:844,pixelRatio:3,safeArea:{top:47,bottom:810}}),getMenuButtonBoundingClientRect:()=>({width:88,height:32,left:292,top:44,right:380,bottom:76})};
  const v=new WechatPlatform(runtime as any).viewport();
  assert.equal(v.top,47);assert.equal(v.menuButton?.top,44);
  const account=layoutWebScreen(entryScreen({id:'self',nickname:'行者'} as any),v).nodes.find(n=>n.badge==='home-avatar')!;
  assert.equal(account.y,47);assert.ok(account.x+account.width<292);
});

test('round-corner guard applies even with zero reported inset, retaining larger system margins',()=>{
  for(const inset of [0,12,34,48]){
    const screen={screenWidth:393,screenHeight:844,pixelRatio:3,safeArea:{top:44,left:6,right:383,bottom:844-inset}};
    const v=new WechatPlatform({getSystemInfoSync:()=>screen} as any).viewport();
    assert.equal(v.bottom,Math.max(24,inset));
    const model=entryScreen({id:'self',nickname:'仙友'} as any);
    for(const node of layoutWebScreen(model,v).nodes.filter(n=>n.kind==='button')){
      assert.ok(node.x>=6&&node.x+node.width<=383,node.id);
      assert.ok(node.y+node.height<=844-v.bottom,node.id);
    }
  }
});
