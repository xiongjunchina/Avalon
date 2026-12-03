import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createGame, projectGame } from '@avalon/game-core';
import { defaultSettings } from '@avalon/contracts';
import { TreasureModal } from '../src/TreasureModal.js';
import { GamePanel } from '../src/GamePanel.js';

test('unused fan is disabled after a game has ended, even if an old team remains', () => {
  const players=Array.from({length:12},(_,i)=>({id:'p'+(i+1),seat:i+1,nickname:'仙友'+(i+1)}));
  const settings={...defaultSettings,playerCount:12,treasuresEnabled:true};
  const game=createGame('finished-fan',players,settings,a=>a,{randomBelow:()=>0n});
  const user=players.find(p=>game.roles[p.id]==='oberon')!;
  game.phase='finished';game.result={winner:'red',reason:'three_failures'};
  game.rounds=[{number:1,mission:3,captainId:'p1',direction:'clockwise',team:['p1','p2','p3','p4','p5']}];
  const view=projectGame(game,user.id);
  assert.equal(view.self!.treasures!.bananaFan!.available,false);
  const html=renderToStaticMarkup(createElement(TreasureModal,{open:true,onClose:()=>{},self:view.self!,players,game:view,
    userId:user.id,treasuresEnabled:true,send:()=>{}}));
  const button=html.match(/<button[^>]*arm-fan-btn[^>]*>/)?.[0];assert.ok(button);
  assert.match(button,/disabled=""/,'ended projections must not offer a cast that the core will reject');
});

test('web double-vote badges preserve both concurrent actors from new and legacy projections',()=>{
  const players=Array.from({length:8},(_,i)=>({id:'p'+(i+1),seat:i+1,nickname:'仙友'+(i+1)}));
  const settings={...defaultSettings,playerCount:8,brawlModeEnabled:true};
  const state=createGame('double-vote-ui',players,settings,a=>a,{randomBelow:()=>0n});state.phase='proposing';
  const game=projectGame(state,'p1');game.brawl!.doubleVoteUserIds=['p1','p2'];game.brawl!.doubleVoteUserId='p2';
  const room={id:'room',code:'123456',hostId:'p1',version:1,phase:'playing' as const,settings,acceptingNewMembers:false,
    members:players.map(p=>({...p,ready:true,online:true})),game};
  const html=renderToStaticMarkup(createElement(GamePanel,{room,userId:'p1',disabled:false,connected:true,send:()=>{}}));
  for(const id of ['p1','p2']){
    const token=html.slice(html.indexOf('data-player-id="'+id+'"'));
    assert.match(token.slice(0,token.indexOf('seat-nameplate')),/双倍票/);
  }
});

test('web fan uses only the current draft when the last recorded team belongs to an earlier mission',()=>{
  const players=Array.from({length:12},(_,i)=>({id:'p'+(i+1),seat:i+1,nickname:'仙友'+(i+1)}));
  const settings={...defaultSettings,playerCount:12,treasuresEnabled:true};
  const state=createGame('fan-new-mission',players,settings,a=>a,{randomBelow:()=>0n});
  const user=players.find(p=>state.roles[p.id]==='oberon')!;state.phase='proposing';state.mission=3;
  state.rounds=[{number:1,mission:2,captainId:'p1',direction:'clockwise',team:['p1','p2','p3','p4']}];
  state.draftTeam={playerIds:['p6','p7','p8','p9','p10'],direction:'clockwise'};
  const view=projectGame(state,user.id),html=renderToStaticMarkup(createElement(TreasureModal,{open:true,onClose:()=>{},self:view.self!,players,game:view,userId:user.id,treasuresEnabled:true,send:()=>{}}));
  const options=html.match(/<select[^>]*id="banana-fan-target"[\s\S]*?<\/select>/)?.[0];assert.ok(options);
  assert.match(options,/value="p10"/);assert.doesNotMatch(options,/value="p1"/);
});

test('web public ban snapshots remove stale selected seats while retaining the valid draft',()=>{
  const players=Array.from({length:8},(_,i)=>({id:'p'+(i+1),seat:i+1,nickname:'仙友'+(i+1)}));
  const settings={...defaultSettings,playerCount:8,brawlModeEnabled:true,brawlOrdealsEnabled:false};
  for(const field of ['imprisonedTargetId','zhizhuBannedTargetId','qingshiTuntianTargetId'] as const){
    const state=createGame('brawl-stale-draft',players,settings,a=>a,{randomBelow:()=>0n});
    state.phase='proposing';state.mission=3;state.captainOrder=players.map(p=>p.id);state.captainIndex=0;
    state.draftTeam={playerIds:['p2','p3'],direction:'clockwise'};
    const game=projectGame(state,'p1');game.brawl![field]='p2';
    const room={id:'room',code:'123456',hostId:'p1',version:1,phase:'playing' as const,settings,acceptingNewMembers:false,
      members:players.map(p=>({...p,ready:true,online:true})),game};
    const html=renderToStaticMarkup(createElement(GamePanel,{room,userId:'p1',disabled:false,connected:true,send:()=>{}}));
    const token=(id:string)=>html.match(new RegExp('<div[^>]*data-player-id="'+id+'"[^>]*>'))?.[0];
    assert.ok(token('p2'));assert.ok(token('p3'));
    assert.doesNotMatch(token('p2')!,/is-on-team|aria-pressed="true"/,field);
    assert.match(token('p3')!,/is-on-team/,field);
  }
});
