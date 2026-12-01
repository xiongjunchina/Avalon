import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {defaultSettings, defaultBrawlSettings, type Replay} from '@avalon/contracts';
import {createGame, projectGame} from '@avalon/game-core';
import {ReplayView} from '../src/AccountPanel.js';
import {BrawlPanel} from '../src/BrawlPanel.js';
import {BattleRound} from '../src/BattleRound.js';

test('replay shows the complete identity roster immediately and each treasure record once',()=>{
  const replay:Replay={id:'ui-replay',startedAt:'2026-12-01T00:00:00Z',endedAt:'2026-12-01T01:00:00Z',rulesetVersion:'v2',playerCount:5,
    self:{nickname:'行者',seat:1,role:'merlin',team:'blue'},result:{winner:'blue',reason:'merlin_survived'},favorite:false,settings:defaultSettings,
    players:[{id:'p1',seat:1,nickname:'行者'}],roles:{p1:'merlin'},inspections:[],earlyWindows:[],
    rounds:[{number:1,mission:1,captainId:'p1',team:['p1'],direction:'clockwise'}],
    brawlReplayTimeline:[{id:'action1',mission:1,roundNumber:1,phase:'team_building',actorId:'p1',actorSeat:1,actorNickname:'行者',roleId:'rulai_fozu',roleName:'如来佛祖',skillName:'唯一法宝记录',outcome:'success',detail:'施法成功',timestamp:'2026-12-01T00:01:00Z'}]};
  const html=renderToStaticMarkup(createElement(ReplayView,{replay}));
  assert.match(html,/<details[^>]*class="replay-identities chronicle-details"[^>]*open/);
  assert.equal(html.split('唯一法宝记录').length-1,1);
});

test('a missing archived task card remains unknown instead of becoming a failure',()=>{
 const players=[{id:'a',seat:1,nickname:'甲'},{id:'b',seat:2,nickname:'乙'}];
 const round={number:1,mission:1,captainId:'a',team:['a','b'],direction:'clockwise' as const,result:{successes:1,failures:0,passed:true,cards:{a:true}}};
 const html=renderToStaticMarkup(createElement(BattleRound,{round,players,anonymous:false,replay:true}));
 assert.ok(html.includes('2 号 乙：无记录'));
 assert.ok(!html.includes('2 号 乙：作祟'));
});

test('private brawl feedback text stays readable on the ivory card',()=>{
  const players=Array.from({length:9},(_,i)=>({id:'p'+i,seat:i+1,nickname:'仙友'+(i+1)}));
  const game=createGame('feedback-contrast',players,{...defaultBrawlSettings,playerCount:9},a=>a,{randomBelow:()=>0n});
  const selfBrawl={...projectGame(game,'p0').selfBrawl!,skillAvailable:false,generalFeedback:'法宝已生效',guanyinNotice:'净瓶甘露等待结果'};
  const html=renderToStaticMarkup(createElement(BrawlPanel,{selfBrawl,players,userId:'p0'}));
  const luminance=(hex:string)=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]!+.7152*c[1]!+.0722*c[2]!;};
  const bg=luminance('#fefcf5');
  for(const [,color]of html.matchAll(/(?:;|")color:(#[0-9a-f]{6})(?:;|")/g)){
    const ink=luminance(color!);const ratio=(Math.max(bg,ink)+.05)/(Math.min(bg,ink)+.05);
    assert.ok(ratio>=4.5,`${color} has ${ratio.toFixed(2)} contrast on the ivory card`);
  }
});
