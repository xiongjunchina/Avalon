import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings, type Command, type Role } from '@avalon/contracts';
import { captain, createGame, projectGame, transition, teamOf, type GameState } from '../src/index.js';

type Treasure = Extract<Command, { type: 'useTreasure' }>['payload'];
const ids = (g: GameState) => g.players.map(p => p.id);
const who = (g: GameState, role: Role) => g.players.find(p => g.roles[p.id] === role)!.id;
const act = (g: GameState, actor: string, type: Command['type'], payload: Command['payload'] = {}) =>
  transition(g, actor, { type, payload }, ids(g));
const use = (g: GameState, actor: string, payload: Treasure) => act(g, actor, 'useTreasure', payload);

function fixture(count: number, extra = {}) {
  const players = Array.from({ length: count }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, seat: i + 1, nickname: `仙友${i + 1}`,
  }));
  let game = createGame(`classic-audit-${count}`, players,
    { ...defaultSettings, playerCount: count, captainMode: 'seat_order', treasuresEnabled: true, earlyAssassinationEnabled: false, ...extra },
    values => values, { randomBelow: () => 0n });
  for (const id of ids(game)) game = act(game, id, 'confirmRole');
  return game;
}

function teamFor(g: GameState, needsRed = false) {
  const eligible = ids(g).filter(id => g.treasuresState?.humanBag?.activeBannedMission !== g.mission || id !== g.treasuresState.humanBag.targetId);
  if (needsRed) {
    const red = eligible.find(id => teamOf(g.roles[id]) === 'red')!;
    return [red, ...eligible.filter(id => id !== red)].slice(0, projectGame(g).missionSizes[g.mission - 1]);
  }
  return eligible.slice(0, projectGame(g).missionSizes[g.mission - 1]);
}

function depart(game: GameState, team = teamFor(game), approve = true) {
  let g = act(game, captain(game), 'proposeTeam', { playerIds: team, direction: 'counterclockwise' });
  g = act(g, captain(g), 'startTeamVote');
  for (const id of ids(g)) g = act(g, id, 'teamVote', { approve });
  if (g.phase === 'guanyin_window') g = use(g, who(g, 'guinevere'), { action: 'guanyinMirror', skip: true });
  return g;
}

function complete(game: GameState, failed = false) {
  let g = depart(game, teamFor(game, failed));
  let remainingFailures = failed ? 1 : 0;
  for (const id of g.rounds.at(-1)!.team) {
    const success = !(remainingFailures && teamOf(g.roles[id]) === 'red');
    if (!success) remainingFailures--;
    g = act(g, id, 'missionVote', { success });
  }
  return g;
}

function thirdMission(count: number, failed = false) {
  return complete(complete(fixture(count), failed), failed);
}

test('classic audit: 8–12 players keep inspection and ally receipts private and can finish the next mission', () => {
  for (const count of [8, 9, 10, 11, 12]) {
    let g = thirdMission(count, true);
    const priest = who(g, 'percival'), loyal = who(g, 'loyal'), demon = who(g, 'assassin');
    assert.equal(projectGame(g, priest).self!.treasures!.tinStaff!.available, true);
    g = use(g, priest, { action: 'tinStaff', targetId: demon });
    g = use(g, loyal, { action: 'jinguSeal' });
    assert.deepEqual(projectGame(g, priest).self!.treasures!.tinStaff!.result, { targetId: demon, team: 'red' });
    assert.equal(projectGame(g, priest).self!.treasures!.jinguAllyId, loyal);
    for (const p of g.players.filter(p => p.id !== priest && p.id !== loyal)) {
      assert.equal(projectGame(g, p.id).self!.treasures!.tinStaff, undefined);
      assert.equal(projectGame(g, p.id).self!.treasures!.jinguAllyId, undefined);
    }
    assert.equal(projectGame(g).self, undefined);
    assert.throws(() => use(g, priest, { action: 'tinStaff', targetId: demon }), /ALREADY_USED/);
    assert.throws(() => use(g, loyal, { action: 'jinguSeal' }), /ALREADY_USED/);
    g = complete(g);
    assert.equal(g.phase, 'proposing');
    assert.equal(g.mission, 4);
    assert.equal(projectGame(g, priest).self!.treasures!.jinguAllyId, loyal);
  }
});

test('classic audit: human bag lasts through rejected proposals, expires next mission and never blocks legal replacement', () => {
  for (const count of [8, 9, 10, 11, 12]) {
    let g = thirdMission(count, true);
    const target = ids(g).find(id => id !== captain(g))!;
    const caster = who(g, 'mordred');
    const initial = [target, ...ids(g).filter(id => id !== target)].slice(0, projectGame(g).missionSizes[2]);
    g = act(g, captain(g), 'updateTeamDraft', { playerIds: initial, direction: 'counterclockwise' });
    g = use(g, caster, { action: 'humanBag', targetId: target });
    assert.equal(g.draftTeam!.playerIds.includes(target), false);
    assert.equal(g.draftTeam!.direction, 'counterclockwise');
    g = depart(g, teamFor(g), false);
    assert.equal(g.phase, 'proposing');
    assert.equal(projectGame(g).humanBagBannedPlayerId, target);
    assert.throws(() => act(g, captain(g), 'updateTeamDraft', { playerIds: [target], direction: 'clockwise' }), /PLAYER_BANNED_BY_HUMAN_BAG/);
    assert.throws(() => use(g, caster, { action: 'humanBag', targetId: ids(g).find(id => id !== captain(g))! }), /ALREADY_USED/);
    g = complete(g);
    assert.equal(g.mission, 4);
    assert.equal(projectGame(g).humanBagBannedPlayerId, undefined);
    g = act(g, captain(g), 'updateTeamDraft', { playerIds: [target], direction: 'clockwise' });
    assert.deepEqual(g.draftTeam!.playerIds, [target]);
  }
});

test('classic audit: bamboo captain replacement with a human-bag ban preserves a playable nomination', t => {
  t.mock.method(Math, 'random', () => 0);
  for (const count of [9, 10, 11, 12]) {
    let g = thirdMission(count, true);
    const target = ids(g).find(id => id !== captain(g))!;
    g = use(g, who(g, 'mordred'), { action: 'humanBag', targetId: target });
    const oldCaptain = captain(g);
    g = act(g, captain(g), 'proposeTeam', { playerIds: teamFor(g), direction: 'counterclockwise' });
    g = use(g, who(g, 'guinevere'), { action: 'bambooLots' });
    assert.notEqual(captain(g), oldCaptain);
    assert.equal(g.phase, 'proposing');
    assert.equal(g.draftTeam, undefined);
    assert.equal(projectGame(g).humanBagBannedPlayerId, target);
    g = depart(g, teamFor(g));
    assert.equal(g.phase, 'mission');
    assert.equal(g.rounds.at(-1)!.team.includes(target), false);
  }
});

test('classic audit: banana fan can be cancelled and waits through rejection without consuming its charge', () => {
  for (const count of [10, 11, 12]) {
    let g = fixture(count);
    const caster = who(g, 'oberon');
    g = use(g, caster, { action: 'bananaFan', armed: true });
    g = use(g, caster, { action: 'bananaFan', armed: false });
    assert.equal(g.treasuresState!.bananaFan!.armed, false);
    assert.equal(g.treasuresState!.bananaFan!.used, false);
    g = use(g, caster, { action: 'bananaFan', armed: true });
    g = depart(g, teamFor(g), false);
    assert.equal(g.phase, 'proposing');
    assert.equal(g.treasuresState!.bananaFan!.armed, true);
    assert.equal(g.treasuresState!.bananaFan!.used, false);
    g = depart(g);
    assert.equal(g.phase, 'mission');
    assert.equal(g.treasuresState!.bananaFan!.used, true);
    assert.equal(g.treasuresState!.bananaFan!.armed, false);
    assert.throws(() => use(g, caster, { action: 'bananaFan', armed: true }), /ALREADY_USED/);
    const currentTeam = g.rounds.at(-1)!.team;
    assert.equal(new Set(currentTeam).size, currentTeam.length);
    for (const id of currentTeam) g = act(g, id, 'missionVote', { success: true });
    assert.equal(g.mission, 2);
    assert.equal(g.phase, 'proposing');
    assert.equal(g.bananaFanNotice, undefined);
  }
});

test('classic audit: banana fan does not bring a human-bag banned player into the expedition', t => {
  t.mock.method(Math, 'random', () => 0);
  for (const count of [10, 11, 12]) {
    let g = thirdMission(count, true);
    const target = ids(g).find(id => id !== captain(g))!;
    g = use(g, who(g, 'mordred'), { action: 'humanBag', targetId: target });
    const team = teamFor(g);
    // Ensure the banned member is the first off-team random candidate.
    g.players = [...g.players.filter(p => p.id === target), ...g.players.filter(p => p.id !== target)];
    g = act(g, captain(g), 'updateTeamDraft', { playerIds: team, direction: 'counterclockwise' });
    g = use(g, who(g, 'oberon'), { action: 'bananaFan', armed: true, targetId: team[0] });
    g = depart(g, team);
    assert.equal(g.phase, 'mission');
    assert.equal(g.rounds.at(-1)!.team.includes(target), false, `${count}: random replacement must respect the active ban`);
    assert.equal(g.rounds.at(-1)!.team.includes(team[0]), false);
    assert.equal(g.rounds.at(-1)!.team.length, team.length);
  }
});

test('classic audit: a brawl match rejects legacy classic treasure commands before they mutate game state', () => {
  const g = complete(complete(fixture(12, { brawlModeEnabled: true }), true), true);
  const caster = who(g, 'percival');
  const target = who(g, 'minion');
  assert.ok(g.brawl);
  assert.equal(projectGame(g, caster).self!.treasures!.enabled, false);
  assert.throws(() => use(g, caster, { action: 'tinStaff', targetId: target }), /TREASURES_DISABLED/);
  assert.throws(() => use(g, who(g, 'loyal'), { action: 'jinguSeal' }), /TREASURES_DISABLED/);
  assert.equal(g.treasuresState, undefined);
});

test('classic audit: v7 human bag is available only on missions 3 and 4 while legacy saved rules remain playable', () => {
  for (const count of [8, 9, 10, 11, 12]) {
    const missionThree = thirdMission(count, true);
    const missionFour = complete(missionThree);
    const missionFive = complete(missionFour);
    assert.equal(missionFive.mission, 5);
    for (const g of [missionThree, missionFour]) {
      const caster = who(g, 'mordred'), target = ids(g).find(id => id !== captain(g))!;
      assert.equal(projectGame(g, caster).self!.treasures!.humanBag!.available, true);
      assert.doesNotThrow(() => use(g, caster, { action: 'humanBag', targetId: target }));
    }
    const caster = who(missionFive, 'mordred'), target = ids(missionFive).find(id => id !== captain(missionFive))!;
    assert.equal(projectGame(missionFive, caster).self!.treasures!.humanBag!.available, false);
    assert.throws(() => use(missionFive, caster, { action: 'humanBag', targetId: target }), /TREASURE_UNAVAILABLE/);
    for (const version of ['standard-no-lancelot-v5', 'standard-no-lancelot-v6']) {
      const saved = { ...missionFive, rulesetVersion: version, settings: { ...missionFive.settings, guardianPerksEnabled: false } };
      assert.equal(projectGame(saved, caster).self!.treasures!.humanBag!.available, true);
      assert.doesNotThrow(() => use(saved, caster, { action: 'humanBag', targetId: target }));
    }
  }
});

test('classic audit: v7 rejects retired Guanyin actions, while saved pre-v7 mirror and hair effects remain supported', () => {
  for (const count of [9, 10, 11, 12]) {
    const g = depart(thirdMission(count, true));
    const caster = who(g, 'guinevere');
    assert.equal(projectGame(g, caster).self!.treasures!.savingHair, undefined);
    assert.throws(() => use(g, caster, { action: 'savingHair' }), /INVALID_TREASURE_ACTION/);
    const fakeWindow = { ...g, phase: 'guanyin_window' as const };
    const target = g.rounds.at(-1)!.team.find(id => id !== caster)!;
    assert.throws(() => use(fakeWindow, caster, { action: 'guanyinMirror', targetId: target }), /INVALID_TREASURE_ACTION/);
    const legacy = { ...g, rulesetVersion: 'standard-no-lancelot-v5' };
    const savedHair = use(legacy, caster, { action: 'savingHair' });
    assert.equal(savedHair.treasuresState!.savingHair!.armedMission, 3);
    const legacyWindow = { ...legacy, phase: 'guanyin_window' as const };
    assert.equal(use(legacyWindow, caster, { action: 'guanyinMirror', targetId: target }).phase, 'mission');
    assert.throws(() => use(legacy, caster, { action: 'bambooLots' }), /INVALID_TREASURE_ACTION/);
  }
});

test('classic audit: persisted pre-v7 saving hair still settles one failure without changing submitted cards', () => {
  for (const count of [9, 10, 11, 12]) {
    let g = thirdMission(count, true);
    g.rulesetVersion = 'standard-no-lancelot-v5';
    g.settings.guardianPerksEnabled = false;
    g = depart(g, teamFor(g, true));
    const caster = who(g, 'guinevere');
    g = use(g, caster, { action: 'savingHair' });
    const red = g.rounds.at(-1)!.team.find(id => teamOf(g.roles[id]) === 'red')!;
    for (const id of g.rounds.at(-1)!.team) g = act(g, id, 'missionVote', { success: id !== red });
    assert.equal(g.rounds.at(-1)!.result!.passed, true);
    assert.equal(g.rounds.at(-1)!.result!.savingHairSaved, true);
    assert.equal(g.rounds.at(-1)!.result!.failures, 0);
    assert.equal(g.rounds.at(-1)!.result!.cards![red], false, 'settlement must preserve the actual submitted card for replay');
    assert.equal(g.mission, 4);
    assert.equal(g.phase, 'proposing');
    assert.throws(() => use(g, caster, { action: 'savingHair' }), /ALREADY_USED/);
  }
});

test('classic audit: all six current treasures reject wrong owners, disabled switches and unsupported player counts without state mutation', () => {
  const payloads: Array<[Treasure, string]> = [
    [{ action: 'tinStaff', targetId: 'target' }, 'NOT_PERCIVAL'],
    [{ action: 'bambooLots' }, 'NOT_GUINEVERE'],
    [{ action: 'humanBag', targetId: 'target' }, 'NOT_MORDRED'],
    [{ action: 'jinguSeal' }, 'NOT_LOYAL'],
    [{ action: 'bananaFan', armed: true }, 'NOT_OBERON'],
    [{ action: 'heartBell', targetId: 'target', advice: 'protect' }, 'NOT_MINION'],
  ];
  const enabled = thirdMission(12, true);
  const before = structuredClone(enabled);
  for (const [payload, code] of payloads) {
    assert.throws(() => use(enabled, who(enabled, 'merlin'), payload), { message: code });
    assert.deepEqual(enabled, before);
  }
  for (const count of [5, 6, 7, 8, 9, 10, 11, 12]) for (const enabledFlag of [false, true]) {
    if (count >= 8 && enabledFlag) continue;
    const g = fixture(count, { treasuresEnabled: enabledFlag });
    for (const [payload] of payloads) {
      assert.throws(() => use(g, ids(g)[0], payload), { message: 'TREASURES_DISABLED' });
      assert.equal(projectGame(g, ids(g)[0]).self!.treasures!.enabled, false);
    }
  }
});

test('classic audit: v7 banana fan cannot arm after the last expedition, but can cancel an existing charge', () => {
  for (const count of [10, 11, 12]) {
    let g = complete(complete(complete(fixture(count))));
    const caster = who(g, 'oberon');
    assert.equal(g.phase, 'assassination');
    assert.equal(projectGame(g, caster).self!.treasures!.bananaFan!.available, false);
    assert.throws(() => use(g, caster, { action: 'bananaFan', armed: true }), /WRONG_PHASE/);
    // Inspection remains useful before the assassin commits, so this must not be a blanket treasure lock.
    assert.doesNotThrow(() => use(g, who(g, 'percival'), { action: 'tinStaff', targetId: who(g, 'assassin') }));

    g = depart(complete(complete(fixture(count))));
    g = use(g, caster, { action: 'bananaFan', armed: true });
    for (const id of g.rounds.at(-1)!.team) g = act(g, id, 'missionVote', { success: true });
    assert.equal(g.phase, 'assassination');
    assert.equal(g.treasuresState!.bananaFan!.armed, true);
    assert.equal(projectGame(g, caster).self!.treasures!.bananaFan!.available, true, 'an existing charge can still be cancelled');
    g = use(g, caster, { action: 'bananaFan', armed: false });
    assert.equal(g.treasuresState!.bananaFan!.armed, false);
    assert.equal(projectGame(g, caster).self!.treasures!.bananaFan!.available, false);

    const savedLegacy = { ...g, rulesetVersion: 'standard-no-lancelot-v6', settings: { ...g.settings, guardianPerksEnabled: false } };
    assert.equal(projectGame(savedLegacy, caster).self!.treasures!.bananaFan!.available, true);
    assert.doesNotThrow(() => use(savedLegacy, caster, { action: 'bananaFan', armed: true }));
  }
});

test('classic audit: explicit fan targets must belong to this nomination rather than the previous mission', () => {
  for (const count of [10, 11, 12]) {
    let g = complete(fixture(count));
    const caster = who(g, 'oberon');
    const oldTarget = g.rounds.at(-1)!.team[0];
    assert.equal(g.phase, 'proposing');
    assert.throws(() => use(g, caster, { action: 'bananaFan', armed: true, targetId: oldTarget }), /INVALID_TARGET/);
    assert.equal(g.treasuresState!.bananaFan, undefined);

    const size = projectGame(g).missionSizes[g.mission - 1];
    const team = ids(g).filter(id => id !== oldTarget).slice(0, size);
    g = act(g, captain(g), 'updateTeamDraft', { playerIds: team, direction: 'counterclockwise' });
    assert.throws(() => use(g, caster, { action: 'bananaFan', armed: true, targetId: oldTarget }), /INVALID_TARGET/);
    assert.equal(g.treasuresState!.bananaFan, undefined);
    g = use(g, caster, { action: 'bananaFan', armed: true, targetId: team[0] });
    assert.equal(g.treasuresState!.bananaFan!.targetId, team[0]);
    assert.equal(g.treasuresState!.bananaFan!.used, false);
    g = use(g, caster, { action: 'bananaFan', armed: false });
    assert.equal(g.treasuresState!.bananaFan!.armed, false);
    assert.equal(g.treasuresState!.bananaFan!.targetId, undefined);
    g = use(g, caster, { action: 'bananaFan', armed: true, targetId: team[0] });
    g = depart(g, team);
    assert.equal(g.rounds.at(-1)!.team.includes(team[0]), false);
    assert.equal(g.treasuresState!.bananaFan!.used, true);

    const modernAutomatic = use(complete(fixture(count)), caster, { action: 'bananaFan', armed: true });
    assert.equal(modernAutomatic.treasuresState!.bananaFan!.armed, true, 'omitted target keeps the supported automatic mode');
    const legacy = { ...complete(fixture(count)), rulesetVersion: 'standard-no-lancelot-v6' };
    const legacyAutomatic = use(legacy, caster, { action: 'bananaFan', armed: true });
    assert.equal(legacyAutomatic.treasuresState!.bananaFan!.armed, true);
    const departedLegacy = depart(legacyAutomatic);
    assert.equal(departedLegacy.treasuresState!.bananaFan!.used, true);
  }
});
