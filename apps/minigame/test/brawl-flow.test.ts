import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultBrawlSettings, defaultSettings, type Settings } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, captain, type GameState } from '@avalon/game-core';
import { PracticeSession } from '../src/screens/practice.js';

function practice(settings: Settings = defaultBrawlSettings) {
  const session = new PracticeSession(settings, '行者');
  const state = (session as unknown as { game: GameState }).game;
  return { session, state };
}

test('practice normalizes brawl settings and projects only the native skill for each perspective', () => {
  const { session } = practice({ ...defaultBrawlSettings, rejectionScope: 'game', treasuresEnabled: true, guardianPerksEnabled: true });
  assert.equal(session.view().settings.rejectionScope, 'mission');
  assert.equal(session.view().settings.treasuresEnabled, false);
  assert.equal(session.view().settings.guardianPerksEnabled, false);
  for (const seat of session.perspectives()) {
    session.switchSeat(seat.id);
    const identity = session.view().game!.selfBrawl!;
    assert.ok(seat.roleName);
    assert.equal(seat.roleName, identity.roleName);
    assert.equal(seat.artPrefix, identity.artPrefix);
    assert.equal(seat.bonusRoleName, undefined);
    assert.equal(identity.bonusRoleName, undefined);
    assert.equal(identity.skill.skillName, BRAWL_ROLE_REGISTRY[identity.roleId]!.skill.skillName);
  }
});

test('11-player brawl auto-proposal uses six seats in the last ordeal plus Longma’s additional seat', () => {
  const { session, state } = practice({ ...defaultBrawlSettings, playerCount: 11, brawlOrdealsEnabled: false });
  state.phase = 'proposing';
  state.mission = 5;
  state.brawl!.extraSeatLimit = 1;
  state.brawl!.playerStates![captain(state)]!.skillUsed = true;
  assert.equal(session.stepBot(true), true);
  assert.equal(session.view().game!.rounds.at(-1)!.team.length, 7);
});

test('practice team completion honors every active ban including the selfless captain', () => {
  const { session, state } = practice({ ...defaultBrawlSettings, playerCount: 12, captainMode: 'seat_order' });
  state.phase = 'discussion';
  state.brawl!.ordeals!.currentOrdealId = 'selfless_captain';
  const [lead, imprisoned, spider, swallowed, quicksand, penalized, retained] = state.players;
  state.brawl!.imprisonedTargetId = imprisoned.id;
  state.brawl!.zhizhuBannedTargetId = spider.id;
  state.brawl!.qingshiTuntianTargetId = swallowed.id;
  state.brawl!.ordeals!.quicksandBannedPlayerId = quicksand.id;
  state.brawl!.wager!.bannedMission = state.mission;
  state.brawl!.wager!.bannedPlayerId = penalized.id;
  state.rounds = [{ number: 1, mission: 1, team: [retained.id], captainId: lead.id, direction: 'counterclockwise' }];
  assert.equal(session.stepBot(true), true);
  const expected = [retained.id, state.players[7].id, state.players[8].id];
  const after = session.view().game!;
  assert.equal(after.phase, 'team_vote');
  assert.deepEqual(after.rounds[0]!.team, expected);
  assert.equal(after.rounds[0]!.direction, 'counterclockwise');
});

test('auto-play opens voting with the roster locked by the celestial swap', () => {
  const { session, state } = practice({ ...defaultBrawlSettings, captainMode: 'seat_order' });
  state.phase = 'proposing';
  state.brawl!.ordeals!.currentOrdealId = 'celestial_swap';
  const lead = captain(state);
  session.switchSeat(lead);
  session.act({ type: 'proposeTeam', payload: { playerIds: state.players.slice(0, 2).map(player => player.id), direction: 'clockwise' } });
  const submitted = session.view().game!.rounds[0]!.team;
  assert.ok(session.view().game!.brawl?.ordeals?.lastSwap);
  assert.equal(session.stepBot(true), true);
  assert.deepEqual(session.view().game!.rounds[0]!.team, submitted);
  assert.equal(session.view().game!.phase, 'team_vote');
});

test('captain auto-play uses its available skill before assembling a proposal', () => {
  const { session, state } = practice({ ...defaultBrawlSettings, captainMode: 'seat_order', brawlOrdealsEnabled: false });
  state.rulesetVersion = 'brawl-v3';
  state.phase = 'proposing';
  const lead = captain(state);
  const captainState = state.brawl!.playerStates![lead]!;
  captainState.bonusRoleId = 'bai_longma';
  assert.equal(session.stepBot(true), true);
  assert.equal(session.view().game!.brawl?.extraSeatLimit, 1);
  assert.equal(session.view().game!.rounds.at(-1)!.team.length, 3);
});

test('a practice bot redeems its own outstanding wager inspection privately', () => {
  const { session, state } = practice();
  const bot = state.players[1]!;
  state.brawl!.wager!.pendingInspectorId = bot.id;
  assert.equal(session.stepBot(), true);
  assert.equal(session.view().game!.selfBrawl?.wagerInspectResult, undefined);
  session.switchSeat(bot.id);
  assert.ok(!session.view().game!.selfBrawl?.canWagerInspect);
  assert.ok(session.view().game!.selfBrawl?.wagerInspectResult);
});

test('auto-play skips both seats excluded from the assassin’s private choice', () => {
  const { session, state } = practice();
  state.phase = 'assassination';
  const candidates = state.players.filter(player => !['merlin', 'assassin'].includes(state.roles[player.id]));
  const [dapeng, shituo, selectable] = candidates;
  state.brawl!.secrets!.dapengExcludedPlayerId = dapeng.id;
  state.brawl!.ordeals!.shituoExcludedPlayerId = shituo.id;
  // Put both excluded seats first so picking the first other seat fails in the engine.
  state.players = [...candidates, ...state.players.filter(player => !candidates.includes(player))];
  assert.equal(session.stepBot(true), true);
  assert.equal(session.view().game?.result?.targetId, selectable.id);
});

for (const brawl of [false, true]) test(`5–12 player ${brawl ? 'brawl' : 'classic'} practice reaches a result with auto-play`, () => {
  for (let playerCount = 5; playerCount <= 12; playerCount++) {
    const settings = brawl ? { ...defaultBrawlSettings, brawlPhantomVisionEnabled: true }
      : { ...defaultSettings, ladyEnabled: true, earlyAssassinationEnabled: true, treasuresEnabled: true };
    const { session } = practice({ ...settings, playerCount });
    for (let step = 0; step < 200 && session.view().phase !== 'finished'; step++) {
      assert.equal(session.stepBot(true), true, `${playerCount}人练习未推进：${session.view().game?.phase}`);
    }
    assert.equal(session.view().phase, 'finished', `${playerCount}人练习必须结算`);
    assert.ok(session.view().game?.result);
  }
});
