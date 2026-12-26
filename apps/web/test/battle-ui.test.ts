import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultBrawlSettings, type GameResult, type Player, type RoomView, type RoundView } from '@avalon/contracts';
import { reconstructDeal, projectGame } from '@avalon/game-core';
import { BattleRound } from '../src/BattleRound.js';
import { GamePanel } from '../src/GamePanel.js';
import { PartyBanner } from '../src/PlayerToken.js';

const players: Player[] = Array.from({ length: 12 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1, nickname: `同伴${i + 1}`, avatarUrl: `/art/avatars/wx-${i + 1}.webp` }));
const round: RoundView = { number: 3, mission: 3, captainId: 'p5', team: ['p1', 'p2', 'p3', 'p4'], direction: 'clockwise', vote: { approvals: 4, rejections: 2, passed: true, ballots: {p1:true,p2:true,p3:false,p4:true,p5:false,p6:true} }, result: {successes:2,failures:2,passed:false} };
const render = (r: RoundView, anonymous: boolean) => renderToStaticMarkup(createElement(BattleRound, { round:r, players:players.slice(0,6), anonymous }));

test('assassination names the revealed seats and marks only the settled target without changing camp styles', () => {
  const members = players.slice(0, 11).map(p => ({...p, ready:true, online:true}));
  const settings = {...defaultBrawlSettings, playerCount:11, rolePreferenceEnabled:true};
  // Replay a fixed historical seating so the verdict can be checked by seat.
  const game = reconstructDeal('result-colors', members, settings, a => a, {
    rolePreferences: {p1:['tang_seng'], p2:['nezha'], p3:['hong_haier'], p5:['sun_wukong'], p7:['huangmei_laoguai']},
  }, () => 0.45);
  game.phase = 'finished';
  function resultPage(result:GameResult) {
    game.result = result;
    const room:RoomView = {id:'room', code:'123456', hostId:'p1', version:1, phase:'finished', settings,
      acceptingNewMembers:false, members, game:projectGame(game, 'p1')};
    return renderToStaticMarkup(createElement(GamePanel, {room, userId:'p1', disabled:false, connected:true, send:()=>{}}));
  }
  const seat = (html:string,id:string) => html.split(`data-player-id="${id}"`)[1]!.split('data-player-id="')[0]!;
  const miss = resultPage({winner:'blue', reason:'merlin_survived', targetId:'p1'});
  const target = seat(miss,'p1');
  assert.match(target, /is-revealed-blue/);
  assert.match(target, /唐三藏/);
  assert.match(target, /被刺/);
  const other = resultPage({winner:'blue', reason:'merlin_survived', targetId:'p2'});
  assert.equal(target.split('>')[0], seat(other,'p1').split('>')[0], 'being targeted must not change the seat classes');
  for (const [html,id,line,camp] of [
    [miss,'p1','3号红孩儿 误刺 1号唐三藏','blue'],
    [other,'p2','3号红孩儿 误刺 2号哪吒三太子','blue'],
    [resultPage({winner:'blue', reason:'early_merlin_survived', targetId:'p7'}),'p7','3号红孩儿 误刺 7号黄眉老怪','red'],
    [resultPage({winner:'red', reason:'merlin_found', targetId:'p5'}),'p5','3号红孩儿 命中 5号孙悟空','blue'],
    [resultPage({winner:'red', reason:'early_merlin_found', targetId:'p5'}),'p5','3号红孩儿 命中 5号孙悟空','blue'],
  ] as const) {
    const summary = html.match(/<p class="ended-verdict-reason assassination-verdict">(.*?)<\/p>/)?.[1];
    assert.equal(summary?.replace(/<[^>]*>/g,''),line);
    assert.ok(summary?.includes(`data-team="${camp}"`));
    assert.equal(html.match(/class="assassination-sword"/g)?.length,1);
    const sword = seat(html,id).match(/<svg class="assassination-sword".*?<\/svg>/)?.[0];
    assert.ok(sword);
    assert.doesNotMatch(sword, /<(circle|ellipse|rect)\b/);
  }
  for (const result of [
    {winner:'red',reason:'three_failures',targetId:'p1'},
    {winner:'blue',reason:'merlin_survived',targetId:'unknown'},
    {winner:'blue',reason:'merlin_survived',targetId:'p3'},
    {winner:'blue',reason:'merlin_survived'},
  ] as const) assert.doesNotMatch(resultPage(result), /assassination-sword|assassination-verdict/);
});

test('public votes cover the whole room; party has neutral portraits and task cards remain aggregate', () => {
  const html=render(round,false);
  assert.equal((html.match(/class="token-vote /g)??[]).length,6);
  const party=html.slice(html.indexOf('aria-label="组队方案"'), html.indexOf('aria-label="组队表决"'));
  assert.doesNotMatch(party,/token-vote /);
  assert.match(html,/5 号 同伴5：反对/); // Non-party captain also votes.
  assert.match(html,/任务失败/);
  const result=html.slice(html.indexOf('aria-label="任务结算"'));
  assert.match(result,/成功牌 × 2/);assert.match(result,/失败牌 × 2/);
  assert.doesNotMatch(result,/同伴|avatars\/|token-vote/);
  assert.doesNotMatch(html,/\/roles\//);
});

test('anonymous mode suppresses individual ballots even when supplied, but keeps party identities and totals', () => {
  const html=render(round,true);
  assert.doesNotMatch(html,/token-vote|全员公开票型|同伴5：反对|battle-voters/);
  assert.match(html,/同伴1/);assert.match(html,/同伴4/);
  assert.match(html,/4 赞成/);assert.match(html,/2 反对/);
  assert.match(html,/匿名组队投票/);
});

test('unfinished votes reveal no choices; missing public ballot is not displayed as rejection', () => {
  const pending=render({...round,vote:undefined,result:undefined},false);
  assert.match(pending,/本次表决未完成/);assert.doesNotMatch(pending,/token-vote|任务结算/);
  const incomplete=render({...round,vote:{...round.vote!,ballots:{p1:true}}},false);
  assert.equal((incomplete.match(/class="token-vote /g)??[]).length,1);
  assert.match(incomplete,/同伴2：无票型记录/);
});

test('captain portrait never auto-selects captain; two to six slots remain separate and obey read-only state', () => {
  for(let size=2;size<=6;size++) {
    const html=renderToStaticMarkup(createElement(PartyBanner,{players,captainId:'p12',team:['p3','p6'],size,canRemove:false,onRemove:()=>{}}));
    assert.equal((html.match(/class="party-slot /g)??[]).length,size);
    const formation=html.slice(html.indexOf('class="party-formation"'));
    assert.doesNotMatch(formation,/同伴12/);
    assert.match(formation,/3号 同伴3，已入选/);assert.equal((formation.match(/disabled=""/g)??[]).length,2);
    assert.doesNotMatch(html,/\/roles\//);
  }
});
