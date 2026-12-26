import { reconstructDeal } from '../src/index.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BRAWL_ROLE_REGISTRY,
  BRAWL_PLAYER_CONFIG,
  drawBrawlRoles,
  sampleWithoutReplacement,
  createBrawlGameState,
  appendBattleEvent,
  validateBrawlMissionVote,
  isPlayerImprisoned,
  projectSelfBrawlView,
  createGame,
  projectGame,
  transition,
  captain,
  teamOf,
  classicRolesFor,
  failuresRequiredFor,
  missionSizesFor,
  MISSION_SIZES,
  BRAWL_MISSION_SIZES,
  hasUnusedGuanyin,
} from '../src/index.js';
import { defaultSettings, type BrawlRoleDef, type BrawlPlayerState, type Role } from '@avalon/contracts';

test('brawl: registry contains 30 legendary Journey to the West characters (15 Blue vs 15 Red)', () => {
  const roles = Object.values(BRAWL_ROLE_REGISTRY);
  assert.equal(roles.length, 30, 'Exactly 30 characters in registry');

  const blueRoles = roles.filter(r => r.camp === 'blue');
  const redRoles = roles.filter(r => r.camp === 'red');

  assert.equal(blueRoles.length, 15, '15 Blue deities');
  assert.equal(redRoles.length, 15, '15 Red demons');

  // 验证至尊角色存在
  assert.ok(BRAWL_ROLE_REGISTRY.rulai_fozu, '如来佛祖存在');
  assert.ok(BRAWL_ROLE_REGISTRY.yuhuang_dadi, '玉皇大帝存在');
  assert.ok(BRAWL_ROLE_REGISTRY.wangmu_niangniang, '王母娘娘存在');

  // 验证 4 护法与 4 女妖精全员独立
  assert.ok(BRAWL_ROLE_REGISTRY.zhu_bajie, '猪八戒独立');
  assert.ok(BRAWL_ROLE_REGISTRY.sha_wujing, '沙悟净独立');
  assert.ok(BRAWL_ROLE_REGISTRY.bai_longma, '白龙马独立');
  assert.ok(BRAWL_ROLE_REGISTRY.bai_gujing, '白骨精独立');
  assert.ok(BRAWL_ROLE_REGISTRY.zhizhu_jing, '蜘蛛精独立');
  assert.ok(BRAWL_ROLE_REGISTRY.yutu_jing, '玉兔精独立');
  assert.ok(BRAWL_ROLE_REGISTRY.laoshu_jing, '老鼠精独立');

  // 验证每个角色均有不依赖座次的极简技能
  for (const role of roles) {
    assert.ok(role.skill.skillName, `${role.name} has skillName`);
    assert.ok(role.skill.description.length <= 45, `${role.name} skill description is concise`);
  }
});

test('brawl: sampleWithoutReplacement draws unique items up to pool size', () => {
  const items = [1, 2, 3, 4, 5, 6, 7];
  const sample = sampleWithoutReplacement(items, 4);
  assert.equal(sample.length, 4);
  assert.equal(new Set(sample).size, 4, 'All sampled items are unique');
  assert.throws(() => sampleWithoutReplacement(items, 10), /Cannot sample/);
});

test('brawl: 5 to 12 player distribution matrix strictly matches configuration', () => {
  for (let count = 5; count <= 12; count++) {
    const assignment = drawBrawlRoles(count);
    assert.equal(assignment.roles.length, count, `${count}-player deal has exact count`);

    const ids = assignment.roles.map(r => r.id);
    assert.equal(new Set(ids).size, count, `${count}-player deal has no duplicate roles`);

    // 必出 4 大固定核心
    assert.ok(ids.includes('sun_wukong'), 'Must include 孙悟空');
    assert.ok(ids.includes('tang_seng'), 'Must include 唐三藏');
    assert.ok(ids.includes('liuer_mihou'), 'Must include 六耳猕猴');
    assert.ok(ids.includes('hong_haier'), 'Must include 红孩儿');

    // 严格无中立角色黑熊精
    assert.ok(!ids.includes('heixiong_jing'), 'Must NOT have 黑熊精');

    const config = BRAWL_PLAYER_CONFIG[count];
    const blueCount = assignment.roles.filter(r => r.camp === 'blue').length;
    const redCount = assignment.roles.filter(r => r.camp === 'red').length;
    assert.equal(blueCount, config.blueTotal, `${count}-player blue count matches`);
    assert.equal(redCount, config.redTotal, `${count}-player red count matches`);
    assert.equal(blueCount + redCount, count, `${count}-player blue + red strictly equals player count`);
  }
});

test('brawl: blind box and intelligence privileges for Erlang, Baiyan, and Laoshu', () => {
  // 模拟指定抽取含有二郎神、百眼魔君、老鼠精的局 (10人局包含蓝红双向盲盒池)
  const customPool: Record<string, BrawlRoleDef> = {
    ...BRAWL_ROLE_REGISTRY,
  };
  const assignment = drawBrawlRoles(10, customPool, () => 0.1);
  assert.ok(assignment.blindBox.bluePoolRoles.length > 0, 'Blind box contains blue pool');
  assert.ok(assignment.blindBox.redPoolRoles.length > 0, 'Blind box contains red pool');
});

test('brawl: mission vote validation enforces blue players cannot fail', () => {
  const pStates: Record<string, BrawlPlayerState> = {
    'user-blue': { userId: 'user-blue', seat: 1, roleId: 'sun_wukong', camp: 'blue', skillUsed: false },
    'user-red': { userId: 'user-red', seat: 2, roleId: 'hong_haier', camp: 'red', skillUsed: false },
  };
  const state = createBrawlGameState(pStates, ['zhu_bajie'], ['niu_mowang']);

  // 蓝方投失败被拦截
  const blueFail = validateBrawlMissionVote(state, 'user-blue', 1, false);
  assert.equal(blueFail.valid, false);
  assert.match(blueFail.error!, /BLUE_CANNOT_FAIL/);

  // 蓝方投成功合法
  const blueSuccess = validateBrawlMissionVote(state, 'user-blue', 1, true);
  assert.equal(blueSuccess.valid, true);

  // 红方投失败合法
  const redFail = validateBrawlMissionVote(state, 'user-red', 1, false);
  assert.equal(redFail.valid, true);

  // 红方投成功合法
  const redSuccess = validateBrawlMissionVote(state, 'user-red', 1, true);
  assert.equal(redSuccess.valid, true);
});

test('brawl: battle events follow "Event Public, Player Anonymous" specification', () => {
  const state = createBrawlGameState({}, [], []);
  const event = appendBattleEvent(
    state,
    'rulai_fozu',
    '如来佛祖降下五行山：3号玩家被镇压一轮，本轮禁止入选车队与参与表决！',
  );

  assert.equal(state.events.length, 1);
  assert.equal(event.roleName, '如来佛祖');
  assert.equal(event.skillName, '五行山掌');
  assert.ok(event.summary.includes('3号玩家被镇压一轮'));
  // 验证不包含施法者的席位
  assert.ok(!event.summary.includes('施法者'));
});

test('brawl: Rulai Fozu imprisonment validation', () => {
  const state = createBrawlGameState({}, [], []);
  state.imprisonedTargetId = 'player-target-123';

  assert.equal(isPlayerImprisoned(state, 'player-target-123'), true);
  assert.equal(isPlayerImprisoned(state, 'player-other-456'), false);
});

test('brawl: projectSelfBrawlView delivers private views without leaking secret roles', () => {
  const pStates: Record<string, BrawlPlayerState> = {
    'user-1': { userId: 'user-1', seat: 1, roleId: 'erlang_shen', camp: 'blue', skillUsed: false },
    'user-2': { userId: 'user-2', seat: 2, roleId: 'hong_haier', camp: 'red', skillUsed: false },
  };
  const state = createBrawlGameState(pStates, [], []);

  const peekedMap = {
    erlang_shen: [{ roleId: 'niu_mowang', roleName: '牛魔王', camp: 'red' as const }],
  };

  const self1 = projectSelfBrawlView(state, 'user-1', 1, peekedMap);
  assert.ok(self1);
  assert.equal(self1?.roleName, '二郎神');
  assert.equal(self1?.peekedRoles?.length, 1);
  assert.equal(self1?.peekedRoles?.[0].roleName, '牛魔王');

  const self2 = projectSelfBrawlView(state, 'user-2', 2, peekedMap);
  assert.ok(self2);
  assert.equal(self2?.roleName, '红孩儿');
  assert.equal(self2?.camp, 'red');
});

test('brawl: extensible registry allows seamless registration of 32nd and 33rd characters', () => {
  const extendedRegistry: Record<string, BrawlRoleDef> = {
    ...BRAWL_ROLE_REGISTRY,
    dizang_wang: {
      id: 'dizang_wang',
      name: '地藏王菩萨',
      fullName: '幽冥教主 · 地藏王菩萨',
      title: '幽冥教主',
      camp: 'blue',
      isCore: false,
      artPrefix: 'loyal',
      motto: '地狱不空誓不成佛，度尽群生方证菩提',
      skill: {
        skillId: 'youming_chaodu',
        skillName: '幽冥超度',
        triggerPhase: 'mission_resolved',
        actionType: 'single_button',
        maxUses: 1,
        description: '任务失败后超度残魂，使下一次组队投票所需通过票数临时 -1。',
      },
    },
  };

  assert.equal(Object.keys(extendedRegistry).length, 31);
  const assignment = drawBrawlRoles(8, extendedRegistry);
  assert.equal(assignment.roles.length, 8);
});

test('brawl: createGame with brawlModeEnabled assigns full brawl roles, projectGame reveals selfBrawl', () => {
  const players = Array.from({ length: 12 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = reconstructDeal('brawl-game-12', players, {
    ...defaultSettings, playerCount:12, brawlModeEnabled:true, rolePreferenceEnabled:true,
  }, a=>a, {rolePreferences:{p1:['wangmu_niangniang']}}, ()=>0.45);
  assert.ok(game.brawl, 'game has brawl state');
  assert.ok(game.brawlRoles, 'game has brawlRoles mapping');
  assert.equal(Object.keys(game.brawlRoles).length, 12, '12 players mapped to brawl roles');

  // Verify all 12 mapped roles are in BRAWL_ROLE_REGISTRY
  for (const roleId of Object.values(game.brawlRoles)) {
    assert.ok(BRAWL_ROLE_REGISTRY[roleId], `Role ${roleId} is registered in BRAWL_ROLE_REGISTRY`);
  }

  // Verify projectGame includes selfBrawl
  const viewP1 = projectGame(game, 'p1');
  assert.ok(viewP1.selfBrawl, 'viewP1 contains selfBrawl');
  assert.equal(viewP1.selfBrawl?.roleId, game.brawlRoles.p1);
  assert.ok(viewP1.selfBrawl?.roleName, 'selfBrawl has roleName');
  assert.ok(viewP1.selfBrawl?.skill, 'selfBrawl has skill');

  // A passive cannot be cast. Pin the public skill through the real preference path.
  const nonSilentPlayer=players[0];
  assert.equal(game.brawlRoles.p1,'wangmu_niangniang');
  const viewActor = projectGame(game, nonSilentPlayer.id);
  game.mission = 3;
  const next = transition(game, nonSilentPlayer.id, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: viewActor.selfBrawl!.skill.skillId },
  }, players.map(p => p.id));
  assert.equal(next.brawl?.playerStates![nonSilentPlayer.id].skillUsed, true, 'Skill marked as used');
  assert.equal(next.brawl?.events.length, 1, 'Event appended');
});

test('brawl: 5-role preferences prioritize preferred characters in pool draw and player assignment', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  // u1 prefers Erlang Shen, Nezha, Zhenyuan Daxian, Guanyin, Rulai Fozu (all Blue non-core)
  const u1Prefs = ['erlang_shen', 'nezha', 'zhenyuan_daxian', 'guanyin_pusa', 'rulai_fozu'];
  // u2 prefers Niu Mowang, Dapeng, Baigu Jing, Huangfeng, Honghai'er (all Red non-core)
  const u2Prefs = ['niu_mowang', 'dapeng_jinchibird', 'baigu_jing', 'huangfeng_guai', 'qingmao_shizi'];

  const rolePreferences = {
    u1: u1Prefs,
    u2: u2Prefs,
  };

  const game = reconstructDeal(
    'brawl-game-pref-5',
    players,
    { ...defaultSettings, playerCount: 10, brawlModeEnabled: true, rolePreferenceEnabled: true },
    a => a,
    { rolePreferences }
  );

  assert.ok(game.brawlRoles);
  const poolRoleIds = Object.values(game.brawlRoles);

  // Preferred roles should be in the pool
  const u1Match = u1Prefs.some(pref => poolRoleIds.includes(pref));
  assert.equal(u1Match, true, 'At least one of u1 blue preferences was drawn into the pool');

  const u2Match = u2Prefs.some(pref => poolRoleIds.includes(pref));
  assert.equal(u2Match, true, 'At least one of u2 red preferences was drawn into the pool');
});

test('brawl: 8-player and 10-player games strictly maintain Avalon standard Blue/Red balance (8p: 5B+3R, 10p: 6B+4R)', () => {
  // Test 8-player
  const players8 = Array.from({ length: 8 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game8 = createGame('brawl-8', players8, { ...defaultSettings, playerCount: 8, brawlModeEnabled: true }, a => a);
  assert.ok(game8.brawl);
  assert.ok(game8.brawlRoles);

  const playerStates8 = Object.values(game8.brawl!.playerStates!!);
  const blue8 = playerStates8.filter(p => p.camp === 'blue').length;
  const red8 = playerStates8.filter(p => p.camp === 'red').length;

  assert.equal(blue8, 5, '8-player has exactly 5 blue gods');
  assert.equal(red8, 3, '8-player has exactly 3 red demons');

  // Test 10-player
  const players10 = Array.from({ length: 10 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game10 = createGame('brawl-10', players10, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);
  const playerStates10 = Object.values(game10.brawl!.playerStates!);
  const blue10 = playerStates10.filter(p => p.camp === 'blue').length;
  const red10 = playerStates10.filter(p => p.camp === 'red').length;

  assert.equal(blue10, 6, '10-player has exactly 6 blue gods');
  assert.equal(red10, 4, '10-player has exactly 4 red demons');
});

test('brawl: 9-player (5B:4R), 11-player (6B:5R), and 12-player (7B:5R) custom balance, mission sizes, and failure thresholds', () => {
  // 1. 9-player Brawl Game (5 Blue : 4 Red)
  const p9 = Array.from({ length: 9 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game9 = createGame('brawl-9', p9, { ...defaultSettings, playerCount: 9, brawlModeEnabled: true }, a => a);
  const pStates9 = Object.values(game9.brawl!.playerStates!);
  assert.equal(pStates9.filter(p => p.camp === 'blue').length, 5, '9-player brawl has 5 Blue');
  assert.equal(pStates9.filter(p => p.camp === 'red').length, 4, '9-player brawl has 4 Red');
  assert.deepEqual(projectGame(game9).missionSizes, [3, 4, 4, 5, 5], '9-player mission sizes');
  // 9人局固定出场观音菩萨与黄眉老怪
  assert.ok(pStates9.some(p => p.roleId === 'guanyin_pusa'), '9-player brawl guarantees Guanyin Pusa');
  assert.ok(pStates9.some(p => p.roleId === 'huangmei_laoguai'), '9-player brawl guarantees Huangmei Laoguai');
  const roleIds9 = pStates9.map(p => p.roleId);
  assert.equal(new Set(roleIds9).size, 9, 'All 9 players have distinct roles');

  // Failures required in 9p brawl: R1..R3 = 1 fail, R4..R5 = 2 fails (given 5 Blue vs 4 Red)
  assert.equal(failuresRequiredFor(9, 1, true), 1);
  assert.equal(failuresRequiredFor(9, 2, true), 1);
  assert.equal(failuresRequiredFor(9, 3, true), 1);
  assert.equal(failuresRequiredFor(9, 4, true), 2);
  assert.equal(failuresRequiredFor(9, 5, true), 2);

  // 10-player Brawl Game: R4 takes 2 fails, R5 takes 1 fail, Guanyin and Huangmei guaranteed
  assert.equal(failuresRequiredFor(10, 1, true), 1);
  assert.equal(failuresRequiredFor(10, 2, true), 1);
  assert.equal(failuresRequiredFor(10, 3, true), 1);
  assert.equal(failuresRequiredFor(10, 4, true), 2);
  assert.equal(failuresRequiredFor(10, 5, true), 1);
  const p10 = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game10 = createGame('brawl-10', p10, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);
  const pStates10 = Object.values(game10.brawl!.playerStates!);
  assert.ok(pStates10.some(p => p.roleId === 'guanyin_pusa'), '10-player brawl guarantees Guanyin Pusa');
  assert.ok(pStates10.some(p => p.roleId === 'huangmei_laoguai'), '10-player brawl guarantees Huangmei Laoguai');
  const roleIds10 = pStates10.map(p => p.roleId);
  assert.equal(new Set(roleIds10).size, 10, 'All 10 players have distinct roles');

  // 2. 11-player Brawl Game (6 Blue : 5 Red)
  const p11 = Array.from({ length: 11 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game11 = createGame('brawl-11', p11, { ...defaultSettings, playerCount: 11, brawlModeEnabled: true }, a => a);
  const pStates11 = Object.values(game11.brawl!.playerStates!);
  assert.equal(pStates11.filter(p => p.camp === 'blue').length, 6, '11-player brawl has 6 Blue');
  assert.equal(pStates11.filter(p => p.camp === 'red').length, 5, '11-player brawl has 5 Red');
  assert.deepEqual(projectGame(game11).missionSizes, [3, 4, 5, 5, 6], '11-player mission sizes: [3, 4, 5, 5, 6]');
  assert.ok(pStates11.some(p => p.roleId === 'guanyin_pusa'), '11-player brawl guarantees Guanyin Pusa');
  assert.ok(pStates11.some(p => p.roleId === 'huangmei_laoguai'), '11-player brawl guarantees Huangmei Laoguai');
  const roleIds11 = pStates11.map(p => p.roleId);
  assert.equal(new Set(roleIds11).size, 11, 'All 11 players have distinct roles');
  // Failures required in 11p brawl: R1..R2 = 1 fail, R3..R5 = 2 fails
  assert.equal(failuresRequiredFor(11, 1, true), 1);
  assert.equal(failuresRequiredFor(11, 2, true), 1);
  assert.equal(failuresRequiredFor(11, 3, true), 2);
  assert.equal(failuresRequiredFor(11, 4, true), 2);
  assert.equal(failuresRequiredFor(11, 5, true), 2);

  // 3. 12-player Brawl Game (7 Blue : 5 Red)
  const p12 = Array.from({ length: 12 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game12 = createGame('brawl-12', p12, { ...defaultSettings, playerCount: 12, brawlModeEnabled: true }, a => a);
  const pStates12 = Object.values(game12.brawl!.playerStates!);
  assert.equal(pStates12.filter(p => p.camp === 'blue').length, 7, '12-player brawl has 7 Blue');
  assert.equal(pStates12.filter(p => p.camp === 'red').length, 5, '12-player brawl has 5 Red');
  assert.deepEqual(projectGame(game12).missionSizes, [3, 4, 5, 6, 6], '12-player mission sizes: [3, 4, 5, 6, 6]');
  assert.ok(pStates12.some(p => p.roleId === 'guanyin_pusa'), '12-player brawl guarantees Guanyin Pusa');
  assert.ok(pStates12.some(p => p.roleId === 'huangmei_laoguai'), '12-player brawl guarantees Huangmei Laoguai');
  const roleIds12 = pStates12.map(p => p.roleId);
  assert.equal(new Set(roleIds12).size, 12, 'All 12 players have distinct roles');
  // Failures required in 12p brawl: R1..R2 = 1 fail, R3..R5 = 2 fails
  assert.equal(failuresRequiredFor(12, 1, true), 1);
  assert.equal(failuresRequiredFor(12, 2, true), 1);
  assert.equal(failuresRequiredFor(12, 3, true), 2);
  assert.equal(failuresRequiredFor(12, 4, true), 2);
  assert.equal(failuresRequiredFor(12, 5, true), 2);

  // Nine-seat classic v9 matches the brawl team sizes and thresholds, with a fixed roster.
  const classic9 = createGame('classic-9', p9, { ...defaultSettings, playerCount: 9, brawlModeEnabled: false }, a => a);
  const redRoles = (roles: Role[]) => roles.filter(role => teamOf(role) === 'red').sort();
  assert.deepEqual(redRoles(Object.values(classic9.roles)), ['assassin', 'minion', 'mordred', 'morgana']);
  assert.equal(failuresRequiredFor(9, 4, false, classic9.rulesetVersion), 2);
  assert.equal(failuresRequiredFor(9, 5, false, classic9.rulesetVersion), 2);
  assert.deepEqual(projectGame(classic9).missionSizes, [3, 4, 4, 5, 5]);

  const legacy = 'standard-no-lancelot-v8';
  assert.deepEqual(redRoles(classicRolesFor(9,legacy)), ['assassin', 'mordred', 'morgana']);
  assert.equal(failuresRequiredFor(9, 4, false, legacy), 2);
  assert.equal(failuresRequiredFor(9, 5, false, legacy), 1);

  // Eleven-seat classic keeps its own third and fourth mission thresholds.
  const classic11 = createGame('classic-11', p11, { ...defaultSettings, playerCount: 11, brawlModeEnabled: false }, a => a);
  assert.equal(failuresRequiredFor(11, 3, false), 2);
  assert.equal(failuresRequiredFor(11, 4, false), 2);
  assert.equal(failuresRequiredFor(11, 5, false), 1);
  assert.deepEqual(projectGame(classic11).missionSizes, [3, 4, 5, 5, 5]);
});

test('brawl: Qingmao Shizi [dakou_tuntian] ejects drafted team member and bans captain nomination', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game = createGame('brawl-qingshi', players, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);

  // 设定 p1 为队长, p2 为目标, p3 为青毛狮子怪
  const captainId = game.captainOrder[0];
  const targetId = game.captainOrder[1];
  const qingshiId = game.captainOrder[2];

  game.brawl!.playerStates![qingshiId] = {
    userId: qingshiId,
    seat: 3,
    roleId: 'qingmao_shizi',
    camp: 'red',
    skillUsed: false,
  };

  // 进入 proposing 阶段
  game.phase = 'proposing';
  // 队长草拟队伍包含 targetId 和另外一位玩家
  const otherId = game.captainOrder[3];
  game.draftTeam = { playerIds: [targetId, otherId], direction: 'clockwise' };

  // 青毛狮子怪发动绝技【大口吞天】对 targetId
  const nextGame = transition(game, qingshiId, {
    type: 'brawlCommand',
    payload: {
      action: 'useSkill',
      skillId: 'dakou_tuntian',
      targetPlayerId: targetId,
    },
  }, [qingshiId]);

  // 1. 验证目标被立即从队伍草稿中吸走剔除
  assert.ok(!nextGame.draftTeam?.playerIds.includes(targetId), 'Target should be ejected from draftTeam');
  assert.deepEqual(nextGame.draftTeam?.playerIds, [otherId], 'Only other member remains');

  // 2. 验证前端投影包含青毛狮子怪专属禁选状态（且绝不误写成经典模式后天人种袋）
  const view = projectGame(nextGame, captainId);
  assert.equal(view.brawl?.qingshiTuntianTargetId, targetId, 'View marks target as banned by Qingmao Shizi');

  // 3. 验证队长若再次尝试把被吸走的目标加入队伍，会被系统规则拦截
  assert.throws(
    () => {
      transition(nextGame, captainId, {
        type: 'updateTeamDraft',
        payload: { playerIds: [targetId, otherId], direction: 'clockwise' },
      }, [captainId]);
    },
    /PLAYER_BANNED_BY_QINGMAO_SHIZI/,
    'Captain cannot draft the banned target',
  );
});

test('brawl: Taishang Laojun [jingang_zhuo] intercepts Qingmao Shizi [dakou_tuntian] skill', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game = createGame('brawl-laojun-intercept', players, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);

  const captainId = game.captainOrder[0];
  const targetId = game.captainOrder[1];
  const qingshiId = game.captainOrder[2];
  const laojunId = game.captainOrder[3];

  game.brawl!.playerStates![laojunId] = {
    userId: laojunId,
    seat: 4,
    roleId: 'taishang_laojun',
    camp: 'blue',
    skillUsed: false,
  };
  game.brawl!.playerStates![qingshiId] = {
    userId: qingshiId,
    seat: 3,
    roleId: 'qingmao_shizi',
    camp: 'red',
    skillUsed: false,
  };

  game.phase = 'proposing';
  const otherId = game.captainOrder[4];
  game.draftTeam = { playerIds: [targetId, otherId], direction: 'clockwise' };

  // 1. 太上老君发动绝技【金刚琢】
  let state = transition(game, laojunId, {
    type: 'brawlCommand',
    payload: {
      action: 'useSkill',
      skillId: 'jingang_zhuo',
    },
  }, [laojunId]);

  assert.equal(state.brawl!.laojunZhuoActive, true, 'Laojun Jingang Zhuo is armed and active');

  // 2. 妖魔青毛狮子怪发动绝技【大口吞天】试图吞走 targetId
  state = transition(state, qingshiId, {
    type: 'brawlCommand',
    payload: {
      action: 'useSkill',
      skillId: 'dakou_tuntian',
      targetPlayerId: targetId,
    },
  }, [qingshiId]);

  // 3. 验证金刚琢当场拦截并解除充能
  assert.equal(state.brawl!.laojunZhuoActive, false, 'Jingang Zhuo consumed upon intercepting demon');

  // 4. 验证战报中记录了金刚琢显圣套走妖法的通报
  const lastEvent = state.brawl!.events.at(-1);
  assert.ok(lastEvent?.summary.includes('【太上老君】金刚琢凌空显圣'), 'Battle event reports intercept');
  assert.ok(lastEvent?.summary.includes('青毛狮子怪'), 'Battle event specifies intercepted demon');

  // 5. 验证青狮怪法宝被收缴作废，targetId 未被剔除，依然在队伍中！
  assert.ok(state.draftTeam?.playerIds.includes(targetId), 'Target should remain in team because skill was confiscated');
  assert.equal(state.brawl?.qingshiTuntianTargetId, undefined, 'No Qingmao Shizi ban should be active');
});

test('brawl: Zhizhu Jing [pansi_jiejian] ejects player and bans captain nomination', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game = createGame('brawl-zhizhu', players, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);

  const captainId = game.captainOrder[0];
  const targetId = game.captainOrder[1];
  const zhizhuId = game.captainOrder[2];

  game.brawl!.playerStates![zhizhuId] = {
    userId: zhizhuId,
    seat: 3,
    roleId: 'zhizhu_jing',
    camp: 'red',
    skillUsed: false,
  };

  game.phase = 'proposing';
  const otherId = game.captainOrder[3];
  game.draftTeam = { playerIds: [targetId, otherId], direction: 'clockwise' };

  // 蜘蛛精发动绝技【盘丝结茧】
  const nextGame = transition(game, zhizhuId, {
    type: 'brawlCommand',
    payload: {
      action: 'useSkill',
      skillId: 'pansi_jiejian',
      targetPlayerId: targetId,
    },
  }, [zhizhuId]);

  // 1. 目标被强制剔除出队伍草稿
  assert.ok(!nextGame.draftTeam?.playerIds.includes(targetId), 'Target ejected by Zhizhu Jing');
  assert.deepEqual(nextGame.draftTeam?.playerIds, [otherId]);

  // 2. 队长若再次尝试选该玩家入队，被系统拦截
  assert.throws(
    () => {
      transition(nextGame, captainId, {
        type: 'updateTeamDraft',
        payload: { playerIds: [targetId, otherId], direction: 'clockwise' },
      }, [captainId]);
    },
    /PLAYER_BANNED_BY_ZHIZHU_JING/,
  );
});

test('brawl: Zhenyuan Daxian [xiuli_qiankun] forces proposal rotation without consuming rejection quota', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game = createGame('brawl-zhenyuan', players, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);

  const firstCaptain = game.captainOrder[0];
  const zhenyuanId = game.captainOrder[2];

  game.brawl!.playerStates![zhenyuanId] = {
    userId: zhenyuanId,
    seat: 3,
    roleId: 'zhenyuan_daxian',
    camp: 'blue',
    skillUsed: false,
  };

  game.phase = 'discussion';
  game.rejectionCount = 1;

  // 镇元大仙发动袖里乾坤
  const nextGame = transition(game, zhenyuanId, {
    type: 'brawlCommand',
    payload: {
      action: 'useSkill',
      skillId: 'xiuli_qiankun',
    },
  }, [zhenyuanId]);

  // 队长已流转给下一位，阶段回到 proposing，且流局次数保持为 1 未扣减
  assert.notEqual(captain(nextGame), firstCaptain);
  assert.equal(nextGame.phase, 'proposing');
  assert.equal(nextGame.rejectionCount, 1);
});

test('brawl: Li Tianwang [zhaoyao_baojing] reveals presence of evil demons in team privately', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game = createGame('brawl-litianwang', players, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);

  const litianwangId = game.captainOrder[0];
  const demonId = game.captainOrder[1];
  const blueId = game.captainOrder[2];

  game.brawl!.playerStates![litianwangId] = {
    userId: litianwangId,
    seat: 1,
    roleId: 'li_tianwang',
    camp: 'blue',
    skillUsed: false,
  };
  game.brawl!.playerStates![demonId] = {
    userId: demonId,
    seat: 2,
    roleId: 'hong_haier',
    camp: 'red',
    skillUsed: false,
  };
  game.brawl!.playerStates![blueId] = {
    userId: blueId,
    seat: 3,
    roleId: 'sun_wukong',
    camp: 'blue',
    skillUsed: false,
  };

  game.phase = 'proposing';
  game.draftTeam = { playerIds: [demonId, blueId], direction: 'clockwise' };

  // 李天王举镜探查
  const nextGame = transition(game, litianwangId, {
    type: 'brawlCommand',
    payload: {
      action: 'useSkill',
      skillId: 'zhaoyao_baojing',
    },
  }, [litianwangId]);

  // 验证李天王的私密视图显示有妖魔
  const view = projectGame(nextGame, litianwangId);
  assert.equal(view.selfBrawl?.zhaoyaoResult, true, 'Mirror accurately detects demon in team');

  // 其他玩家看李天王不应泄露私密探查结果
  const otherView = projectGame(nextGame, blueId);
  assert.equal(otherView.selfBrawl?.zhaoyaoResult, undefined, 'Other players cannot see mirror result');
});

test('brawl: Nezha [santou_liubi] doubles vote weight during team vote resolution', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game = createGame('brawl-nezha', players, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);

  const nezhaId = game.captainOrder[0];
  game.brawl!.playerStates![nezhaId] = {
    userId: nezhaId,
    seat: 1,
    roleId: 'nezha',
    camp: 'blue',
    skillUsed: false,
  };

  game.phase = 'discussion';
  game.rounds.push({
    number: 1,
    mission: 1,
    captainId: nezhaId,
    team: [players[0].id, players[1].id, players[2].id],
    direction: 'clockwise',
  });

  // 1. 哪吒发动三头六臂
  let state = transition(game, nezhaId, {
    type: 'brawlCommand',
    payload: {
      action: 'useSkill',
      skillId: 'santou_liubi',
    },
  }, [nezhaId]);

  assert.equal(state.brawl!.doubleVoteUserId, nezhaId);

  // 2. 队长开启表决
  state = transition(state, nezhaId, { type: 'startTeamVote', payload: {} }, [nezhaId]);

  // 3. 假设全场 10 人投票：哪吒投赞成（计2票），其余 4 人赞成，5 人反对。
  // 若按普通1票制：赞成5票，反对5票（平票失败）。
  // 但因哪吒2票：赞成变为 6 票，反对 5 票 -> 成功通过！
  const approveIds = [nezhaId, players[1].id, players[2].id, players[3].id, players[4].id];
  const rejectIds = [players[5].id, players[6].id, players[7].id, players[8].id, players[9].id];

  for (const id of approveIds) {
    state = transition(state, id, { type: 'teamVote', payload: { approve: true } }, [id]);
  }
  for (const id of rejectIds) {
    state = transition(state, id, { type: 'teamVote', payload: { approve: false } }, [id]);
  }

  // 验证表决通过且赞成票计为 6
  assert.equal(state.rounds[0].vote?.approvals, 6);
  assert.equal(state.rounds[0].vote?.rejections, 5);
  assert.equal(state.rounds[0].vote?.passed, true);
});

test('brawl: Jinchi Dapeng [yuncheng_wanli] excludes non-Wukong seat for Hong Haier privately', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  const game = createGame('brawl-dapeng', players, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);

  const honghaierId = game.players[0].id;
  const dapengId = game.players[1].id;
  const wukongId = game.players[2].id;
  const tangsengId = game.players[3].id;

  game.brawl!.playerStates![honghaierId] = {
    userId: honghaierId,
    seat: 1,
    roleId: 'hong_haier',
    camp: 'red',
    skillUsed: false,
  };
  game.brawl!.playerStates![dapengId] = {
    userId: dapengId,
    seat: 2,
    roleId: 'jinchi_dapeng',
    camp: 'red',
    skillUsed: false,
  };
  game.brawl!.playerStates![wukongId] = {
    userId: wukongId,
    seat: 3,
    roleId: 'sun_wukong',
    camp: 'blue',
    skillUsed: false,
  };
  game.brawl!.playerStates![tangsengId] = {
    userId: tangsengId,
    seat: 4,
    roleId: 'tang_seng',
    camp: 'blue',
    skillUsed: false,
  };

  // 1. 验证在 proposing 阶段大鹏提前发动绝技蓄力，不会抛出 WRONG_PHASE 错误
  game.phase = 'proposing';
  let nextGame = transition(game, dapengId, {
    type: 'brawlCommand',
    payload: {
      action: 'useSkill',
      skillId: 'yuncheng_wanli',
    },
  }, [dapengId]);
  assert.equal(nextGame.brawl?.secrets?.dapengArmed, true, 'Dapeng skill armed successfully before assassination');

  // 2. 模拟蓝方完成 3 胜进入刺杀阶段
  nextGame.rounds.push(
    { number: 1, mission: 1, captainId: players[0].id, team: [players[0].id, players[1].id], direction: 'clockwise', result: { successes: 2, failures: 0, passed: true } },
    { number: 2, mission: 2, captainId: players[1].id, team: [players[0].id, players[1].id, players[2].id], direction: 'clockwise', result: { successes: 3, failures: 0, passed: true } },
    { number: 3, mission: 3, captainId: players[2].id, team: [players[0].id, players[1].id, players[2].id], direction: 'clockwise', result: { successes: 3, failures: 0, passed: true } },
  );
  nextGame.phase = 'mission';
  nextGame.rounds.push({ number: 4, mission: 3, captainId: players[2].id, team: [players[0].id, players[1].id], direction: 'clockwise' });
  nextGame = transition(nextGame, players[0].id, { type: 'missionVote', payload: { success: true } }, [players[0].id]);
  nextGame = transition(nextGame, players[1].id, { type: 'missionVote', payload: { success: true } }, [players[1].id]);

  assert.equal(nextGame.phase, 'assassination');

  const excludedId = nextGame.brawl?.secrets?.dapengExcludedPlayerId;
  assert.ok(excludedId, 'Excluded target should be assigned upon entering assassination');
  assert.notEqual(excludedId, wukongId, 'Excluded target must NOT be Sun Wukong');

  // 验证红孩儿端收到私密排除标记
  const honghaierView = projectGame(nextGame, honghaierId);
  assert.equal(honghaierView.selfBrawl?.dapengExcludedPlayerId, excludedId);

  // 验证大鹏端收到私密排除标记
  const dapengView = projectGame(nextGame, dapengId);
  assert.equal(dapengView.selfBrawl?.dapengExcludedPlayerId, excludedId);

  // 验证蓝方玩家看不到排除标记
  const wukongView = projectGame(nextGame, wukongId);
  assert.equal(wukongView.selfBrawl?.dapengExcludedPlayerId, undefined);
});

test('brawl: Sha Wujing [xiangyao_baozhang] forces tie vote to pass', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-sha', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  const shaId = 'p1';
  game.captainOrder = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  game.brawl!.playerStates![shaId] = {
    userId: shaId,
    seat: 1,
    roleId: 'sha_wujing',
    camp: 'blue',
    skillUsed: false,
  };

  // 沙悟净发动法宝
  let next = transition(game, shaId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'xiangyao_baozhang' },
  }, [shaId]);
  assert.equal(next.brawl?.shawujingBaozhangArmed, true);

  // 沙僧提议挑人进入表决
  next.phase = 'proposing';
  next = transition(next, shaId, {
    type: 'proposeTeam',
    payload: { playerIds: ['p1', 'p2'], direction: 'clockwise' },
  }, [shaId]);
  next = transition(next, shaId, { type: 'startTeamVote', payload: {} }, [shaId]);

  // 6 人局：3 赞成 3 反对（平票）
  const originalRandom = Math.random;
  try {
    Math.random = () => 0.1; // 50% 概率强行通过
    next = transition(next, 'p1', { type: 'teamVote', payload: { approve: true } }, ['p1']);
    next = transition(next, 'p2', { type: 'teamVote', payload: { approve: true } }, ['p2']);
    next = transition(next, 'p3', { type: 'teamVote', payload: { approve: true } }, ['p3']);
    next = transition(next, 'p4', { type: 'teamVote', payload: { approve: false } }, ['p4']);
    next = transition(next, 'p5', { type: 'teamVote', payload: { approve: false } }, ['p5']);
    next = transition(next, 'p6', { type: 'teamVote', payload: { approve: false } }, ['p6']);

    // 验证在宝杖加持下，平票判定通过并进入出征阶段
    assert.equal(next.rounds.at(-1)?.vote?.passed, true);
    assert.equal(next.phase, 'mission');
  } finally {
    Math.random = originalRandom;
  }
});

test('brawl: Zhu Bajie [daoda_yipa] reverses rejection ballot to approval and passes', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-zhu', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  const zhuId = 'p2';
  game.brawl!.playerStates![zhuId] = {
    userId: zhuId,
    seat: 2,
    roleId: 'zhu_bajie',
    camp: 'blue',
    skillUsed: false,
  };

  // 猪八戒发动法宝【倒打一耙】
  let next = transition(game, zhuId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'daoda_yipa' },
  }, [zhuId]);
  assert.equal(next.brawl?.zhubajieDaodaArmed, true);

  // 正常提议表决
  next.phase = 'discussion';
  next.rounds.push({ number: 1, mission: 1, captainId: 'p1', team: ['p1', 'p2'], direction: 'clockwise' });
  next.phase = 'team_vote';

  // 原本投票：3 赞成 3 反对 -> 反转 1 张变为 4 赞成 2 反对 -> 逆风通过！
  next = transition(next, 'p1', { type: 'teamVote', payload: { approve: true } }, ['p1']);
  next = transition(next, 'p2', { type: 'teamVote', payload: { approve: true } }, ['p2']);
  next = transition(next, 'p3', { type: 'teamVote', payload: { approve: true } }, ['p3']);
  next = transition(next, 'p4', { type: 'teamVote', payload: { approve: false } }, ['p4']);
  next = transition(next, 'p5', { type: 'teamVote', payload: { approve: false } }, ['p5']);
  next = transition(next, 'p6', { type: 'teamVote', payload: { approve: false } }, ['p6']);

  assert.equal(next.rounds.at(-1)?.vote?.passed, true, 'Reversed vote should pass');
  assert.equal(next.phase, 'mission');
});

test('brawl: Bai Longma [longma_fuzhong] allows +1 extra team member and proposes successfully', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-longma', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  game.rulesetVersion = 'brawl-v3';
  const longmaId = 'p3';
  game.brawl!.playerStates![longmaId] = {
    userId: longmaId,
    seat: 3,
    roleId: 'bai_longma',
    camp: 'blue',
    skillUsed: false,
  };

  // 白龙马发动负重
  let next = transition(game, longmaId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'longma_fuzhong' },
  }, [longmaId]);
  assert.equal(next.brawl?.extraSeatLimit, 1);

  // 6人局第1难原本限制 2 人，现在负重可带 3 人
  next.phase = 'proposing';
  next = transition(next, 'p1', {
    type: 'proposeTeam',
    payload: { playerIds: ['p1', 'p2', 'p3'], direction: 'clockwise' },
  }, ['p1']);

  assert.equal(next.rounds.at(-1)?.team.length, 3);
  // 能够正常进入表决
  next = transition(next, 'p1', { type: 'startTeamVote', payload: {} }, ['p1']);
  assert.equal(next.phase, 'team_vote');
});

test('brawl: Tieshan [bajiao_shenfeng] probes blue camp tiers and reveals secret', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-tieshan-secret', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  const tieshanId = 'p4';
  game.brawl!.playerStates![tieshanId] = {
    userId: tieshanId,
    seat: 4,
    roleId: 'tieshan_gongzhu',
    camp: 'red',
    skillUsed: false,
  };

  // 铁扇公主发动芭蕉神风
  const next = transition(game, tieshanId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'bajiao_shenfeng' },
  }, [tieshanId]);

  assert.equal(next.brawl?.playerStates![tieshanId].skillUsed, true);
  assert.ok(next.brawl?.secrets?.tieshanSecret, 'Secret tier information should be generated');

  // 验证铁扇公主的自视角能看到仙阶情报
  const tieshanView = projectGame(next, tieshanId);
  assert.equal(tieshanView.selfBrawl?.tieshanSecret, next.brawl?.secrets?.tieshanSecret);
});

test('brawl: Huangmei Laoguai is strictly hidden from Sun Wukong vision in brawl mode', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-huangmei-vision', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  const wukongId = 'p1';
  const huangmeiId = 'p5';
  const normalRedId = 'p6';

  game.roles[wukongId] = 'merlin';
  game.brawl!.playerStates![wukongId] = { userId: wukongId, seat: 1, roleId: 'sun_wukong', camp: 'blue', skillUsed: false };

  game.roles[huangmeiId] = 'minion'; // 哪怕底牌角色不是 mordred
  game.brawl!.playerStates![huangmeiId] = { userId: huangmeiId, seat: 5, roleId: 'huangmei_laoguai', camp: 'red', skillUsed: false };

  game.roles[normalRedId] = 'assassin';
  game.brawl!.playerStates![normalRedId] = { userId: normalRedId, seat: 6, roleId: 'hong_haier', camp: 'red', skillUsed: false };

  const wukongView = projectGame(game, wukongId);
  assert.ok(wukongView.self?.evilIds.includes(normalRedId), 'Wukong should see normal red role Hong Haier');
  assert.equal(wukongView.self?.evilIds.includes(huangmeiId), false, 'Wukong MUST NOT see Huangmei Laoguai');
});

test('brawl: Yuhuang Dadi [tianzun_yuzhi] pardons mission failure', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-yuhuang', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  const yuhuangId = 'p2';
  game.brawl!.playerStates![yuhuangId] = { userId: yuhuangId, seat: 2, roleId: 'yuhuang_dadi', camp: 'blue', skillUsed: false };

  // 玉帝激活天尊玉旨
  let next = transition(game, yuhuangId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'tianzun_yuzhi' },
  }, [yuhuangId]);
  assert.equal(next.brawl?.yuhuangYuzhiArmed, true);

  // 模拟任务投票：1 成功 1 失败（原本应判定失败）
  next.phase = 'mission';
  next.rounds.push({ number: 1, mission: 1, captainId: 'p1', team: ['p1', 'p2'], direction: 'clockwise' });
  next.roles.p1 = 'assassin';
  next.roles.p2 = 'merlin';
  next.brawl!.playerStates!.p1.camp = 'red';

  // 使用确定的 Math.random 使得赦免判定成功
  const originalRandom = Math.random;
  try {
    Math.random = () => 0.1; // 0.1 < 0.6，必然赦免
    next = transition(next, 'p1', { type: 'missionVote', payload: { success: false } }, ['p1']);
    next = transition(next, 'p2', { type: 'missionVote', payload: { success: true } }, ['p2']);

    assert.equal(next.rounds.at(-1)?.result?.passed, true, 'Mission should be pardoned and passed by Yuhuang Dadi');
    assert.equal(next.rounds.at(-1)?.result?.failures, 0);
  } finally {
    Math.random = originalRandom;
  }
});

test('brawl: Wangmu Niangniang [jiuzhuan_xiantao] pardons 1 failure card in any team size', () => {
  const players = Array.from({ length: 5 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-wangmu', players, { ...defaultSettings, playerCount: 5, brawlModeEnabled: true }, a => a);
  const wangmuId = 'p3';
  game.brawl!.playerStates![wangmuId] = { userId: wangmuId, seat: 3, roleId: 'wangmu_niangniang', camp: 'blue', skillUsed: false };

  // 王母娘娘赐仙桃
  let next = transition(game, wangmuId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'jiuzhuan_xiantao' },
  }, [wangmuId]);
  assert.equal(next.brawl?.taoshouActive, true);

  // 5人局第1难只有 2 人队伍，原本王母不能发动，现在任意人数均可生效
  next.phase = 'mission';
  next.rounds.push({ number: 1, mission: 1, captainId: 'p1', team: ['p1', 'p2'], direction: 'clockwise' });
  next.roles.p1 = 'assassin';
  next.roles.p2 = 'merlin';
  next.brawl!.playerStates!.p1.camp = 'red';

  const originalRandom = Math.random;
  try {
    Math.random = () => 0.1; // 0.1 < 0.5，必然抵消
    next = transition(next, 'p1', { type: 'missionVote', payload: { success: false } }, ['p1']);
    next = transition(next, 'p2', { type: 'missionVote', payload: { success: true } }, ['p2']);

    assert.equal(next.rounds.at(-1)?.result?.failures, 0, 'Failure card should be absorbed by Xiantao');
    assert.equal(next.rounds.at(-1)?.result?.passed, true);
  } finally {
    Math.random = originalRandom;
  }
});

test('brawl: Guanyin Pusa [jingping_ganlu] inspects team member vote privately when mission fails', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-guanyin', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  const guanyinId = 'p4';
  game.brawl!.playerStates![guanyinId] = { userId: guanyinId, seat: 4, roleId: 'guanyin_pusa', camp: 'blue', skillUsed: false };
  game.brawl!.playerStates!.p2 = { userId: 'p2', seat: 2, roleId: 'sun_wukong', camp: 'blue', skillUsed: false };

  // 队伍敲定包含 p1, p2
  game.phase = 'proposing';
  game.draftTeam = { playerIds: ['p1', 'p2'], direction: 'clockwise' };

  // 观音对 p1 洒甘露
  let next = transition(game, guanyinId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'jingping_ganlu', targetPlayerId: 'p1' },
  }, [guanyinId]);
  assert.equal(next.brawl?.secrets?.guanyinGanluTargetId, 'p1');

  // 进入出征阶段
  next.phase = 'mission';
  next.rounds.push({ number: 1, mission: 1, captainId: 'p1', team: ['p1', 'p2'], direction: 'clockwise' });
  next.roles.p1 = 'assassin';
  next.roles.p2 = 'merlin';
  next.brawl!.playerStates!.p1.camp = 'red';

  // p1 投失败，p2 投成功 -> 任务失败
  next = transition(next, 'p1', { type: 'missionVote', payload: { success: false } }, ['p1']);
  next = transition(next, 'p2', { type: 'missionVote', payload: { success: true } }, ['p2']);

  // 验证观音私密收到探查结果：p1 投了失败牌 (success = false)
  const viewGuanyin = projectGame(next, guanyinId);
  assert.ok(viewGuanyin.selfBrawl?.guanyinGanluResult, 'Guanyin receives ganlu result');
  assert.equal(viewGuanyin.selfBrawl?.guanyinGanluResult?.targetSeat, 1);
  assert.equal(viewGuanyin.selfBrawl?.guanyinGanluResult?.success, false);

  // 其他玩家绝不能看到该私密结果
  const viewP2 = projectGame(next, 'p2');
  assert.equal(viewP2.selfBrawl?.guanyinGanluResult, undefined);
});

test('brawl: Huangmei Laoguai [jiashe_leiyin] delivers fake Bodhi enlightenment privately without public event leak', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-huangmei-fake', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  game.phase = 'proposing'; game.mission = 2;
  const huangmeiId = 'p6';
  const targetId = 'p2'; // 黄眉选定栽赃的目标
  const blueReceiverId = 'p3'; // 蓝方非悟空玩家

  game.brawl!.playerStates![huangmeiId] = { userId: huangmeiId, seat: 6, roleId: 'huangmei_laoguai', camp: 'red', skillUsed: false };
  game.brawl!.playerStates![blueReceiverId] = { userId: blueReceiverId, seat: 3, roleId: 'zhu_bajie', camp: 'blue', skillUsed: false };
  game.brawl!.playerStates!.p1 = { userId: 'p1', seat: 1, roleId: 'sun_wukong', camp: 'blue', skillUsed: false };

  const eventCountBefore = game.brawl!.events.length;

  // 黄眉老怪发动【假设雷音】，假传佛旨指认 p2 为妖魔
  const next = transition(game, huangmeiId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'jiashe_leiyin', targetPlayerId: targetId },
  }, [huangmeiId]);

  // 1. 验证公屏绝不产生自爆战报（完全静默）
  assert.equal(next.brawl!.events.length, eventCountBefore, 'Public battle events MUST be silent (no self-doxxing)');

  // 2. 验证受害蓝方玩家私密收到了与菩提祖师格式完全相同的点化提示
  const receiverId = next.brawl!.secrets!.letters![0].recipient;
  const viewReceiver = projectGame(next, receiverId);
  assert.ok(viewReceiver.selfBrawl?.putiDianhuaNotice, 'Targeted blue player receives divine notice');
  assert.ok(viewReceiver.selfBrawl.putiDianhuaNotice.includes('密信'), 'Notice pretends to be Bodhi');
  assert.ok(viewReceiver.selfBrawl.putiDianhuaNotice.includes('2号'), 'Notice frames player 2');

  // 3. 验证黄眉本人收到回执确认
  const viewHuangmei = projectGame(next, huangmeiId);
  assert.ok(viewHuangmei.selfBrawl?.huangmeiNotice, 'Huangmei receives confirmation');

  // 4. 验证孙悟空和其他人绝不提前收到泄密
  const viewWukong = projectGame(next, 'p1');
  assert.equal(viewWukong.selfBrawl?.putiDianhuaNotice, undefined);
});

test('brawl: Bai Gujing [huapi_lijian] silently increments failure cards without public event leak', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-baigu-lijian', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  const baiguId = 'p5';
  game.brawl!.playerStates![baiguId] = { userId: baiguId, seat: 5, roleId: 'bai_gujing', camp: 'red', skillUsed: false };

  // 白骨精发动绝技【画皮离间】
  let next = transition(game, baiguId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'huapi_lijian' },
  }, [baiguId]);

  // 1. 发动时公屏完全静默（绝无自爆战报）
  assert.equal(next.brawl!.events.length, 0, 'No public battle event on activation');
  assert.equal(next.brawl?.secrets?.baiguLijianArmed, true);

  // 2. 模拟出征：3 人队伍（1 红 2 蓝），实际只有 1 张失败票
  next.phase = 'mission';
  next.rounds.push({ number: 1, mission: 1, captainId: 'p1', team: ['p1', 'p2', 'p3'], direction: 'clockwise' });
  next.roles.p1 = 'assassin';
  next.roles.p2 = 'merlin';
  next.roles.p3 = 'loyal';
  next.brawl!.playerStates!.p1.camp = 'red';
  next.brawl!.playerStates!.p2.camp = 'blue';
  next.brawl!.playerStates!.p3.camp = 'blue';

  next = transition(next, 'p1', { type: 'missionVote', payload: { success: false } }, ['p1']); // 1 失败
  next = transition(next, 'p2', { type: 'missionVote', payload: { success: true } }, ['p2']);
  next = transition(next, 'p3', { type: 'missionVote', payload: { success: true } }, ['p3']);

  // 3. 验证战报结果被静默篡改：实际 1 败，虚增为 2 败！
  assert.equal(next.rounds.at(-1)?.result?.failures, 1);
  assert.equal(projectGame(next,'p2').rounds.at(-1)?.result?.failures, 2, 'Only the public report is inflated');
  assert.equal(next.rounds.at(-1)?.result?.passed, false);

  // 4. 验证公屏战报中绝无白骨精或离间字样的广播（不打自招），好人只能看到出征 2 败并陷入自相残杀
  const hasBaiguEvent = next.brawl?.events.some(e => e.roleId === 'bai_gujing' || e.skillName === '画皮离间');
  assert.equal(hasBaiguEvent, false, 'Public events MUST NOT mention Bai Gujing skill');

  // 5. 验证白骨精本人私密面板收到离间得逞提示
  const viewBaigu = projectGame(next, baiguId);
  assert.ok(viewBaigu.selfBrawl?.baiguLijianStatus?.includes('离间魔功已得逞'));
});

test('brawl: Baiyan Mojun [huanghua_ducha] poisons success vote silently with tier probability without public event leak', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));
  const game = createGame('brawl-baiyan-ducha', players, { ...defaultSettings, playerCount: 6, brawlModeEnabled: true }, a => a);
  const baiyanId = 'p6';
  game.brawl!.playerStates![baiyanId] = { userId: baiyanId, seat: 6, roleId: 'baiyan_mojun', camp: 'red', skillUsed: false };

  // 百眼魔君对 p2 下毒茶
  let next = transition(game, baiyanId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'huanghua_ducha', targetPlayerId: 'p2' },
  }, [baiyanId]);

  // 1. 发动时公屏完全静默（绝无自爆战报）
  assert.equal(next.brawl!.events.length, 0, 'No public battle event on activation');
  assert.equal(next.brawl?.secrets?.baiyanDuchaTargetId, 'p2');

  // 2. 模拟 3 人车队出征（小车 <= 3人，1/3 概率生效）
  next.phase = 'mission';
  next.rounds.push({ number: 1, mission: 1, captainId: 'p1', team: ['p1', 'p2', 'p3'], direction: 'clockwise' });
  next.roles.p1 = 'loyal';
  next.roles.p2 = 'merlin';
  next.roles.p3 = 'loyal';
  next.brawl!.playerStates!.p1.camp = 'blue';
  next.brawl!.playerStates!.p2.camp = 'blue';
  next.brawl!.playerStates!.p3.camp = 'blue';

  const originalRandom = Math.random;
  try {
    Math.random = () => 0.1; // 0.1 < 0.333，毒发触发

    // 全纯好人车，3 个人全部投了成功牌
    next = transition(next, 'p1', { type: 'missionVote', payload: { success: true } }, ['p1']);
    next = transition(next, 'p2', { type: 'missionVote', payload: { success: true } }, ['p2']);
    next = transition(next, 'p3', { type: 'missionVote', payload: { success: true } }, ['p3']);

    // 3. 验证原本 3 成功的纯好人车，因 p2 中毒茶，成功牌被强行静默毒化为 1 失败牌！
    assert.equal(next.rounds.at(-1)?.result?.failures, 1, 'Pure good team fails due to poisoned tea');
    assert.equal(next.rounds.at(-1)?.result?.passed, false);

    // 4. 验证公屏绝无百眼魔君或毒茶广播（绝不自爆）
    const hasBaiyanEvent = next.brawl?.events.some(e => e.roleId === 'baiyan_mojun' || e.skillName === '黄花毒茶');
    assert.equal(hasBaiyanEvent, false, 'Public events MUST NOT mention Baiyan Mojun or poison tea');

    // 5. 验证百眼魔君本人私密面板收到毒发回执
    const viewBaiyan = projectGame(next, baiyanId);
    assert.ok(viewBaiyan.selfBrawl?.baiyanDuchaStatus?.includes('黄花毒茶毒发'));
  } finally {
    Math.random = originalRandom;
  }
});

test('brawl: post-game replay timeline is strictly hidden during active game and fully decrypted upon game end', () => {
  const players = Array.from({ length: 8 }, (_, i) => ({ id: `p${i + 1}`, nickname: `P${i + 1}`, seat: i + 1 }));
  let game = createGame('brawl-replay-test', players, { ...defaultSettings, playerCount: 8, brawlModeEnabled: true }, a => a);

  // 1. 对局进行中（未分胜负）：projectGame 绝不泄露 replayTimeline 与暗中施法目标，且 events 为空
  const inGameView = projectGame(game, 'p1');
  assert.equal(inGameView.brawl?.replayTimeline, undefined, 'Replay timeline MUST be undefined during active game');
  assert.deepEqual(inGameView.brawl?.events, [], 'Public battle events MUST be empty during active game');
  assert.equal('secrets' in (inGameView.brawl ?? {}), false, 'Secrets MUST be scrubbed from public view');

  // 2. 模拟百眼魔君暗中下毒
  const baiyanId = game.players.find(p => game.brawl?.playerStates![p.id]?.camp === 'red')!.id;
  game.brawl!.playerStates![baiyanId] = {
    userId: baiyanId,
    seat: 8,
    roleId: 'baiyan_mojun',
    camp: 'red',
    skillUsed: false,
  };
  game = transition(game, baiyanId, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'huanghua_ducha', targetPlayerId: 'p2' },
  }, [baiyanId]);

  // 对局中再次校验：依然严格保密
  const midGameView = projectGame(game, 'p2');
  assert.equal(midGameView.brawl?.replayTimeline, undefined, 'Still hidden during mid-game');
  assert.deepEqual(midGameView.brawl?.events, [], 'Public battle events MUST stay empty during mid-game');

  // 3. 模拟一轮任务出征并毒化翻车
  game.phase = 'mission';
  game.rounds.push({ number: 1, mission: 1, captainId: 'p1', team: ['p1', 'p2', 'p3'], direction: 'clockwise' });
  const originalRandom = Math.random;
  try {
    Math.random = () => 0.1; // 触发 1/3 毒发
    game = transition(game, 'p1', { type: 'missionVote', payload: { success: true } }, ['p1']);
    game = transition(game, 'p2', { type: 'missionVote', payload: { success: true } }, ['p2']);
    game = transition(game, 'p3', { type: 'missionVote', payload: { success: true } }, ['p3']);
  } finally {
    Math.random = originalRandom;
  }

  // 4. 模拟终局刺杀
  game.phase = 'assassination';
  game.roles.p1 = 'assassin';
  game.roles.p2 = 'merlin';
  game = transition(game, 'p1', {
    type: 'assassinate',
    payload: { targetId: 'p2' },
  }, ['p1']);

  // 验证对局已结束
  assert.ok(game.result, 'Game is finished');

  // 5. 终局后：projectGame 完整解密下发 replayTimeline
  const endedView = projectGame(game, 'p2');
  assert.ok(endedView.brawl?.replayTimeline, 'Replay timeline MUST be exposed when game ends');
  assert.ok(endedView.brawl.replayTimeline.length >= 3, 'Contains initial, skill use, mission poison, and assassination actions');

  // 验证包含百眼魔君下毒与毒发记录
  const poisonAction = endedView.brawl.replayTimeline.find(a => a.roleId === 'baiyan_mojun' && a.phase === 'mission_resolved');
  assert.ok(poisonAction, 'Contains poisoned tea replay entry');
  assert.equal(poisonAction.outcome, 'success');
  assert.ok(poisonAction.detail.includes('黄花毒茶毒发成功'));
  assert.ok(poisonAction.targetNickname?.includes('P2'));

  // 验证包含刺杀记录
  const assassinateAction = endedView.brawl.replayTimeline.find(a => a.phase === 'assassination' && a.roleId === 'hong_haier');
  assert.ok(assassinateAction, 'Contains assassination replay entry');
  assert.equal(assassinateAction.outcome, 'success');
  assert.ok(assassinateAction.detail.includes('一举命中齐天大圣'));
});

test('brawl: role preferences partition players strictly into blue/red teams respecting camp preference', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  // u1 chooses 5 Red roles:
  const u1Prefs = ['niu_mowang', 'dapeng_jinchibird', 'baigu_jing', 'huangfeng_guai', 'qingmao_shizi'];
  // u2 chooses 5 Blue roles:
  const u2Prefs = ['erlang_shen', 'nezha', 'zhenyuan_daxian', 'guanyin_pusa', 'rulai_fozu'];

  const game = reconstructDeal(
    'brawl-test-camp-prefs',
    players,
    { ...defaultSettings, playerCount: 10, brawlModeEnabled: true, rolePreferenceEnabled: true },
    a => a,
    { rolePreferences: { u1: u1Prefs, u2: u2Prefs } }
  );

  assert.equal(game.brawl!.playerStates!['u1'].camp, 'red', 'Player with 5 red preferences must be assigned to Red camp');
  assert.equal(game.brawl!.playerStates!['u2'].camp, 'blue', 'Player with 5 blue preferences must be assigned to Blue camp');
});

test('brawl: 10-player brawl contains no Oberon or Guinevere base roles, all Red players see each other', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  const game = createGame(
    'brawl-10p-no-oberon',
    players,
    { ...defaultSettings, playerCount: 10, brawlModeEnabled: true },
    a => a
  );

  // 基础身份池中绝不能出现 oberon 或 guinevere
  const baseRoles = Object.values(game.roles);
  assert.equal(baseRoles.includes('oberon' as any), false, 'Base roles must NOT contain oberon');
  assert.equal(baseRoles.includes('guinevere' as any), false, 'Base roles must NOT contain guinevere');

  // 验证红方视野：除孤狼牛魔王外互相可见
  const redPlayers = players.filter(p => game.brawl!.playerStates![p.id].camp === 'red');
  assert.equal(redPlayers.length, 4, '10-player brawl has 4 red players');
  for (const redP of redPlayers) {
    const view = projectGame(game, redP.id);
    if (game.brawl!.playerStates![redP.id].roleId === 'niu_mowang') {
      assert.equal(view.self!.evilIds.length, 0, 'Niu Mowang does not see other Red teammates');
    } else {
      const expectedOtherReds = redPlayers.filter(p => p.id !== redP.id && game.brawl!.playerStates![p.id].roleId !== 'niu_mowang').map(p => p.id);
      for (const otherRed of expectedOtherReds) {
        assert.ok(view.self!.evilIds.includes(otherRed), `Red player ${redP.id} must see teammate ${otherRed}`);
      }
    }
  }
});

test('brawl: Niu Mowang is an isolated rogue demon (evilIds empty, other demons cannot see him, Merlin sees his aura)', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  const game = createGame(
    'brawl-niu-mowang-isolated',
    players,
    { ...defaultSettings, playerCount: 10, brawlModeEnabled: true },
    a => a
  );

  const redPlayers = players.filter(p => game.brawl!.playerStates![p.id].camp === 'red');
  const niuPlayer = redPlayers[0];
  const otherRed1 = redPlayers[1];
  const otherRed2 = redPlayers[2];
  const merlinPlayer = players.find(p => game.roles[p.id] === 'merlin')!;

  // 强制将 niuPlayer 设为牛魔王，otherRed1 设为白骨精，otherRed2 设为铁扇公主
  game.brawlRoles![niuPlayer.id] = 'niu_mowang';
  game.brawl!.playerStates![niuPlayer.id].roleId = 'niu_mowang';
  game.brawlRoles![otherRed1.id] = 'bai_gujing';
  game.brawl!.playerStates![otherRed1.id].roleId = 'bai_gujing';
  game.brawlRoles![otherRed2.id] = 'tieshan_gongzhu';
  game.brawl!.playerStates![otherRed2.id].roleId = 'tieshan_gongzhu';

  // 1. 牛魔王视角：看不见任何红方队友 (evilIds 为空)
  const niuView = projectGame(game, niuPlayer.id);
  assert.equal(niuView.self!.evilIds.length, 0, 'Niu Mowang sees no evil teammates');

  // 2. 其他红方视角：能看见彼此，但绝对看不见牛魔王
  const otherRed1View = projectGame(game, otherRed1.id);
  assert.ok(otherRed1View.self!.evilIds.includes(otherRed2.id), 'Baigujing sees Tieshan');
  assert.ok(!otherRed1View.self!.evilIds.includes(niuPlayer.id), 'Baigujing does NOT see Niu Mowang');

  const otherRed2View = projectGame(game, otherRed2.id);
  assert.ok(otherRed2View.self!.evilIds.includes(otherRed1.id), 'Tieshan sees Baigujing');
  assert.ok(!otherRed2View.self!.evilIds.includes(niuPlayer.id), 'Tieshan does NOT see Niu Mowang');

  // 3. 孙悟空 (Merlin) 视角：能看见牛魔王的红方妖气
  const merlinView = projectGame(game, merlinPlayer.id);
  assert.ok(merlinView.self!.evilIds.includes(niuPlayer.id), 'Merlin sees Niu Mowang evil aura');
  assert.ok(merlinView.self!.evilIds.includes(otherRed1.id), 'Merlin sees Baigujing');
});

test('brawl: Huangmei Laoguai has mutual vision with Red teammates, but is masked from Merlin', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  const game = createGame(
    'brawl-huangmei-vision',
    players,
    { ...defaultSettings, playerCount: 10, brawlModeEnabled: true },
    a => a
  );

  const redPlayers = players.filter(p => game.brawl!.playerStates![p.id].camp === 'red');
  const huangmeiPlayer = redPlayers[0];
  const otherRed = redPlayers[1];
  const merlinPlayer = players.find(p => game.roles[p.id] === 'merlin')!;

  // 强制将 huangmeiPlayer 的 brawl 角色设为黄眉老怪，otherRed 设为普通妖魔（避免随机抽到孤狼牛魔王导致偶发抖动）
  game.brawlRoles![huangmeiPlayer.id] = 'huangmei_laoguai';
  game.brawl!.playerStates![huangmeiPlayer.id].roleId = 'huangmei_laoguai';
  game.brawlRoles![otherRed.id] = 'bai_gujing';
  game.brawl!.playerStates![otherRed.id].roleId = 'bai_gujing';

  // 1. 黄眉老怪看其他红方队友：可见
  const huangmeiView = projectGame(game, huangmeiPlayer.id);
  assert.ok(huangmeiView.self!.evilIds.includes(otherRed.id), 'Huangmei sees red teammate');

  // 2. 其他红方队友看黄眉老怪：可见
  const otherRedView = projectGame(game, otherRed.id);
  assert.ok(otherRedView.self!.evilIds.includes(huangmeiPlayer.id), 'Red teammate sees Huangmei');

  // 3. 孙悟空 (Merlin) 看黄眉老怪：严格不可见！
  const merlinView = projectGame(game, merlinPlayer.id);
  assert.ok(!merlinView.self!.evilIds.includes(huangmeiPlayer.id), 'Merlin does NOT see Huangmei');
});

test('brawl: Brawl mode completely disables Guanyin 5-second window, and Rulai cannot trigger Guanyin mirror', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  let game = createGame(
    'brawl-no-guanyin-window',
    players,
    { ...defaultSettings, playerCount: 10, brawlModeEnabled: true, treasuresEnabled: true },
    a => a
  );

  // 验证 hasUnusedGuanyin 返回 false
  assert.equal(hasUnusedGuanyin(), false, 'hasUnusedGuanyin must be false in brawl mode');

  // 模拟组队表决全票通过
  const captain = game.players[0].id;
  game.phase = 'discussion';
  game.rounds.push({
    number: 1,
    mission: 1,
    captainId: captain,
    team: [players[0].id, players[1].id, players[2].id],
    direction: 'clockwise',
  });
  game = transition(game, captain, { type: 'startTeamVote', payload: {} }, [captain]);

  for (const p of players) {
    game = transition(game, p.id, { type: 'teamVote', payload: { approve: true } }, [p.id]);
  }

  // 表决通过后应直接进入 mission 阶段，绝不触发 guanyin_window
  assert.equal(game.phase, 'mission', 'Must transition directly to mission phase');
});

test('brawl: Red skills strictly check if target is on mission team without transferring, reporting misses cleanly', () => {
  const players = Array.from({ length: 10 }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  let game = createGame('brawl-red-target-check', players, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);

  const jinjiaoPlayer = players.find(p => game.brawl!.playerStates![p.id].camp === 'red')!;
  game.brawlRoles![jinjiaoPlayer.id] = 'jinjiao_dawang';
  game.brawl!.playerStates![jinjiaoPlayer.id].roleId = 'jinjiao_dawang';
  game.brawl!.playerStates![jinjiaoPlayer.id].skillUsed = false;

  // 1. 金角锁定 p10（不在发车队伍中）
  game = transition(game, jinjiaoPlayer.id, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'zijin_hulu', targetPlayerId: 'p10' },
  }, [jinjiaoPlayer.id]);

  // 车上成员为 p1, p2, p3 (均为蓝方，p10 不在车上)
  const blueBoarders = ['p1', 'p2', 'p3'];
  for (const bId of blueBoarders) {
    game.brawl!.playerStates![bId].camp = 'blue';
  }

  game.phase = 'mission';
  game.rounds.push({
    number: 1,
    mission: 1,
    captainId: 'p1',
    team: blueBoarders,
    direction: 'clockwise',
  });

  // 全员投成功
  game = transition(game, 'p1', { type: 'missionVote', payload: { success: true } }, ['p1']);
  game = transition(game, 'p2', { type: 'missionVote', payload: { success: true } }, ['p2']);
  game = transition(game, 'p3', { type: 'missionVote', payload: { success: true } }, ['p3']);

  // 验证：绝不发生转嫁！任务必须全票成功，红方不能偷梁换柱
  const resolvedRound = game.rounds[0];
  assert.equal(resolvedRound.result?.passed, true, 'Mission succeeds because target p10 was not on board');
  assert.equal(resolvedRound.result?.failures, 0, 'No failures absorbed because target was not on car');

  // 验证金角大王收到专属私密回执：明确说明所选目标未出征，葫芦吸空
  const jinjiaoView = projectGame(game, jinjiaoPlayer.id);
  assert.ok(jinjiaoView.selfBrawl?.jinjiaoNotice, 'Jinjiao receives private notice');
  assert.ok(jinjiaoView.selfBrawl!.jinjiaoNotice!.includes('未在出征车队中，葫芦吸空'), 'Notice confirms missed because target was off-team');

  // 2. 验证当目标确实在车上时，概率正常生效
  let game2 = createGame('brawl-red-target-hit', players, { ...defaultSettings, playerCount: 10, brawlModeEnabled: true }, a => a);
  const jinjiaoP2 = players.find(p => game2.brawl!.playerStates![p.id].camp === 'red')!;
  game2.brawlRoles![jinjiaoP2.id] = 'jinjiao_dawang';
  game2.brawl!.playerStates![jinjiaoP2.id].roleId = 'jinjiao_dawang';
  game2.brawl!.playerStates![jinjiaoP2.id].skillUsed = false;

  // 金角锁定 p2（在发车车队中）
  game2 = transition(game2, jinjiaoP2.id, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'zijin_hulu', targetPlayerId: 'p2' },
  }, [jinjiaoP2.id]);

  for (const bId of blueBoarders) {
    game2.brawl!.playerStates![bId].camp = 'blue';
  }
  game2.phase = 'mission';
  game2.rounds.push({
    number: 1,
    mission: 1,
    captainId: 'p1',
    team: blueBoarders,
    direction: 'clockwise',
  });

  const originalRandom = Math.random;
  try {
    Math.random = () => 0.1; // 触发 60% 吸收成功
    game2 = transition(game2, 'p1', { type: 'missionVote', payload: { success: true } }, ['p1']);
    game2 = transition(game2, 'p2', { type: 'missionVote', payload: { success: true } }, ['p2']);
    game2 = transition(game2, 'p3', { type: 'missionVote', payload: { success: true } }, ['p3']);
  } finally {
    Math.random = originalRandom;
  }

  // 验证在车上的目标被精准吸收
  const resolvedRound2 = game2.rounds[0];
  assert.equal(resolvedRound2.result?.failures, 1, 'Target p2 was on car and absorbed into 1 failure');
  const hitView = projectGame(game2, jinjiaoP2.id);
  assert.ok(hitView.selfBrawl!.jinjiaoNotice!.includes('紫金红葫芦神威显圣'), 'Notice confirms hit on target p2');
});

test('brawl: anti-streak and protections rotate camps even when player has strong role preferences', () => {
  const players = Array.from({ length: 9 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  // u1 chooses 5 Red roles, but has been Red for 3 consecutive games
  const u1Prefs = ['niu_mowang', 'dapeng_jinchibird', 'baigu_jing', 'huangfeng_guai', 'qingmao_shizi'];

  const game = reconstructDeal(
    'brawl-anti-streak-test',
    players,
    { ...defaultSettings, playerCount: 9, brawlModeEnabled: true, rolePreferenceEnabled: true },
    a => a,
    {
      rolePreferences: { u1: u1Prefs },
      recentRoles: { u1: ['minion', 'assassin', 'morgana'] }, // 3 red streaks
    }
  );

  // Due to 3 consecutive red streaks, u1 MUST be forced to Blue team despite Red preference
  assert.equal(game.brawl!.playerStates!['u1'].camp, 'blue', 'u1 must rotate to Blue camp after 3 red streaks');
});

test('brawl: Sun Wukong (Merlin) does not stick to the same player under boss cooldown', () => {
  const players = Array.from({ length: 9 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  // u1 prefers sun_wukong, but was merlin in the previous game and is under boss cooldown
  const u1Prefs = ['sun_wukong', 'tang_seng'];
  const u2Prefs = ['sun_wukong', 'erlang_shen'];

  const game = reconstructDeal(
    'brawl-wukong-rotation-test',
    players,
    { ...defaultSettings, playerCount: 9, brawlModeEnabled: true, rolePreferenceEnabled: true },
    a => a,
    {
      rolePreferences: { u1: u1Prefs, u2: u2Prefs },
      recentRoles: { u1: ['merlin'] },
      bossCooldownUserIds: ['u1'],
    }
  );

  assert.notEqual(game.roles['u1'], 'merlin', 'u1 must NOT be Sun Wukong when on boss cooldown');
});

test('brawl: Guanyin Pusa receives private ganlu result when target goes on mission and notice if target not on team', () => {
  const players = Array.from({ length: 9 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  let game = createGame('brawl-guanyin-test', players, { ...defaultSettings, playerCount: 9, brawlModeEnabled: true }, a => a);
  const guanyinPlayer = players.find(p => game.brawl!.playerStates![p.id].roleId === 'guanyin_pusa')!;
  const targetPlayer = players.find(p => p.id !== guanyinPlayer.id && game.brawl!.playerStates![p.id].camp === 'blue')!;
  const redPlayer = players.find(p => game.brawl!.playerStates![p.id].camp === 'red')!;
  const thirdPlayer = players.find(p => p.id !== guanyinPlayer.id && p.id !== targetPlayer.id && p.id !== redPlayer.id)!;

  // 观音对 targetPlayer 洒甘露
  game = transition(game, guanyinPlayer.id, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'jingping_ganlu', targetPlayerId: targetPlayer.id },
  }, [guanyinPlayer.id]);

  // 随队出征
  game.phase = 'mission';
  game.rounds.push({
    number: 1,
    mission: 1,
    captainId: thirdPlayer.id,
    team: [targetPlayer.id, redPlayer.id, thirdPlayer.id],
    direction: 'clockwise',
  });

  // 模拟出征：targetPlayer 投了成功，redPlayer 投了失败（整体任务失败）
  game = transition(game, targetPlayer.id, { type: 'missionVote', payload: { success: true } }, [targetPlayer.id]);
  game = transition(game, thirdPlayer.id, { type: 'missionVote', payload: { success: true } }, [thirdPlayer.id]);
  game = transition(game, redPlayer.id, { type: 'missionVote', payload: { success: false } }, [redPlayer.id]);

  const guanyinView = projectGame(game, guanyinPlayer.id);
  assert.ok(guanyinView.selfBrawl?.guanyinGanluResult, 'Guanyin receives ganlu result');
  assert.equal(guanyinView.selfBrawl?.guanyinGanluResult?.targetSeat, targetPlayer.seat);
  assert.equal(guanyinView.selfBrawl?.guanyinGanluResult?.success, true, 'Guanyin knows targetPlayer voted success');
  assert.ok(guanyinView.selfBrawl?.guanyinNotice?.includes('成功牌'), 'Notice confirms success card');
});

test('brawl: Qingmao Shizi [dakou_tuntian] ejects team member during discussion/vote and cancels vote', () => {
  const players = Array.from({ length: 9 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  let game = createGame('brawl-qingshi-test', players, { ...defaultSettings, playerCount: 9, brawlModeEnabled: true }, a => a);
  const qingshiPlayer = players.find(p => game.brawl!.playerStates![p.id].camp === 'red')!;
  game.brawlRoles![qingshiPlayer.id] = 'qingmao_shizi';
  game.brawl!.playerStates![qingshiPlayer.id].roleId = 'qingmao_shizi';
  game.brawl!.playerStates![qingshiPlayer.id].skillUsed = false;

  const captainPlayer = players.find(p => p.id !== qingshiPlayer.id)!;
  const targetPlayer = players.find(p => p.id !== qingshiPlayer.id && p.id !== captainPlayer.id)!;
  const thirdPlayer = players.find(p => p.id !== qingshiPlayer.id && p.id !== captainPlayer.id && p.id !== targetPlayer.id)!;

  // 队长提出车队 [captain, target, third] 并进入 team_vote
  game.phase = 'team_vote';
  game.rounds.push({
    number: 1,
    mission: 1,
    captainId: captainPlayer.id,
    team: [captainPlayer.id, targetPlayer.id, thirdPlayer.id],
    direction: 'clockwise',
  });

  // 青毛狮子怪吞走 targetPlayer
  game = transition(game, qingshiPlayer.id, {
    type: 'brawlCommand',
    payload: { action: 'useSkill', skillId: 'dakou_tuntian', targetPlayerId: targetPlayer.id },
  }, [qingshiPlayer.id]);

  // 原提案保留被禁者，下一次提名才排除。
  assert.equal(game.rounds[0].team.includes(targetPlayer.id), true);
  assert.equal(game.rounds[0].cancellation, 'member_banned');
  assert.equal(game.phase, 'proposing', 'Phase rolled back to proposing');
  assert.equal(game.brawl?.qingshiTuntianTargetId, targetPlayer.id, 'Qingmao Shizi bans targetPlayer natively');

  const qingshiView = projectGame(game, qingshiPlayer.id);
  assert.ok(qingshiView.selfBrawl?.generalFeedback?.includes('大口吞天'), 'Qingmao Shizi receives generalFeedback confirmation');
});

test('brawl: human-centric wish-direct engine assigns non-core roles directly from players wishes', () => {
  const players = Array.from({ length: 9 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  // u4, u5 分别心仪 如来佛祖 和 镇元大仙（均为仙佛非核心角色）
  // u1 心仪 孙悟空（仙佛核心）
  // u2 心仪 唐僧（仙佛核心）
  // u3 心仪 观音菩萨（仙佛核心）
  const rolePreferences = {
    u1: ['sun_wukong'],
    u2: ['tang_seng'],
    u3: ['guanyin_pusa'],
    u4: ['rulai_fozu'],
    u5: ['zhenyuan_daxian'],
    // 红方
    u6: ['hong_haier'],
    u7: ['liuer_mihou'],
    u8: ['huangmei_laoguai'],
    u9: ['jinchi_dapeng'], // 红方非核心
  };

  const game = reconstructDeal(
    'wish-direct-test-1',
    players,
    { ...defaultSettings, playerCount: 9, brawlModeEnabled: true, rolePreferenceEnabled: true },
    a => a,
    { rolePreferences }
  );

  // 验证仙佛阵营全员精准命中心愿
  assert.equal(game.brawlRoles!['u1'], 'sun_wukong');
  assert.equal(game.brawl!.playerStates!['u1'].wishRank, 1);
  assert.equal(game.brawlRoles!['u2'], 'tang_seng');
  assert.equal(game.brawl!.playerStates!['u2'].wishRank, 1);
  assert.equal(game.brawlRoles!['u3'], 'guanyin_pusa');
  assert.equal(game.brawl!.playerStates!['u3'].wishRank, 1);
  assert.equal(game.brawlRoles!['u4'], 'rulai_fozu');
  assert.equal(game.brawl!.playerStates!['u4'].wishRank, 1);
  assert.equal(game.brawlRoles!['u5'], 'zhenyuan_daxian');
  assert.equal(game.brawl!.playerStates!['u5'].wishRank, 1);

  // 验证红方金翅大鹏雕作为非核心角色，精准直达进入游戏
  assert.equal(game.brawlRoles!['u9'], 'jinchi_dapeng');
  assert.equal(game.brawl!.playerStates!['u9'].wishRank, 1);

  // 验证盲盒池与情报联动：盲盒池准确收录了玩家直选进场的非核心角色
  assert.ok(game.brawl!.blindBox!.bluePoolRoles.includes('rulai_fozu'));
  assert.ok(game.brawl!.blindBox!.bluePoolRoles.includes('zhenyuan_daxian'));
  assert.ok(game.brawl!.blindBox!.redPoolRoles.includes('jinchi_dapeng'));

  // 验证投影视图 projectGame 成功透传 wishRank 给玩家前端
  const u4View = projectGame(game, 'u4');
  assert.equal(u4View.selfBrawl?.wishRank, 1);
});

test('brawl: wish competition resolution and cascade to lower ranks', () => {
  const players = Array.from({ length: 9 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  // u4 与 u5 同时将 如来佛祖 作为第一志愿争抢
  // u4 第二志愿为 镇元大仙
  // u5 第二志愿为 玉皇大帝
  const rolePreferences = {
    u1: ['sun_wukong'],
    u2: ['tang_seng'],
    u3: ['guanyin_pusa'],
    u4: ['rulai_fozu', 'zhenyuan_daxian'],
    u5: ['rulai_fozu', 'yuhuang_dadi'],
    u6: ['hong_haier'],
    u7: ['liuer_mihou'],
    u8: ['huangmei_laoguai'],
    u9: ['jinchi_dapeng'],
  };

  const game = reconstructDeal(
    'wish-competition-test',
    players,
    { ...defaultSettings, playerCount: 9, brawlModeEnabled: true, rolePreferenceEnabled: true },
    a => a,
    { rolePreferences }
  );

  // 必然有一人拿到 如来佛祖 (wishRank: 1)，另一人顺延拿到第二志愿 (wishRank: 2)
  const u4Role = game.brawlRoles!['u4'];
  const u5Role = game.brawlRoles!['u5'];
  const u4Rank = game.brawl!.playerStates!['u4'].wishRank;
  const u5Rank = game.brawl!.playerStates!['u5'].wishRank;

  if (u4Role === 'rulai_fozu') {
    assert.equal(u4Rank, 1, 'u4 won rulai with rank 1');
    assert.equal(u5Role, 'yuhuang_dadi', 'u5 cascaded to rank 2 yuhuang');
    assert.equal(u5Rank, 2, 'u5 wishRank is 2');
  } else {
    assert.equal(u5Role, 'rulai_fozu', 'u5 won rulai with rank 1');
    assert.equal(u5Rank, 1, 'u5 wishRank is 1');
    assert.equal(u4Role, 'zhenyuan_daxian', 'u4 cascaded to rank 2 zhenyuan');
    assert.equal(u4Rank, 2, 'u4 wishRank is 2');
  }
});

test('brawl: smooth anti-streak allows natural same-camp continuation without rigid oscillation', () => {
  const players = Array.from({ length: 9 }, (_, i) => ({
    id: `u${i + 1}`,
    nickname: `玩家${i + 1}`,
    seat: i + 1,
  }));

  // u1, u2, u3 played Red in the previous single match (redStreak = 1)
  // u4, u5, u6, u7, u8, u9 played Blue (blueStreak = 1)
  const recentRoles: Record<string, Role[]> = {
    u1: ['minion'],
    u2: ['assassin'],
    u3: ['morgana'],
    u4: ['merlin'],
    u5: ['percival'],
    u6: ['loyal'],
    u7: ['loyal'],
    u8: ['loyal'],
    u9: ['loyal'],
  };

  let sameCampContinuationCount = 0;
  const iterations = 50;
  for (let i = 0; i < iterations; i++) {
    const game = createGame(
      `brawl-streak-test-${i}`,
      players,
      { ...defaultSettings, playerCount: 9, brawlModeEnabled: true },
      a => a,
      { recentRoles }
    );
    // Count if any of u1, u2, u3 is Red again
    const u1Camp = game.brawl!.playerStates!['u1'].camp;
    const u2Camp = game.brawl!.playerStates!['u2'].camp;
    const u3Camp = game.brawl!.playerStates!['u3'].camp;
    if (u1Camp === 'red' || u2Camp === 'red' || u3Camp === 'red') {
      sameCampContinuationCount++;
    }
  }

  // Under the old 81x penalty, sameCampContinuationCount was exactly 0 (100% ping-pong lockout)
  // Under the new smooth formula, single-streak players have natural ~25%-40% continuation opportunity
  assert.ok(
    sameCampContinuationCount > 0,
    `Natural continuation occurred in ${sameCampContinuationCount}/${iterations} games (no longer 0% lockout)`
  );

  // Now verify strict 3-streak protection: u1 has 3 consecutive red streaks
  const hardRedStreakRoles: Record<string, Role[]> = {
    u1: ['minion', 'assassin', 'morgana'],
  };
  for (let i = 0; i < 10; i++) {
    const game = createGame(
      `brawl-hard-streak-test-${i}`,
      players,
      { ...defaultSettings, playerCount: 9, brawlModeEnabled: true },
      a => a,
      { recentRoles: hardRedStreakRoles }
    );
    assert.equal(game.brawl!.playerStates!['u1'].camp, 'blue', 'Player with 3 red streaks is strictly guaranteed Blue');
  }
});


