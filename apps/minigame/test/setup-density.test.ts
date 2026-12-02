import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultBrawlSettings,defaultSettings} from '@avalon/contracts';
import {layoutWebScreen} from '../src/ui/web-layout.js';
import {measureWebText} from '../src/ui/web-document-layout.js';
import type {ScreenModel} from '../src/ui/widgets.js';
import {MINI_GAME_VOICE_ENABLED} from '../src/features.js';

const v={width:393,height:844,top:47,bottom:34,menuButton:{left:293,right:381,top:44,bottom:76,width:88,height:32}};
const model=(expanded=false,brawl=true,count=12):ScreenModel=>({title:'开房',rows:[{id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'},{id:'chooseDedicated',text:'普通房 · 随机房号'},{id:'creationPassword',text:'无密码'}],web:{page:'setup',...{setupDetailsExpanded:expanded},document:{kind:'settings',activeTab:'setup',settings:{...(brawl?defaultBrawlSettings:defaultSettings),playerCount:count}}}});

test('initial setup presents frequent settings directly after the primary actions without a details disclosure',()=>{
  for(const brawl of [false,true])for(const width of [320,393]){
    const l=layoutWebScreen(model(false,brawl),{...v,width,menuButton:{...v.menuButton,left:width-100,right:width-12}});
    for(const id of ['gameMode:classic','gameMode:brawl','setup:offline','setup:web']){
      const n=l.nodes.find(n=>n.id===id)!;
      assert.ok(n);assert.equal(n.height,40);assert.equal(n.badge,undefined);assert.equal(n.detail,undefined);
    }
    assert.equal(l.nodes.filter(n=>n.id.startsWith('count:')).length,8);
    const create=l.nodes.find(n=>n.id==='createRoom')!,practice=l.nodes.find(n=>n.id==='startPractice')!,captain=l.nodes.find(n=>n.id==='captainMode')!;
    assert.ok(create);assert.ok(practice);assert.ok(practice.y+practice.height<=v.height-v.bottom);
    assert.ok(captain);assert.ok(captain.y>=practice.y+practice.height&&captain.y-practice.y-practice.height<=12,'frequent settings fill the space immediately below practice');
    assert.ok(l.nodes.find(n=>n.id==='setupAccessToggle'));assert.ok(!l.nodes.find(n=>n.id==='setupDetailsToggle'));
    assert.ok(!l.nodes.some(n=>n.text.includes('更多设置与角色配置')));
    for(const id of ['anonymousTeamVote','earlyAssassinationEnabled',...(brawl?['brawlOrdealsEnabled','brawlPhantomVisionEnabled']:['rejectionScope','autoRevealRoleEnabled','treasuresEnabled'])]){
      const n=l.nodes.find(n=>n.id===id)!;assert.ok(n,id+' is directly editable without expanding a section');
      assert.ok(n.y>practice.y+practice.height);
      if(n.skin==='setup-setting'){
        assert.equal(n.lines!.length,1,id+' keeps its brief description on one horizontal line');
        assert.ok(measureWebText(n.text,13,'sans','600')<=n.width-78,id+' title leaves room for its switch');
        assert.ok(measureWebText(n.detail!,11,'sans')<=n.width-84,id+' description leaves room for its switch');
      }
    }
    assert.ok(l.nodes.find(n=>n.id==='setup-role-preview')!.y>l.nodes.find(n=>n.id==='setupAccessToggle')!.y,'reference role details follow the frequent choices');
    assert.ok(!l.nodes.find(n=>n.id==='setup-voice-guide'),'do not repeat the full voice handoff explanation');
    const constraint=l.nodes.find(n=>n.id==='setup-voice-constraint');
    if(MINI_GAME_VOICE_ENABLED){assert.ok(constraint!.text.includes('10人'));assert.ok(constraint!.text.length<45);}else assert.equal(constraint,undefined);
  }
});

test('the former disclosure flag cannot hide settings or mode-specific role information',()=>{
  for(const brawl of [false,true]){
    const l=layoutWebScreen(model(false,brawl),v);
    assert.deepEqual(l,layoutWebScreen(model(true,brawl),v),'all settings remain available regardless of the obsolete expanded flag');
    assert.ok(l.nodes.find(n=>n.id==='setup-role-preview'));
    for(const id of ['captainMode','anonymousTeamVote','earlyAssassinationEnabled'])assert.ok(l.nodes.find(n=>n.id===id),id+' stays editable before creation');
    for(const id of brawl?['brawlOrdealsEnabled','brawlPhantomVisionEnabled']:['setup-faction:blue','setup-faction:red'])assert.ok(l.nodes.find(n=>n.id===id),id+' must remain accessible');
    assert.ok(l.maxScroll>0,'complete role details stay scrollable');
  }
});

test('setup preserves configured values, advanced access and conditional voice and treasure guidance',()=>{
  for(const count of [5,10,12])for(const voiceChatEnabled of [false,true])for(const brawl of [false,true]){
    const m=model(false,brawl,count),settings=m.web!.document!.settings!;
    Object.assign(settings,{voiceChatEnabled,captainMode:'random_order',rejectionScope:'mission',anonymousTeamVote:false,earlyAssassinationEnabled:true,autoRevealRoleEnabled:false,treasuresEnabled:true});
    const before=structuredClone(settings);m.web!.setupAccessExpanded=true;
    const {nodes}=layoutWebScreen(m,{...v,width:320,menuButton:{...v.menuButton,left:220,right:308}});
    assert.deepEqual(settings,before,'rendering must not alter gameplay defaults or selected settings');
    assert.match(nodes.find(n=>n.id==='captainMode')!.text,/开局打乱一次，整局循环/);
    for(const id of ['chooseDedicated','creationPassword'])assert.ok(nodes.find(n=>n.id===id),id+' remains available');
    for(const id of ['anonymousTeamVote','earlyAssassinationEnabled'])assert.equal(nodes.find(n=>n.id===id)!.selected,settings[id as keyof typeof settings]);
    if(brawl){assert.ok(!nodes.find(n=>n.id==='rejectionScope'));assert.match(nodes.find(n=>n.id==='brawl-rejections')!.text,/两次流局后强制出征/);}
    else assert.match(nodes.find(n=>n.id==='treasuresEnabled')!.detail!,count>=8?/双方按角色/:/不足8人/);
    const notes=nodes.filter(n=>n.id==='setup-voice-constraint');
    assert.equal(notes.length,voiceChatEnabled||MINI_GAME_VOICE_ENABLED&&count>10?1:0);
    if(voiceChatEnabled)assert.match(notes[0]!.text,/全员使用网页版.*不互通/);
    assert.equal(nodes.filter(n=>n.id==='createRoom').length,1);
    assert.equal(nodes.filter(n=>n.id==='startPractice').length,1);
  }
});
