import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultBrawlSettings,defaultSettings} from '@avalon/contracts';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import {measureWebText} from '../src/ui/web-document-layout.js';
import type {ScreenModel} from '../src/ui/widgets.js';
import {MINI_GAME_VOICE_ENABLED} from '../src/features.js';
const v={width:393,height:844,top:47,bottom:34,menuButton:{left:293,right:381,top:44,bottom:76,width:88,height:32}};
const model=(expanded=false,brawl=true,count=12):ScreenModel=>({title:'开房',rows:[{id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'},{id:'chooseDedicated',text:'普通房 · 随机房号'},{id:'creationPassword',text:'无密码'}],web:{page:'setup',setupDetailsExpanded:expanded,document:{kind:'settings',activeTab:'setup',settings:{...(brawl?defaultBrawlSettings:defaultSettings),playerCount:count}}}});

test('C setup keeps frequent rules directly visible below compact primary actions and tabs',()=>{
  for(const brawl of [false,true])for(const width of [320,393]){
    const l=layoutWebScreen(model(false,brawl),{...v,width,menuButton:{...v.menuButton,left:width-100,right:width-12}});
    for(const id of ['gameMode:classic','gameMode:brawl','setup:offline','setup:web']){const n=l.nodes.find(n=>n.id===id)!;assert.ok(n);assert.equal(n.height,38);assert.equal(n.badge,undefined);assert.equal(n.detail,undefined);}
    assert.equal(l.nodes.filter(n=>n.id.startsWith('count:')).length,8);
    const create=l.nodes.find(n=>n.id==='createRoom')!,practice=l.nodes.find(n=>n.id==='startPractice')!,captain=l.nodes.find(n=>n.id==='captainMode')!,tab=l.nodes.find(n=>n.id==='setupTab:rules')!;
    assert.equal(create.y,practice.y);assert.equal(create.height,48);assert.equal(practice.height,48);assert.ok(practice.y+practice.height<=v.height-v.bottom);
    assert.ok(captain.y>=tab.y+tab.height);assert.ok(captain.y-tab.y-tab.height<=60);
    assert.ok(l.nodes.find(n=>n.id==='setupAccessToggle'));assert.ok(!l.nodes.find(n=>n.id==='setupDetailsToggle'));
    assert.ok(!l.nodes.some(n=>n.text.includes('更多设置与角色配置')));
    for(const id of ['anonymousTeamVote','earlyAssassinationEnabled','autoRevealRoleEnabled',...(brawl?['rolePreferenceEnabled','brawlOrdealsEnabled','brawlPhantomVisionEnabled']:['rejectionScope','treasuresEnabled'])]){
      const n=l.nodes.find(n=>n.id===id)!;assert.ok(n,id+' directly editable');assert.ok(n.y>practice.y+practice.height);
      if(n.skin==='setup-c-toggle')assert.ok(measureWebText(n.text,13,'sans','500')<=n.width-42,id+' label reserves switch space');
    }
    assert.ok(!l.nodes.find(n=>n.id==='setup-role-preview'),'roles are on their own tab');
    assert.ok(!l.nodes.find(n=>n.id==='setup-voice-guide'));
    const constraint=l.nodes.find(n=>n.id==='setup-voice-constraint');if(MINI_GAME_VOICE_ENABLED)assert.ok(constraint!.text.includes('10人'));else assert.equal(constraint,undefined);
  }
});

test('obsolete disclosure flags cannot hide high-frequency settings; the explicit roster tab owns role details',()=>{
  for(const brawl of [false,true]){
    const m=model(false,brawl),l=layoutWebScreen(m,v);assert.deepEqual(l,layoutWebScreen(model(true,brawl),v));
    for(const id of ['captainMode','anonymousTeamVote','earlyAssassinationEnabled'])assert.ok(l.nodes.find(n=>n.id===id));
    m.web!.document!.setupTab='roster';const roster=layoutWebScreen(m,v);
    for(const id of ['setup-faction:blue','setup-faction:red'])assert.ok(roster.nodes.find(n=>n.id===id));
    assert.ok(!roster.nodes.find(n=>n.id==='captainMode'));assert.ok(!l.nodes.find(n=>n.id==='setup-faction:blue'));
  }
});

test('C setup preserves selected values, access modal entry and conditional voice and treasure guidance',()=>{
  for(const count of [5,10,12])for(const voiceChatEnabled of [false,true])for(const brawl of [false,true]){
    const m=model(false,brawl,count),settings=m.web!.document!.settings!;Object.assign(settings,{voiceChatEnabled,captainMode:'random_order',rejectionScope:'mission',anonymousTeamVote:false,earlyAssassinationEnabled:true,autoRevealRoleEnabled:false,treasuresEnabled:true});
    const before=structuredClone(settings),viewport={...v,width:320,menuButton:{...v.menuButton,left:220,right:308}},nodes=layoutWebScreen(m,viewport).nodes;
    assert.deepEqual(settings,before);assert.match(nodes.find(n=>n.id==='captainMode')!.detail!,/开局打乱一次，整局循环/);
    assert.ok(nodes.find(n=>n.id==='setupAccessToggle'));assert.ok(!nodes.find(n=>n.id==='chooseDedicated'));
    for(const id of ['anonymousTeamVote','earlyAssassinationEnabled'])assert.equal(nodes.find(n=>n.id===id)!.selected,settings[id as keyof typeof settings]);
    if(brawl){assert.ok(!nodes.find(n=>n.id==='rejectionScope'));assert.match(nodes.find(n=>n.id==='brawl-rejections')!.text,/两次流局后.*第三轮强制出征/);}
    else {const treasure=nodes.find(n=>n.id==='treasuresEnabled')!;assert.equal(treasure.disabled,count<8);assert.equal(treasure.selected,count>=8);assert.match(treasure.detail!,count>=8?/8–12人可用/:/8人起可用/);}
    const notes=nodes.filter(n=>n.id==='setup-voice-constraint');assert.equal(notes.length,voiceChatEnabled||MINI_GAME_VOICE_ENABLED&&count>10?1:0);if(voiceChatEnabled)assert.match(notes[0]!.text,/全员使用网页版.*不互通/);
    assert.equal(nodes.filter(n=>n.id==='createRoom').length,1);assert.equal(nodes.filter(n=>n.id==='startPractice').length,1);
  }
});
