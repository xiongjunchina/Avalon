import {test} from 'node:test';
import assert from 'node:assert/strict';
import {entryScreen} from '../src/screens/entry';
import {layoutWebScreen} from '../src/ui/web-layout';

for(const [width,height] of [[320,568],[393,650]])test(`recovery key is masked and the complete form remains reachable at ${width}x${height}`,()=>{
  const model=entryScreen(undefined,undefined,true),viewport={width,height,top:88,bottom:34};
  Object.assign(model.web!,{authMode:'switch',switchCode:'999999',recoveryCode:'secret-not-for-display-or-public-invites'});
  const initial=layoutWebScreen(model,viewport),layout=layoutWebScreen({...model,scroll:initial.maxScroll},viewport);
  assert.ok(!JSON.stringify(layout.nodes).includes('secret-not-for-display'));
  const submit=layout.nodes.find(n=>n.id==='login')!;
  assert.equal(submit.disabled,false);assert.ok(submit.y+submit.height<=layout.contentBottom+.5);
  for(const node of layout.nodes)assert.ok(node.x>=-.5&&node.x+node.width<=width+.5,node.id);
  model.web!.recoveryCode='';
  assert.equal(layoutWebScreen(model,viewport).nodes.find(n=>n.id==='login')!.disabled,true);
});
