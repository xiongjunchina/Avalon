import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultSettings, type Command, type Settings } from '@avalon/contracts';
import {
  captain, createGame, failuresRequiredFor, finish, missionSizesFor, projectGame,
  RuleError, teamSizeRange, transition, type GameState,
} from '../src/index.js';

function deal(options: Partial<Settings> = {}) {
  const settings = { ...defaultSettings, playerCount: 5, ...options };
  const players = Array.from({ length: settings.playerCount }, (_, i) =>
    ({ id: `p${i}`, nickname: `仙友${i}`, seat: i + 1 }));
  return createGame('proposal-lifecycle', players, settings, a => a, { randomBelow: () => 0n });
}

function act(g: GameState, player: string, type: Command['type'], payload: Command['payload'] = {}) {
  return transition(g, player, { type, payload }, g.players.map(p => p.id));
}

function propose(g: GameState, playerIds: string[], militaryWager = false) {
  return act(g, captain(g), 'proposeTeam', { playerIds, direction: 'clockwise', militaryWager });
}

function vote(g: GameState, approve: boolean) {
  let next = act(g, captain(g), 'startTeamVote');
  if (next.phase === 'team_vote') {
    for (const p of next.players) next = act(next, p.id, 'teamVote', { approve });
  }
  return next;
}

function complete(g: GameState, fail = false) {
  const assassin = g.players.find(p => g.roles[p.id] === 'assassin')!.id;
  const team = [assassin, ...g.players.map(p => p.id).filter(id => id !== assassin)].slice(0, teamSizeRange(g).min);
  let next = vote(propose(g, team), true);
  for (const id of team) next = act(next, id, 'missionVote', { success: !fail || id !== assassin });
  return next;
}

for (const brawlModeEnabled of [false, true]) {
  const mode = brawlModeEnabled ? 'brawl' : 'classic';
  test(`${mode}: dealing hides private views and only the timer can release identities`, () => {
    const game = deal({ brawlModeEnabled });
    game.phase = 'dealing';
    game.dealEndsAt = '2030-01-01T00:00:05.000Z';
    for (const p of game.players) {
      const view = projectGame(game, p.id);
      assert.equal(view.self, undefined);
      assert.equal(view.selfBrawl, undefined);
      assert.deepEqual(view, projectGame(game));
      assert.throws(() => act(game, p.id, 'confirmRole'), /DEAL_PENDING/);
    }
    assert.deepEqual(game.confirmed, []);
    assert.equal(act(game, 'p0', 'endGame').phase, 'aborted');
    game.phase = 'role_reveal';
    assert.ok(projectGame(game, 'p0').self);
    assert.equal(Boolean(projectGame(game, 'p0').selfBrawl), brawlModeEnabled);
    assert.deepEqual(act(game, 'p0', 'confirmRole').confirmed, ['p0']);
  });

  test(`${mode}: a rejected proposal cannot be recycled by a new captain`, () => {
    const game = vote(propose(deal({ brawlModeEnabled }), ['p0', 'p1']), false);
    const rejected = structuredClone(game.rounds[0]);
    assert.equal(captain(game), 'p1');
    assert.throws(() => act(game, 'p1', 'startTeamVote'), /WRONG_PHASE/);
    const stale = { ...game, phase: 'discussion' as const };
    assert.throws(() => act(stale, 'p1', 'startTeamVote'), /NO_PROPOSED_TEAM/);
    const next = vote(propose(game, ['p1', 'p2']), true);
    assert.deepEqual(next.rounds[0], rejected);
    assert.equal(next.rounds[1].captainId, 'p1');
    assert.equal(next.rounds[1].vote?.passed, true);
  });
}

test('a rejected wager does not compel the same captain to join a later mission', () => {
  const second = complete(deal({ brawlModeEnabled: true }));
  const rejected = vote(propose(second, ['p0', 'p1', 'p2'], true), false);
  assert.equal(rejected.rounds.at(-1)?.militaryWager, true);
  assert.equal(rejected.rounds.at(-1)?.wagerCancelled, true);
  assert.deepEqual(rejected.brawl?.wager, { redeemedCount: 0 });
  const forced = vote(propose(rejected, ['p0', 'p1', 'p2']), false);
  const third = complete(forced);
  assert.equal(third.rounds.at(-1)?.vote?.forced, true);
  const fourth = complete(vote(propose(third, ['p0', 'p1']), false), true);
  assert.equal(fourth.mission, 4);
  assert.equal(captain(fourth), 'p1');
  // Include a restored pre-fix snapshot with the old, already rejected wager.
  Object.assign(fourth.brawl!.wager!, { activeRoundNumber: 2, activeCaptainId: 'p1' });
  const next = propose(fourth, ['p0', 'p2', 'p3']);
  assert.deepEqual(next.brawl?.wager, { redeemedCount: 0 });
  assert.equal(next.rounds.at(-1)?.militaryWager, undefined);
});

test('withdrawals keep the submitted wager roster but cannot alter a past expedition or consume a rejection', () => {
  const second = complete(deal({ brawlModeEnabled:true }));
  const initial = propose(second, ['p0','p1','p2'], true);
  for (const [roleId, skillId] of [
    ['rulai_fozu','wuxingshan_zhang'], ['qingmao_shizi','dakou_tuntian'],
    ['zhizhu_jing','pansi_jiejian'], ['zhenyuan_daxian','xiuli_qiankun'],
  ]) {
    const disband = roleId === 'zhenyuan_daxian';
    function cast(state: GameState) {
      const g = structuredClone(state);
      const ps = g.brawl!.playerStates!.p4;
      ps.roleId = roleId;
      delete ps.bonusRoleId;
      return act(g, 'p4', 'brawlCommand', {action:'useSkill', skillId, ...(disband ? {} : {targetPlayerId:'p2'})});
    }
    assert.deepEqual(cast(second).rounds, second.rounds);
    for (const g of [initial, act(initial, captain(initial), 'startTeamVote')]) {
      const next = cast(g);
      assert.equal(next.phase, 'proposing');
      assert.equal(next.rejectionCount, 0);
      assert.deepEqual(next.brawl?.wager, {redeemedCount:0});
      assert.deepEqual(projectGame(next).rounds.at(-1), {
        ...g.rounds.at(-1), cancellation:disband ? 'team_disbanded' : 'member_banned', wagerCancelled:true,
      });
      assert.equal(propose(next, ['p0','p1','p3']).rounds.at(-1)?.number, 3);
      const saved = cast({...g, rulesetVersion:'brawl-v2'});
      assert.equal(saved.rounds.at(-1)?.cancellation, undefined);
      assert.equal(saved.rounds.at(-1)?.team.includes('p2'), disband);
    }
  }
});

test('ending play cancels an outstanding wager without changing a settled one', () => {
  const g = complete(deal({ brawlModeEnabled:true, earlyAssassinationEnabled:true }));
  const pending = propose(g, ['p0','p1','p2'], true);
  const aborted = act(pending, 'p0', 'endGame');
  assert.equal(aborted.rounds.at(-1)?.wagerCancelled, true);
  let settled = vote(pending, true);
  for (const id of ['p0','p1','p2']) settled = act(settled, id, 'missionVote', {success:true});
  assert.equal(act(settled, 'p0', 'endGame').rounds.at(-1)?.wagerCancelled, undefined);
  assert.equal(settled.brawl?.wager?.redeemedCount, 1);
  const fresh = complete(g);
  const third = propose(fresh, [captain(fresh), 'p4'], true);
  const assassin = third.players.find(p => third.roles[p.id] === 'assassin')!.id;
  const early = act(third, assassin, 'earlyAssassinationDecision', { attempt:true });
  assert.equal(early.rounds.at(-1)?.wagerCancelled, true);
  assert.equal(early.brawl?.wager?.activeCaptainId, undefined);
});

test('Longma only raises the maximum, including before a locked celestial swap', () => {
  const game = deal({ brawlModeEnabled: true, playerCount: 9 });
  game.brawl!.extraSeatLimit = 1;
  game.brawl!.ordeals = { enabled: true, deck: ['celestial_swap'], currentOrdealId: 'celestial_swap' };
  assert.deepEqual(teamSizeRange(game), { min: 3, max: 4 });
  assert.deepEqual(teamSizeRange(projectGame(game)), teamSizeRange(game));
  for (const n of [2, 3, 4, 5]) {
    const ids = game.players.slice(0, n).map(p => p.id);
    if (n === 2 || n === 5) {
      assert.throws(() => propose(game, ids), /INVALID_TEAM/);
      continue;
    }
    const pending = propose(game, ids);
    const swap = pending.brawl!.ordeals!.lastSwap!;
    const team = pending.rounds.at(-1)!.team;
    assert.equal(team.length, n);
    assert.ok(team.includes(swap.addedId) && !team.includes(swap.removedId));
    assert.throws(() => act(pending, captain(pending), 'updateTeamDraft', { playerIds: ids, direction: 'clockwise' }),
      /CANNOT_EDIT_AFTER_CELESTIAL_SWAP/);
    assert.deepEqual(vote(pending, true).rounds.at(-1)?.team, team);
  }
});

test('an interrupted brawl records neither a winning camp nor a three-failure verdict', () => {
  for (const reason of ['host_ended', 'offline_timeout', 'unanimous_abort'] as const) {
    const game = deal({ brawlModeEnabled: true });
    finish(game, { winner: null, reason });
    assert.equal(game.phase, 'aborted');
    const end = projectGame(game).brawl!;
    const replay = end.replayTimeline!.at(-1)!;
    assert.equal(replay.phase, 'game_end');
    assert.equal(replay.roleId, 'game_system');
    assert.match(replay.detail, /不计胜负/);
    assert.doesNotMatch(replay.detail, /胜者|红方|蓝方|三难受阻/);
    assert.equal(end.events.at(-1)?.summary, replay.detail);
  }
});

test('only the activating guardian and Tang know which guardian used the shared seal', () => {
  const g = complete(complete(deal({ playerCount: 8, treasuresEnabled: true }), true), true);
  const [actor] = g.players.filter(p => g.roles[p.id] === 'loyal');
  const next = act(g, actor.id, 'useTreasure', { action: 'jinguSeal' });
  for (const { id } of g.players) {
    const treasures = projectGame(next, id).self!.treasures!;
    assert.equal(treasures.jinguAllyId, g.roles[id] === 'percival' ? actor.id : undefined);
    if (g.roles[id] !== 'loyal') continue;
    assert.equal(treasures.jinguSeal?.used, true);
    assert.equal(treasures.jinguSeal?.activatedBy, id === actor.id ? id : undefined);
    assert.throws(() => act(next, id, 'useTreasure', { action: 'jinguSeal' }), /ALREADY_USED/);
  }
});

test('classic v8 permits early assassination only between missions and the next ballot', () => {
  const g = complete(complete(deal({ earlyAssassinationEnabled: true })));
  g.rulesetVersion = 'standard-no-lancelot-v8';
  const assassin = g.players.find(p => g.roles[p.id] === 'assassin')!.id;
  const discussion = propose(g, ['p0', 'p1']);
  const attempt = (state: GameState) => act(state, assassin, 'earlyAssassinationDecision', { attempt: true });
  for (const state of [g, discussion]) {
    assert.equal(projectGame(state, assassin).self?.canDecideEarly, true);
    assert.equal(attempt(state).phase, 'assassination');
  }
  for (const state of [act(discussion, captain(g), 'startTeamVote'), vote(discussion, true)]) {
    assert.equal(projectGame(state, assassin).self?.canDecideEarly, false);
    assert.throws(() => attempt(state), /WRONG_PHASE/);
    assert.equal(attempt({ ...state, rulesetVersion: 'standard-no-lancelot-v7' }).phase, 'assassination');
  }
});

test('shared helpers default to classic rules and brawl failures use the public RuleError class', () => {
  assert.equal(missionSizesFor(11)[4], 5);
  assert.equal(missionSizesFor(11, true)[4], 6);
  assert.equal(failuresRequiredFor(9, 5), 2);
  assert.equal(failuresRequiredFor(9, 5, false, 'standard-no-lancelot-v8'), 1);
  assert.equal(failuresRequiredFor(9, 5, true), 2);
  assert.throws(() => act(deal({ brawlModeEnabled: true }), 'p0', 'brawlCommand', {
    action: 'useSkill', skillId: 'not-my-skill',
  }), (error: unknown) => error instanceof RuleError && error.message === 'INVALID_SKILL');
});

test('unseated viewers cannot obtain private fields from a stale role map', () => {
  for (const brawlModeEnabled of [false, true]) {
    const g = deal({ brawlModeEnabled });
    g.roles.absent = 'merlin';
    if (g.brawl?.playerStates) g.brawl.playerStates.absent = { ...g.brawl.playerStates.p0, userId: 'absent' };
    for (const viewer of ['absent', 'constructor', 'unknown']) {
      assert.deepEqual(projectGame(g, viewer), projectGame(g));
    }
    assert.ok(projectGame(g, 'p0').self);
  }
});

test('passives and the dedicated assassination action cannot trigger or consume a brawl skill interception', () => {
  const g = deal({ brawlModeEnabled: true, playerCount: 12 });
  g.brawl!.laojunZhuoActive = true;
  for (const [roleId, skillId] of [['sun_wukong','huoyan_jinjing'], ['liuer_mihou','hunshi_jiasheng'], ['hong_haier','sanmei_zhenhuo']]) {
    const actor = g.players.find(p => g.brawl!.playerStates![p.id].roleId === roleId)!.id;
    assert.equal(projectGame(g, actor).selfBrawl?.skillControl, undefined);
    assert.throws(() => act(g, actor, 'brawlCommand', { action:'useSkill', skillId }), /INVALID_SKILL/);
    assert.equal(g.brawl!.laojunZhuoActive, true);
    assert.equal(g.brawl!.playerStates![actor].skillUsed, false);
  }
});

test('v8 assassination permits cancelling only an existing fan charge and discards stale UI targets', () => {
  const g = deal({ playerCount: 12, treasuresEnabled: true });
  const actor = g.players.find(p => g.roles[p.id] === 'oberon')!.id;
  const charged = act(g, actor, 'useTreasure', { action: 'bananaFan', armed: true });
  charged.phase = 'assassination';
  const cancel = (state: GameState) => act(state, actor, 'useTreasure', { action: 'bananaFan', armed: false, targetId: 'p0' });
  const cancelled = cancel(charged);
  assert.deepEqual(cancelled.treasuresState?.bananaFan, { used:false, armed:false });
  assert.equal(projectGame(cancelled, actor).self?.treasures?.bananaFan?.available, false);
  assert.throws(() => cancel(cancelled), /WRONG_PHASE/);
  assert.doesNotThrow(() => cancel({ ...cancelled, rulesetVersion:'standard-no-lancelot-v7' }));
});
