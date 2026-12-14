import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings, defaultSettings } from '@avalon/contracts';
import { captain, createGame, missionTeamRules, practiceTeamCommands, projectGame, transition } from '../src/index.js';

const players = Array.from({length:11}, (_, i) => ({id:'p'+(i+1), seat:i+1, nickname:'仙友'+(i+1)}));
const ids = players.map(p => p.id);
function game(brawl = true) {
  const g = createGame('practice-team', players, { ...(brawl ? defaultBrawlSettings : defaultSettings),
    playerCount: 11, captainMode: 'seat_order', brawlOrdealsEnabled: false }, a => a, {randomBelow: () => 0n});
  g.phase = 'proposing';
  g.mission = 5;
  return g;
}
test('11-player fifth mission uses the correct mode, and Longma never forces the extra seat', () => {
  for (const brawl of [false,true]) {
    const g = game(brawl);
    if (g.brawl) g.brawl.extraSeatLimit = 1;
    const min = brawl ? 6 : 5, max = brawl ? 7 : 5;
    for (const state of [g, projectGame(g, 'p1')]) {
      const rules = missionTeamRules(state);
      assert.deepEqual([rules.min,rules.max], [min,max]);
      assert.equal(rules.valid(ids.slice(0,min-1)),false);
      assert.equal(rules.valid(ids.slice(0,max+1)),false);
      assert.equal(rules.valid([...ids.slice(0,min-1), 'p1']),false);
    }
    for (const count of [max,min]) {
      if (count === min) g.draftTeam = { playerIds:ids.slice(0,min), direction:'clockwise' };
      const [command] = practiceTeamCommands(g);
      const next = transition(g, captain(g), command!, ids);
      assert.deepEqual(next.rounds.at(-1)?.team,ids.slice(0,count));
      assert.equal(practiceTeamCommands(next)[0]?.type,'startTeamVote');
    }
  }
});
test('practice excludes a selfless captain and all simultaneous bans, even when no spare seat remains', () => {
  const g = game();
  Object.assign(g.brawl!, {
    extraSeatLimit:1, imprisonedTargetId:'p2', zhizhuBannedTargetId:'p3',
    wager:{redeemedCount:0,bannedPlayerId:'p4',bannedMission:5},
    ordeals:{enabled:true,deck:[],currentOrdealId:'selfless_captain',quicksandBannedPlayerId:'p5'},
  });
  g.draftTeam = { playerIds: ids.slice(0,6), direction:'clockwise' };
  const [command] = practiceTeamCommands(g);
  assert.deepEqual(command!.payload, { playerIds:ids.slice(5),direction:'clockwise' });
  assert.equal(missionTeamRules(projectGame(g,'p1')).valid(ids.slice(5)),true);
  g.brawl!.qingshiTuntianTargetId = 'p6';
  assert.deepEqual(practiceTeamCommands(g),[]);
});
test('classic practice respects the human bag for its active mission only', () => {
  const g = game(false);
  g.treasuresState = { humanBag:{used:true,targetId:'p2',activeBannedMission:5} };
  assert.equal(missionTeamRules(g).eligible('p2'),false);
  assert.equal(missionTeamRules(projectGame(g,'p1')).eligible('p2'),false);
  assert.deepEqual(practiceTeamCommands(g)[0]?.payload,{playerIds:['p1','p3','p4','p5','p6'],direction:'clockwise'});
  g.mission = 4;
  assert.equal(missionTeamRules(g).eligible('p2'),true);
});
