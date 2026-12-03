import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultBrawlSettings, type TeamBallot } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, captain, createGame, doubleVotePlayerIds, projectGame, transition, type GameState } from '../src/index.js';

const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1, nickname: `仙友${i + 1}` }));
const online = players.map(player => player.id);
const firstTeam = ['p1', 'p2', 'p3', 'p4'];

function assign(game: GameState, playerId: string, roleId: string) {
  const role = BRAWL_ROLE_REGISTRY[roleId];
  const previous = game.brawl!.playerStates![playerId];
  const existing = Object.values(game.brawl!.playerStates!).find(player => player.userId !== playerId && player.roleId === roleId);
  if (existing && previous) {
    existing.roleId = previous.roleId; existing.camp = previous.camp;
    game.brawlRoles![existing.userId] = previous.roleId;
    game.roles[existing.userId] = previous.camp === 'blue' ? 'loyal' : 'minion';
  }
  game.roles[playerId] = role.camp === 'blue' ? 'loyal' : 'minion';
  game.brawlRoles![playerId] = roleId;
  game.brawl!.playerStates![playerId] = { userId: playerId, seat: Number(playerId.slice(1)), roleId, camp: role.camp, skillUsed: false };
}

function fixture(roleId = 'zhu_bajie') {
  const game = createGame('vote-interactions', players, {
    ...defaultBrawlSettings, playerCount: 10, captainMode: 'seat_order', brawlOrdealsEnabled: false, earlyAssassinationEnabled: false,
  }, values => values, { randomBelow: () => 0n });
  game.phase = 'proposing'; game.mission = 2; game.confirmed = [...online];
  game.captainOrder = [...online]; game.captainIndex = 0;
  game.draftTeam = { playerIds: [...firstTeam], direction: 'counterclockwise' };
  assign(game, 'p5', roleId);
  return game;
}

const cast = (game: GameState, userId: string, skillId: string, targetPlayerId?: string) => transition(game, userId, {
  type: 'brawlCommand', payload: { action: 'useSkill', skillId, targetPlayerId },
}, online);

function startVote(game: GameState, team = firstTeam) {
  game = transition(game, captain(game), { type: 'proposeTeam', payload: { playerIds: team, direction: 'counterclockwise' } }, online);
  return transition(game, captain(game), { type: 'startTeamVote', payload: {} }, online);
}

function finishVote(game: GameState, ballot: (id: string) => TeamBallot) {
  for (const id of online) if (!(id in game.teamVotes)) game = transition(game, id, { type: 'teamVote', payload: { approve: ballot(id) } }, online);
  return game;
}

test('Bajie cannot manufacture an approval when every submitted ballot is an abstention', () => {
  let game = cast(fixture(), 'p5', 'daoda_yipa');
  game = finishVote(startVote(game), () => 'abstain');
  const vote = game.rounds.at(-1)!.vote!;
  assert.equal(vote.approvals, 0);
  assert.equal(vote.rejections, 0);
  assert.equal(vote.abstentions, 10);
  assert.equal(vote.passed, false);
  assert.equal(game.phase, 'proposing');
  assert.equal(game.brawl!.zhubajieDaodaArmed, false);
  assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, /没有.*反对票|无.*反对票/);
});

test('Bajie still reverses an existing rejection and can turn a tied ballot into a launch', () => {
  let game = cast(fixture(), 'p5', 'daoda_yipa');
  game = finishVote(startVote(game), id => Number(id.slice(1)) <= 5);
  const vote = game.rounds.at(-1)!.vote!;
  assert.equal(vote.approvals, 6);
  assert.equal(vote.rejections, 4);
  assert.equal(vote.passed, true);
  assert.equal(game.phase, 'mission');
  assert.equal(game.brawl!.zhubajieDaodaArmed, false);
  assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, /反转.*赞成.*通过/);
});

for (const [role, skill, field] of [
  ['zhu_bajie', 'daoda_yipa', 'zhubajieDaodaArmed'],
  ['sha_wujing', 'xiangyao_baozhang', 'shawujingBaozhangArmed'],
] as const) test(`${role}: a naturally accepted ballot ends this ballot's unused reserve effect`, () => {
  let game = cast(fixture(role), 'p5', skill);
  game = finishVote(startVote(game), () => true);
  assert.equal(game.phase, 'mission');
  assert.equal(game.brawl![field], false);
  assert.equal(game.brawl!.playerStates!.p5.skillUsed, true);
  const feedback = projectGame(game, 'p5').selfBrawl!.generalFeedback!;
  assert.match(feedback, /本次表决.*通过.*无需/);
  assert.doesNotMatch(feedback, /已蓄势|后续组队/);
});

const cancellations = [
  ['zhenyuan_daxian', 'xiuli_qiankun'],
  ['qingmao_shizi', 'dakou_tuntian'],
  ['zhizhu_jing', 'pansi_jiejian'],
  ['rulai_fozu', 'wuxingshan_zhang'],
] as const;

for (const [role, skill] of cancellations) {
  test(`${role}: cancelling an active ballot does not carry double votes or suppression to its replacement`, () => {
    let game = fixture('nezha');
    assign(game, 'p6', 'yinjiao_dawang'); assign(game, 'p7', role);
    game = cast(game, 'p5', 'santou_liubi');
    game = cast(game, 'p6', 'yishan_yading', 'p10');
    game = startVote(game);
    game = transition(game, 'p1', { type: 'teamVote', payload: { approve: true } }, online);
    game = cast(game, 'p7', skill, skill === 'xiuli_qiankun' ? undefined : 'p2');
    assert.equal(game.phase, 'proposing');
    assert.deepEqual(doubleVotePlayerIds(game.brawl!), []);
    assert.equal(game.brawl!.yishanTargetId, undefined);
    assert.equal(game.brawl!.playerStates!.p5.skillUsed, true);
    assert.equal(game.brawl!.playerStates!.p6.skillUsed, true);
    const replacement = ['p1', 'p3', 'p4', 'p8'];
    game = startVote(game, replacement);
    assert.equal('p10' in game.teamVotes, false, 'old Silver Horn target must regain their ballot');
    game = finishVote(game, () => true);
    assert.equal(game.rounds.at(-1)!.vote!.passed, true);
    assert.equal(game.rounds.at(-1)!.vote!.approvals, role === 'rulai_fozu' ? 9 : 10);
  });

  test(`${role}: changing a draft before voting preserves the pending first-ballot effects`, () => {
    let game = fixture('nezha');
    assign(game, 'p6', 'yinjiao_dawang'); assign(game, 'p7', role);
    game = cast(game, 'p5', 'santou_liubi');
    game = cast(game, 'p6', 'yishan_yading', 'p10');
    game = cast(game, 'p7', skill, skill === 'xiuli_qiankun' ? undefined : 'p2');
    assert.equal(game.phase, 'proposing');
    assert.deepEqual(doubleVotePlayerIds(game.brawl!), ['p5']);
    assert.equal(game.brawl!.yishanTargetId, 'p10');
  });
}

for (const [role, skill, field] of [
  ['zhu_bajie', 'daoda_yipa', 'zhubajieDaodaArmed'],
  ['sha_wujing', 'xiangyao_baozhang', 'shawujingBaozhangArmed'],
] as const) test(`${role}: sleeve cancellation ends an already-started ballot's reserve effect`, () => {
  let game = fixture(role);
  assign(game, 'p7', 'zhenyuan_daxian');
  game = cast(game, 'p5', skill);
  game = startVote(game);
  game = cast(game, 'p7', 'xiuli_qiankun');
  assert.equal(game.phase, 'proposing');
  assert.equal(game.brawl![field], false);
  assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, /撤队|取消/);
});

for (const [random, passed, description] of [[0.1, true, 'hit'], [0.9, false, 'miss']] as const) {
  test(`Sha private receipt distinguishes a ${description} on the current rejected ballot`, () => {
    let game = cast(fixture('sha_wujing'), 'p5', 'xiangyao_baozhang');
    const original = Math.random;
    try {
      Math.random = () => random;
      game = finishVote(startVote(game), () => false);
    } finally { Math.random = original; }
    assert.equal(game.rounds.at(-1)!.vote!.passed, passed);
    assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, passed ? /命中.*反转.*通过/ : /未命中.*未能反转/);
    assert.equal(game.brawl!.shawujingBaozhangArmed, false);
  });
}

test('Bajie explains a real flipped rejection that still leaves the ballot tied', () => {
  let game = cast(fixture(), 'p5', 'daoda_yipa');
  game = finishVote(startVote(game), id => Number(id.slice(1)) <= 4);
  assert.equal(game.rounds.at(-1)!.vote!.approvals, 5);
  assert.equal(game.rounds.at(-1)!.vote!.rejections, 5);
  assert.equal(game.rounds.at(-1)!.vote!.passed, false);
  assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, /反转.*仍未通过/);
});

for (const [role, skill] of [['zhu_bajie', 'daoda_yipa'], ['sha_wujing', 'xiangyao_baozhang']] as const) {
  test(`${role}: restored reserve effects explain when a forced launch skips voting`, () => {
    let game = cast(fixture(role), 'p5', skill);
    game.rejectionCount = 2;
    game = startVote(game);
    assert.equal(game.phase, 'mission');
    assert.equal(game.rounds.at(-1)!.vote!.forced, true);
    assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, /强制.*跳过.*蓄力.*结束/);
  });
}

test('Sha miss receipt does not claim the ballot failed when Bajie subsequently saves it', () => {
  let game = fixture('sha_wujing'); assign(game, 'p6', 'zhu_bajie');
  game = cast(game, 'p5', 'xiangyao_baozhang'); game = cast(game, 'p6', 'daoda_yipa');
  const original = Math.random;
  try {
    Math.random = () => 0.9;
    game = finishVote(startVote(game), id => Number(id.slice(1)) <= 5);
  } finally { Math.random = original; }
  assert.equal(game.rounds.at(-1)!.vote!.passed, true);
  assert.doesNotMatch(projectGame(game, 'p5').selfBrawl!.generalFeedback!, /本次表决未通过/);
});
