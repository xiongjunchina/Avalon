import assert from 'node:assert/strict';
import test from 'node:test';
import { parityFixture } from '../scripts/parity-fixture.js';
import { guideScreen } from '../src/screens/guide.js';
import { lobbyScreen } from '../src/screens/lobby.js';
import { layoutDocument, measureWebText } from '../src/ui/web-document-layout.js';
import type { ScreenModel } from '../src/ui/widgets.js';

const viewport={width:393,height:844,top:88,bottom:34};
test('brawl chapters and all 30 role cards use classic guide typography at phone and desktop widths',()=>{
  for(const width of [320,393,430,1280]){
    const page=(tab:'roles'|'rules',brawl:boolean)=>layoutDocument(guideScreen(undefined,tab,false,false,0,brawl),{...viewport,width}).nodes;
    const rules=page('rules',true),classic=page('rules',false);
    const typography=(n:typeof rules[number])=>[n.fontFace??'sans',n.fontSize,n.weight??'400',n.lineHeight];
    for(const [prefix,id] of [['brawl-section-title:','guide-title:0'],['brawl-section-eyebrow:','guide-eyebrow:0']]){
      const reference=classic.find(n=>n.id===id)!;
      for(const n of rules.filter(n=>n.id.startsWith(prefix)))assert.deepEqual(typography(n),typography(reference),n.id);
    }
    assert.deepEqual(typography(rules.find(n=>n.id==='guide:win')!),['sans',12.5,'400',18.125]);
    const list=page('roles',true),names=list.filter(n=>n.id.startsWith('guide-role:brawl:'));
    assert.equal(names.length,30);
    for(const n of names){
      assert.deepEqual(typography(n),['display',18,'600',20.6875]);
      const roleId=n.id.slice('guide-role:brawl:'.length);
      const detail=list.find(item=>item.id==='guide-role-ability:'+roleId)!;
      assert.deepEqual(typography(detail),['sans',12.5,'400',17.25]);
      assert.equal(n.lines!.join(' · '),n.text);
      for(const line of n.lines!)assert.ok(measureWebText(line,18,'display','600')+line.length-1<=n.width-20+.1,n.text);
      assert.ok(n.y+n.height<=list.find(item=>item.id==='guide-role-title:'+roleId)!.y);
    }
    assert.ok(![...rules,...list].some(n=>n.fontFace==='calligraphy'));
  }
});
const tools=()=>{
  const {room,user}=parityFixture('waiting',12),underlay=lobbyScreen(room,user);
  return {...underlay,title:'房间工具',web:{page:'sheet',backId:'auxiliaryClose',document:{kind:'tools',modal:true},underlay}} as ScreenModel;
};

test('brawl reading pages use a shared paper and chapter hierarchy rather than a card for every paragraph',()=>{
  for(const width of [320,393,430,720]) for(const tab of ['rules','config'] as const){
    const model=guideScreen(undefined,tab,false,false,0,true),layout=layoutDocument(model,{...viewport,width});
    assert.equal(layout.nodes.filter(n=>n.skin==='reading-sheet'&&n.id==='brawl-reading-paper').length,1);
    assert.ok(layout.nodes.some(n=>n.id==='brawl-guide-eyebrow'));
    assert.ok(layout.nodes.some(n=>n.id.startsWith('brawl-section-title:')));
    for(const row of model.rows){
      const text=layout.nodes.find(n=>n.id===row.id);
      assert.equal(text?.text,row.text,'keep every existing rule and config explanation');
      assert.equal(text?.fontFace,'sans');
      assert.ok(!layout.nodes.some(n=>n.id===row.id+':frame'),'plain paragraphs share the reading surface');
      assert.ok((text?.width??0)>200);
      assert.ok(text!.x>=0&&text!.x+text!.width<=width+.1);
      assert.ok(text!.lines!.every(line=>measureWebText(line,text!.fontSize!,'sans')<=text!.width+.1));
    }
    assert.ok(layout.maxScroll>0);
    const scrolled=layoutDocument({...model,scroll:layout.maxScroll},{...viewport,width});
    const last=scrolled.nodes.find(n=>n.id===model.rows.at(-1)!.id)!;
    assert.ok(last.y+last.height<=scrolled.contentBottom+.5,'the final paragraph is reachable');
  }
});

test('room tools separate status, main actions, room management and invitations without deleting controls',()=>{
  const model=tools();
  for(const width of [320,393,430,720]){
    const layout=layoutDocument(model,{...viewport,width}),nodes=layout.nodes;
    for(const group of ['play','settings','social','leave'])assert.ok(nodes.some(n=>n.id==='tools-group:'+group));
    for(const row of model.rows)assert.ok(nodes.some(n=>n.id===row.id),'preserve '+row.id);
    const ready=nodes.find(n=>n.id==='ready')!,start=nodes.find(n=>n.id==='start')!,settings=nodes.find(n=>n.id==='settings')!,leave=nodes.find(n=>n.id==='leave')!;
    assert.equal(ready.primary,true);assert.equal(start.primary,true);
    assert.equal(ready.y,start.y,'paired main actions');
    assert.equal(settings.primary,false,'settings must not look like another submit');
    assert.equal(leave.tone,'red');
    assert.equal(leave.primary,false);
    assert.ok(leave.y>nodes.find(n=>n.id==='chat')!.y);
    for(const node of nodes.filter(n=>n.skin==='tool-action')){
      assert.ok(node.height>=40);
      assert.ok(node.x>=0&&node.x+node.width<=width+.1);
      assert.ok(node.lines!.every(line=>measureWebText(line,node.fontSize!,'sans','600')<=node.width-20+.1));
    }
    assert.equal(nodes.filter(n=>n.kind==='button'&&n.primary).length,2);
  }
});

test('generic tool sheets retain long practice perspective actions without turning each one gold',()=>{
  const model:ScreenModel={title:'选择演练视角',rows:[{id:'guide:tip',text:'选择视角后仅改变本机演练身份。'},{id:'practiceSeat:1',text:'1号 · 一个非常长的测试昵称 · 孙悟空 · 附带法宝：火眼金睛'},{id:'practiceSeat:2',text:'2号 · 仙友2号 · 六耳猕猴'}],web:{page:'sheet',backId:'auxiliaryClose',document:{kind:'tools',modal:true}}};
  const nodes=layoutDocument(model,{...viewport,width:320}).nodes;
  for(const row of model.rows.filter(row=>row.id.startsWith('practiceSeat:'))){const n=nodes.find(n=>n.id===row.id)!;assert.equal(n.kind,'button');assert.equal(n.primary,false);assert.ok(n.height>=n.lines!.length*20+16);}
  assert.equal(nodes.find(n=>n.id==='guide:tip')!.kind,'label','non-action help remains reading text');
  assert.ok(nodes.find(n=>n.id==='practiceSeat:1')!.lines!.length>1,'the long perspective label keeps its full text in a readable row');
});
