import { reportFailureCount } from '../src/brawl-skills.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultBrawlSettings, type GameView } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, captain, createGame, doubleVotePlayerIds, getEffectiveSkillRole, projectGame, resolveMissionSkillEffects, transition, type GameState } from '../src/index.js';

const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1, nickname: `仙友${i + 1}` }));
const online = players.map(player => player.id);
const passive = new Set(['sun_wukong', 'tang_seng', 'erlang_shen', 'hong_haier', 'liuer_mihou', 'laoshu_jing']);
const activeRoles = Object.values(BRAWL_ROLE_REGISTRY).filter(role => !passive.has(role.id));

function fixture(roleId: string, phase: GameView['phase'] = 'proposing') {
  const game = createGame('brawl-runtime-audit', players, {
    ...defaultBrawlSettings, playerCount: 10, captainMode: 'seat_order', brawlOrdealsEnabled: false, earlyAssassinationEnabled: false,
  }, values => values, { randomBelow: () => 0n });
  game.phase = phase;
  game.mission = 2;
  game.captainOrder = [...online];
  game.captainIndex = 0;
  game.confirmed = [...online];
  game.draftTeam = { playerIds: ['p1', 'p2', 'p3', 'p4'], direction: 'counterclockwise' };
  game.rounds = [{ number: 1, mission: 2, captainId: 'p1', team: ['p1', 'p2', 'p3', 'p4'], direction: 'counterclockwise' }];
  assign(game, 'p5', roleId);
  return game;
}

function assign(game: GameState, playerId: string, roleId: string) {
  const role = BRAWL_ROLE_REGISTRY[roleId];
  const existing = Object.values(game.brawl!.playerStates!).find(player => player.userId !== playerId && player.roleId === roleId);
  const previous = game.brawl!.playerStates![playerId];
  if (existing && previous) {
    existing.roleId = previous.roleId;
    existing.camp = previous.camp;
    game.brawlRoles![existing.userId] = previous.roleId;
    game.roles[existing.userId] = previous.camp === 'blue' ? 'loyal' : 'minion';
  }
  game.brawl!.playerStates![playerId] = {
    userId: playerId, seat: Number(playerId.slice(1)), roleId, camp: role.camp, skillUsed: false,
  };
  game.brawlRoles![playerId] = roleId;
  game.roles[playerId] = role.camp === 'blue' ? 'loyal' : 'minion';
}

function cast(game: GameState, userId: string, skillId: string, targetPlayerId?: string) {
  return transition(game, userId, { type: 'brawlCommand', payload: { action: 'useSkill', skillId, targetPlayerId } }, online);
}

test('all 24 active brawl skills stay unavailable during the protected deal countdown', () => {
  for (const role of activeRoles) {
    const game = fixture(role.id, 'dealing');
    const view = projectGame(game, 'p5');
    assert.equal(view.self, undefined, role.id);
    assert.equal(view.selfBrawl, undefined, role.id);
    assert.throws(() => cast(game, 'p5', role.skill.skillId, role.skill.actionType === 'target_player' ? 'p2' : undefined),
      { message: 'DEAL_PENDING' }, role.id);
  }
});

test('Five Finger Mountain does not add an undocumented spellcasting ban to an otherwise legal skill', () => {
  let game = fixture('jinchi_dapeng');
  assign(game, 'p6', 'rulai_fozu');
  game = cast(game, 'p6', 'wuxingshan_zhang', 'p5');
  assert.equal(game.brawl!.imprisonedTargetId, 'p5');
  assert.equal(projectGame(game, 'p5').selfBrawl?.skillControl?.canCast, true);
  game = cast(game, 'p5', 'yuncheng_wanli');
  assert.equal(game.brawl!.secrets?.dapengArmed, true);
  assert.equal(game.brawl!.playerStates!.p5.skillUsed, true);
});

test('Nezha and Niu Mowang each retain their own double vote when both skills are cast', () => {
  let game = fixture('nezha');
  assign(game, 'p6', 'niu_mowang');
  game = cast(game, 'p5', 'santou_liubi');
  game = cast(game, 'p6', 'pingtian_handi');
  assert.deepEqual(projectGame(game, 'p9').brawl?.doubleVoteUserIds, ['p5', 'p6']);
  game.phase = 'discussion';
  game = transition(game, captain(game), { type: 'startTeamVote', payload: {} }, online);
  // Five approve, five reject; one doubled vote on each side must remain a tie.
  const approves = new Set(['p1', 'p2', 'p3', 'p4', 'p6']);
  for (const id of online) game = transition(game, id, { type: 'teamVote', payload: { approve: approves.has(id) } }, online);
  assert.equal(game.rounds.at(-1)!.vote!.approvals, 6);
  assert.equal(game.rounds.at(-1)!.vote!.rejections, 6);
  assert.equal(game.rounds.at(-1)!.vote!.passed, false);
  assert.equal(game.phase, 'proposing');
});

test('one-ballot double weighting and Silver Horn suppression expire before the next proposal', () => {
  let game = fixture('nezha');
  assign(game, 'p6', 'yinjiao_dawang');
  game = cast(game, 'p5', 'santou_liubi');
  game = cast(game, 'p6', 'yishan_yading', 'p7');
  game.phase = 'discussion';
  game = transition(game, captain(game), { type: 'startTeamVote', payload: {} }, online);
  for (const id of online) {
    if (!(id in game.teamVotes)) game = transition(game, id, { type: 'teamVote', payload: { approve: false } }, online);
  }
  assert.equal(game.phase, 'proposing');
  assert.equal(game.brawl!.doubleVoteUserId, undefined);
  assert.equal(game.brawl!.yishanTargetId, undefined);
  const nextCaptain = captain(game);
  game = transition(game, nextCaptain, { type: 'proposeTeam', payload: { playerIds: ['p1', 'p2', 'p3', 'p4'], direction: 'clockwise' } }, online);
  game = transition(game, nextCaptain, { type: 'startTeamVote', payload: {} }, online);
  assert.equal('p7' in game.teamVotes, false);
  for (const id of online) game = transition(game, id, { type: 'teamVote', payload: { approve: true } }, online);
  assert.equal(game.rounds.at(-1)!.vote!.approvals, 10);
  assert.equal(game.phase, 'mission');
});

test('active controls and authoritative phase checks agree for all roles across play phases', () => {
  const phases: GameView['phase'][] = ['role_reveal', 'proposing', 'discussion', 'team_vote', 'mission', 'assassination'];
  for (const role of Object.values(BRAWL_ROLE_REGISTRY)) for (const phase of phases) {
    const game = fixture(role.id, phase);
    const control = projectGame(game, 'p5').selfBrawl?.skillControl;
    if (!control?.canCast) {
      const target = role.skill.actionType === 'target_player' ? 'p2' : undefined;
      assert.throws(() => cast(game, 'p5', role.skill.skillId, target),
        { message: passive.has(role.id) ? 'INVALID_SKILL' : 'WRONG_PHASE' }, `${role.id}/${phase}`);
      continue;
    }
    const target = control.requiresTarget ? control.targetOptions?.find(option => !option.disabled)?.playerId : undefined;
    assert.ok(!control.requiresTarget || target, `${role.id}/${phase} requires a reachable target`);
    const next = cast(game, 'p5', role.skill.skillId, target);
    assert.equal(next.brawl!.playerStates!.p5.skillUsed, true, `${role.id}/${phase}`);
    assert.throws(() => cast(next, 'p5', role.skill.skillId, target), { message: 'SKILL_ALREADY_USED' }, `${role.id}/${phase}`);
  }
});

test('small-game bonus skills never duplicate another live primary or bonus skill across 5-8 player deals', () => {
  const original = Math.random;
  try {
    for (let count = 5; count <= 8; count++) for (let seed = 1; seed <= 100; seed++) {
      let state = seed;
      Math.random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 0x100000000);
      const roster = players.slice(0, count);
      const game = createGame(`bonus-${count}-${seed}`, roster, {
        ...defaultBrawlSettings, playerCount: count, brawlOrdealsEnabled: false,
      }, values => values, { randomBelow: () => 0n });
      const states = Object.values(game.brawl!.playerStates!);
      const bonus = states.filter(player => player.bonusRoleId);
      assert.equal(bonus.length, 4, `${count}p seed ${seed}`);
      const effectiveSkills = states.map(player => getEffectiveSkillRole(player)!.skill.skillId);
      assert.equal(new Set(effectiveSkills).size, count, `${count}p seed ${seed} duplicates an effective skill`);
      const primaries = new Set(states.map(player => player.roleId));
      for (const player of bonus) assert.equal(primaries.has(player.bonusRoleId!), false);
    }
  } finally { Math.random = original; }
});

test('legacy and concurrent double-vote snapshots merge without duplicate weights', () => {
  assert.deepEqual(doubleVotePlayerIds({ doubleVoteUserId: 'p5' }), ['p5']);
  assert.deepEqual(doubleVotePlayerIds({ doubleVoteUserIds: ['p5', 'p6', 'p5'], doubleVoteUserId: 'p6' }), ['p5', 'p6']);
});

for (const role of activeRoles) test(`${role.id}: activation changes the intended state and the roster can still vote and resolve a mission`, () => {
  let game = fixture(role.id);
  const originalRandom = Math.random;
  try {
    Math.random = () => 0.1;
    game = cast(game, 'p5', role.skill.skillId, role.skill.actionType === 'target_player' ? 'p2' : undefined);
    const brawl = game.brawl!, secrets = brawl.secrets!;
    switch (role.id) {
      case 'rulai_fozu': assert.equal(brawl.imprisonedTargetId, 'p2'); break;
      case 'yuhuang_dadi': assert.equal(brawl.yuhuangYuzhiArmed, true); break;
      case 'wangmu_niangniang': assert.equal(brawl.taoshouActive, true); break;
      case 'taishang_laojun': assert.equal(brawl.laojunZhuoActive, true); break;
      case 'puti_zhushi': assert.ok(secrets.letters?.find(l => l.author === 'puti')?.seats); break;
      case 'guanyin_pusa': assert.equal(secrets.guanyinGanluTargetId, 'p2'); break;
      case 'zhenyuan_daxian': assert.equal(captain(game), 'p2'); assert.equal(game.rejectionCount, 0); break;
      case 'nezha': case 'niu_mowang': assert.ok(doubleVotePlayerIds(brawl).includes('p5')); break;
      case 'li_tianwang': assert.deepEqual(secrets.zhaoyaoResult?.teamPlayerIds, ['p1', 'p2', 'p3', 'p4']); break;
      case 'zhu_bajie': assert.equal(brawl.zhubajieDaodaArmed, true); assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, /本次组队表决/); break;
      case 'sha_wujing': assert.equal(brawl.shawujingBaozhangArmed, true); assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, /本次组队表决/); break;
      case 'bai_longma': assert.equal(brawl.extraSeatLimit, 1); break;
      case 'bai_gujing': assert.equal(secrets.baiguLijianArmed, true); break;
      case 'zhizhu_jing': assert.equal(brawl.zhizhuBannedTargetId, 'p2'); break;
      case 'yutu_jing': assert.equal(secrets.yutuMihunTargetId, 'p2'); break;
      case 'tieshan_gongzhu': assert.ok(secrets.tieshanSecret); break;
      case 'huangmei_laoguai': assert.ok(secrets.letters?.find(l => l.author === 'huangmei')?.seats.includes(2)); break;
      case 'jinjiao_dawang': assert.equal(secrets.jinjiaoHuluTargetId, 'p2'); break;
      case 'yinjiao_dawang': assert.equal(brawl.yishanTargetId, 'p2'); break;
      case 'huangfeng_guai': assert.ok(secrets.huangfengSecret); break;
      case 'baiyan_mojun': assert.equal(secrets.baiyanDuchaTargetId, 'p2'); break;
      case 'qingmao_shizi': assert.equal(brawl.qingshiTuntianTargetId, 'p2'); break;
      case 'jinchi_dapeng': assert.equal(secrets.dapengArmed, true); break;
      default: assert.fail(`Missing effect assertion for ${role.id}`);
    }
    assert.equal(projectGame(game, 'p9').brawl?.secrets, undefined, 'private effects stay hidden from bystanders');
    const roster = role.id === 'bai_longma' ? ['p1', 'p3', 'p4', 'p6', 'p7'] : ['p1', 'p3', 'p4', 'p6'];
    game = transition(game, captain(game), { type: 'proposeTeam', payload: { playerIds: roster, direction: 'counterclockwise' } }, online);
    assert.equal(game.phase, 'discussion');
    game = transition(game, captain(game), { type: 'startTeamVote', payload: {} }, online);
    for (const id of online) if (!(id in game.teamVotes)) game = transition(game, id, { type: 'teamVote', payload: { approve: true } }, online);
    assert.equal(game.phase, 'mission');
    for (const id of roster) game = transition(game, id, { type: 'missionVote', payload: { success: true } }, online);
    assert.ok(game.rounds.at(-1)?.result);
    assert.equal(game.phase, 'proposing');
    assert.equal(game.mission, 3);
    assert.equal(game.brawl!.playerStates!.p5.skillUsed, true, 'a resolved activation remains used');
  } finally { Math.random = originalRandom; }
});

function settle(game: GameState, votes: Record<string, boolean>, random: number) {
  const original = Math.random;
  try {
    Math.random = () => random;
    const failures = Object.values(votes).filter(value => !value).length;
    return resolveMissionSkillEffects(game, game.rounds.at(-1)!, votes, failures, Object.keys(votes).length - failures);
  } finally { Math.random = original; }
}

for (const [roleId, probability] of [['jinjiao_dawang', 0.6], ['yutu_jing', 0.5], ['baiyan_mojun', 0.6]] as const) {
  test(`${roleId}: mission probability hit/miss, already-failed target and off-team target retain correct counts and private results`, () => {
    for (const [target, votes, random, expectedFailures] of [
      ['p2', { p1: true, p2: true, p3: true, p4: true }, probability - 0.001, 1],
      ['p2', { p1: true, p2: true, p3: true, p4: true }, probability, 0],
      ['p2', { p1: true, p2: false, p3: true, p4: true }, 0, 1],
      ['p9', { p1: true, p2: true, p3: true, p4: true }, 0, 0],
    ] as const) {
      const role = BRAWL_ROLE_REGISTRY[roleId];
      const game = cast(fixture(roleId), 'p5', role.skill.skillId, target);
      const result = settle(game, votes, random);
      assert.equal(result.failures, expectedFailures, `${roleId} target=${target} random=${random}`);
      assert.equal(result.successes, 4 - expectedFailures);
      assert.equal(result.passed, expectedFailures === 0);
      assert.equal(projectGame(game, 'p9').brawl?.secrets, undefined);
      assert.ok(projectGame(game, 'p5').selfBrawl);
      assert.equal(game.brawl!.replayTimeline!.at(-1)?.outcome, expectedFailures === 1 && votes.p2 ? 'success' : 'miss');
    }
  });
}

test('Baiyan small-car poison uses the documented 50 percent boundary', () => {
  for (const [random, expectedFailures] of [[0.499, 1], [0.5, 0]]) {
    const game = fixture('baiyan_mojun');
    game.rounds[0].team = ['p1', 'p2', 'p3'];
    const armed = cast(game, 'p5', 'huanghua_ducha', 'p2');
    const result = settle(armed, { p1: true, p2: true, p3: true }, random);
    assert.equal(result.failures, expectedFailures);
    assert.equal(result.successes, 3 - expectedFailures);
  }
});

test('Wangmu and Yuhuang distinguish probability misses from actual pardons and clear consumed effects', () => {
  for (const [roleId, failures, random, expectedFailures] of [
    ['wangmu_niangniang', 1, 0.499, 0], ['wangmu_niangniang', 1, 0.5, 1],
    ['yuhuang_dadi', 1, 0.599, 0], ['yuhuang_dadi', 1, 0.6, 1],
    ['yuhuang_dadi', 2, 0.299, 0], ['yuhuang_dadi', 2, 0.3, 2],
    ['yuhuang_dadi', 3, 0, 3],
  ] as const) {
    const game = fixture(roleId);
    const armed = cast(game, 'p5', BRAWL_ROLE_REGISTRY[roleId].skill.skillId);
    const votes = Object.fromEntries(['p1', 'p2', 'p3', 'p4'].map((id, i) => [id, i >= failures]));
    const result = settle(armed, votes, random);
    assert.equal(result.failures, expectedFailures, `${roleId}/${failures}/${random}`);
    assert.equal(result.passed, expectedFailures === 0);
    assert.equal(roleId === 'wangmu_niangniang' ? armed.brawl!.taoshouActive : armed.brawl!.yuhuangYuzhiArmed, false);
    assert.match(projectGame(armed, 'p5').selfBrawl!.generalFeedback!, expectedFailures ? /未能|未命中/ : /化解|逆转/);
  }
});

test('all seven proposal-bound mission effects are refunded when sleeve rotation cancels the roster', () => {
  for (const roleId of ['guanyin_pusa', 'jinjiao_dawang', 'yutu_jing', 'baiyan_mojun', 'bai_gujing', 'wangmu_niangniang', 'yuhuang_dadi']) {
    let game = fixture(roleId);
    assign(game, 'p6', 'zhenyuan_daxian');
    const role = BRAWL_ROLE_REGISTRY[roleId];
    game = cast(game, 'p5', role.skill.skillId, role.skill.actionType === 'target_player' ? 'p2' : undefined);
    assert.equal(game.brawl!.playerStates!.p5.skillUsed, true);
    game = cast(game, 'p6', 'xiuli_qiankun');
    assert.equal(game.brawl!.playerStates!.p5.skillUsed, false, roleId);
    assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, /自动退还/);
    assert.equal(game.phase, 'proposing');
    assert.equal(game.rejectionCount, 0);
    assert.equal(projectGame(game, 'p5').selfBrawl!.skillControl?.canCast, true);
  }
});

test('Puti, Tieshan and Huangfeng retain truthful private receipts for both information probability branches', () => {
  const original = Math.random;
  try {
    for (const roleId of ['puti_zhushi', 'tieshan_gongzhu', 'huangfeng_guai']) for (const random of [0.499, 0.5]) {
      Math.random = () => random;
      const game = cast(fixture(roleId), 'p5', BRAWL_ROLE_REGISTRY[roleId].skill.skillId);
      const secrets = game.brawl!.secrets!;
      if (roleId === 'puti_zhushi') {
        assert.equal(Boolean(secrets.letters?.some(l => l.author === 'puti')), random < 0.5);
        assert.match(projectGame(game, 'p5').selfBrawl!.generalFeedback!, random < 0.5 ? /密信/ : /未命中/);
      } else if (roleId === 'tieshan_gongzhu') {
        assert.ok(secrets.tieshanSecret);
        assert.equal(secrets.tieshanSecret.includes('探得其中一位'), random < 0.5);
      } else {
        assert.ok(secrets.huangfengSecret);
        assert.equal(secrets.huangfengSecret.includes('暗藏【'), random < 0.5);
      }
      assert.equal(projectGame(game, 'p9').brawl?.secrets, undefined);
    }
  } finally { Math.random = original; }
});

test('Sha consumes its one-use staff on either side of the 50 percent forced-pass boundary', () => {
  const original = Math.random;
  try {
    for (const random of [0.499, 0.5]) {
      Math.random = () => random;
      let game = cast(fixture('sha_wujing'), 'p5', 'xiangyao_baozhang');
      game.phase = 'discussion';
      game = transition(game, captain(game), { type: 'startTeamVote', payload: {} }, online);
      for (const id of online) game = transition(game, id, { type: 'teamVote', payload: { approve: false } }, online);
      assert.equal(game.rounds.at(-1)!.vote!.passed, random < 0.5);
      assert.equal(game.brawl!.shawujingBaozhangArmed, false);
      assert.equal(game.brawl!.playerStates!.p5.skillUsed, true);
      assert.equal(game.phase, random < 0.5 ? 'mission' : 'proposing');
    }
  } finally { Math.random = original; }
});

test('Yuhuang waits through a clean success and only consumes its decree when a later mission fails', () => {
  const game = cast(fixture('yuhuang_dadi'), 'p5', 'tianzun_yuzhi');
  assert.equal(settle(game, { p1: true, p2: true, p3: true, p4: true }, 0).passed, true);
  assert.equal(game.brawl!.yuhuangYuzhiArmed, true);
  assert.equal(settle(game, { p1: false, p2: true, p3: true, p4: true }, 0).passed, true);
  assert.equal(game.brawl!.yuhuangYuzhiArmed, false);
});

test('Baigu cannot turn a one-failure success into defeat on a two-failure mission', () => {
  const game = fixture('bai_gujing');
  game.mission = 4;
  game.rounds[0].mission = 4;
  game.rounds[0].team = ['p1', 'p2', 'p3', 'p4', 'p6'];
  const armed = cast(game, 'p5', 'huapi_lijian');
  const result = settle(armed, { p1: false, p2: true, p3: true, p4: true, p6: true }, 0.9);
  assert.deepEqual(result, { failures: 1, successes: 4, passed: true });
  assert.equal(reportFailureCount(armed,armed.rounds[0],result), 1);
  assert.equal(armed.brawl!.secrets!.baiguLijianResult, false);
  assert.match(projectGame(armed, 'p5').selfBrawl!.generalFeedback!, /未.*触发|未.*虚增/);
});

test('Baigu still augments an already failed two-failure mission without changing its defeat', () => {
  const game = fixture('bai_gujing');
  game.mission = 4;
  game.rounds[0].mission = 4;
  game.rounds[0].team = ['p1', 'p2', 'p3', 'p4', 'p6'];
  const armed = cast(game, 'p5', 'huapi_lijian');
  const result = settle(armed, { p1: false, p2: false, p3: true, p4: true, p6: true }, 0.9);
  assert.deepEqual(result, { failures: 2, successes: 3, passed: false });
  assert.equal(reportFailureCount(armed,armed.rounds[0],result), 3);
  assert.equal(armed.brawl!.secrets!.baiguLijianResult, true);
});

for (const count of [2, 3]) test(`${count} red skills cannot convert the same successful card more than once`, () => {
    let game = fixture('jinjiao_dawang');
    assign(game, 'p6', 'yutu_jing');
    assign(game, 'p7', 'baiyan_mojun');
    game.mission = 4;
    game.rounds[0].mission = 4;
    game.rounds[0].team = ['p1', 'p2', 'p3', 'p4', 'p8'];
    game = cast(game, 'p5', 'zijin_hulu', 'p2');
    game = cast(game, 'p6', 'daoyao_mihun', 'p2');
    if (count === 3) game = cast(game, 'p7', 'huanghua_ducha', 'p2');
    const result = settle(game, { p1: true, p2: true, p3: true, p4: true, p8: true }, 0.1);
    assert.deepEqual(result, { failures: 1, successes: 4, passed: true }, `${count} overlapping skills`);
    assert.equal(game.brawl!.secrets!.jinjiaoResult?.absorbed, true);
    assert.equal(game.brawl!.secrets!.yutuResult?.discarded, false);
    assert.match(projectGame(game, 'p6').selfBrawl!.yutuNotice!, /目标成功牌已失效.*未重复/);
    assert.doesNotMatch(projectGame(game, 'p6').selfBrawl!.yutuNotice!, /金角|百眼|葫芦|毒茶/);
    if (count === 3) assert.equal(game.brawl!.secrets!.baiyanDuchaResult, false);
    if (count === 3) assert.match(projectGame(game, 'p7').selfBrawl!.baiyanDuchaStatus!, /目标成功牌已失效.*未重复/);
    const bystander = projectGame(game, 'p9');
    assert.equal(bystander.brawl?.secrets, undefined);
    assert.equal(bystander.selfBrawl?.yutuNotice, undefined);
    assert.equal(bystander.selfBrawl?.baiyanDuchaStatus, undefined);
});

test('independent successful cards can each be changed by separate red skills', () => {
  let game = fixture('jinjiao_dawang');
  assign(game, 'p6', 'yutu_jing');
  assign(game, 'p7', 'baiyan_mojun');
  game.mission = 4;
  game.rounds[0].mission = 4;
  game.rounds[0].team = ['p1', 'p2', 'p3', 'p4', 'p8'];
  game = cast(game, 'p5', 'zijin_hulu', 'p2');
  game = cast(game, 'p6', 'daoyao_mihun', 'p3');
  game = cast(game, 'p7', 'huanghua_ducha', 'p4');
  const result = settle(game, { p1: true, p2: true, p3: true, p4: true, p8: true }, 0.1);
  assert.deepEqual(result, { failures: 3, successes: 2, passed: false });
});

test('an earlier probability miss leaves the same card available for a later red skill', () => {
  let game = fixture('jinjiao_dawang');
  assign(game, 'p6', 'yutu_jing');
  game = cast(game, 'p5', 'zijin_hulu', 'p2');
  game = cast(game, 'p6', 'daoyao_mihun', 'p2');
  const original = Math.random;
  let calls = 0;
  try {
    // The first two draws are Gold Horn's miss and its replay ID; later draws hit.
    Math.random = () => calls++ < 2 ? 0.9 : 0.1;
    const result = resolveMissionSkillEffects(game, game.rounds[0], { p1: true, p2: true, p3: true, p4: true }, 0, 4);
    assert.equal(game.brawl!.secrets!.jinjiaoResult?.absorbed, false);
    assert.equal(game.brawl!.secrets!.yutuResult?.discarded, true);
    assert.deepEqual(result, { failures: 1, successes: 3, passed: false });
  } finally { Math.random = original; }
});
