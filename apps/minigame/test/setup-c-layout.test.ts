import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultBrawlSettings,defaultSettings} from '@avalon/contracts';
import {settingsScreen} from '../src/screens/settings.js';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import type {ScreenModel} from '../src/ui/widgets.js';
const viewport={width:393,height:844,top:88,bottom:34};
function model(brawl=false,tab:'rules'|'roster'='rules'):ScreenModel {
  const m=settingsScreen({...brawl?defaultBrawlSettings:defaultSettings,playerCount:11});
  m.web!.document!.activeTab='setup';m.web!.document!.setupTab=tab;
  m.rows.push({id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'},{id:'chooseDedicated',text:'普通房 · 随机房号'},{id:'creationPassword',text:'入房密码：不设置'});return m;
}
test('C rule and roster tabs replace lower content while primary setup controls stay in place',()=>{
  for(const brawl of [false,true])for(const width of [320,393,1280]){
    const v={...viewport,width},rules=layoutWebScreen(model(brawl,'rules'),v),roster=layoutWebScreen(model(brawl,'roster'),v);
    for(const id of ['createRoom','startPractice','gameMode:classic','count:11']){
      const a=rules.nodes.find(n=>n.id===id)!,b=roster.nodes.find(n=>n.id===id)!;assert.ok(a,id);assert.deepEqual(a,b,id+' remains in place');
    }
    const create=rules.nodes.find(n=>n.id==='createRoom')!,practice=rules.nodes.find(n=>n.id==='startPractice')!;
    assert.equal(create.y,practice.y);assert.equal(create.height,48);assert.equal(practice.height,48);assert.ok(create.x+create.width+7<=practice.x);
    assert.equal(rules.nodes.find(n=>n.id==='setupTab:rules')!.selected,true);assert.equal(roster.nodes.find(n=>n.id==='setupTab:roster')!.selected,true);
    for(const id of ['captainMode','anonymousTeamVote','earlyAssassinationEnabled','autoRevealRoleEnabled',...(brawl?['rolePreferenceEnabled','brawlOrdealsEnabled','brawlPhantomVisionEnabled']:['rejectionScope','treasuresEnabled'])]){
      assert.ok(rules.nodes.find(n=>n.id===id),id+' visible on rules');assert.ok(!roster.nodes.find(n=>n.id===id),id+' not appended to roster');
    }
    assert.ok(!rules.nodes.some(n=>n.id.startsWith('setupRole:')));assert.ok(roster.nodes.some(n=>n.id.startsWith('setupRole:')));
    assert.ok(rules.nodes.find(n=>n.id==='setupAccessToggle'));assert.ok(!rules.nodes.find(n=>n.id==='chooseDedicated'));
    for(const n of [...rules.nodes,...roster.nodes])assert.ok(n.x>=0&&n.x+n.width<=width+.1,n.id+' inside viewport');
  }
});
test('C roster displays classic multiplicities and fixed brawl cores plus pending counts, never an invented draw',()=>{
  const classic=layoutWebScreen(model(),viewport);assert.ok(!classic.nodes.find(n=>n.id==='setupRole:loyal'));
  const roster=layoutWebScreen(model(false,'roster'),viewport);
  assert.equal(roster.nodes.find(n=>n.id==='setupRole:loyal')!.badge,'×3');
  const brawl=layoutWebScreen(model(true,'roster'),viewport),items=brawl.nodes.filter(n=>n.skin==='setup-c-role');
  assert.equal(items.filter(n=>n.image).length,6);assert.equal(items.filter(n=>!n.image).length,2);
  assert.equal(items.find(n=>n.id==='setupPending:blue')!.badge,'×3');assert.equal(items.find(n=>n.id==='setupPending:red')!.badge,'×2');
  assert.ok(!brawl.nodes.some(n=>n.id.includes('rulai_fozu')),'unassigned pool roles are not public lineup');
});
