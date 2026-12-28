import assert from 'node:assert/strict';
import test from 'node:test';
import { parityFixture } from '../scripts/parity-fixture.js';
import { BRAWL_ROLE_REGISTRY, failuresRequiredFor } from '@avalon/game-core';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { guideScreen } from '../src/screens/guide.js';
import { lobbyScreen } from '../src/screens/lobby.js';
import { layoutDocument, measureWebText } from '../src/ui/web-document-layout.js';
import type { ScreenModel } from '../src/ui/widgets.js';

const viewport={width:393,height:844,top:88,bottom:34};
test('brawl shares classic navigation, chapter hierarchy and all 30 illustrated role cards',()=>{
  for(const width of [320,393,430,1280]){
    const page=(tab:'roles'|'rules',brawl:boolean)=>layoutDocument(guideScreen(undefined,tab,false,false,0,brawl),{...viewport,width}).nodes;
    const rules=page('rules',true),classic=page('rules',false);
    const typography=(n:typeof rules[number])=>[n.fontFace??'sans',n.fontSize,n.weight??'400',n.lineHeight];
    for(const prefix of ['guide-title:','guide-eyebrow:']){
      const reference=classic.find(n=>n.id===prefix+'0')!;
      const titles=rules.filter(n=>n.id.startsWith(prefix));
      assert.equal(titles.length,6);
      for(const n of titles)assert.deepEqual(typography(n),typography(reference),n.id);
    }
    for(const id of ['guide-toolbar','guide:rules','guide:roles','guide:chapters','guide:directory','guide-brand','guide-directory']){
      assert.deepEqual(rules.find(n=>n.id===id),classic.find(n=>n.id===id),id);
    }
    assert.deepEqual(typography(rules.find(n=>n.id==='guide:win')!),['sans',12.5,'400',18.125]);
    const list=page('roles',true),names=list.filter(n=>n.id.startsWith('guide-role:brawl:'));
    const first=page('roles',false).find(n=>n.skin==='guide-role-heading')!;
    assert.equal(names.length,30);
    for(const team of ['blue','red'])assert.equal(list.filter(n=>n.skin==='guide-role-'+team).length,15);
    for(const n of names){
      assert.equal(n.skin,first.skin);
      assert.deepEqual(typography(n),typography(first));
      assert.deepEqual(typography(n),['display',18,'600',20.6875]);
      const roleId=n.id.slice('guide-role:brawl:'.length),r=BRAWL_ROLE_REGISTRY[roleId]!;
      assert.equal(n.team,r.camp);
      assert.equal(n.image,'roles/'+r.artPrefix+'-160.webp');
      assert.equal(n.lines!.join(' · '),r.fullName);
      for(const line of n.lines!)assert.ok(measureWebText(line,18,'display','600')+line.length-1<=n.width-74+.1,n.text);
      for(const badge of n.guideHeading!.badges)assert.ok(badge.x+badge.width<=n.width-74+.1,r.fullName);
      assert.equal(n.guideHeading!.motto.join(''),r.motto);
      const frame=list.find(item=>item.id==='guide-anchor:brawl:'+roleId)!;
      let bottom=n.y+n.height;
      for(const kind of ['skill','timing','ability','tip']){
        const id='guide-role-'+kind+':'+roleId;
        const detail=list.find(item=>item.id===id)!;
        const panel=list.find(item=>item.id==='guide-frame:'+id)!;
        assert.deepEqual(typography(detail),['sans',12.5,'400',17.25]);
        assert.equal(panel.skin,'guide-role-detail');
        assert.ok(panel.y>=bottom&&detail.y+detail.height<=panel.y+panel.height);
        assert.ok(panel.y+panel.height<=frame.y+frame.height);
        if(kind==='ability')assert.equal(detail.text,r.skill.description);
        if(kind==='skill')assert.equal(detail.text,'【'+r.skill.skillName+'】');
        bottom=panel.y+panel.height;
      }
    }
    assert.ok(![...rules,...list].some(n=>n.fontFace==='calligraphy'));
  }
});

test('brawl chapter menu fits the safe area and every option targets an existing card',()=>{
  for(const width of [320,393,430,1280])for(const tab of ['rules','roles'] as const){
    const v={width,height:568,top:44,bottom:34,menuButton:{left:width-100,right:width-12,top:48,bottom:80,width:88,height:32}};
    const model=guideScreen(undefined,tab,false,true,0,true);
    const layout=layoutWebScreen(model,v);
    const options=layout.nodes.filter(n=>n.skin==='chapter-option');
    assert.equal(options.length,tab==='roles'?30:6);
    const targets=new Set<string>();
    for(const n of options){
      assert.ok(n.fixed&&n.y>=122&&n.y+n.height<=534);
      assert.ok(n.height>=30&&measureWebText(n.text,13)<=n.width-24);
      const key=n.id.slice('guide-jump:'.length);
      assert.ok(layout.nodes.some(item=>item.id===key));
      targets.add(key);
    }
    assert.equal(targets.size,options.length);
    const last=layoutWebScreen({...model,scroll:layout.maxScroll},v);
    const tail=last.nodes.filter(n=>!n.fixed).at(-1)!;
    assert.ok(tail.y+tail.height<=last.contentBottom+.1);
  }
});
const tools=()=>{
  const {room,user}=parityFixture('waiting',12),underlay=lobbyScreen(room,user);
  return {...underlay,title:'房间工具',web:{page:'sheet',backId:'auxiliaryClose',document:{kind:'tools',modal:true},underlay}} as ScreenModel;
};

test('brawl rule chapters preserve every explanation and show all eight mission grids',()=>{
  for(const width of [320,393,430,720]) for(const tab of ['rules','config'] as const){
    const model=guideScreen(undefined,tab,false,false,0,true),layout=layoutDocument(model,{...viewport,width});
    const {nodes}=layout;
    assert.equal(nodes.filter(n=>n.skin==='guide-section').length,tab==='rules'?6:1);
    assert.equal(nodes.filter(n=>n.skin==='guide-config').length,8);
    assert.equal(nodes.filter(n=>n.skin==='guide-mission').length,40);
    for(const row of model.rows){
      const count=Number(row.id.split(':')[2]);
      if(row.id.startsWith('guide:config:')&&Number.isInteger(count)){
        const [title,core,draws,numbers,threshold]=row.text.split('\n');
        const heading=nodes.find(n=>n.text===title)!;
        assert.ok(heading.emphasis?.every(part=>heading.text.includes(part.text)));
        const frame=nodes.find(n=>n.id===heading.id.replace(':title:',':'))!;
        const inside=nodes.filter(n=>n.y>=frame.y&&n.y+n.height<=frame.y+frame.height+.01);
        for(const line of [core,draws,threshold])assert.ok(inside.some(n=>n.text.includes(line)),line);
        const missions=inside.filter(n=>n.skin==='guide-mission');
        assert.equal(missions.map(n=>n.detail!.replace('人','')).join(' / '),numbers.split('：')[1]);
        missions.forEach((n,i)=>assert.equal(inside.some(item=>item.x===n.x&&item.text==='需2败'),failuresRequiredFor(count,i+1,true)===2));
      }else{
        const n=nodes.find(n=>n.text===row.text)!;
        assert.ok(n,row.id);
        assert.ok(n.width>200&&n.x>=0&&n.x+n.width<=width+.1);
        assert.ok(n.lines!.every(line=>measureWebText(line,n.fontSize!,'sans')<=n.width+.1));
      }
    }
    assert.ok(layout.maxScroll>0);
    const end=layoutDocument({...model,scroll:layout.maxScroll},{...viewport,width});
    assert.ok(end.nodes.every(n=>n.fixed||n.y+n.height<=end.contentBottom+.5));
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
