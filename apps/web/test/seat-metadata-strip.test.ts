import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {defaultSettings,type RoomView} from '@avalon/contracts';
import {createGame,projectGame} from '@avalon/game-core';
import {GamePanel} from '../src/GamePanel.js';
import {SeatMetadataStrip} from '../src/SeatMetadataStrip.js';

const visibleLabels=(html:string)=>[...html.matchAll(/data-seat-status="([^"]+)"/g)].map(match=>match[1]);
function fixture(phase:'proposing'|'team_vote'|'mission'|'finished'='proposing',anonymous=false){
  const players=Array.from({length:10},(_,i)=>({id:`p${i+1}`,seat:i+1,nickname:`仙友${i+1}`}));
  const settings={...defaultSettings,playerCount:10,brawlModeEnabled:true,anonymousTeamVote:anonymous,captainMode:'seat_order' as const};
  const state=createGame('seat-status',players,settings,values=>values,{randomBelow:()=>0n});
  state.phase=phase;state.confirmed=players.map(p=>p.id);state.captainIndex=state.captainOrder.indexOf('p3');
  state.rounds=[{number:1,mission:1,captainId:'p3',team:['p1','p2','p3'],direction:'clockwise'}];
  if(phase==='team_vote')state.teamVotes={p3:true};
  if(phase==='finished')state.result={winner:'blue',reason:'merlin_survived'};
  const game=projectGame(state,'p1');
  const room:RoomView={id:'r',code:'123456',hostId:'p1',version:1,phase:phase==='finished'?'finished':'playing',settings,
    acceptingNewMembers:false,members:players.map(p=>({...p,ready:true,online:true})),game};
  return {state,room};
}
const render=(room:RoomView)=>renderToStaticMarkup(createElement(GamePanel,{room,userId:'p1',disabled:false,connected:true,send:()=>{}}));

test('different operation restrictions remain directly visible without horizontal paging or +N',()=>{
  const html=renderToStaticMarkup(createElement(SeatMetadataStrip,{label:'3号身份与状态',items:[
    {key:'captain',className:'seat-badge badge-captain',text:'👑 队长'},
    {key:'selected',className:'seat-badge badge-team',text:'已选'},
    {key:'selfless',className:'seat-badge badge-banned',text:'避嫌',critical:true},
    {key:'imprisoned',className:'seat-badge badge-banned',text:'镇压',critical:true},
    {key:'vote',className:'seat-badge chip-approve',text:'✓ 准行'},
  ],onDetails:()=>{}}));
  assert.deepEqual(visibleLabels(html),['避嫌','禁投']);
  assert.doesNotMatch(html,/左右滑动|data-status-page|arena-meta-pages|\+\d/);
  assert.match(html,/镇压/,'full public sources remain in the accessible description');
});

test('redundant captain, selection and vote words do not occupy the nickname footer',()=>{
  const html=renderToStaticMarkup(createElement(SeatMetadataStrip,{label:'3号身份与状态',items:[
    {key:'captain',className:'seat-badge badge-captain',text:'👑 队长'},
    {key:'selected',className:'seat-badge badge-team',text:'已选'},
    {key:'vote',className:'seat-badge chip-approve',text:'✓ 准行'},
  ],onDetails:()=>{}}));
  assert.deepEqual(visibleLabels(html),[]);
  assert.doesNotMatch(html,/>👑 队长<|>已选<|>✓ 准行<|左右滑动/);
});

test('a selfless captain keeps the crown at original B coordinates and its restriction below the name',()=>{
  const {state,room}=fixture();
  state.brawl!.ordeals={enabled:true,deck:['selfless_captain'],currentOrdealId:'selfless_captain'};
  room.game=projectGame(state,'p1');
  const html=render(room),captain=html.split('data-player-id="p3"')[1]!.split('data-player-id="')[0]!;
  assert.match(captain,/data-seat-corner="captain"[^>]*style="[^"]*left:0(?:px)?;top:-2px/);
  assert.deepEqual(visibleLabels(captain),['避嫌']);
  assert.doesNotMatch(captain,/左右滑动|data-status-page/);
});

test('public votes use symbols while anonymous submissions stay neutral',()=>{
  for(const anonymous of [false,true]){
    const {room}=fixture('team_vote',anonymous),html=render(room),captain=html.split('data-player-id="p3"')[1]!.split('data-player-id="')[0]!;
    assert.match(captain,/data-seat-corner="vote"/);
    if(anonymous){assert.match(captain,/seat-corner-neutral/);assert.doesNotMatch(captain,/seat-corner-approve/);}
    else assert.match(captain,/seat-corner-approve/);
    assert.doesNotMatch(captain,/>✓ 准行<|>× 封驳<|>已选<|>出征</);
  }
});

test('short screens render task choices and confirmation directly in the main mission dock',()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'window');
  Object.defineProperty(globalThis,'window',{configurable:true,value:{innerHeight:520,visualViewport:{height:520}}});
  try{
    const {room}=fixture('mission'),html=render(room);
    assert.match(html,/class="mission-vote-form"/);
    assert.match(html,/class="mission-cards-pair"/);
    assert.match(html,/>任务成功</);assert.match(html,/>任务失败</);assert.match(html,/>确认提交</);
    assert.doesNotMatch(html,/>选择任务牌<|class="mission-task-sheet"/);
  } finally {if(previous)Object.defineProperty(globalThis,'window',previous);else delete (globalThis as {window?:unknown}).window;}
});

test('finished seats reveal their role in the fixed footer without paging expired restrictions',()=>{
  const {room}=fixture('finished');
  room.game!.humanBagBannedPlayerId='p1';
  const html=render(room),seat=html.split('data-player-id="p1"')[1]!.split('data-player-id="')[0]!;
  assert.equal(visibleLabels(seat).length,1);
  assert.match(seat,/ended-seat-role-pill/);
  assert.doesNotMatch(seat,/左右滑动|data-status-page/);
});

for(const cannotVote of [false,true])test(`double vote effect is ${cannotVote?'inactive under a voting ban':'visible alongside a selection ban'}`,()=>{
 const html=renderToStaticMarkup(createElement(SeatMetadataStrip,{label:'5号身份与状态',items:[
  {key:'bag',className:'seat-badge badge-banned',text:'禁选',critical:true},
  ...(cannotVote?[{key:'suppressed',className:'seat-badge badge-banned',text:'禁投',critical:true}]:[]),
  {key:'double',className:'seat-badge badge-team',text:'双倍票',title:'本次组队表决中拥有两票'},
 ],onDetails:()=>{}}));
 assert.deepEqual(visibleLabels(html),cannotVote?['禁选','禁投']:['禁选','×2']);
 assert.match(html,/双倍票/,'the full source remains accessible');
});

for(const anonymous of [false,true])test(`own submitted mission uses a neutral corner with ${anonymous?'anonymous':'public'} team votes`,()=>{
 const {room}=fixture('mission',anonymous);
 room.game!.self!.missionVoted=true;
 room.game!.rounds[0]!.vote={approvals:1,rejections:1,passed:true,ballots:{p1:false}};
 const html=render(room),seat=html.split('data-player-id="p1"')[1]!.split('data-player-id="')[0]!;
 assert.match(seat,/data-seat-corner="vote"/);
 assert.match(seat,/seat-corner-neutral/);
 assert.match(seat,/任务牌已提交/);
 assert.doesNotMatch(seat,/seat-corner-reject|seat-corner-approve/);
});
