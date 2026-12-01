import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultBrawlSettings,defaultSettings} from '@avalon/contracts';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import type {ScreenModel} from '../src/ui/widgets.js';
import {MINI_GAME_VOICE_ENABLED} from '../src/features.js';
import {roomVoiceGuidance} from '../src/screens/web-handoff.js';

const v={width:393,height:844,top:47,bottom:34,menuButton:{left:293,right:381,top:44,bottom:76,width:88,height:32}};
const model=(expanded=false,brawl=true,count=12):ScreenModel=>({title:'开房',rows:[{id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'},{id:'chooseDedicated',text:'普通房 · 随机房号'},{id:'creationPassword',text:'无密码'}],web:{page:'setup',...{setupDetailsExpanded:expanded},document:{kind:'settings',activeTab:'setup',settings:{...(brawl?defaultBrawlSettings:defaultSettings),playerCount:count}}}});

test('initial setup shows choices and primary actions without a wall of reference text',()=>{
  for(const brawl of [false,true])for(const width of [320,393,430,1280]){
    const l=layoutWebScreen(model(false,brawl),{...v,width,menuButton:{...v.menuButton,left:width-100,right:width-12}});
    for(const id of ['gameMode:classic','gameMode:brawl','setup:offline','setup:web']){
      const n=l.nodes.find(n=>n.id===id)!;
      assert.ok(n);assert.equal(n.height,40);assert.equal(n.badge,undefined);assert.equal(n.detail,undefined);
    }
    assert.equal(l.nodes.filter(n=>n.id.startsWith('count:')).length,8);
    assert.ok(l.nodes.find(n=>n.id==='createRoom'));assert.ok(l.nodes.find(n=>n.id==='startPractice'));
    assert.ok(l.nodes.find(n=>n.id==='setupAccessToggle'));assert.ok(l.nodes.find(n=>n.id==='setupDetailsToggle'));
    for(const id of ['setup-voice-guide','setup-role-preview','brawlOrdealsEnabled','brawlPhantomVisionEnabled'])assert.ok(!l.nodes.find(n=>n.id===id),id+' is available on demand rather than repeated by default');
    const constraint=l.nodes.find(n=>n.id==='setup-voice-constraint');
    if(MINI_GAME_VOICE_ENABLED){assert.ok(constraint!.text.includes('10人'));assert.ok(constraint!.text.length<45);}else assert.equal(constraint,undefined);
  }
});

test('expanding setup preserves complete guidance, rule switches and mode-specific role information',()=>{
  for(const brawl of [false,true]){
    const l=layoutWebScreen(model(true,brawl),v);
    assert.equal(l.nodes.find(n=>n.id==='setup-voice-guide')!.text,roomVoiceGuidance({settings:model(true,brawl).web!.document!.settings!}));
    assert.ok(l.nodes.find(n=>n.id==='setup-role-preview'));
    for(const id of ['captainMode','anonymousTeamVote','earlyAssassinationEnabled'])assert.ok(l.nodes.find(n=>n.id===id),id+' stays editable before creation');
    for(const id of brawl?['brawlOrdealsEnabled','brawlPhantomVisionEnabled']:['setup-faction:blue','setup-faction:red'])assert.ok(l.nodes.find(n=>n.id===id),id+' must remain accessible');
    assert.ok(l.maxScroll>0,'expanded details stay scrollable');
  }
});
