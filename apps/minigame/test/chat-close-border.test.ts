import {test} from 'node:test';import assert from 'node:assert/strict';
import {PlayerPanel} from '../src/screens/player-panel.js';import {layoutWebScreen} from '../src/ui/web-layout.js';import {strokeFrame} from '../src/ui/web-render.js';
test('room chat close dispatches the panel back action',async()=>{
 const p=new PlayerPanel({} as any,{id:'u',nickname:'玩家'});await p.open('roomchat',{roomId:'r'});
 const model=p.model(),layout=layoutWebScreen(model,{width:390,height:844,top:88,bottom:34});
 const close=layout.nodes.find(n=>n.skin==='chat-close')!;assert.equal(close.id,'back');assert.equal(await p.handle(close.id,async()=>undefined),'back');
});
test('paper theme preserves its gold frames and distinct faction outlines',()=>{
 for(const color of ['#d4af37','#ffd875','rgba(212,175,55,0.5)','#075985','#991b1b','#0e7490']){let calls=0;strokeFrame({strokeStyle:color,stroke:()=>calls++} as any);assert.equal(calls,1,color);}
});
