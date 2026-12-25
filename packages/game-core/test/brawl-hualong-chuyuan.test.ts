import test from 'node:test';
import assert from 'node:assert/strict';
import {
  captain,
  createGame,
  projectGame,
  transition,
  type GameState,
} from '../src/index.js';
import type { Player, Settings } from '@avalon/contracts';

const settings: Settings = {
  playerCount: 7,
  anonymousTeamVote: false,
  earlyAssassinationEnabled: false,
  autoRevealRoleEnabled: false,
  voiceChatEnabled: false,
  discussionMode: 'free',
  treasuresEnabled: false,
  guardianPerksEnabled: false,
  captainMode: 'seat_order',
  rejectionScope: 'game',
  brawlModeEnabled: true,
  rolePreferenceEnabled: false,
  brawlOrdealsEnabled: false,
  brawlPhantomVisionEnabled: false,
};

function makePlayers(count = 7): Player[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    seat: i + 1,
    nickname: `玩家${i + 1}`,
  }));
}

function makeGame(version?: string): { game: GameState; onlineIds: string[] } {
  const players = makePlayers(7);
  const onlineIds = players.map(p => p.id);
  const game = createGame('g-hualong', players, settings, xs => [...xs]);
  if (version) game.rulesetVersion = version;
  game.phase = 'proposing';
  game.confirmed = [...onlineIds];
  game.brawl!.playerStates!.p1 = { userId: 'p1', seat: 1, roleId: 'tang_seng', camp: 'blue', skillUsed: false };
  game.brawl!.playerStates!.p2 = { userId: 'p2', seat: 2, roleId: 'bai_longma', camp: 'blue', skillUsed: false };
  game.brawl!.playerStates!.p3 = { userId: 'p3', seat: 3, roleId: 'hong_haier', camp: 'red', skillUsed: false };
  game.brawl!.playerStates!.p4 = { userId: 'p4', seat: 4, roleId: 'guanyin_pusa', camp: 'blue', skillUsed: false };
  game.brawl!.playerStates!.p5 = { userId: 'p5', seat: 5, roleId: 'wangmu_niangniang', camp: 'blue', skillUsed: false };
  return { game, onlineIds };
}

test('new brawl games use brawl-v4 and expose 【化龙出渊】 for Bai Longma', () => {
  const { game } = makeGame();
  assert.equal(game.rulesetVersion, 'brawl-v4');
  const view = projectGame(game, 'p2');
  assert.equal(view.selfBrawl?.skill.skillId, 'hualong_chuyuan');
  assert.equal(view.selfBrawl?.skill.skillName, '化龙出渊');
  assert.equal(view.selfBrawl?.skill.actionType, 'target_player');
  assert.equal(view.selfBrawl?.skillControl?.canCast, false);
});

test('【化龙出渊】 swaps a non-captain teammate during team_vote, clears votes, refunds target-only skill, keeps unrelated skill and broadcasts publicly', () => {
  let { game, onlineIds } = makeGame();
  const cap = captain(game);
  assert.equal(cap, 'p1');
  // Draft captain p1 + red p3; enter discussion -> team_vote.
  game = transition(game, cap, { type: 'proposeTeam', payload: { playerIds: ['p1', 'p3'], direction: 'clockwise' } }, onlineIds);
  game = transition(game, cap, { type: 'startTeamVote', payload: {} }, onlineIds);
  // Arm Guanyin on p3 (target who will be swapped out) and Wangmu globally (must stay armed!).
  game = transition(game, 'p4', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'jingping_ganlu', targetPlayerId: 'p3' } }, onlineIds);
  game = transition(game, 'p5', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'jiuzhuan_xiantao' } }, onlineIds);
  // Cast one vote before swap.
  game = transition(game, 'p1', { type: 'teamVote', payload: { approve: true } }, onlineIds);

  const beforeView = projectGame(game, 'p2');
  const options = beforeView.selfBrawl?.skillControl?.targetOptions ?? [];
  assert.equal(beforeView.selfBrawl?.skillControl?.canCast, true);
  assert.deepEqual(options.filter(o => !o.disabled).map(o => o.playerId), ['p3']);

  const later = 1_800_000_000_000;
  game = transition(game, 'p2', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'hualong_chuyuan', targetPlayerId: 'p3' } }, onlineIds, { hostId: 'p1', now: later });

  assert.equal(game.phase, 'team_vote');
  assert.equal(game.rejectionCount, 0);
  assert.deepEqual(game.rounds.at(-1)?.team, ['p1', 'p2']);
  assert.deepEqual(game.teamVotes, {});
  assert.equal(game.teamVoteStartedAt, new Date(later).toISOString());
  assert.equal(game.brawl!.playerStates!.p2.skillUsed, true);
  // Guanyin targeted p3 who left the team -> refunded; Wangmu is team-wide -> still armed.
  assert.equal(game.brawl!.playerStates!.p4.skillUsed, false);
  assert.equal(game.brawl!.secrets?.guanyinGanluTargetId, undefined);
  assert.equal(game.brawl!.taoshouActive, true);
  assert.equal(game.brawl!.playerStates!.p5.skillUsed, true);
  // Public broadcast explicitly names replaced and replacement seats.
  const pub = projectGame(game, 'p6');
  assert.ok(pub.brawl!.events.some(e => e.visibility === 'anonymous_broadcast' && e.summary.includes('化龙出渊') && e.summary.includes('3号') && e.summary.includes('2号')));
  assert.ok(!JSON.stringify(pub.brawl!.events).includes('guanyin'));
});

test('【化龙出渊】 works in discussion and blocks captain target, off-team target, self already on team, banned caster, and forced launch', () => {
  let { game, onlineIds } = makeGame();
  game = transition(game, 'p1', { type: 'proposeTeam', payload: { playerIds: ['p1', 'p3'], direction: 'clockwise' } }, onlineIds);
  assert.equal(game.phase, 'discussion');
  // Invalid targets.
  assert.throws(() => transition(game, 'p2', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'hualong_chuyuan', targetPlayerId: 'p1' } }, onlineIds), /CANNOT_BAN_CAPTAIN/);
  assert.throws(() => transition(game, 'p2', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'hualong_chuyuan', targetPlayerId: 'p4' } }, onlineIds), /NOT_ON_TEAM/);
  assert.throws(() => transition(game, 'p2', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'hualong_chuyuan', targetPlayerId: 'p2' } }, onlineIds), /CANNOT_TARGET_SELF/);

  // Caster banned.
  const banned = structuredClone(game);
  banned.brawl!.zhizhuBannedTargetId = 'p2';
  assert.throws(() => transition(banned, 'p2', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'hualong_chuyuan', targetPlayerId: 'p3' } }, onlineIds), /CASTER_BANNED/);

  // Forced launch (2 rejections).
  const forced = structuredClone(game);
  forced.rejectionCount = 2;
  assert.throws(() => transition(forced, 'p2', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'hualong_chuyuan', targetPlayerId: 'p3' } }, onlineIds), /FORCED_LAUNCH_NO_VOTE/);

  // Caster already on team.
  let onTeam = makeGame().game;
  onTeam = transition(onTeam, 'p1', { type: 'proposeTeam', payload: { playerIds: ['p1', 'p2'], direction: 'clockwise' } }, onlineIds);
  assert.throws(() => transition(onTeam, 'p2', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'hualong_chuyuan', targetPlayerId: 'p1' } }, onlineIds), /ALREADY_ON_TEAM/);

  // Valid swap in discussion transitions straight into locked team_vote.
  const swapped = transition(game, 'p2', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'hualong_chuyuan', targetPlayerId: 'p3' } }, onlineIds);
  assert.equal(swapped.phase, 'team_vote');
  assert.deepEqual(swapped.rounds.at(-1)?.team, ['p1', 'p2']);
});

test('legacy brawl-v3 games retain 【龙马负重】 and extraSeatLimit = 1', () => {
  let { game, onlineIds } = makeGame('brawl-v3');
  const view = projectGame(game, 'p2');
  assert.equal(view.selfBrawl?.skill.skillId, 'longma_fuzhong');
  assert.equal(view.selfBrawl?.skill.skillName, '龙马负重');
  game = transition(game, 'p2', { type: 'brawlCommand', payload: { action: 'useSkill', skillId: 'longma_fuzhong' } }, onlineIds);
  assert.equal(game.brawl?.extraSeatLimit, 1);
});
