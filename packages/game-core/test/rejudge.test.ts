import assert from 'node:assert/strict';
import test from 'node:test';
import { startDrill, chooseDrill, drillView, drillSeatPosition } from '../src/rejudge.js';

test('three offline decisions only reveal the original after a complete, explicit submission',()=>{
  let state=startDrill();
  for(const [i,topic] of ['矛盾','禁上车','救回'].entries()){
    const before=drillView(state);
    assert.equal(before.reveal,undefined);
    assert.doesNotMatch(JSON.stringify(before),/原局队伍|出失败牌，任务失败/);
    assert.equal(chooseDrill(state,'drill:next'),state);
    assert.equal(chooseDrill(state,'drill:submit'),state);
    assert.equal(chooseDrill(state,'drill:seat:22'),state);
    if(i===1)assert.equal(chooseDrill(state,'drill:seat:2'),state);
    for(const n of [1,2,4])state=chooseDrill(state,'drill:seat:'+n);
    assert.equal(chooseDrill(state,'drill:seat:3'),state);
    assert.equal(drillView(state).ready,false);
    state=chooseDrill(state,'drill:vote:false');
    assert.ok(drillView(state).ready);
    assert.equal(drillView(state).reveal,undefined);
    state=chooseDrill(state,'drill:submit');
    assert.match(drillView(state).reveal!.join(''),new RegExp(topic));
    assert.equal(drillView(state).reveal!.join('').includes('无法判定'),i!==1);
    assert.equal(chooseDrill(state,'drill:seat:4'),state);
    assert.equal(drillView(chooseDrill(state,'drill:retry')).reveal,undefined);
    state=chooseDrill(state,'drill:next');
  }
  assert.deepEqual(state,startDrill());
});
test('decision targets do not intersect on small boards',()=>{
  for(const n of [5,6]){
    const p=Array.from({length:n},(_,i)=>drillSeatPosition(i,n));
    for(const a of p)for(const b of p)if(a!==b)assert.ok(Math.abs(a.x-b.x)*2.4>=58 || Math.abs(a.y-b.y)*1.8>=44);
  }
});
