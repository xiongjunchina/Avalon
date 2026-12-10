import type { GameSummary, Replay } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, type GameState } from '@avalon/game-core';

/** Read the durable assigned role, never the classic compatibility role or bonus skill. */
export function brawlHistorySelfFields(game: GameState, userId: string): Partial<GameSummary['self']> {
  if (!['finished', 'aborted'].includes(game.phase)) return {};
  const roleId = game.brawlRoles?.[userId];
  if (!roleId) return {};
  const role = BRAWL_ROLE_REGISTRY[roleId];
  return { brawlRoleId: roleId, brawlRoleName: role?.name ?? '未知乱斗角色', ...(role ? { team: role.camp } : {}) };
}

/** Completed replay fields only; never return the live private brawl container. */
export function brawlReplayFields(game: GameState): Pick<Replay, 'brawlRoles' | 'brawlBonusRoles' | 'brawlReplayTimeline'> {
  if ((!game.brawl?.enabled && !game.brawlRoles) || !['finished', 'aborted'].includes(game.phase)) return {};
  const bonusRoles = Object.fromEntries(game.players.flatMap(player => {
    const roleId = game.brawl?.playerStates?.[player.id]?.bonusRoleId;
    return roleId ? [[player.id, roleId]] : [];
  }));
  return {
    ...(game.brawlRoles ? { brawlRoles: Object.fromEntries(game.players.filter(player => game.brawlRoles![player.id]).map(player => [player.id, game.brawlRoles![player.id]])) } : {}),
    ...(Object.keys(bonusRoles).length ? { brawlBonusRoles: bonusRoles } : {}),
    ...(game.brawl?.replayTimeline ? { brawlReplayTimeline: game.brawl.replayTimeline.map(action => ({
      id: action.id, roundNumber: action.roundNumber, mission: action.mission, phase: action.phase,
      actorId: action.actorId, actorSeat: action.actorSeat, actorNickname: action.actorNickname,
      roleId: action.roleId, roleName: action.roleName, skillName: action.skillName,
      ...(action.targetId !== undefined ? { targetId: action.targetId } : {}),
      ...(action.targetSeat !== undefined ? { targetSeat: action.targetSeat } : {}),
      ...(action.targetNickname !== undefined ? { targetNickname: action.targetNickname } : {}),
      outcome: action.outcome, detail: action.detail, timestamp: action.timestamp,
    })) } : {}),
  };
}
