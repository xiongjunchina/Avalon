import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings, defaultSettings } from '@avalon/contracts';
import { parityFixture, parityPlayerData } from '../scripts/parity-fixture.js';
import { gameScreen, type GameUiState } from '../src/screens/game.js';
import { guideScreen } from '../src/screens/guide.js';
import { PlayerPanel } from '../src/screens/player-panel.js';
import { layoutDocument, measureWebText } from '../src/ui/web-document-layout.js';
import { wrapText } from '../src/ui/layout.js';
import type { ScreenModel } from '../src/ui/widgets.js';

const viewport={width:320,height:568,top:88,bottom:34};
const direct:ScreenModel={title:'仙友密札',rows:[],web:{page:'sheet',document:{kind:'chat',modal:true,activeTab:'direct',chatFriend:{id:'f',nickname:'测试长昵称',avatar:'leaf'} as any,messages:[]}}};

test('private chat keeps the friend name on a horizontal line beside independent controls',()=>{
  for(const width of [320,393,430,1280])for(const nickname of ['测试长昵称','这是一个达到上限的非常长的仙友昵称']){
    const model={...direct,web:{...direct.web!,document:{...direct.web!.document!,chatFriend:{...direct.web!.document!.chatFriend!,nickname}}}};
    const nodes=layoutDocument(model,{...viewport,width}).nodes,name=nodes.find(n=>n.id==='direct-name')!;
    assert.equal(name.lines?.length??1,1);
    assert.equal(name.height,20);
    assert.ok(name.width>=70,'name needs a readable horizontal region');
    const refresh=nodes.find(n=>n.id==='refresh:direct')!;
    assert.ok(name.x+name.width<=refresh.x);
    assert.equal(wrapText(refresh.text,refresh.width-22,t=>measureWebText(t,12,'sans','700')).length,1,'refresh control must paint on one line');
  }
});

test('online friend row reserves readable text before placing chat join and remove actions below',()=>{
  const model:ScreenModel={title:'仙友',rows:[],web:{page:'sheet',document:{kind:'friends',modal:true,friendTab:'friends',friends:[{id:'f',nickname:'测试长昵称',playerCode:'123456',status:'accepted',online:true,roomCode:'999999',roomId:'session-1'} as any]}}};
  const nodes=layoutDocument(model,viewport).nodes,card=nodes.find(n=>n.id==='friend-card:f')!;
  assert.ok(card.width-67-(card.textRightInset??0)>=120);
  const actions=nodes.filter(n=>['friend:f','joinFriend:f','removeFriend:f'].includes(n.id));
  assert.equal(actions.length,3);
  assert.ok(actions.every(n=>n.y>=card.y+70&&n.x>=card.x&&n.x+n.width<=card.x+card.width));
});

test('twelve player voting fits the full team including an extra seat before secondary history on the shortest phone',()=>{
 for(const teamSize of [3,6,7]){
  const {room,user}=parityFixture('vote',12);room.game!.rounds[0]!.team=room.members.slice(0,teamSize).map(p=>p.id);
  const ui:GameUiState={privateRoleVisible:false,ballotVisible:false,overlay:'vote',voteChoice:true};
  const layout=layoutDocument(gameScreen(room,user,ui),viewport),submit=layout.nodes.find(n=>n.id==='submitVote')!;
  const choices=layout.nodes.filter(n=>n.id.startsWith('vote-choice:'));
  assert.equal(choices.length,3);
  for(const action of [...choices,submit]){
    assert.equal(action.height,48);assert.equal(action.fontSize,16);assert.equal(action.weight,'700');assert.equal(action.fontFace,'sans');
  }
  assert.ok(choices.every(n=>n.y===choices[0]!.y));
  assert.equal(choices[1]!.x-choices[0]!.x-choices[0]!.width,8);
  assert.equal(submit.y-choices[0]!.y-choices[0]!.height,8);
  assert.ok(submit.y+submit.height<=layout.contentBottom,'submit must be on the first screen');
  assert.ok(layout.nodes.filter(n=>n.id.startsWith('party:')).every(n=>n.y>=layout.contentTop&&n.y+n.height<=submit.y));
  assert.ok(layout.nodes.find(n=>n.id==='vote-progress')!.y>submit.y+submit.height);
 }
});

test('create and practice actions immediately follow player count for both modes',()=>{
  for(const settings of [defaultSettings,defaultBrawlSettings]){
    const model:ScreenModel={title:'开房',rows:[{id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'},{id:'chooseDedicated',text:'普通房 · 随机房号'},{id:'creationPassword',text:'无密码'}],web:{page:'setup',document:{kind:'settings',activeTab:'setup',settings}}};
    const nodes=layoutDocument(model,viewport).nodes,countBottom=Math.max(...nodes.filter(n=>n.id.startsWith('count:')).map(n=>n.y+n.height)),create=nodes.find(n=>n.id==='createRoom')!,practice=nodes.find(n=>n.id==='startPractice')!;
    assert.ok(create.y>=countBottom&&create.y-countBottom<=28);
    assert.ok(practice.y+practice.height<=viewport.height-viewport.bottom);
    assert.ok(nodes.find(n=>n.id==='setupAccessToggle')!.y>practice.y+practice.height);
  }
});

test('avatar editor defaults to the ten chibi avatars and can switch all three groups',async()=>{
  const panel=new PlayerPanel({statistics:async()=>parityPlayerData().stats} as any,parityFixture().user);
  await panel.open('account');await panel.handle('profileToggle',async()=>undefined);
  for(const [category,start] of [['chibi',20],['treasures',0],['beasts',10]] as const){
    if(category!=='chibi')await panel.handle('profile:category:'+category,async()=>undefined);
    const nodes=layoutDocument(panel.model(),viewport).nodes;
    assert.equal(nodes.filter(n=>n.id.startsWith('profile:builtin:')).length,10);
    assert.ok(nodes.find(n=>n.id==='profile:category:'+category)?.selected);
    assert.ok(nodes.some(n=>n.id==='profile:builtin:'+start));
    assert.ok(!nodes.some(n=>n.text.includes('十二件法宝')));
  }
});

test('brawl guide retains explicit limits and camp totals for every supported player count',()=>{
  const active=guideScreen('brawl:rulai_fozu','roles',false,false,0,true),passive=guideScreen('brawl:sun_wukong','roles',false,false,0,true);
  assert.match(active.rows.map(r=>r.text).join('|'),/整局限用 1 次/);
  assert.match(passive.rows.map(r=>r.text).join('|'),/常驻被动/);
  const config=guideScreen(undefined,'config',false,false,0,true);
  for(let count=5;count<=12;count++)assert.match(config.rows.find(r=>r.id==='guide:config:'+count)!.text,/仙佛.*妖魔/);
  const cards=layoutDocument(guideScreen(undefined,'roles',false,false,0,true),{...viewport,height:844}).nodes;
  assert.equal(cards.filter(n=>n.id.startsWith('guide-role-ability:')).length,30);
  assert.equal(cards.filter(n=>n.id.startsWith('guide-role-timing:')).length,30);
  assert.equal(cards.filter(n=>n.id.startsWith('guide-role-tip:')).length,30);
});

test('replay identities are directly visible with an authenticated user',()=>{
  const data=parityPlayerData();
  const model:ScreenModel={title:'复盘',rows:[],web:{page:'sheet',document:{kind:'replay',replay:data.replay as any,user:parityFixture().user}}};
  const nodes=layoutDocument(model,{...viewport,height:844}).nodes;
  assert.equal(nodes.filter(n=>n.id.startsWith('replay-player:')).length,data.replay.players.length);
  const identities=nodes.find(n=>n.id==='replay-identities')!,metadata=nodes.find(n=>n.id==='replay-metadata')!,round=nodes.find(n=>n.id==='round:1')!;
  assert.ok(identities.y<round.y&&round.y<metadata.y,'R33 places full identities and real rounds before identifiers');
  assert.ok(!nodes.some(n=>n.id==='replay-uid'),'identifiers remain optional rather than default content');
});

test('replay lifecycle and matching-round skill records appear exactly once',()=>{
  const data=parityPlayerData(),base={actorId:'p',actorSeat:1,actorNickname:'甲',roleName:'二郎神',skillName:'天眼',detail:'真实记录',outcome:'info'};
  const replay={...data.replay,brawlReplayTimeline:[
    {...base,id:'opening',roundNumber:0,mission:0,phase:'game_start'},
    {...base,id:'round',roundNumber:1,mission:1,phase:'team_voting'},
    {...base,id:'ending',roundNumber:1,mission:1,phase:'assassination'},
  ]} as any;
  const model:ScreenModel={title:'复盘',rows:[],web:{page:'sheet',document:{kind:'replay',replay}}};
  const nodes=layoutDocument(model,{...viewport,height:844}).nodes;
  for(const id of ['opening','round','ending'])assert.equal(nodes.filter(n=>n.kind==='label'&&['brawl-timeline:'+id,'round-brawl:'+id].includes(n.id)).length,1);
  assert.ok(nodes.some(n=>n.id==='round-brawl:round'));
  assert.ok(!nodes.some(n=>n.id==='brawl-timeline:round'));
});

test('partial historical task cards show unknown members neutrally rather than inventing a failure',()=>{
  const data=parityPlayerData(),round=data.replay.rounds[0]!,known=round.team[0]!,unknown=round.team[1]!;
  const replay={...data.replay,rounds:[{...round,result:{...round.result!,cards:{[known]:true}}}]} as any;
  const model:ScreenModel={title:'复盘',rows:[],web:{page:'sheet',document:{kind:'replay',replay}}};
  const nodes=layoutDocument(model,{...viewport,height:844}).nodes;
  const knownCard=nodes.find(n=>n.id==='task-card:1:'+known)!,unknownCard=nodes.find(n=>n.id==='task-card:1:'+unknown)!;
  assert.equal(knownCard.badge,'✓');assert.equal(knownCard.detail,'护经');
  assert.equal(unknownCard.badge,undefined);assert.equal(unknownCard.detail,'无记录');assert.equal(unknownCard.tone,'muted');
});

test('narrow replay ballots and seven-member task cards keep horizontal labels within their rows',()=>{
  const data=parityPlayerData(),room=parityFixture('mission',12).room;
  const team=room.members.slice(0,7).map(p=>p.id),unknown=team[0]!;
  const round={...data.replay.rounds[0]!,number:1,team,
    vote:{approvals:10,rejections:1,abstentions:1,passed:true,ballots:Object.fromEntries(room.members.map((p,i)=>[p.id,i<10?true:i===10?false:'abstain']))},
    result:{passed:true,successes:6,failures:0,cards:Object.fromEntries(team.slice(1).map(id=>[id,true]))}};
  const replay={...data.replay,players:room.members,rounds:[round]} as any;
  const model:ScreenModel={title:'复盘',rows:[],web:{page:'sheet',document:{kind:'replay',replay}}};
  for(const width of [320,393]){
    const nodes=layoutDocument(model,{...viewport,width,height:844}).nodes;
    const frame=nodes.find(n=>n.id==='round-vote-frame:1')!;
    for(const [prefix,count,skin] of [['public-ballot:1:',12,'compact-ballot-chip'],['task-card:1:',7,'compact-task-chip']] as const){
      const cards=nodes.filter(n=>n.id.startsWith(prefix));
      assert.equal(cards.length,count);
      assert.ok(cards.every(n=>n.skin===skin&&n.height===22),`${width}px ${prefix} uses compact chips`);
      for(const card of cards){
        assert.ok(card.x>=frame.x&&card.x+card.width<=frame.x+frame.width+.1,`${card.id} must remain inside frame`);
        assert.ok(card.y+card.height<=frame.y+frame.height+.1,`${card.id} must not overflow frame`);
      }
    }
    const unknownCard=nodes.find(n=>n.id==='task-card:1:'+unknown)!;
    assert.equal(unknownCard.detail,'无记录');assert.equal(unknownCard.badge,undefined);
  }
});

test('invite roster keeps separate icon targets, full room code and in-room status on narrow and wide screens',()=>{
  const friends=['off','on','here','sent'].map(id=>({id,nickname:'昵称很长的仙友',status:'accepted',online:id!=='off',playerCode:'123456'}));
  const model:ScreenModel={title:'仙友录',rows:[],web:{page:'sheet',document:{kind:'friends',modal:true,friendTab:'invite',roomCode:'641057',friends:friends as any,roomMemberIds:['here'],invitedUserIds:['sent']}}};
  for(const width of [320,393,430,1280]){
    const nodes=layoutDocument(model,{...viewport,width}).nodes;
    const node=(id:string)=>nodes.find(n=>n.id===id)!;
    assert.equal(node('invite-room').text,'641057');
    assert.ok(node('invite-room').width>=120);
    const chat=node('friend:on'),invite=node('inviteFriend:on');
    assert.equal(chat.skin,'friend-message-icon');
    assert.equal(invite.skin,'friend-invite-icon');
    for(const icon of [chat,invite])assert.deepEqual([icon.width,icon.height],[44,44]);
    assert.ok(chat.x+chat.width<invite.x && invite.x+invite.width<width);
    assert.ok(node('invite-friend:on').y<node('invite-friend:off').y);
    assert.equal(node('inviteFriend:sent').disabled,true);
    assert.ok(!node('inviteFriend:here') && node('invite-in-room:here').disabled);
  }
});
