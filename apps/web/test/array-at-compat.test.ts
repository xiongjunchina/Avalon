import test from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {defaultSettings,type RoomView} from '@avalon/contracts';
import {createGame,projectGame} from '@avalon/game-core';
import {GamePanel} from '../src/GamePanel.js';

const eightPlayerRoom=():RoomView=>{
  const players=Array.from({length:8},(_,i)=>({id:'compat-p'+i,seat:i+1,nickname:'兼容仙友'+(i+1)}));
  const state=createGame('compat-eight',players,{...defaultSettings,playerCount:8},a=>a,{randomBelow:()=>0n});
  state.phase='proposing';
  return {id:'compat-room',viewerId:players[0]!.id,code:'123456',hostId:players[0]!.id,version:1,phase:'playing',settings:state.settings,acceptingNewMembers:false,members:players.map(p=>({...p,online:true,ready:true})),game:projectGame(state,players[0]!.id)};
};

test('an embedded browser without Array.at can render the eight-player game after compatibility initialization',async()=>{
  const support=await import('../src/array-at-compat.js').catch(()=>({})) as {installArrayAtFallback?:()=>void};
  assert.equal(typeof support.installArrayAtFallback,'function','entry compatibility initializer must exist');
  const room=eightPlayerRoom(),original=Object.getOwnPropertyDescriptor(Array.prototype,'at')!;
  try{
    delete (Array.prototype as any).at;
    support.installArrayAtFallback!();
    const html=renderToStaticMarkup(createElement(GamePanel,{room,userId:room.hostId,disabled:false,connected:true,send:()=>{},onOpenGuide:()=>{}}));
    assert.match(html,/兼容仙友8/);
    assert.match(html,/取经录/);
    assert.match(html,/对局座位表/);
    assert.equal([1,2,3].at(-1),3);
    assert.equal([1,2,3].at(-2.8),2);
    assert.equal([1,2,3].at(1),2);
    assert.equal([1,2,3].at(3),undefined);
    assert.equal([1,2,3].at(-4),undefined);
    assert.equal([1,2,3].at(NaN),1);
    assert.equal([1,2,3].at(Infinity),undefined);
    assert.equal([1,2,3].at(-Infinity),undefined);
    const keys=[];for(const key in [1,2])keys.push(key);
    assert.deepEqual(keys,['0','1'],'fallback must not leak an enumerable prototype key into game data');
  }finally{Object.defineProperty(Array.prototype,'at',original);}
});

test('compatibility initialization retains a browser native implementation',async()=>{
  const support=await import('../src/array-at-compat.js').catch(()=>({})) as {installArrayAtFallback?:()=>void};
  assert.equal(typeof support.installArrayAtFallback,'function');
  const native=Array.prototype.at;support.installArrayAtFallback!();assert.equal(Array.prototype.at,native);
});
