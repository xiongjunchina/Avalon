import {test} from 'node:test';
import assert from 'node:assert/strict';
import {entryScreen} from '../src/screens/entry';
import {layoutWebScreen} from '../src/ui/web-layout';

for(const [width,height] of [[320,568],[393,650]])test(`account phrase is masked and the complete form remains reachable at ${width}x${height}`,()=>{
  const model=entryScreen(undefined,undefined,true),viewport={width,height,top:88,bottom:34};
  Object.assign(model.web!,{authMode:'switch',switchCode:'999999',recoveryCode:'Chosen987'});
  const initial=layoutWebScreen(model,viewport),layout=layoutWebScreen({...model,scroll:initial.maxScroll},viewport);
  assert.ok(!JSON.stringify(layout.nodes).includes('Chosen987'));
  const submit=layout.nodes.find(n=>n.id==='login')!;
  assert.equal(submit.disabled,false);assert.ok(submit.y+submit.height<=layout.contentBottom+.5);
  for(const node of layout.nodes)assert.ok(node.x>=-.5&&node.x+node.width<=width+.5,node.id);
  model.web!.recoveryCode='';
  assert.equal(layoutWebScreen(model,viewport).nodes.find(n=>n.id==='login')!.disabled,true);
});

for (const [width,height] of [[320,568],[393,650],[393,844],[430,932]]) {
  test('first visit, consent and recovery controls fit the safe area at '+width+'x'+height,()=>{
    for(const capsule of [true,false]){
      const viewport={width,height,top:capsule?44:88,bottom:34,
        ...(capsule?{menuButton:{top:48,bottom:80,left:width-100,right:width-12,width:88,height:32}}:{})};
      for(const mode of ['create','switch']){
        const model=entryScreen(undefined,undefined,true);
        Object.assign(model.web!,{authMode:mode});
        const layout=layoutWebScreen(model,viewport);
        const ids=mode==='create'?['registration:wechat','registration:custom','registration:skip','consent:toggle','consent:terms','consent:privacy','login']:['input:switch','input:recovery','login'];
        const controls=ids.map(id=>layout.nodes.find(n=>n.id===id)!);
        for(const n of controls){
          assert.ok(n.y>=layout.contentTop-.5&&n.y+n.height<=layout.contentBottom+.5,n.id+' must be visible on first paint');
          assert.ok(n.x>=0&&n.x+n.width<=width+.5,n.id);
          for(const b of controls)if(b!==n)assert.ok(n.x+n.width<=b.x+.5||b.x+b.width<=n.x+.5||n.y+n.height<=b.y+.5||b.y+b.height<=n.y+.5,n.id+' overlaps '+b.id);
        }
        if(mode==='create'){
          assert.ok(controls.at(-1)!.disabled);
          model.web!.loginAccepted=true;
          assert.equal(layoutWebScreen(model,viewport).nodes.find(n=>n.id==='login')!.disabled,false);
        }
      }
      const home=entryScreen();
      home.rows.unshift({id:'error',text:'已取消微信身份验证，可重新登录或体验单人演练。'});
      const initial=layoutWebScreen(home,viewport);
      const modes=initial.nodes.find(n=>n.id==='gameMode:brawl')!;
      const error=initial.nodes.find(n=>n.id==='error')!;
      assert.ok(error.y>=modes.y+modes.height&&error.y+error.height<=initial.contentBottom);
      const end=layoutWebScreen({...home,scroll:initial.maxScroll},viewport);
      const footer=end.nodes.find(n=>n.id==='home-promotion')!;
      assert.ok(footer.y+footer.height<=footer.clipBottom!+.5);
      assert.ok(end.nodes.find(n=>n.id==='error')!.clipTop!>=modes.y+modes.height);
    }
  });
}
