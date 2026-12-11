import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {defaultSettings,type RoomView} from '@avalon/contracts';
import {createGame,projectGame} from '@avalon/game-core';
import {GamePanel} from '../src/GamePanel.js';
import {SeatMetadataStrip} from '../src/SeatMetadataStrip.js';

const pages=(html:string)=>[...html.matchAll(/data-status-page="\d+"[^>]*><span[^>]*>([^<]*)<\/span>/g)].map(match=>match[1]);

test('a selfless captain keeps the no-self-selection restriction visible without scrolling',()=>{
  const players=Array.from({length:10},(_,i)=>({id:`p${i+1}`,seat:i+1,nickname:`仙友${i+1}`}));
  const settings={...defaultSettings,playerCount:10,brawlModeEnabled:true,captainMode:'seat_order' as const};
  const state=createGame('selfless-status',players,settings,values=>values,{randomBelow:()=>0n});
  state.phase='proposing';state.captainIndex=state.captainOrder.indexOf('p3');
  state.brawl!.ordeals={enabled:true,deck:['selfless_captain'],currentOrdealId:'selfless_captain'};
  const game=projectGame(state,'p1');
  const room:RoomView={id:'r',code:'123456',hostId:'p1',version:1,phase:'playing',settings,
    acceptingNewMembers:false,members:players.map(p=>({...p,ready:true,online:true})),game};
  const html=renderToStaticMarkup(createElement(GamePanel,{room,userId:'p1',disabled:false,connected:true,send:()=>{}}));
  const captain=html.split('data-player-id="p3"')[1]!.split('data-player-id="')[0]!;
  assert.deepEqual(pages(captain),['避嫌'],'the fixed-width restriction label must not include a captain prefix');
  assert.doesNotMatch(captain,/左右滑动/,'restriction stays visible instead of paging away');
});

test('a selection restriction stays visible ahead of ordinary captain, selection and vote information',()=>{
  for(const restriction of ['避嫌','禁选','结茧','吞天','镇压','流沙','罚禁','排除']){
    const html=renderToStaticMarkup(createElement(SeatMetadataStrip,{label:'3号身份与状态',items:[
      {key:'captain',className:'seat-badge badge-captain',text:'👑 队长'},
      {key:'selected',className:'seat-badge badge-team',text:'已选'},
      {key:'restriction',className:'seat-badge badge-banned',text:restriction,critical:true},
      {key:'vote',className:'seat-badge chip-pending',text:'待投'},
    ],onDetails:()=>{}}));
    assert.deepEqual(pages(html),[restriction]);
    assert.doesNotMatch(html,/左右滑动/,'ordinary state cannot replace the persistent restriction');
    assert.match(html,/点击查看完整身份与状态/,'all original public information remains accessible in details');
  }
});

test('multiple restrictions keep selfless visible and disclose the remaining restriction count',()=>{
  for(const selfless of [false,true]){
    const html=renderToStaticMarkup(createElement(SeatMetadataStrip,{label:'3号身份与状态',items:[
      {key:'captain',className:'seat-badge badge-captain',text:'👑 队长'},
      {key:'ban',className:'seat-badge badge-banned',text:'禁选',critical:true},
      {key:'imprisoned',className:'seat-badge badge-banned',text:'镇压',critical:true},
      ...(selfless?[{key:'selfless',className:'seat-badge badge-banned',text:'避嫌',critical:true}]:[]),
    ],onDetails:()=>{}}));
    assert.deepEqual(pages(html),[selfless?'避嫌 +2':'镇压 +1']);
    assert.match(html,selfless?/共3项限制/:/共2项限制/);
    assert.match(html,/限制：禁选、镇压/,'the accessible description retains every restriction');
  }
});

test('ordinary role, selection and vote labels keep their complete paged presentation',()=>{
  const html=renderToStaticMarkup(createElement(SeatMetadataStrip,{label:'3号身份与状态',items:[
    {key:'captain',className:'seat-badge badge-captain',text:'👑 队长'},
    {key:'selected',className:'seat-badge badge-team',text:'已选'},
    {key:'vote',className:'seat-badge chip-approve',text:'✓ 准行'},
  ],onDetails:()=>{}}));
  assert.deepEqual(pages(html),['👑 队长','已选','✓ 准行']);
  assert.match(html,/第1\/3项/);
  assert.match(html,/左右滑动/);
});

for(const brawl of [false,true])test(`finished ${brawl?'brawl':'classic'} seats reveal identity before a retained restriction`,()=>{
  const players=Array.from({length:10},(_,i)=>({id:`end${i+1}`,seat:i+1,nickname:`仙友${i+1}`}));
  const settings={...defaultSettings,playerCount:10,brawlModeEnabled:brawl};
  const state=createGame('finished-restriction',players,settings,values=>values,{randomBelow:()=>0n});
  const merlin=players.find(player=>state.roles[player.id]==='merlin')!;
  state.phase='finished';state.result={winner:'red',reason:'merlin_found',targetId:merlin.id};
  const game=projectGame(state,merlin.id);
  if(brawl)game.brawl!.imprisonedTargetId=merlin.id;
  else game.humanBagBannedPlayerId=merlin.id;
  const room:RoomView={id:'finished-room',code:'654321',hostId:merlin.id,version:1,phase:'finished',settings,
    acceptingNewMembers:false,members:players.map(player=>({...player,ready:true,online:true})),game};
  const html=renderToStaticMarkup(createElement(GamePanel,{room,userId:merlin.id,disabled:false,connected:true,send:()=>{}}));
  const seat=html.split(`data-player-id="${merlin.id}"`)[1]!.split('data-player-id="')[0]!;
  assert.equal(pages(seat)[0],'孙悟空','an expired selection restriction must not replace the revealed identity');
  assert.ok(pages(seat).includes(brawl?'镇压':'禁选'),'retained public state remains available on later pages');
  assert.match(seat,/左右滑动/);
});
