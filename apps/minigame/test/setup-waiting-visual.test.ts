import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultBrawlSettings,defaultSettings} from '@avalon/contracts';
import {parityFixture} from '../scripts/parity-fixture.js';
import {lobbyScreen} from '../src/screens/lobby.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import type {ScreenModel} from '../src/ui/widgets.js';

const viewport={width:393,height:844,top:88,bottom:34};
const setup=(brawl:boolean):ScreenModel=>({title:'开房',rows:[{id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'},{id:'chooseDedicated',text:'普通房 · 随机房号'},{id:'creationPassword',text:'无密码'}],web:{page:'setup',document:{kind:'settings',activeTab:'setup',settings:{...(brawl?defaultBrawlSettings:defaultSettings),playerCount:12}}}});

test('setup separates gameplay and room choices as clear single-line selectors',()=>{
  for(const brawl of [false,true]){
    const nodes=layoutWebScreen(setup(brawl),viewport).nodes;
    for(const id of ['gameMode:classic','gameMode:brawl','setup:offline','setup:web']){
      const n=nodes.find(n=>n.id===id)!;assert.equal(n.skin,'setup-c-select');assert.equal(n.badge,undefined);
      assert.equal(n.detail,undefined);assert.equal(n.height,38);assert.equal(n.fontFace,'sans');
    }
    assert.equal(nodes.find(n=>n.id==='gameMode:brawl')!.selected,brawl);
    const create=nodes.find(n=>n.id==='createRoom')!,practice=nodes.find(n=>n.id==='startPractice')!;
    assert.equal(create.skin,'setup-c-submit');assert.equal(practice.skin,'setup-c-practice');assert.equal(create.y,practice.y);assert.equal(create.height,48);assert.equal(practice.height,48);
    assert.ok(practice.y+practice.height<=viewport.height-viewport.bottom);
    assert.ok(nodes.find(n=>n.id==='setupAccessToggle')!.y>practice.y+practice.height);
  }
});

test('brawl switches reserve distinct title and explanation without oversized text',()=>{
  const model=setup(true);
  const nodes=layoutWebScreen(model,viewport).nodes;
  assert.ok(!nodes.some(n=>n.id==='rolePreferenceEnabled'||n.id==='brawlPhantomVisionEnabled'));
  for(const id of ['brawlOrdealsEnabled']){
    const n=nodes.find(n=>n.id===id)!;assert.equal(n.skin,'setup-c-toggle');
    assert.equal(n.fontSize,13);assert.equal(n.height,46);assert.ok(n.width>=120);assert.ok(n.width<200);
  }
});

test('waiting roster stays compact with horizontal names and separate primary action',()=>{
  for(const width of [320,393,430]){
    const {room,user}=parityFixture('lobby',12),model=lobbyScreen({...room,members:room.members.slice(0,1),game:undefined},user);
    const v={...viewport,width,height:width===320?568:844},nodes=layoutWebScreen(model,v).nodes;
    const seats=nodes.filter(n=>n.kind==='seat');assert.equal(seats.length,12);
    assert.equal(new Set(seats.map(n=>n.y)).size,3);
    assert.ok(seats.every(n=>n.height>=84&&n.height<=96&&n.fontFace==='system'&&n.weight==='400'&&n.fontSize===12));
    const ready=nodes.find(n=>n.id==='ready')!,practice=nodes.find(n=>n.id==='practice')!;
    assert.equal(ready.skin,'setup-submit');assert.equal(practice.skin,'waiting-secondary');
    assert.ok(ready.y>=Math.max(...seats.map(n=>n.y+n.height)));
    assert.ok(ready.y+ready.height<=v.height-v.bottom);
    assert.ok(nodes.find(n=>n.id==='waiting-missions-heading')!.y>ready.y+ready.height);
  }
});
