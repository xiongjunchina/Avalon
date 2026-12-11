import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import type {ScreenModel} from '../src/ui/widgets.js';

function model(long=false):ScreenModel{
 return {title:'选择演练视角',rows:[],web:{page:'sheet',backId:'auxiliaryClose',document:{kind:'practice-seats',modal:true,practiceSeats:Array.from({length:12},(_,i)=>({id:'p'+i,seat:i+1,nickname:long&&i===0?'完整超长昵称AlphaBeta'.repeat(6):'仙友'+(i+1)+'号',roleName:i===1?'观音菩萨':'孙悟空',current:i===1,bonusRoleName:i===1?'太上老君':undefined})),practiceSeatOffsets:{}} as any}};
}
for(const [width,height] of [[320,568],[393,650],[1280,800]])test(`practice picker ${width} uses aligned one-person rows and a fixed header while scrolling`,()=>{
 const m=model(),v={width,height,top:44,bottom:34},first=layoutWebScreen(m,v),rows=first.nodes.filter(n=>n.skin==='practice-seat-row');
 assert.equal(rows.length,12);assert.equal(new Set(rows.map(n=>n.y)).size,12);assert.ok(rows.every(n=>n.height===44));
 assert.equal(rows.filter(n=>n.selected).length,1);assert.equal(rows[1]!.practiceSeat?.roleName,'观音菩萨');
 assert.ok(first.nodes.some(n=>n.id==='practiceSeatInfo:p1'),'bonus ability keeps its own information entry');
 assert.ok(first.maxScroll>0);
 const last=layoutWebScreen({...m,scroll:first.maxScroll},v),header=(layout:typeof first)=>layout.nodes.filter(n=>n.fixed&&n.kind!=='hitbox').map(n=>[n.id,n.x,n.y,n.width,n.height]);
 assert.deepEqual(header(last),header(first));const final=last.nodes.find(n=>n.id==='practiceSeat:p11')!;
 assert.ok(final.y>=last.contentTop&&final.y+final.height<=last.contentBottom+.1);
});
test('a long nickname remains a single complete string and scrolls only its own row',()=>{
 const m=model(true),v={width:320,height:568,top:44,bottom:34},first=layoutWebScreen(m,v),long=first.nodes.find(n=>n.id==='practiceSeat:p0')!,other=first.nodes.find(n=>n.id==='practiceSeat:p1')!;
 assert.ok(long.scrollMaxX!>0);assert.equal(other.scrollMaxX,undefined);assert.ok(!long.practiceSeat!.nickname.includes('…'));
 m.web!.document!.practiceSeatOffsets={p0:long.scrollMaxX!};const shifted=layoutWebScreen(m,v),moved=shifted.nodes.find(n=>n.id===long.id)!;
 assert.equal(moved.x,long.x-long.scrollMaxX!);assert.equal(moved.y,long.y);assert.equal(shifted.nodes.find(n=>n.id===other.id)!.x,other.x);
});
