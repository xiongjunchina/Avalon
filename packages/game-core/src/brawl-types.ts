import type { Role, Team } from '@avalon/contracts';
import type { GameState } from './index.js';
export type { GameState } from './index.js';
export type { RoleProtectionOptions } from './role-assignment.js';

export class RuleError extends Error {}

export function requireRule(condition: unknown, code: string): asserts condition {
  if (!condition) throw new RuleError(code);
}

/** 5~12 人大乱斗各难出征人数表 */
export const BRAWL_MISSION_SIZES: Record<number, number[]> = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
  11: [3, 4, 5, 5, 6],
  12: [3, 4, 5, 6, 6],
};

/** 经典模式人数表兼容 */
export const MISSION_SIZES: Record<number, number[]> = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
  11: [3, 4, 5, 5, 5],
  12: [3, 4, 5, 6, 6],
};

export const BRAWL_BASE_ROLE_CONFIG: Record<number, Role[]> = {
  5: ['merlin', 'percival', 'loyal', 'morgana', 'assassin'],
  6: ['merlin', 'percival', 'loyal', 'loyal', 'morgana', 'assassin'],
  7: ['merlin', 'percival', 'loyal', 'loyal', 'morgana', 'assassin', 'minion'],
  8: ['merlin', 'percival', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'minion'],
  9: ['merlin', 'percival', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'minion', 'minion'],
  10: ['merlin', 'percival', 'loyal', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'minion', 'minion'],
  11: ['merlin', 'percival', 'loyal', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'minion', 'minion', 'minion'],
  12: ['merlin', 'percival', 'loyal', 'loyal', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'minion', 'minion', 'minion'],
};

export const RULESET_VERSION = 'standard-no-lancelot-v9';
const LEGACY_NINE_ROLES: Role[] = ['merlin', 'percival', 'guinevere', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'mordred'];

export const ROLE_CONFIG: Record<number, Role[]> = {
  5: ['merlin', 'percival', 'loyal', 'morgana', 'assassin'],
  6: ['merlin', 'percival', 'loyal', 'loyal', 'morgana', 'assassin'],
  7: ['merlin', 'percival', 'loyal', 'loyal', 'morgana', 'assassin', 'oberon'],
  8: ['merlin', 'percival', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'mordred'],
  9: ['merlin', 'percival', 'guinevere', 'loyal', 'loyal', 'morgana', 'assassin', 'mordred', 'minion'],
  10: ['merlin', 'percival', 'guinevere', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'mordred', 'oberon'],
  11: ['merlin', 'percival', 'guinevere', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'mordred', 'minion', 'oberon'],
  12: ['merlin', 'percival', 'guinevere', 'loyal', 'loyal', 'loyal', 'loyal', 'morgana', 'assassin', 'mordred', 'minion', 'oberon'],
};

// The roster, fifth mission threshold and minion's treasure must switch together.
export const usesFourRedClassicNine = (count: number, version: string) =>
  count === 9 && Number(version.match(/-v(\d+)$/)?.[1] ?? 0) >= 9;

export const isBrawlV3OrLater = (version?: string): boolean => {
  const n = Number(version?.match(/^brawl-v(\d+)$/)?.[1] ?? 0);
  return Number.isFinite(n) && n >= 3;
};

/** New brawl games (brawl-v4+) replace Bai Longma's extra-seat skill with swap-in 【化龙出渊】. */
export const isHualongBrawl = (version?: string): boolean => {
  const n = Number(version?.match(/^brawl-v(\d+)$/)?.[1] ?? 0);
  return Number.isFinite(n) && n >= 4;
};

export function classicRolesFor(playerCount: number, rulesetVersion = RULESET_VERSION): Role[] {
  if (playerCount === 9 && !usesFourRedClassicNine(playerCount, rulesetVersion)) return LEGACY_NINE_ROLES;
  return ROLE_CONFIG[playerCount] ?? [];
}

export const missionSizesFor = (playerCount: number, isBrawl = false): number[] =>
  (isBrawl ? BRAWL_MISSION_SIZES[playerCount] : MISSION_SIZES[playerCount]) ?? [2, 3, 2, 3, 3];

/** Both the authoritative state and its public view allow, but never require, Longma's extra seat. */
export function teamSizeRange(game: {
  players: readonly unknown[];
  mission: number;
  missionSizes?: readonly number[];
  brawl?: { enabled?: boolean; extraSeatLimit?: number };
}): { min: number; max: number } {
  const sizes = game.missionSizes ?? missionSizesFor(game.players.length, Boolean(game.brawl?.enabled));
  const min = sizes[game.mission - 1];
  return { min, max: min + (game.brawl?.extraSeatLimit ?? 0) };
}

export const teamOf = (role: Role): Team =>
  ['merlin', 'percival', 'guinevere', 'loyal'].includes(role) ? 'blue' : 'red';

export const isEnded = (g: Pick<GameState, 'phase'>) =>
  g.phase === 'finished' || g.phase === 'aborted';

export const captain = (g: Pick<GameState, 'captainOrder' | 'captainIndex'>) =>
  g.captainOrder[g.captainIndex];

export const failuresRequiredFor = (playerCount: number, mission: number, isBrawl = false, rulesetVersion = RULESET_VERSION): number => {
  if (isBrawl) {
    // 11、12人局（6蓝5红 / 7蓝5红）：第3、4、5难均需2败
    if ((playerCount === 11 || playerCount === 12) && mission >= 3) return 2;
    // 9人局（5蓝4红）：第4、5难均需2败
    if (playerCount === 9 && mission >= 4) return 2;
    // 7、8、10人局：第4难需2败
    if (playerCount >= 7 && mission === 4) return 2;
    return 1;
  }
  if (mission === 5 && usesFourRedClassicNine(playerCount, rulesetVersion)) return 2;
  return (playerCount >= 7 && mission === 4) || ((playerCount === 11 || playerCount === 12) && mission === 3) ? 2 : 1;
};

export const failuresRequired = (g: Pick<GameState, 'players' | 'mission'> & { brawl?: unknown; rulesetVersion?: string }): number =>
  failuresRequiredFor(g.players.length, g.mission, Boolean(g.brawl), g.rulesetVersion);

export function getLiveMissionTeam(g: Pick<GameState, 'phase' | 'mission' | 'draftTeam' | 'rounds'>): string[] {
  if (g.phase === 'proposing' || g.phase === 'role_reveal') {
    return g.draftTeam?.playerIds ?? [];
  }
  const latest = g.rounds.at(-1);
  return latest && latest.mission === g.mission ? latest.team : [];
}
