import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultBrawlSettings } from '@avalon/contracts';
import { captain, createGame, projectGame, transition, type GameState } from '../src/index.js';

const players = Array.from({ length: 5 }, (_, index) => ({
  id: 'p' + index, seat: index + 1, nickname: '仙友' + (index + 1),
}));
const online = players.map(player => player.id);
const longma = 'longma_fuzhong';
const rulai = 'wuxingshan_zhang';
const lion = 'dakou_tuntian';
const spider = 'pansi_jiejian';

function withRandom<T>(random: () => number, action: () => T): T {
  const original = Math.random;
  Math.random = random;
  try {
    return action();
  } finally {
    Math.random = original;
  }
}

function deal(seed: number, { ordeals = true, shufflePlayers = true } = {}) {
  const shuffle = <T>(values: T[]) => {
    const shuffled = [...values];
    if (!shufflePlayers) return shuffled;
    for (let index = shuffled.length - 1; index > 0; index--) {
      const next = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[next]] = [shuffled[next], shuffled[index]];
    }
    return shuffled;
  };
  let state = withRandom(() => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed / 0x100000000;
  }, () => createGame('team-capacity', players, {
    ...defaultBrawlSettings, playerCount: 5, captainMode: 'seat_order', brawlOrdealsEnabled: ordeals, earlyAssassinationEnabled: false,
  }, shuffle, { randomBelow: () => 0n }));
  for (const id of online) state = transition(state, id, { type: 'confirmRole', payload: {} }, online);
  assert.equal(state.phase, 'proposing');
  return state;
}

function selflessDeal(seed: number) {
  const game = deal(seed);
  assert.equal(game.brawl?.ordeals?.currentOrdealId, 'selfless_captain');
  return game;
}

function cast(game: GameState, actor: string, skillId: string, targetPlayerId?: string) {
  return transition(game, actor, { type: 'brawlCommand', payload: { action: 'useSkill', skillId, targetPlayerId } }, online);
}

function control(game: GameState, actor: string) {
  const control = projectGame(game, actor).selfBrawl?.skillControl;
  assert.ok(control);
  return control;
}

function propose(game: GameState, playerIds: string[]) {
  const discussion = proposeRoster(game, playerIds);
  assert.deepEqual(discussion.rounds.at(-1)?.team, playerIds);
  const voting = transition(discussion, captain(game), { type: 'startTeamVote', payload: {} }, online);
  assert.equal(voting.phase, 'team_vote');
}

function proposeRoster(game: GameState, playerIds: string[], militaryWager = false) {
  return transition(game, captain(game), { type: 'proposeTeam', payload: { playerIds, direction: 'clockwise', militaryWager } }, online);
}

function resolveMission(game: GameState, saboteur?: string) {
  let state = transition(game, captain(game), { type: 'startTeamVote', payload: {} }, online);
  for (const id of online) state = transition(state, id, { type: 'teamVote', payload: { approve: true } }, online);
  for (const id of state.rounds.at(-1)!.team) state = transition(state, id, { type: 'missionVote', payload: { success: id !== saboteur } }, online);
  return state;
}

function rejectRoster(game: GameState) {
  let state = transition(game, captain(game), { type: 'startTeamVote', payload: {} }, online);
  for (const id of online) {
    if (!Object.hasOwn(state.teamVotes, id)) state = transition(state, id, { type: 'teamVote', payload: { approve: false } }, online);
  }
  assert.equal(state.rounds.at(-1)?.vote?.passed, false);
  return state;
}

test('Longma expansion and Five Finger Mountain leave the lion exactly three eligible seats', () => {
  let game = cast(selflessDeal(126), 'p2', longma);
  assert.equal(game.brawl?.extraSeatLimit, 1);
  game = cast(game, 'p3', rulai, 'p2');

  const targets = control(game, 'p1').targetOptions!;
  assert.equal(targets.find(target => target.playerId === 'p3')?.disabled, true);
  assert.throws(() => cast(game, 'p1', lion, 'p3'), { message: 'TOO_MANY_BANNED' });
  assert.equal(game.brawl?.playerStates?.p1.skillUsed, false);

  assert.equal(targets.find(target => target.playerId === 'p2')?.disabled, false);
  const overlappingBan = cast(game, 'p1', lion, 'p2');
  assert.equal(overlappingBan.brawl?.qingshiTuntianTargetId, 'p2');
  propose(overlappingBan, ['p1', 'p3', 'p4']);
});

test('Longma stays available for later use when the currently eligible team cannot expand', () => {
  let game = cast(selflessDeal(126), 'p3', rulai, 'p4');
  game = cast(game, 'p1', lion, 'p3');

  assert.equal(control(game, 'p2').canCast, false);
  assert.throws(() => cast(game, 'p2', longma), { message: 'TOO_MANY_BANNED' });
  assert.equal(game.brawl?.extraSeatLimit, 0);
  assert.equal(game.brawl?.playerStates?.p2.skillUsed, false);
  propose(game, ['p1', 'p2']);
});

for (const { firstActor, firstSkill, lastActor, lastSkill } of [
  { firstActor: 'p0', firstSkill: rulai, lastActor: 'p2', lastSkill: spider },
  { firstActor: 'p2', firstSkill: spider, lastActor: 'p0', lastSkill: rulai },
]) test(`${lastSkill} must preserve the three seats required by Longma and selfless captain`, () => {
  const expanded = cast(selflessDeal(783), 'p1', longma);
  const game = cast(expanded, firstActor, firstSkill, 'p3');
  const targets = control(game, lastActor).targetOptions!;
  assert.equal(targets.find(target => target.playerId === 'p4')?.disabled, true);
  assert.throws(() => cast(game, lastActor, lastSkill, 'p4'), { message: 'TOO_MANY_BANNED' });
  assert.equal(game.brawl?.playerStates?.[lastActor].skillUsed, false);
  propose(game, ['p1', 'p2', 'p4']);
});

test('a valid selfless roster still has enough seats after a rejected proposal rotates its captain', () => {
  let game = cast(selflessDeal(126), 'p2', longma);
  game = cast(game, 'p3', rulai, 'p0');

  // The current captain already overlaps the prison ban, but the next captain does not.
  assert.equal(control(game, 'p1').targetOptions!.find(target => target.playerId === 'p4')?.disabled, true);
  assert.throws(() => cast(game, 'p1', lion, 'p4'), { message: 'TOO_MANY_BANNED' });
  assert.equal(game.brawl?.playerStates?.p1.skillUsed, false);
  game = rejectRoster(proposeRoster(game, ['p1', 'p2', 'p3']));
  assert.equal(captain(game), 'p1');
  assert.equal(game.brawl?.imprisonedTargetId, 'p0');
  assert.equal(game.brawl?.extraSeatLimit, 1);
  propose(game, ['p2', 'p3', 'p4']);
});

test('an extra seat is blocked if only the current selfless captain can field it', () => {
  let game = cast(selflessDeal(126), 'p3', rulai, 'p0');
  game = cast(game, 'p1', lion, 'p4');

  assert.equal(control(game, 'p2').canCast, false);
  assert.throws(() => cast(game, 'p2', longma), { message: 'TOO_MANY_BANNED' });
  assert.equal(game.brawl?.playerStates?.p2.skillUsed, false);
  game = rejectRoster(proposeRoster(game, ['p1', 'p2']));
  assert.equal(captain(game), 'p1');
  propose(game, ['p2', 'p3']);
});

test('selfless rotation permits a ban that overlaps each reachable captain instead of counting a fourth seat', () => {
  let game = rejectRoster(proposeRoster(selflessDeal(126), ['p1', 'p2']));
  assert.equal(captain(game), 'p1');
  game = cast(game, 'p2', longma);
  game = cast(game, 'p1', lion, 'p2');
  assert.equal(control(game, 'p3').targetOptions!.find(target => target.playerId === 'p1')?.disabled, false);
  game = cast(game, 'p3', rulai, 'p1');
  game = rejectRoster(proposeRoster(game, ['p0', 'p3', 'p4']));
  assert.equal(captain(game), 'p2');
  const proposal = proposeRoster(game, ['p0', 'p3', 'p4']);
  const launched = transition(proposal, 'p2', { type: 'startTeamVote', payload: {} }, online);
  assert.equal(launched.phase, 'mission');
});

function reachForcedProposal(seed: number) {
  let game = rejectRoster(proposeRoster(selflessDeal(seed), ['p1', 'p2']));
  game = rejectRoster(proposeRoster(game, ['p2', 'p3']));
  assert.equal(captain(game), 'p2');
  assert.equal(game.rejectionCount, 2);
  return game;
}

test('an otherwise unreachable captain beyond the forced launch does not block a skill', () => {
  let game = cast(reachForcedProposal(126), 'p2', longma);
  game = cast(game, 'p3', rulai, 'p2');
  assert.equal(control(game, 'p1').targetOptions!.find(target => target.playerId === 'p4')?.disabled, false);
  game = cast(game, 'p1', lion, 'p4');
  const proposal = proposeRoster(game, ['p0', 'p1', 'p3']);
  let launched = transition(proposal, 'p2', { type: 'startTeamVote', payload: {} }, online);
  assert.equal(launched.phase, 'mission');
  for (const id of ['p0', 'p1', 'p3']) launched = transition(launched, id, { type: 'missionVote', payload: { success: true } }, online);
  assert.equal(launched.mission, 2);
  assert.equal(launched.brawl?.extraSeatLimit, 0);
  assert.equal(launched.brawl?.imprisonedTargetId, undefined);
  assert.equal(launched.brawl?.qingshiTuntianTargetId, undefined);
});

test('an unused sleeve skill can still rotate the selfless captain after two rejected proposals', () => {
  let game = cast(reachForcedProposal(1779), 'p4', longma);
  game = cast(game, 'p1', rulai, 'p2');
  assert.equal(control(game, 'p0').targetOptions!.find(target => target.playerId === 'p4')?.disabled, true);
  assert.throws(() => cast(game, 'p0', spider, 'p4'), { message: 'TOO_MANY_BANNED' });
  game = cast(game, 'p3', 'xiuli_qiankun');
  assert.equal(captain(game), 'p3');
  const proposal = proposeRoster(game, ['p0', 'p1', 'p4']);
  assert.equal(transition(proposal, 'p3', { type: 'startTeamVote', payload: {} }, online).phase, 'mission');
});

function secondMissionWager() {
  const game = deal(1, { ordeals: false, shufflePlayers: false });
  const secondMission = resolveMission(proposeRoster(game, ['p0', 'p1']));
  assert.equal(captain(secondMission), 'p1');
  return proposeRoster(secondMission, ['p0', 'p1', 'p2'], true);
}

test('the captain cannot edit themselves out of an active wager', () => {
  const game = secondMissionWager();
  assert.throws(() => transition(game, 'p1', {
    type: 'updateTeamDraft', payload: { playerIds: ['p0', 'p2', 'p3'], direction: 'clockwise' },
  }, online), { message: 'CAPTAIN_MUST_BE_ON_TEAM' });

  const legalEdit = transition(game, 'p1', {
    type: 'updateTeamDraft', payload: { playerIds: ['p0', 'p1', 'p3'], direction: 'counterclockwise' },
  }, online);
  assert.equal(resolveMission(legalEdit).brawl?.wager?.pendingInspectorId, 'p1');
});

test('a restored wager roster cannot launch if the unbanned captain is absent', () => {
  const game = secondMissionWager();
  // Persisted drafts may predate the captain-presence validation.
  game.rounds.at(-1)!.team = ['p0', 'p2', 'p3'];
  assert.throws(() => resolveMission(game), { message: 'CAPTAIN_MUST_BE_ON_TEAM' });
});

test('the celestial swap cancels the wager when it replaces the captain', () => {
  const game = deal(2, { shufflePlayers: false });
  const secondMission = resolveMission(proposeRoster(game, ['p0', 'p1']));
  assert.equal(secondMission.brawl?.ordeals?.currentOrdealId, 'celestial_swap');
  const swapped = withRandom(() => 0, () => proposeRoster(secondMission, ['p1', 'p0', 'p2'], true));
  assert.equal(swapped.brawl?.ordeals?.lastSwap?.removedId, 'p1');
  assert.equal(swapped.rounds.at(-1)?.militaryWager, true);
  assert.equal(swapped.rounds.at(-1)?.wagerCancelled, true);
  assert.equal(swapped.brawl?.wager?.activeRoundNumber, undefined);
  assert.ok(swapped.brawl?.events.some(event => event.visibility === 'anonymous_broadcast' && event.summary.includes('军令状取消')));
  const after = resolveMission(swapped);
  assert.equal(after.brawl?.wager?.pendingInspectorId, undefined);
  assert.equal(after.brawl?.wager?.redeemedCount, 0);
});

function assassinationGame() {
  let game = deal(19, { ordeals: false, shufflePlayers: false });
  for (const team of [['p0', 'p1'], ['p0', 'p1', 'p2'], ['p0', 'p1']]) game = resolveMission(proposeRoster(game, team));
  assert.equal(game.phase, 'assassination');
  return game;
}

test('casting Dapeng during assassination immediately excludes a non-Merlin seat in both private views', () => {
  const game = assassinationGame();
  assert.equal(control(game, 'p3').canCast, true);
  const castGame = cast(game, 'p3', 'yuncheng_wanli');
  const excluded = projectGame(castGame, 'p3').selfBrawl?.dapengExcludedPlayerId;
  assert.ok(excluded);
  assert.equal(projectGame(castGame, 'p2').selfBrawl?.dapengExcludedPlayerId, excluded);
  assert.equal(projectGame(castGame, 'p0').selfBrawl?.dapengExcludedPlayerId, undefined);
  assert.notEqual(castGame.roles[excluded], 'merlin');
});

test('Dapeng respects a prior Shituo exclusion, and neither excluded seat can be assassinated', () => {
  let game = deal(19, { shufflePlayers: false });
  game = resolveMission(proposeRoster(game, ['p0', 'p1']));
  game = resolveMission(proposeRoster(game, ['p0', 'p2', 'p3']));
  assert.equal(game.brawl?.ordeals?.currentOrdealId, 'shituo_bounty');
  game = resolveMission(proposeRoster(game, ['p2', 'p3']), 'p2');
  assert.equal(game.brawl?.ordeals?.shituoRedBountyArmed, true);
  game = withRandom(() => 0, () => resolveMission(proposeRoster(game, ['p0', 'p1', 'p2'])));
  assert.equal(game.phase, 'assassination');
  const shituoTarget = projectGame(game, 'p2').selfBrawl?.shituoExcludedPlayerId;
  assert.ok(shituoTarget);
  const castGame = withRandom(() => 0, () => cast(game, 'p3', 'yuncheng_wanli'));
  const dapengTarget = projectGame(castGame, 'p2').selfBrawl?.dapengExcludedPlayerId;
  assert.ok(dapengTarget);
  assert.notEqual(dapengTarget, shituoTarget);

  const assassinate = (targetId: string) => transition(castGame, 'p2', { type: 'assassinate', payload: { targetId } }, online);
  assert.throws(() => assassinate(dapengTarget), { message: 'ASSASSINATION_TARGET_EXCLUDED' });
  assert.throws(() => assassinate(shituoTarget), { message: 'ASSASSINATION_TARGET_EXCLUDED' });
  assert.equal(assassinate('p1').result?.reason, 'merlin_found');
});
