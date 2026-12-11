import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {defaultSettings,type RoomView} from '@avalon/contracts';
import {createGame,projectGame} from '@avalon/game-core';
import {GamePanel} from '../src/GamePanel.js';

test('a captain with a ban exposes two complete status pages instead of one clipped badge row',()=>{
  const players=Array.from({length:8},(_,i)=>({id:`p${i+1}`,seat:i+1,nickname:`仙友${i+1}`}));
  const settings={...defaultSettings,playerCount:8,captainMode:'seat_order' as const};
  const state=createGame('status-pages',players,settings,values=>values,{randomBelow:()=>0n});
  state.phase='proposing';state.captainIndex=state.captainOrder.indexOf('p1');
  const game=projectGame(state,'p1');
  game.humanBagBannedPlayerId='p1';
  const room:RoomView={id:'r',code:'123456',hostId:'p1',version:1,phase:'playing',settings,
    acceptingNewMembers:false,members:players.map(p=>({...p,ready:true,online:true})),game};
  const html=renderToStaticMarkup(createElement(GamePanel,{room,userId:'p1',disabled:false,connected:true,send:()=>{}}));
  assert.equal((html.match(/data-status-page="/g)??[]).length,2);
  assert.match(html,/第1\/2项/);
  assert.match(html,/左右滑动/);
  assert.match(html,/data-status-page="1"[^>]*>.*?👑 队长/s);
  assert.match(html,/data-status-page="2"[^>]*>.*?禁选/s);
});
