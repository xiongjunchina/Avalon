import { normalizeRoomSettings } from '@avalon/contracts';
import { assignWeightedRoles, type RoleProtectionOptions } from './role-assignment.js';
export { roleWeight, ROLE_ASSIGNMENT_VERSION, ROLE_WEIGHT_VERSION } from './role-assignment.js';
export type { RoleProtectionOptions } from './role-assignment.js';
export { randomBigIntBelow } from './random.js';
import { erlangClue } from './brawl-intel.js';
import type {
  Command,
  GameResult,
  GameView,
  LoyalGuardian,
  FemaleDemon,
  Player,
  Role,
  RoundView,
  Settings,
  Team,
  PrivateInspection,
  EarlyWindow,
  TeamBallot,
  GuardianClue,
  SelfTreasures,
  TreasureAvailability,
  HeartBellAdvice,
  RoleAssignmentAudit,
  BrawlCamp,
  BrawlCommandPayload,
  BrawlGameState,
  BrawlPlayerState,
  BrawlRoleDef,
  SelfBrawlView,
} from '@avalon/contracts';

import {
  BRAWL_PLAYER_CONFIG,
  BRAWL_ROLE_REGISTRY,
  BRAWL_SKILL_PROBS,
  drawBluePeeks,
  isBrawlRoleEligible,
  sampleWithoutReplacement,
} from './brawl-registry.js';
import {
  BRAWL_BASE_ROLE_CONFIG,
  BRAWL_MISSION_SIZES,
  RuleError, requireRule, captain, teamOf, isEnded, failuresRequired,
  ROLE_CONFIG, RULESET_VERSION, teamSizeRange, usesFourRedClassicNine,
  isBrawlV3OrLater, isHualongBrawl,
  missionSizesFor,
  getLiveMissionTeam,
} from './brawl-types.js';
import {
  appendBattleEvent,
  createBrawlGameState,
  doubleVotePlayerIds,
  ensureBrawlSecrets,
  getEffectiveSkillRole,
  hasBrawlSkillRole,
  projectBrawlGameState,
  projectSelfBrawlView,
  recordBrawlReplayAction,
  resetRoundBrawlEffects,
  setBrawlPrivateReceipt,
  validateBrawlMissionVote,
} from './brawl-engine.js';
import {
  BRAWL_MAX_REJECTIONS_BEFORE_FORCE,
  BRAWL_ORDEAL_REGISTRY,
  advanceMissionOrdeals,
  applyCelestialSwap,
  applyMissionOrdealEffects,
  canCaptainStakeWager,
  canSafelyBanPlayer,
  collectMissionBannedPlayerIds,
  createInitialOrdealState,
  createInitialWagerState,
  drawNextOrdeal,
  drawOrdealDeck,
  getActiveOrdealId,
  isPlayerBannedFromMission,
  pickPhantomEvilTarget,
  shouldHideFailureCountInReport,
  triggerDapengExclude,
  triggerShituolingExclude,
} from './brawl-ordeals.js';
import {
  computeSkillControl,
  executeBrawlSkill,
  getEligibleSkillTargetPlayers,
  refundArmedMissionSkillsOnProposalAbort,
  resolveMissionSkillEffects,
  reportFailureCount,
} from './brawl-skills.js';

export const GUANYIN_WINDOW_MS = 5_000;
export const LOYAL_GUARDIAN_POOL: readonly LoyalGuardian[] = ['bailong', 'zhubajie', 'shawujing', 'jingang'];
const LEGACY_LOYAL_GUARDIAN_POOL: readonly LoyalGuardian[] = ['zhubajie', 'shawujing', 'bailong', 'jingang'];

export function assignLoyalGuardians(
  gameId: string,
  players: Player[],
  roles: Record<string, Role>,
  rulesetVersion = RULESET_VERSION,
): Record<string, LoyalGuardian> {
  let seed = 2166136261;
  for (let i = 0; i < gameId.length; i++) {
    seed = Math.imul(seed ^ gameId.charCodeAt(i), 16777619) >>> 0;
  }
  const sortedLoyal = [...players].sort((a, b) => a.seat - b.seat).filter(p => roles[p.id] === 'loyal');
  const priorityEnabled = Number(rulesetVersion.match(/-v(\d+)$/)?.[1]) >= 4;
  const pool = priorityEnabled ? LOYAL_GUARDIAN_POOL.slice(0, sortedLoyal.length) : [...LEGACY_LOYAL_GUARDIAN_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Object.fromEntries(sortedLoyal.map((p, idx) => [p.id, pool[idx % pool.length]]));
}

export const FEMALE_DEMON_POOL: readonly FemaleDemon[] = ['spider', 'baigu', 'yutu', 'laoshu'];
export function assignFemaleDemons(
  gameId: string,
  players: Player[],
  roles: Record<string, Role>,
): Record<string, FemaleDemon> {
  let seed = 2166136261;
  for (let i = 0; i < gameId.length; i++) {
    seed = Math.imul(seed ^ gameId.charCodeAt(i), 16777619) >>> 0;
  }
  for (let i = gameId.length - 1; i >= 0; i--) {
    seed = Math.imul(seed ^ (gameId.charCodeAt(i) + 17), 16777619) >>> 0;
  }
  const pool = [...FEMALE_DEMON_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const sortedMinions = [...players].sort((a, b) => a.seat - b.seat).filter(p => roles[p.id] === 'minion');
  return Object.fromEntries(sortedMinions.map((p, idx) => [p.id, pool[idx % pool.length]]));
}

export {
  RuleError, requireRule, captain, teamOf, isEnded, failuresRequired, failuresRequiredFor,
  MISSION_SIZES, ROLE_CONFIG, RULESET_VERSION, classicRolesFor, teamSizeRange,
} from './brawl-types.js';

function treasureAvailabilityFor(
  settings: Pick<Settings, 'treasuresEnabled' | 'guardianPerksEnabled'>,
  playerCount: number,
  role: Role,
  rulesetVersion: string,
): TreasureAvailability {
  if (!settings.treasuresEnabled || playerCount < 8) return { enabled: false };
  if (role === 'minion' && usesFourRedClassicNine(playerCount, rulesetVersion)) {
    return { enabled: false, disabledReason: 'heart_bell_player_count' };
  }
  if (settings.guardianPerksEnabled && rulesetVersion.endsWith('-v6') && teamOf(role) === 'blue') {
    return { enabled: false, disabledReason: 'guardian_perks' };
  }
  return { enabled: true };
}

export function treasuresEnabledFor(
  settings: Pick<Settings, 'treasuresEnabled' | 'guardianPerksEnabled'>,
  playerCount: number,
  role: Role,
  rulesetVersion = RULESET_VERSION,
): boolean {
  return treasureAvailabilityFor(settings, playerCount, role, rulesetVersion).enabled;
}

export interface GameState {
  id: string;
  rulesetVersion: string;
  settings: Settings;
  players: Player[];
  roles: Record<string, Role>;
  roleAssignmentAudit?: RoleAssignmentAudit;
  dealEndsAt?: string;
  guanyinEndsAt?: string;
  phase: GameView['phase'];
  mission: number;
  rejectionCount: number;
  captainOrder: string[];
  captainIndex: number;
  confirmed: string[];
  teamVotes: Record<string, TeamBallot>;
  missionVotes: Record<string, boolean>;
  rounds: RoundView[];
  draftTeam?: { playerIds: string[]; direction: RoundView['direction'] };
  teamVoteStartedAt?: string;
  guinevereCandidates?: string[];
  guardianClues?: Record<string, GuardianClue>;
  earlyAssassination?: { used: boolean; windows: EarlyWindow[] };
  assassinationMode?: 'normal' | 'early';
  treasuresState?: {
    tinStaff?: { used: boolean; result?: { targetId: string; team: Team } };
    guanyinMirror?: { used: boolean; result?: { targetId: string; alignment: 'pure' | 'evil' } };
    bambooLots?: { used: boolean; swappedLeaderId?: string };
    savingHair?: { used: boolean; armedMission?: number };
    humanBag?: { used: boolean; targetId?: string; activeBannedMission?: number };
    jinguSeal?: { used: boolean; activatedBy?: string };
    bananaFan?: { used: boolean; armed: boolean; targetId?: string };
    heartBell?: { used: true; senderId: string; targetId: string; mission: number; roundNumber: number; advice: HeartBellAdvice };
  };
  bananaFanNotice?: string;
  result?: GameResult;
  abortPoll?: { requestedBy: string; electorate: string[]; approvals: string[] };
  brawl?: BrawlGameState;
  brawlRoles?: Record<string, string>;
  discussionState?: {
    speakerId: string;
    speakerSeat: number;
    step: 'captain_intro' | 'member_speech' | 'captain_summary';
    order: string[];
    orderIndex: number;
    speakerEndsAt?: string;
  };
  mutedPlayerIds?: string[];
}

export function roleHistoryAfterDeal(
  game: Pick<GameState, 'roles' | 'roleAssignmentAudit'>,
): Record<string, Role[]> {
  return Object.fromEntries(
    Object.entries(game.roles).map(([id, role]) => [
      id,
      [role, ...(game.roleAssignmentAudit?.players[id]?.recentRoles ?? [])].slice(0, 5),
    ]),
  );
}

interface AssignCampResult {
  assignedRoles: Record<string, Role>;
  assignedBrawlRoles: Record<string, string>;
  assignedPlayerStates: Record<string, BrawlPlayerState>;
  nonCoreAssignedRoleIds: string[];
}

function assignCampRolesDirectly(
  campPlayers: Player[],
  playerCount: number,
  camp: BrawlCamp,
  coreDefs: { id: string; role: Role }[],
  defaultNonCoreRole: Role,
  rawPreferences: Record<string, string[]> | undefined,
  rolePreferenceEnabled: boolean,
  protectionOpts: RoleProtectionOptions,
  shuffle: <T>(values: T[]) => T[],
  rng: () => number = Math.random,
): AssignCampResult {
  const PREF_WEIGHTS = [8, 4, 2, 1, 1];
  const bossCooldown = new Set(protectionOpts.bossCooldownUserIds ?? []);

  const assignedRoles: Record<string, Role> = {};
  const assignedBrawlRoles: Record<string, string> = {};
  const assignedPlayerStates: Record<string, BrawlPlayerState> = {};
  const nonCoreAssignedRoleIds: string[] = [];

  let unassignedPlayers = [...campPlayers];
  let unassignedCoreDefs = [...coreDefs];
  const nonCoreSlotsTotal = campPlayers.length - coreDefs.length;
  let remainingNonCoreSlots = nonCoreSlotsTotal;
  const takenRoleIds = new Set<string>();

  interface PlayerWish {
    player: Player;
    roleId: string;
    wishRank: number;
    weight: number;
    isCore: boolean;
    coreDef?: { id: string; role: Role };
  }

  const playerWishesByRank: Record<number, PlayerWish[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };

  if (rolePreferenceEnabled && rawPreferences) {
    for (const p of campPlayers) {
      const prefs = (rawPreferences[p.id] ?? []).slice(0, 5);
      prefs.forEach((roleId, idx) => {
        const def = BRAWL_ROLE_REGISTRY[roleId];
        if (!def || def.camp !== camp) return;

        const coreDef = unassignedCoreDefs.find(c => c.id === roleId);
        const isCore = Boolean(coreDef);

        let w = PREF_WEIGHTS[idx] ?? 1;
        const recent = protectionOpts.recentRoles?.[p.id] ?? [];
        const isBossRole = isCore && (coreDef!.role === 'merlin' || coreDef!.role === 'morgana' || coreDef!.role === 'assassin');
        if (isBossRole && bossCooldown.has(p.id)) {
          w = 0.01;
        } else if (recent.length > 0 && recent[0] === (isCore ? coreDef!.role : defaultNonCoreRole)) {
          w = w / 9;
        }

        playerWishesByRank[idx + 1].push({
          player: p,
          roleId,
          wishRank: idx + 1,
          weight: Math.max(0.01, w),
          isCore,
          coreDef,
        });
      });
    }
  }

  const grantRole = (player: Player, roleId: string, role: Role, wishRank?: number) => {
    assignedRoles[player.id] = role;
    assignedBrawlRoles[player.id] = roleId;
    assignedPlayerStates[player.id] = {
      userId: player.id,
      seat: player.seat,
      roleId,
      camp,
      skillUsed: false,
      ...(wishRank ? { wishRank } : {}),
    };
    takenRoleIds.add(roleId);
    unassignedPlayers = unassignedPlayers.filter(p => p.id !== player.id);
  };

  for (let rank = 1; rank <= 5; rank++) {
    const wishesAtRank = playerWishesByRank[rank] ?? [];
    const activeWishes = wishesAtRank.filter(w =>
      unassignedPlayers.some(p => p.id === w.player.id) &&
      !takenRoleIds.has(w.roleId) &&
      (!w.isCore || unassignedCoreDefs.some(c => c.id === w.roleId)) &&
      (w.isCore || remainingNonCoreSlots > 0)
    );

    if (activeWishes.length === 0) continue;

    const wishesByRole = new Map<string, PlayerWish[]>();
    for (const w of activeWishes) {
      const list = wishesByRole.get(w.roleId) ?? [];
      list.push(w);
      wishesByRole.set(w.roleId, list);
    }

    const winnersForCore: PlayerWish[] = [];
    const winnersForNonCore: PlayerWish[] = [];

    for (const [, candidates] of wishesByRole.entries()) {
      let winner = candidates[0];
      if (candidates.length > 1) {
        const totalW = candidates.reduce((sum, c) => sum + c.weight, 0);
        let randTicket = rng() * totalW;
        for (const c of candidates) {
          if (randTicket < c.weight) {
            winner = c;
            break;
          }
          randTicket -= c.weight;
        }
      }
      if (winner.isCore) {
        winnersForCore.push(winner);
      } else {
        winnersForNonCore.push(winner);
      }
    }

    for (const win of winnersForCore) {
      if (!unassignedPlayers.some(p => p.id === win.player.id)) continue;
      if (takenRoleIds.has(win.roleId)) continue;
      const cDef = unassignedCoreDefs.find(c => c.id === win.roleId);
      if (!cDef) continue;

      grantRole(win.player, win.roleId, cDef.role, win.wishRank);
      unassignedCoreDefs = unassignedCoreDefs.filter(c => c.id !== win.roleId);
    }

    const validNonCoreWinners = winnersForNonCore.filter(w =>
      unassignedPlayers.some(p => p.id === w.player.id) &&
      !takenRoleIds.has(w.roleId)
    );

    if (validNonCoreWinners.length <= remainingNonCoreSlots) {
      for (const win of validNonCoreWinners) {
        grantRole(win.player, win.roleId, defaultNonCoreRole, win.wishRank);
        nonCoreAssignedRoleIds.push(win.roleId);
        remainingNonCoreSlots--;
      }
    } else if (remainingNonCoreSlots > 0) {
      const lotteryPool = [...validNonCoreWinners];
      while (remainingNonCoreSlots > 0 && lotteryPool.length > 0) {
        const totalW = lotteryPool.reduce((sum, c) => sum + c.weight, 0);
        let randTicket = rng() * totalW;
        let chosenIdx = 0;
        for (let i = 0; i < lotteryPool.length; i++) {
          if (randTicket < lotteryPool[i].weight) {
            chosenIdx = i;
            break;
          }
          randTicket -= lotteryPool[i].weight;
        }
        const win = lotteryPool.splice(chosenIdx, 1)[0];
        grantRole(win.player, win.roleId, defaultNonCoreRole, win.wishRank);
        nonCoreAssignedRoleIds.push(win.roleId);
        remainingNonCoreSlots--;
      }
    }
  }

  for (const cDef of [...unassignedCoreDefs]) {
    if (unassignedPlayers.length === 0) break;

    const candidates = unassignedPlayers.map(p => {
      let w = 1;
      const recent = protectionOpts.recentRoles?.[p.id] ?? [];
      const isBossRole = cDef.role === 'merlin' || cDef.role === 'morgana' || cDef.role === 'assassin';
      if (isBossRole && bossCooldown.has(p.id)) {
        w = 0.01;
      } else if (recent.length > 0 && recent[0] === cDef.role) {
        w = w / 9;
      }
      return { player: p, weight: Math.max(0.01, w) };
    });

    const totalW = candidates.reduce((sum, c) => sum + c.weight, 0);
    let randTicket = rng() * totalW;
    let chosenPlayer = candidates[0].player;
    for (const c of candidates) {
      if (randTicket < c.weight) {
        chosenPlayer = c.player;
        break;
      }
      randTicket -= c.weight;
    }

    grantRole(chosenPlayer, cDef.id, cDef.role);
    unassignedCoreDefs = unassignedCoreDefs.filter(c => c.id !== cDef.id);
  }

  if (remainingNonCoreSlots > 0 && unassignedPlayers.length > 0) {
    const availableNonCorePool = Object.values(BRAWL_ROLE_REGISTRY).filter(r =>
      r.camp === camp &&
      isBrawlRoleEligible(r.id, playerCount) &&
      !r.isCore &&
      !takenRoleIds.has(r.id) &&
      coreDefs.every(c => c.id !== r.id)
    );

    const neededCount = Math.min(remainingNonCoreSlots, unassignedPlayers.length);
    const drawnRoles = sampleWithoutReplacement(availableNonCorePool, neededCount, rng);

    const shuffledRemaining = shuffle([...unassignedPlayers]);
    for (let i = 0; i < drawnRoles.length; i++) {
      const p = shuffledRemaining[i];
      const roleDef = drawnRoles[i];
      grantRole(p, roleDef.id, defaultNonCoreRole);
      nonCoreAssignedRoleIds.push(roleDef.id);
      remainingNonCoreSlots--;
    }
  }

  return {
    assignedRoles,
    assignedBrawlRoles,
    assignedPlayerStates,
    nonCoreAssignedRoleIds,
  };
}

export function createGame(
  id: string,
  players: Player[],
  settings: Settings,
  shuffle: <T>(values: T[]) => T[],
  protection: string[] | RoleProtectionOptions = [],
  rng: () => number = Math.random,
): GameState {
  return reconstructDeal(id,players,normalizeRoomSettings(settings),shuffle,protection,rng);
}

/** Internal rules for reproducing historical deals in replay fixtures. Never use for new rooms. */
export function reconstructDeal(
  id:string, players:Player[], settings:Settings, shuffle:<T>(values:T[])=>T[],
  protection:string[]|RoleProtectionOptions=[], rng:()=>number=Math.random,
):GameState {
  const sorted = [...players].sort((a, b) => a.seat - b.seat);
  const protectionOpts: RoleProtectionOptions = Array.isArray(protection)
    ? { visionGuaranteedUserIds: protection }
    : protection;

  if (settings.brawlModeEnabled) {
    requireRule(players.length === settings.playerCount && BRAWL_MISSION_SIZES[players.length], 'NOT_READY');
    // A saved wish from a larger room must not affect either camp scores or wish ranks.
    const rawPreferences = protectionOpts.rolePreferences && Object.fromEntries(
      sorted.map(p => [p.id, (protectionOpts.rolePreferences?.[p.id] ?? [])
        .filter(id => isBrawlRoleEligible(id, sorted.length)).slice(0, 5)]),
    );
    const redRoleCount = BRAWL_BASE_ROLE_CONFIG[players.length].filter(r => teamOf(r) === 'red').length;

    const PREF_WEIGHTS = [8, 4, 2, 1, 1];
    const blueGuaranteed = new Set(protectionOpts.blueGuaranteedUserIds ?? []);

    const playerScores = sorted.map(p => {
      const prefs = settings.rolePreferenceEnabled && settings.preferenceMode !== 'deduction' ? (rawPreferences?.[p.id] ?? []) : [];
      let redScore = 0;
      let blueScore = 0;
      prefs.slice(0, 5).forEach((roleId, idx) => {
        const w = PREF_WEIGHTS[idx] ?? 1;
        const camp = BRAWL_ROLE_REGISTRY[roleId]?.camp;
        if (camp === 'red') redScore += w;
        else if (camp === 'blue') blueScore += w;
      });

      const userRecentRoles = protectionOpts.recentRoles?.[p.id] ?? [];
      let redStreak = 0;
      let blueStreak = 0;
      for (const r of userRecentRoles) {
        const camp = teamOf(r);
        if (camp === 'red') {
          if (blueStreak === 0) redStreak++;
          else break;
        } else if (camp === 'blue') {
          if (redStreak === 0) blueStreak++;
          else break;
        }
      }

      const preferenceDiff = (redScore - blueScore) * 50;
      let streakAdjustment = 0;
      if (redStreak === 1) streakAdjustment = -80;
      else if (redStreak === 2) streakAdjustment = -350;
      else if (redStreak >= 3 || blueGuaranteed.has(p.id)) streakAdjustment = -999999;

      if (streakAdjustment > -999999) {
        if (blueStreak === 1) streakAdjustment += 40;
        else if (blueStreak === 2) streakAdjustment += 100;
        else if (blueStreak === 3) streakAdjustment += 200;
        else if (blueStreak >= 4) streakAdjustment += 600;
      }

      const isHardBlue = blueGuaranteed.has(p.id) || redStreak >= 3;
      const jitter = (rng() * 240) - 120;
      const redPropensity = isHardBlue ? -999999 : (500 + preferenceDiff + streakAdjustment + jitter);

      return {
        player: p,
        prefs,
        redStreak,
        blueStreak,
        redScore,
        blueScore,
        redPropensity,
      };
    });

    const sortedByRedPreference = [...playerScores].sort((a, b) => b.redPropensity - a.redPropensity);
    const redPlayers = sortedByRedPreference.slice(0, redRoleCount).map(x => x.player);
    const bluePlayers = sortedByRedPreference.slice(redRoleCount).map(x => x.player);

    const is9Plus = sorted.length >= 9;
    const blueCoreDefs: { id: string; role: Role }[] = is9Plus
      ? [
          { id: 'sun_wukong', role: 'merlin' },
          { id: 'tang_seng', role: 'percival' },
          { id: 'guanyin_pusa', role: 'loyal' },
        ]
      : [
          { id: 'sun_wukong', role: 'merlin' },
          { id: 'tang_seng', role: 'percival' },
        ];

    const redCoreDefs: { id: string; role: Role }[] = is9Plus
      ? [
          { id: 'hong_haier', role: 'assassin' },
          { id: 'liuer_mihou', role: 'morgana' },
          { id: 'huangmei_laoguai', role: 'minion' },
        ]
      : [
          { id: 'hong_haier', role: 'assassin' },
          { id: 'liuer_mihou', role: 'morgana' },
        ];

    const blueResult = assignCampRolesDirectly(
      bluePlayers,
      sorted.length,
      'blue',
      blueCoreDefs,
      'loyal',
      rawPreferences,
      Boolean(settings.rolePreferenceEnabled),
      protectionOpts,
      shuffle,
      rng,
    );

    const redResult = assignCampRolesDirectly(
      redPlayers,
      sorted.length,
      'red',
      redCoreDefs,
      'minion',
      rawPreferences,
      Boolean(settings.rolePreferenceEnabled),
      protectionOpts,
      shuffle,
      rng,
    );

    const roles = { ...blueResult.assignedRoles, ...redResult.assignedRoles };
    const brawlRoles = { ...blueResult.assignedBrawlRoles, ...redResult.assignedBrawlRoles };
    const playerStates: Record<string, BrawlPlayerState> = {
      ...blueResult.assignedPlayerStates,
      ...redResult.assignedPlayerStates,
    };

    const brawlState = createBrawlGameState(
      playerStates,
      blueResult.nonCoreAssignedRoleIds,
      redResult.nonCoreAssignedRoleIds,
    );
    brawlState.ordeals = createInitialOrdealState(Boolean(settings.brawlOrdealsEnabled), rng, sorted.length);
    brawlState.wager = createInitialWagerState();
    const secrets = ensureBrawlSecrets(brawlState);

    if (settings.brawlPhantomVisionEnabled) {
      const phantomId = pickPhantomEvilTarget(playerStates, rng);
      if (phantomId) {
        secrets.phantomEvilId = phantomId;
        const phantomP = sorted.find(x => x.id === phantomId);
        recordBrawlReplayAction(brawlState, {
          roundNumber: 0,
          mission: 0,
          phase: 'game_start',
          actorId: '',
          actorSeat: 0,
          actorNickname: '天道异相',
          roleId: 'ordeal_system',
          roleName: '画皮惑眼',
          skillName: '虚像灵光',
          targetId: phantomP?.id,
          targetSeat: phantomP?.seat,
          targetNickname: phantomP?.nickname,
          outcome: 'info',
          detail: `本局开启【画皮惑眼】：蓝方仙友【${phantomP?.seat}号 · ${phantomP?.nickname}】身上笼罩虚幻妖气，在孙悟空火眼金睛中误显红光！`,
        });
      }
    }

    if (brawlState.ordeals?.currentOrdealId) {
      const firstOrdeal = BRAWL_ORDEAL_REGISTRY[brawlState.ordeals.currentOrdealId];
      appendBattleEvent(
        brawlState,
        'ordeal_system',
        `【第 1 难 · ${firstOrdeal.icon} ${firstOrdeal.name}】${firstOrdeal.description}`,
        firstOrdeal.tagline,
        'anonymous_broadcast',
      );
      recordBrawlReplayAction(brawlState, {
        roundNumber: 0,
        mission: 1,
        phase: 'game_start',
        actorId: '',
        actorSeat: 0,
        actorNickname: '八十一难奇劫',
        roleId: 'ordeal_system',
        roleName: firstOrdeal.name,
        skillName: '第 1 难法则',
        outcome: 'info',
        detail: `第 1 难翻开奇劫【${firstOrdeal.name}】：${firstOrdeal.description}`,
      });
    }

    const clue = erlangClue(Object.values(playerStates), rng);
    secrets.peekedMap = drawBluePeeks(brawlState.blindBox, rng);
    if (clue && blueResult.nonCoreAssignedRoleIds.includes('erlang_shen')) secrets.peekedMap.erlang_shen = [clue];

    const seats = sorted.map(p => p.id);
    const captainOrder = settings.captainMode === 'random_order' ? shuffle(seats) : seats;

    return {
      id,
      rulesetVersion: 'brawl-v4',
      settings: { ...settings },
      players: sorted,
      roles,
      brawlRoles,
      brawl: brawlState,
      phase: 'role_reveal',
      mission: 1,
      rejectionCount: 0,
      captainOrder,
      captainIndex: 0,
      confirmed: [],
      teamVotes: {},
      missionVotes: {},
      rounds: [],
      draftTeam: undefined,
      earlyAssassination: settings.earlyAssassinationEnabled ? { used: false, windows: [] } : undefined,
      assassinationMode: undefined,
    };
  }

  // Classic mode
  requireRule(players.length === settings.playerCount && ROLE_CONFIG[players.length], 'NOT_READY');
  const configRoles = [...ROLE_CONFIG[players.length]];
  const { roles, audit } = assignWeightedRoles(sorted, configRoles, shuffle([...configRoles]), {
    ...protectionOpts,
    rolePreferences: settings.rolePreferenceEnabled ? protectionOpts.rolePreferences : undefined,
  });
  let guinevereCandidates: string[] | undefined;
  if (Object.values(roles).includes('guinevere')) {
    const mordredId = sorted.find(p => roles[p.id] === 'mordred')?.id;
    const blueDecoys = sorted.filter(p => ['percival', 'loyal'].includes(roles[p.id])).map(p => p.id);
    const decoyId = shuffle(blueDecoys)[0];
    guinevereCandidates = sorted
      .filter(p => p.id === mordredId || p.id === decoyId)
      .map(p => p.id);
  }
  const seats = sorted.map(p => p.id);
  const captainOrder = settings.captainMode === 'random_order' ? shuffle(seats) : seats;
  return {
    id,
    rulesetVersion: RULESET_VERSION,
    settings: { ...settings },
    players: sorted,
    roles,
    roleAssignmentAudit: audit,
    phase: 'role_reveal',
    mission: 1,
    rejectionCount: 0,
    captainOrder,
    ...(guinevereCandidates ? { guinevereCandidates } : {}),
    ...(settings.earlyAssassinationEnabled ? { earlyAssassination: { used: false, windows: [] } } : {}),
    ...(settings.treasuresEnabled && sorted.length >= 8 ? { treasuresState: {} } : {}),
    captainIndex: 0,
    confirmed: [],
    teamVotes: {},
    missionVotes: {},
    rounds: [],
  };
}

function heartBellTargets(g: GameState, userId: string): string[] {
  const round = g.rounds.at(-1);
  if (!treasuresEnabledFor(g.settings, g.players.length, g.roles[userId], g.rulesetVersion) || g.roles[userId] !== 'minion' ||
      g.treasuresState?.heartBell?.used || g.phase !== 'mission' || g.result || failuresRequired(g) !== 1 ||
      !round?.team.includes(userId) || userId in g.missionVotes) return [];
  return round.team.filter(id => id !== userId && g.roles[id] && teamOf(g.roles[id]) === 'red' &&
    g.roles[id] !== 'oberon' && !(id in g.missionVotes));
}

export function finish(g: GameState, result: GameResult): void {
  g.result = result;
  g.phase = result.winner ? 'finished' : 'aborted';
  delete g.draftTeam;
  delete g.dealEndsAt;
  delete g.abortPoll;
  g.teamVotes = {};
  g.missionVotes = {};

  if (g.brawl) {
    clearActiveWager(g, true);
    const winnerCamp = result.winner;
    const endRole = winnerCamp === null ? 'game_system' : winnerCamp === 'blue' ? 'tang_seng' : 'hong_haier';
    const isAssassinated = result.reason === 'merlin_found' || result.reason === 'early_merlin_found';
    const summary = winnerCamp === null
      ? `对局已中止（${result.reason === 'offline_timeout' ? '全员离线超时' : result.reason === 'host_ended' ? '房主结束对局' : '玩家同意中止'}），不计胜负。`
      : isAssassinated
      ? '【红孩儿】祭出三昧真火成功刺杀【孙悟空】！红方妖魔大获全胜！'
      : (result.winner === 'blue'
        ? '取经队伍历经八十一难，成功取得真经！蓝方仙友功德圆满！'
        : '取经队伍历经浩劫，三难受阻！红方妖魔阻断取经！');

    appendBattleEvent(
      g.brawl,
      endRole,
      summary,
      result.reason,
      'anonymous_broadcast',
    );

    recordBrawlReplayAction(g.brawl, {
      roundNumber: g.rounds.length,
      mission: g.mission,
      phase: 'game_end',
      actorId: '',
      actorSeat: 0,
      actorNickname: '终局天道',
      roleId: endRole,
      roleName: winnerCamp === null ? '系统' : winnerCamp === 'blue' ? '唐三藏' : '红孩儿',
      skillName: winnerCamp === null ? '对局中止' : '乾坤落定',
      outcome: 'info',
      detail: winnerCamp === null ? summary : `${summary}（胜者：${winnerCamp === 'blue' ? '蓝方仙佛' : '红方妖魔'}，原因：${result.reason}）`,
    });
  }
}

function rotate(g: GameState): void {
  g.captainIndex = (g.captainIndex + 1) % g.players.length;
}

function canUseEarlyAssassination(g: GameState): boolean {
  // Preserve the wider interrupt window for saved classic games and for brawl.
  if (!g.brawl && Number(g.rulesetVersion.match(/-v(\d+)$/)?.[1]) >= 8 &&
      g.phase !== 'proposing' && g.phase !== 'discussion') return false;
  const completed = g.rounds.filter(r => r.result).length;
  return Boolean(
    g.earlyAssassination &&
    !g.earlyAssassination.used &&
    completed >= 2 &&
    !isEnded(g) &&
    !['dealing', 'role_reveal', 'assassination'].includes(g.phase)
  );
}

function openEarlyWindowOrPropose(g: GameState): void {
  g.phase = 'proposing';
}

function pickRandom<T>(items: T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

function validateTeamMemberBans(g: GameState, playerIds: string[]): void {
  if (g.brawl?.imprisonedTargetId) {
    requireRule(!playerIds.includes(g.brawl.imprisonedTargetId), 'PLAYER_IMPRISONED_BY_WUXINGSHAN');
  }
  if (g.brawl?.zhizhuBannedTargetId) {
    requireRule(!playerIds.includes(g.brawl.zhizhuBannedTargetId), 'PLAYER_BANNED_BY_ZHIZHU_JING');
  }
  if (g.brawl?.qingshiTuntianTargetId) {
    requireRule(!playerIds.includes(g.brawl.qingshiTuntianTargetId), 'PLAYER_BANNED_BY_QINGMAO_SHIZI');
  }
  if (g.brawl?.ordeals?.quicksandBannedPlayerId) {
    requireRule(!playerIds.includes(g.brawl.ordeals.quicksandBannedPlayerId), 'PLAYER_BANNED_BY_QUICKSAND');
  }
  if (g.brawl?.wager?.bannedMission === g.mission && g.brawl.wager.bannedPlayerId) {
    requireRule(!playerIds.includes(g.brawl.wager.bannedPlayerId), 'PLAYER_BANNED_BY_WAGER');
  }
  if (getActiveOrdealId(g.brawl?.ordeals, g.mission) === 'selfless_captain') {
    requireRule(!playerIds.includes(captain(g)), 'CAPTAIN_CANNOT_PICK_SELF_SELFLESS');
  }
}

function activeWagerCaptain(g: GameState, round: RoundView): string | undefined {
  const wager = g.brawl?.wager;
  if (round.wagerCancelled || round.cancellation || wager?.activeRoundNumber !== round.number) return;
  return wager.activeCaptainId ?? (round.militaryWager ? round.captainId : undefined);
}

function clearActiveWager(g: GameState, cancelled = false): void {
  const wager = g.brawl?.wager;
  if (!wager) return;
  const round = g.rounds.at(-1);
  if (cancelled && isBrawlV3OrLater(g.rulesetVersion) && round?.militaryWager &&
      round.number === wager.activeRoundNumber && !round.result) round.wagerCancelled = true;
  delete wager.activeRoundNumber;
  delete wager.activeCaptainId;
}

function requireWagerCaptainOnTeam(g: GameState, captainId: string, team: string[]): void {
  const banned = isPlayerBannedFromMission(captainId, { ...g.brawl, mission: g.mission, captainId: captain(g) });
  requireRule(banned || team.includes(captainId), 'CAPTAIN_MUST_BE_ON_TEAM');
}

function cancelWager(g: GameState, round: RoundView, reason: string): void {
  if (!g.brawl) return;
  if (isBrawlV3OrLater(g.rulesetVersion)) round.wagerCancelled = true;
  else delete round.militaryWager;
  if (g.brawl.wager?.activeRoundNumber === round.number) clearActiveWager(g);
  appendBattleEvent(g.brawl, 'wager_system', `【📜 军令状取消】${reason}，此车军令状取消，保留本局兑现机会。`,
    '领队无法随车亲征，本轮军令状不参与结算。', 'anonymous_broadcast');
}

function setBrawlVoteReceipt(g: GameState, roleId: 'sha_wujing' | 'zhu_bajie', detail: string): void {
  if (!g.brawl) return;
  const actor = g.players.find(player => hasBrawlSkillRole(g.brawl!.playerStates?.[player.id], roleId));
  setBrawlPrivateReceipt(g.brawl, actor?.id, detail);
}

function clearBrawlVoteEffects(g: GameState, reason: 'accepted' | 'rejected' | 'cancelled' | 'forced'): void {
  if (!g.brawl) return;
  const ended = reason === 'accepted' ? '本次表决已通过，无需施展'
    : reason === 'cancelled' ? '本次表决因撤队取消'
    : reason === 'forced' ? '两流必发强制出征，已跳过本次表决'
    : '本次表决已结束';
  if (g.brawl.shawujingBaozhangArmed) setBrawlVoteReceipt(g, 'sha_wujing', `🌊 降妖宝杖：${ended}，本次蓄力已结束。`);
  if (g.brawl.zhubajieDaodaArmed) setBrawlVoteReceipt(g, 'zhu_bajie', `🌾 倒打一耙：${ended}，本次蓄力已结束。`);
  g.brawl.doubleVoteUserId = undefined;
  g.brawl.doubleVoteUserIds = undefined;
  g.brawl.yishanTargetId = undefined;
  g.brawl.shawujingBaozhangArmed = false;
  g.brawl.zhubajieDaodaArmed = false;
}

function resolveTeamVoteIfComplete(g: GameState, context: { hostId: string; now: number }, rng: () => number): void {
  if (g.phase !== 'team_vote' || Object.keys(g.teamVotes).length !== g.players.length) return;
  const round = g.rounds.at(-1)!;
  let approves = 0;
  let rejects = 0;
  let abstentions = 0;

  const doubleVoters = new Set(g.brawl ? doubleVotePlayerIds(g.brawl) : []);
  for (const [pid, ballot] of Object.entries(g.teamVotes)) {
    const weight = doubleVoters.has(pid) ? 2 : 1;
    if (ballot === true) approves += weight;
    else if (ballot === false) rejects += weight;
    else abstentions += 1;
  }

  let approved = approves > rejects;

  if (g.brawl) {
    if (!approved && g.brawl.shawujingBaozhangArmed) {
      g.brawl.shawujingBaozhangArmed = false;
      if (rng() < BRAWL_SKILL_PROBS.SHA_PASS) {
        approved = true;
        setBrawlVoteReceipt(g, 'sha_wujing', '🌊 降妖宝杖判定命中，已将本次流局反转为通过，本次蓄力已消耗。');
        appendBattleEvent(
          g.brawl,
          'sha_wujing',
          '【沙悟净】降妖宝杖定海神威！流沙河浩然仙威强行压制反对喧嚣，队伍破浪发车出征！',
          '组队表决若流局，50% 概率强行平定反转为发车出征！',
          'anonymous_broadcast',
        );
      } else {
        setBrawlVoteReceipt(g, 'sha_wujing', '🌊 降妖宝杖判定未命中，未能反转本次表决，本次蓄力已结束。');
      }
    }

    if (!approved && g.brawl.zhubajieDaodaArmed) {
      g.brawl.zhubajieDaodaArmed = false;
      const hadRejection = rejects > 0;
      if (hadRejection) {
        approves += 1;
        rejects -= 1;
      }
      setBrawlVoteReceipt(g, 'zhu_bajie', hadRejection
        ? `🌾 倒打一耙已将1张反对票反转为赞成票，本次表决${approves > rejects ? '已通过' : '仍未通过'}，本次蓄力已消耗。`
        : '🌾 本次表决没有可反转的反对票，倒打一耙未生效，本次表决未通过，本次蓄力已结束。');
      if (approves > rejects) {
        approved = true;
        appendBattleEvent(
          g.brawl,
          'zhu_bajie',
          '【猪八戒】倒打一耙九齿神威！暗中将 1 张反对票反转为赞成票，队伍惊险发车出征！',
          '组队表决流局时，强制将 1 张反对票反转为赞成票！',
          'anonymous_broadcast',
        );
      }
    }
  }

  round.vote = {
    passed: approved,
    approvals: approves,
    rejections: rejects,
    abstentions,
    ballots: { ...g.teamVotes },
  };

  clearBrawlVoteEffects(g, approved ? 'accepted' : 'rejected');

  if (approved) {
    g.teamVotes = {};
    if (g.brawl) {
      g.phase = 'mission';
      g.rejectionCount = 0;
      g.missionVotes = {};
    } else {
      if (g.treasuresState?.bananaFan?.armed) {
        g.treasuresState.bananaFan.used = true;
        g.treasuresState.bananaFan.armed = false;
        const currentRound = g.rounds.at(-1)!;
        let targetId = g.treasuresState.bananaFan.targetId;
        if (!targetId || !currentRound.team.includes(targetId)) {
          targetId = currentRound.team[0];
        }
        const bannedId = g.treasuresState?.humanBag?.activeBannedMission === g.mission
          ? g.treasuresState.humanBag.targetId : undefined;
        const unseatedCandidates = g.players.filter(p => !currentRound.team.includes(p.id) && p.id !== bannedId);
        if (unseatedCandidates.length > 0) {
          const replacement = pickRandom(unseatedCandidates, rng);
          currentRound.team = currentRound.team.map(id => (id === targetId ? replacement.id : id));
          const targetPlayer = g.players.find(p => p.id === targetId);
          const targetName = targetPlayer ? `${String(targetPlayer.seat).padStart(2, '0')}号·${targetPlayer.nickname}` : '指定队员';
          const replacementName = `${String(replacement.seat).padStart(2, '0')}号·${replacement.nickname}`;
          g.bananaFanNotice = `第 ${currentRound.number} 轮发车通过，但牛魔王祭起【芭蕉神扇】狂风大作！将【${targetName}】吹飞出阵，狂风卷入【${replacementName}】替补出征！`;
        }
        delete g.treasuresState.bananaFan.targetId;
      } else {
        delete g.bananaFanNotice;
      }
      const isV7 = Number(g.rulesetVersion.match(/-v(\d+)$/)?.[1] ?? '0') >= 7;
      const hasUnusedGuanyin = !isV7 && Boolean(
        treasuresEnabledFor(g.settings, g.players.length, 'guinevere', g.rulesetVersion) &&
        g.players.length >= 9 &&
        g.players.some(p => g.roles[p.id] === 'guinevere') &&
        !g.treasuresState?.guanyinMirror?.used
      );
      if (hasUnusedGuanyin) {
        g.phase = 'guanyin_window';
        g.guanyinEndsAt = new Date(context.now + GUANYIN_WINDOW_MS).toISOString();
      } else {
        g.phase = 'mission';
      }
    }
  } else {
    delete g.bananaFanNotice;
    g.rejectionCount++;
    if (!g.brawl && g.rejectionCount >= 5) {
      finish(g, { winner: 'red', reason: 'five_rejections' });
      return;
    }
    if (g.brawl) {
      clearActiveWager(g, true);
      refundArmedMissionSkillsOnProposalAbort(g, '表决未过流局');
    }
    rotate(g);
    openEarlyWindowOrPropose(g);
    g.teamVotes = {};
  }
}

// A summary may expire while the captain is still editing the team. Stop the
// microphone then, but never fabricate a missing choice or bypass vote rules.
function finishDiscussionSpeech(g: GameState, context: {hostId:string; now:number}, onlineIds:string[], rng:()=>number) {
  delete g.discussionState!.speakerEndsAt;
  try {
    return transition(g,captain(g),{type:'startTeamVote',payload:{}},onlineIds,context,rng);
  } catch(error) {
    if (!(error instanceof RuleError)) throw error;
    return g;
  }
}

export function advanceExpiredSpeech(g:GameState, now:number, hostId:string, rng:()=>number = Math.random) {
  const turn = g.discussionState;
  if (g.phase !== 'discussion' || !turn?.speakerEndsAt || !(Date.parse(turn.speakerEndsAt) <= now)) return g;
  return transition(g,turn.speakerId,{type:'passSpeakerTurn',payload:{}},[],{now,hostId},rng);
}

export function transition(
  state: GameState,
  userId: string,
  action: Pick<Command, 'type' | 'payload'>,
  onlineIds: string[],
  context = { hostId: state.players[0].id, now: Date.now() },
  rng: () => number = Math.random,
): GameState {
  const g = structuredClone(state);
  requireRule(g.players.some(p => p.id === userId), 'FORBIDDEN');
  requireRule(!isEnded(g), 'GAME_ENDED');

  if (action.type === 'endGame' || action.type === 'requestAbort' || action.type === 'voteAbort') {
    if (action.type === 'endGame' || (action.type === 'requestAbort' && userId === context.hostId)) {
      requireRule(userId === context.hostId, 'FORBIDDEN');
      finish(g, { winner: null, reason: 'host_ended' });
    } else if (action.type === 'requestAbort') {
      requireRule(onlineIds.includes(userId), 'FORBIDDEN');
      requireRule(!g.abortPoll, 'ABORT_PENDING');
      g.abortPoll = { requestedBy: userId, electorate: [context.hostId], approvals: [] };
    } else {
      requireRule(userId === context.hostId, 'FORBIDDEN');
      requireRule(g.abortPoll, 'NO_ABORT_POLL');
      if ((action.payload as { approve: boolean }).approve) finish(g, { winner: null, reason: 'host_ended' });
      else delete g.abortPoll;
    }
    return g;
  }

  requireRule(g.phase !== 'dealing', 'DEAL_PENDING');

  switch (action.type) {
    case 'passSpeakerTurn': {
      requireRule(g.phase === 'discussion', 'WRONG_PHASE');
      requireRule(Boolean(g.discussionState), 'NOT_ORDERED_DISCUSSION');
      const ds = g.discussionState!;
      const isSpeaker = userId === ds.speakerId;
      const isHost = context.hostId === userId;
      const isCaptain = userId === captain(g);
      requireRule(isSpeaker || isHost || isCaptain, 'NOT_AUTHORIZED');

      if (ds.step === 'captain_summary') {
        requireRule(Boolean(ds.speakerEndsAt), 'WRONG_PHASE');
        return finishDiscussionSpeech(g, context, onlineIds, rng);
      }
      if (ds.step === 'captain_intro') {
        ds.orderIndex = 1;
        const nextId = ds.order[ds.orderIndex]!;
        ds.step = 'member_speech';
        ds.speakerId = nextId;
        ds.speakerSeat = g.players.find(p => p.id === nextId)?.seat ?? 1;
        ds.speakerEndsAt = new Date(context.now + 60_000).toISOString();
      } else if (ds.step === 'member_speech') {
        ds.orderIndex++;
        if (ds.orderIndex < ds.order.length) {
          const nextId = ds.order[ds.orderIndex]!;
          ds.speakerId = nextId;
          ds.speakerSeat = g.players.find(p => p.id === nextId)?.seat ?? 1;
          ds.speakerEndsAt = new Date(context.now + 60_000).toISOString();
        } else {
          ds.step = 'captain_summary';
          const capId = captain(g);
          ds.speakerId = capId;
          ds.speakerSeat = g.players.find(p => p.id === capId)?.seat ?? 1;
          ds.speakerEndsAt = new Date(context.now + 60_000).toISOString();
        }
      }
      if (g.mutedPlayerIds?.includes(ds.speakerId)) {
        g.mutedPlayerIds = g.mutedPlayerIds.filter(id => id !== ds.speakerId);
      }
      break;
    }

    case 'togglePlayerMute': {
      requireRule(context.hostId === userId, 'FORBIDDEN');
      const { targetUserId, muted } = action.payload as { targetUserId: string; muted: boolean };
      requireRule(userId !== targetUserId && g.players.some(p => p.id === targetUserId), 'INVALID_PLAYER');
      if (!g.mutedPlayerIds) g.mutedPlayerIds = [];
      if (muted) {
        if (!g.mutedPlayerIds.includes(targetUserId)) g.mutedPlayerIds.push(targetUserId);
      } else {
        g.mutedPlayerIds = g.mutedPlayerIds.filter(id => id !== targetUserId);
      }
      break;
    }

    case 'confirmRole': {
      requireRule(g.phase === 'role_reveal' || g.phase === 'proposing', 'WRONG_PHASE');
      if (!g.confirmed.includes(userId)) {
        g.confirmed.push(userId);
      }
      if (g.confirmed.length === g.players.length && g.phase === 'role_reveal') {
        g.phase = 'proposing';
        delete g.dealEndsAt;
      }
      break;
    }

    case 'updateTeamDraft': {
      requireRule(['role_reveal', 'proposing', 'discussion'].includes(g.phase), 'WRONG_PHASE');
      requireRule(userId === captain(g), 'NOT_CAPTAIN');
      if (g.phase === 'discussion' && g.brawl?.ordeals?.lastSwap?.roundNumber === g.rounds.at(-1)?.number) {
        throw new RuleError('CANNOT_EDIT_AFTER_CELESTIAL_SWAP');
      }
      const { playerIds, direction } = action.payload as { playerIds: string[]; direction: RoundView['direction'] };
      const { max: maxDraft } = teamSizeRange(g);
      requireRule(
        playerIds.length <= maxDraft &&
        new Set(playerIds).size === playerIds.length &&
        playerIds.every(id => g.players.some(p => p.id === id)),
        'INVALID_TEAM',
      );
      if (g.brawl) {
        validateTeamMemberBans(g, playerIds);
        const round = g.phase === 'discussion' ? g.rounds.at(-1) : undefined;
        const wageringCaptain = round && activeWagerCaptain(g, round);
        if (wageringCaptain) requireWagerCaptainOnTeam(g, wageringCaptain, playerIds);
      } else if (g.treasuresState?.humanBag?.activeBannedMission === g.mission && g.treasuresState.humanBag.targetId) {
        requireRule(!playerIds.includes(g.treasuresState.humanBag.targetId), 'PLAYER_BANNED_BY_HUMAN_BAG');
      }
      // The speech order is fixed once the proposal has been announced.
      if (g.phase === 'discussion' && g.discussionState) {
        requireRule(direction === g.rounds.at(-1)?.direction, 'WRONG_PHASE');
      }
      g.draftTeam = { playerIds: [...playerIds], direction };
      if (g.phase === 'discussion' && g.rounds.length > 0) {
        g.rounds.at(-1)!.team = [...playerIds];
        g.rounds.at(-1)!.direction = direction;
      }
      break;
    }

    case 'proposeTeam': {
      requireRule(g.phase === 'proposing' || g.phase === 'role_reveal', 'WRONG_PHASE');
      requireRule(userId === captain(g), 'NOT_CAPTAIN');
      const { playerIds, direction, militaryWager } = action.payload as {
        playerIds: string[];
        direction: RoundView['direction'];
        militaryWager?: boolean;
      };

      const curCaptainId = captain(g);
      const { min, max } = teamSizeRange(g);
      requireRule(
        playerIds.length >= min && playerIds.length <= max && new Set(playerIds).size === playerIds.length,
        'INVALID_TEAM',
      );
      requireRule(playerIds.every(id => g.players.some(p => p.id === id)), g.brawl ? 'INVALID_PLAYER' : 'INVALID_TEAM');

      if (g.brawl) {
        // Old saves may carry a rejected proposal's captain into a later rotation.
        clearActiveWager(g);
        if (militaryWager) {
          requireRule(canCaptainStakeWager({ brawlEnabled: Boolean(g.brawl), mission: g.mission, ordeals: g.brawl?.ordeals, wager: g.brawl?.wager }), 'WAGER_UNAVAILABLE');
          requireRule(playerIds.includes(userId), 'WAGER_REQUIRES_CAPTAIN_ON_TEAM');
        }

        validateTeamMemberBans(g, playerIds);

        const nextRoundNumber = g.rounds.length + 1;
        let finalTeam = [...playerIds];

        if (getActiveOrdealId(g.brawl.ordeals, g.mission) === 'celestial_swap') {
          const bannedIds = collectMissionBannedPlayerIds({
            mission: g.mission,
            captainId: userId,
            imprisonedTargetId: g.brawl.imprisonedTargetId,
            zhizhuBannedTargetId: g.brawl.zhizhuBannedTargetId,
            qingshiTuntianTargetId: g.brawl.qingshiTuntianTargetId,
            ordeals: g.brawl.ordeals,
            wager: g.brawl.wager,
          });
          const swapped = applyCelestialSwap({
            roundNumber: nextRoundNumber,
            mission: g.mission,
            team: finalTeam,
            players: g.players,
            bannedIds,
            rng,
          });
          if (swapped.swapRecord) {
            finalTeam = swapped.newTeam;
            g.brawl.ordeals!.lastSwap = swapped.swapRecord;
            const sw = swapped.swapRecord;
            appendBattleEvent(
              g.brawl,
              'ordeal_system',
              `【🌀 天意篡改】天机无常！系统公开将【${sw.removedSeat}号 · ${sw.removedNickname}】移出名单，换入【${sw.addedSeat}号 · ${sw.addedNickname}】！`,
              BRAWL_ORDEAL_REGISTRY.celestial_swap.description,
              'anonymous_broadcast',
            );
            recordBrawlReplayAction(g.brawl, {
              roundNumber: nextRoundNumber,
              mission: g.mission,
              phase: 'team_building',
              actorId: '',
              actorSeat: 0,
              actorNickname: '八十一难奇劫',
              roleId: 'ordeal_system',
              roleName: '天意篡改',
              skillName: '随机对调',
              targetId: sw.addedId,
              targetSeat: sw.addedSeat,
              targetNickname: sw.addedNickname,
              outcome: 'success',
              detail: `天意篡改生效：系统公开将【${sw.removedSeat}号 · ${sw.removedNickname}】移出名单，随机换入【${sw.addedSeat}号 · ${sw.addedNickname}】进入论道！`,
            });
          }
        }

        const round: RoundView = {
          number: nextRoundNumber,
          mission: g.mission,
          captainId: curCaptainId,
          team: [...finalTeam],
          direction,
          ...(militaryWager ? { militaryWager: true } : {}),
        };
        if (round.militaryWager && !finalTeam.includes(curCaptainId)) cancelWager(g, round, '天意换人使领队离队');
        g.rounds.push(round);
        g.draftTeam = { playerIds: [...finalTeam], direction };

        if (round.militaryWager && !round.wagerCancelled) {
          if (!g.brawl.wager) g.brawl.wager = createInitialWagerState();
          g.brawl.wager.activeRoundNumber = nextRoundNumber;
          g.brawl.wager.activeCaptainId = userId;
          const capP = g.players.find(p => p.id === userId);
          appendBattleEvent(
            g.brawl,
            'wager_system',
            `【📜 立军令状】领队【${capP?.seat}号 · ${capP?.nickname}】立下军令状亲征担保此车！成功将获天眼查验，翻车下难禁选上车！`,
            '领队亲征立下军令状：护经成功获一次私密查验，失败则下一难全程禁选上车。',
            'anonymous_broadcast',
          );
          recordBrawlReplayAction(g.brawl, {
            roundNumber: nextRoundNumber,
            mission: g.mission,
            phase: 'team_building',
            actorId: userId,
            actorSeat: capP?.seat ?? 0,
            actorNickname: capP?.nickname ?? '领队',
            roleId: 'wager_system',
            roleName: '取经军令状',
            skillName: '立军令状',
            outcome: 'info',
            detail: `领队【${capP?.seat}号 · ${capP?.nickname}】立下取经军令状亲征担保出征！`,
          });
        }
      } else {
        if (g.treasuresState?.humanBag?.activeBannedMission === g.mission && g.treasuresState.humanBag.targetId) {
          requireRule(!playerIds.includes(g.treasuresState.humanBag.targetId), 'PLAYER_BANNED_BY_HUMAN_BAG');
        }
        g.rounds.push({
          number: g.rounds.length + 1,
          mission: g.mission,
          captainId: userId,
          team: g.players.filter(p => playerIds.includes(p.id)).map(p => p.id),
          direction,
        });
        delete g.draftTeam;
      }

      g.phase = 'discussion';
      g.teamVotes = {};
      g.missionVotes = {};
      if (g.settings.voiceChatEnabled && g.settings.discussionMode === 'ordered') {
        const capId = captain(g);
        const sorted = [...g.players].sort((a, b) => a.seat - b.seat);
        const capIdx = sorted.findIndex(p => p.id === capId);
        const orderedPlayers = [];
        for (let step = 0; step < sorted.length; step++) {
          const idx = (capIdx + (direction === 'counterclockwise' ? -step : step) + sorted.length) % sorted.length;
          orderedPlayers.push(sorted[idx]!);
        }
        g.discussionState = {
          speakerId: capId,
          speakerSeat: g.players.find(p => p.id === capId)?.seat ?? 1,
          step: 'captain_intro',
          order: orderedPlayers.map(p => p.id),
          orderIndex: 0,
          speakerEndsAt: new Date(context.now + 60_000).toISOString(),
        };
        if (g.mutedPlayerIds?.includes(capId)) {
          g.mutedPlayerIds = g.mutedPlayerIds.filter(id => id !== capId);
        }
      }
      break;
    }

    case 'startTeamVote': {
      requireRule(g.phase === 'discussion', 'WRONG_PHASE');
      requireRule(userId === captain(g), 'NOT_CAPTAIN');
      requireRule(!g.discussionState || g.discussionState.step === 'captain_summary', 'WRONG_PHASE');
      delete g.discussionState;
      const round = g.rounds.at(-1);
      requireRule(round && round.mission === g.mission && round.captainId === userId && !round.vote && !round.result && !round.cancellation,
        'NO_PROPOSED_TEAM');
      const { min, max } = teamSizeRange(g);
      requireRule(round.team.length >= min && round.team.length <= max &&
        new Set(round.team).size === round.team.length && round.team.every(id => g.players.some(p => p.id === id)),
        'INVALID_TEAM');
      validateTeamMemberBans(g, round.team);
      if (g.treasuresState?.humanBag?.activeBannedMission === g.mission && g.treasuresState.humanBag.targetId) {
        requireRule(!round.team.includes(g.treasuresState.humanBag.targetId), 'PLAYER_BANNED_BY_HUMAN_BAG');
      }
      const wageringCaptain = activeWagerCaptain(g, round);
      if (wageringCaptain && !round.team.includes(wageringCaptain)) {
        requireWagerCaptainOnTeam(g, wageringCaptain, round.team);
        cancelWager(g, round, '领队本难受禁，无法亲征');
      }

      delete g.draftTeam;
      if (g.brawl && g.rejectionCount >= BRAWL_MAX_REJECTIONS_BEFORE_FORCE) {
        round.vote = { approvals: 0, rejections: 0, abstentions: 0, passed: true, forced: true };
        g.teamVotes = {};
        clearBrawlVoteEffects(g, 'forced');
        appendBattleEvent(
          g.brawl,
          'ordeal_system',
          `【🔥 两流必发】本难已流局 ${BRAWL_MAX_REJECTIONS_BEFORE_FORCE} 次，第 3 轮跳过组队表决，强制发车直接出征！`,
          '大乱斗基础规则：每难流局 2 次后，第 3 轮跳过表决直接发车出征。',
          'anonymous_broadcast',
        );
        g.phase = 'mission';
        break;
      }

      g.teamVoteStartedAt = new Date(context.now).toISOString();
      g.phase = 'team_vote';
      g.teamVotes = {};

      if (g.brawl?.imprisonedTargetId) {
        g.teamVotes[g.brawl.imprisonedTargetId] = 'abstain';
      }
      if (g.brawl?.yishanTargetId) {
        g.teamVotes[g.brawl.yishanTargetId] = 'abstain';
      }
      break;
    }

    case 'teamVote': {
      requireRule(g.phase === 'team_vote', 'WRONG_PHASE');
      requireRule(!(userId in g.teamVotes), 'ALREADY_SUBMITTED');
      if (g.brawl) {
        requireRule(g.brawl.imprisonedTargetId !== userId, 'PLAYER_IMPRISONED');
        requireRule(g.brawl.yishanTargetId !== userId, 'PLAYER_YISHAN_SUPPRESSED');
      }

      g.teamVotes[userId] = (action.payload as { approve: TeamBallot }).approve;

      if (Object.keys(g.teamVotes).length === g.players.length) {
        resolveTeamVoteIfComplete(g, context, rng);
      }
      break;
    }

    case 'missionVote': {
      requireRule(g.phase === 'mission', 'WRONG_PHASE');
      const round = g.rounds.at(-1)!;
      requireRule(round.team.includes(userId), 'NOT_ON_TEAM');
      requireRule(!(userId in g.missionVotes), 'ALREADY_SUBMITTED');

      const { success } = action.payload as { success: boolean };
      requireRule(success || teamOf(g.roles[userId]) === 'red', 'BLUE_MUST_SUCCEED');

      if (g.brawl) {
        const check = validateBrawlMissionVote(g.brawl, userId, g.mission, success);
        requireRule(check.valid, check.error || 'INVALID_BRAWL_VOTE');
      }

      g.missionVotes[userId] = success;

      if (Object.keys(g.missionVotes).length === round.team.length) {
        if (g.brawl) {
          const initialFailures = Object.values(g.missionVotes).filter(v => !v).length;
          const initialSuccesses = round.team.length - initialFailures;

          const { failures, successes, passed } = resolveMissionSkillEffects(
            g,
            round,
            g.missionVotes,
            initialFailures,
            initialSuccesses,
            rng,
          );

          const ordealResult = applyMissionOrdealEffects(g, round, failures, successes, passed);

          const reportedFailures = reportFailureCount(g, round, ordealResult);
          round.result = {
            ...(isBrawlV3OrLater(g.rulesetVersion) ? { settlement: {
              rawFailures: initialFailures, afterSkills: failures, effectiveFailures: ordealResult.failures, reportedFailures,
            }} : {}),
            passed: ordealResult.passed,
            failures: ordealResult.failures,
            successes: ordealResult.successes,
            masked: shouldHideFailureCountInReport(g.brawl?.ordeals),
            cards: { ...g.missionVotes },
          };

          if (!round.wagerCancelled && g.brawl?.wager?.activeRoundNumber === round.number && g.brawl.wager.activeCaptainId) {
            const capId = g.brawl.wager.activeCaptainId;
            const capP = g.players.find(p => p.id === capId);
            if (passed) {
              g.brawl.wager.redeemedCount += 1;
              g.brawl.wager.pendingInspectorId = capId;
              appendBattleEvent(
                g.brawl,
                'wager_system',
                `【📜 军令状兑现】领队【${capP?.seat}号 · ${capP?.nickname}】不负众望护经成功，获赐 1 次私密天眼查验特权！`,
                '军令状成功兑现：领队可在真身面板私密查验任意 1 名仙友阵营（整局限量 1 次）。',
                'anonymous_broadcast',
              );
              recordBrawlReplayAction(g.brawl, {
                roundNumber: round.number,
                mission: g.mission,
                phase: 'mission_resolved',
                actorId: capId,
                actorSeat: capP?.seat ?? 0,
                actorNickname: capP?.nickname ?? '领队',
                roleId: 'wager_system',
                roleName: '取经军令状',
                skillName: '军令状兑现',
                outcome: 'success',
                detail: `领队【${capP?.seat}号 · ${capP?.nickname}】立军令状护经成功，获得 1 次私密天眼查验特权！`,
              });
            } else {
              g.brawl.wager.bannedPlayerId = capId;
              g.brawl.wager.bannedMission = g.mission + 1;
              appendBattleEvent(
                g.brawl,
                'wager_system',
                `【📜 军令状受罚】此车翻覆！领队【${capP?.seat}号 · ${capP?.nickname}】识人不明受罚，下一难全程禁止入选出征队伍！`,
                '军令状翻车受罚：领队下一难强制禁选上车（即使为好人亦须受罚）。',
                'anonymous_broadcast',
              );
              recordBrawlReplayAction(g.brawl, {
                roundNumber: round.number,
                mission: g.mission,
                phase: 'mission_resolved',
                actorId: capId,
                actorSeat: capP?.seat ?? 0,
                actorNickname: capP?.nickname ?? '领队',
                roleId: 'wager_system',
                roleName: '取经军令状',
                skillName: '军令状受罚',
                outcome: 'miss',
                detail: `领队【${capP?.seat}号 · ${capP?.nickname}】军令状翻车，第 ${g.mission + 1} 难全程禁止入选出征阵容！`,
              });
            }
            clearActiveWager(g);
          }

          const activeOrdealId = getActiveOrdealId(g.brawl?.ordeals, g.mission);
          if (g.brawl?.ordeals && activeOrdealId === 'shituo_bounty') {
            if (passed) {
              const redStates = Object.values(g.brawl.playerStates ?? {}).filter(ps => ps.camp === 'red');
              const nonCoreReds = redStates.filter(ps => !BRAWL_ROLE_REGISTRY[ps.roleId]?.isCore);
              let revealedName: string | undefined;
              if (nonCoreReds.length > 0) {
                const chosen = nonCoreReds[Math.floor(rng() * nonCoreReds.length)];
                revealedName = BRAWL_ROLE_REGISTRY[chosen.roleId]?.name;
              } else {
                const bonusRedIds = redStates.map(ps => ps.bonusRoleId).filter((id): id is string => Boolean(id));
                if (bonusRedIds.length > 0) {
                  const chosenId = bonusRedIds[Math.floor(rng() * bonusRedIds.length)];
                  revealedName = `${BRAWL_ROLE_REGISTRY[chosenId]?.name}（附带妖宝）`;
                } else if (redStates.length > 0) {
                  revealedName = BRAWL_ROLE_REGISTRY[redStates[0].roleId]?.name;
                }
              }
              if (revealedName) {
                g.brawl.ordeals.shituoRevealedDemonName = revealedName;
                appendBattleEvent(
                  g.brawl,
                  'ordeal_system',
                  `【🦁 狮驼死战 · 仙家重赏】蓝方守住险关！天机洞开：本局红方妖魔阵营暗藏【${revealedName}】！`,
                  BRAWL_ORDEAL_REGISTRY.shituo_bounty.description,
                  'anonymous_broadcast',
                );
                recordBrawlReplayAction(g.brawl, {
                  roundNumber: round.number,
                  mission: g.mission,
                  phase: 'mission_resolved',
                  actorId: '',
                  actorSeat: 0,
                  actorNickname: '狮驼死战',
                  roleId: 'ordeal_system',
                  roleName: '狮驼死战',
                  skillName: '仙家重赏',
                  outcome: 'success',
                  detail: `蓝方攻克狮驼死战，系统公屏揭露本局在场妖魔名号：【${revealedName}】！`,
                });
              }
            } else {
              g.brawl.ordeals.shituoRedBountyArmed = true;
              appendBattleEvent(
                g.brawl,
                'ordeal_system',
                `【🦁 狮驼死战 · 妖魔重赏】红方攻破险关！若进入终局刺杀，红孩儿将额外自动排除 1 名非孙悟空席位！`,
                BRAWL_ORDEAL_REGISTRY.shituo_bounty.description,
                'anonymous_broadcast',
              );
              recordBrawlReplayAction(g.brawl, {
                roundNumber: round.number,
                mission: g.mission,
                phase: 'mission_resolved',
                actorId: '',
                actorSeat: 0,
                actorNickname: '狮驼死战',
                roleId: 'ordeal_system',
                roleName: '狮驼死战',
                skillName: '妖魔重赏',
                outcome: 'info',
                detail: `红方攻克狮驼死战，若进入终局刺杀，红孩儿将额外自动排除 1 名非孙悟空席位！`,
              });
            }
          }

          if (g.settings.rejectionScope === 'mission') {
            g.rejectionCount = 0;
          }
          g.missionVotes = {};

          const failedMissions = g.rounds.filter(r => r.result && !r.result.passed).length;
          const passedMissions = g.rounds.filter(r => r.result && r.result.passed).length;

          if (failedMissions >= 3) {
            finish(g, { winner: 'red', reason: 'three_failures' });
          } else if (passedMissions >= 3) {
            g.phase = 'assassination';
            g.assassinationMode = 'normal';
            const redAssassin = g.players.find(p => g.roles[p.id] === 'assassin' || g.brawl?.playerStates?.[p.id]?.roleId === 'hong_haier');
            if (redAssassin) {
              triggerDapengExclude(g, rng);
              triggerShituolingExclude(g, rng);
            }
          } else {
            g.mission += 1;
            rotate(g);
            resetRoundBrawlEffects(g.brawl);
            g.rejectionCount = 0;
            const nextBaseSize = missionSizesFor(g.players.length, true)[g.mission - 1];
            const ordealAdvance = advanceMissionOrdeals({
              mission: g.mission,
              captainId: captain(g),
              players: g.players,
              previousMissionTeam: round.team,
              baseTeamSize: nextBaseSize,
              ordeals: g.brawl.ordeals,
              wager: g.brawl.wager,
              rng,
            });
            if (ordealAdvance.ordealId) {
              const def = BRAWL_ORDEAL_REGISTRY[ordealAdvance.ordealId];
              const extraNote = ordealAdvance.quicksandBanned
                ? `【${ordealAdvance.quicksandBanned.seat}号 · ${ordealAdvance.quicksandBanned.nickname}】不幸陷入流沙，本难禁止入选车队！`
                : '';
              appendBattleEvent(
                g.brawl,
                'ordeal_system',
                `【第 ${g.mission} 难 · ${def.icon} ${def.name}】${def.description}${extraNote}`,
                def.tagline,
                'anonymous_broadcast',
              );
            }
            g.phase = 'proposing';
            delete g.draftTeam;
          }
        } else {
          // Classic mission resolution
          let failures = Object.values(g.missionVotes).filter(v => !v).length;
          const savingHairActive = Boolean(g.treasuresState?.savingHair?.used && g.treasuresState.savingHair.armedMission === g.mission);
          let savingHairSaved = false;
          if (savingHairActive && failures === 1) {
            failures = 0;
            savingHairSaved = true;
          }
          round.result = {
            successes: round.team.length - failures,
            failures,
            passed: failures < failuresRequired(g),
            ...(savingHairSaved ? { savingHairSaved: true } : {}),
            ...(g.rulesetVersion === 'standard-no-lancelot-v8' || g.rulesetVersion === RULESET_VERSION ? { settlement: {
              rawFailures: savingHairSaved ? 1 : failures, afterSkills: failures,
              effectiveFailures: failures, reportedFailures: failures,
            }} : {}),
            cards: { ...g.missionVotes },
          };
          g.missionVotes = {};
          const completed = g.rounds.filter(r => r.result);
          const successes = completed.filter(r => r.result!.passed).length;
          if (completed.length - successes >= 3) {
            finish(g, { winner: 'red', reason: 'three_failures' });
          } else if (successes >= 3) {
            g.phase = 'assassination';
            g.assassinationMode = 'normal';
          } else {
            delete g.bananaFanNotice;
            g.mission++;
            rotate(g);
            openEarlyWindowOrPropose(g);
            if (g.settings.rejectionScope === 'mission') g.rejectionCount = 0;
          }
        }
      }
      break;
    }

    case 'earlyAssassinationDecision': {
      requireRule(canUseEarlyAssassination(g) && g.earlyAssassination, 'WRONG_PHASE');
      requireRule(g.roles[userId] === 'assassin', 'NOT_ASSASSIN');
      const { attempt } = action.payload as { attempt: boolean };
      g.earlyAssassination.windows.push({
        afterMission: g.rounds.filter(r => r.result).length,
        afterProposal: g.rounds.length,
        decision: attempt ? 'attempt' : 'skip',
      });
      if (attempt) {
        g.earlyAssassination.used = true;
        g.assassinationMode = 'early';
        clearActiveWager(g, true);
        g.teamVotes = {};
        g.missionVotes = {};
        g.phase = 'assassination';
        triggerDapengExclude(g, rng);
      } else if (g.phase === 'early_window') {
        g.phase = 'proposing';
      }
      break;
    }

    case 'assassinate': {
      requireRule(g.phase === 'assassination', 'WRONG_PHASE');
      const assassin = g.players.find(p => g.roles[p.id] === 'assassin' || g.brawl?.playerStates?.[p.id]?.roleId === 'hong_haier');
      requireRule(assassin && assassin.id === userId, 'NOT_ASSASSIN');

      const { targetId } = action.payload as { targetId: string };
      requireRule(g.players.some(p => p.id === targetId) && targetId !== userId, 'INVALID_TARGET');

      const isMerlin = g.roles[targetId] === 'merlin' || g.brawl?.playerStates?.[targetId]?.roleId === 'sun_wukong';

      if (g.brawl) {
        requireRule(targetId !== g.brawl.secrets?.dapengExcludedPlayerId && targetId !== g.brawl.ordeals?.shituoExcludedPlayerId,
          'ASSASSINATION_TARGET_EXCLUDED');
        const assassinPlayer = g.players.find(p => p.id === userId);
        const targetPlayer = g.players.find(p => p.id === targetId);
        const targetBrawlRole = g.brawlRoles?.[targetId]
          ? BRAWL_ROLE_REGISTRY[g.brawlRoles[targetId]]?.name
          : undefined;
        recordBrawlReplayAction(g.brawl, {
          roundNumber: g.rounds.length,
          mission: g.mission,
          phase: 'assassination',
          actorId: userId,
          actorSeat: assassinPlayer?.seat ?? 0,
          actorNickname: assassinPlayer?.nickname ?? '红孩儿',
          roleId: 'hong_haier',
          roleName: '红孩儿',
          skillName: '三昧真火刺杀',
          targetId,
          targetSeat: targetPlayer?.seat,
          targetNickname: targetPlayer?.nickname,
          outcome: isMerlin ? 'success' : 'miss',
          detail: isMerlin
            ? `喷吐三昧真火绝杀一击，直刺【${targetPlayer?.seat}号 · ${targetPlayer?.nickname}】，一举命中齐天大圣孙悟空！红方妖魔绝杀逆转获胜！`
            : `喷吐三昧真火绝杀一击，直刺【${targetPlayer?.seat}号 · ${targetPlayer?.nickname}】（真实身份为${targetBrawlRole || '非大圣'}），刺杀落空！齐天大圣真身保全，蓝方取经阵营获胜！`,
        });
      }

      if (isMerlin) {
        finish(g, {
          winner: 'red',
          reason: g.assassinationMode === 'early' ? 'early_merlin_found' : 'merlin_found',
          targetId,
        });
      } else {
        finish(g, {
          winner: 'blue',
          reason: g.assassinationMode === 'early' ? 'early_merlin_survived' : 'merlin_survived',
          targetId,
        });
      }
      break;
    }

    case 'brawlCommand': {
      requireRule(g.brawl, 'BRAWL_NOT_ENABLED');
      const payload = action.payload as BrawlCommandPayload;

      if (payload.action === 'wagerInspect') {
        requireRule(g.brawl.wager?.pendingInspectorId === userId, 'NO_WAGER_INSPECT');
        const targetPlayer = g.players.find(p => p.id === payload.targetPlayerId);
        requireRule(targetPlayer && targetPlayer.id !== userId, 'INVALID_TARGET');
        const targetPs = g.brawl.playerStates?.[targetPlayer.id];
        requireRule(targetPs, 'INVALID_TARGET');

        const apparentTeam: BrawlCamp = targetPs.roleId === 'huangmei_laoguai' ? 'blue' : targetPs.camp;
        g.brawl.wager.inspectResult = {
          inspectorId: userId,
          targetId: targetPlayer.id,
          targetSeat: targetPlayer.seat,
          targetNickname: targetPlayer.nickname,
          team: apparentTeam,
        };
        g.brawl.wager.pendingInspectorId = undefined;
        const actorP = g.players.find(p => p.id === userId);
        recordBrawlReplayAction(g.brawl, {
          roundNumber: g.rounds.length || 1,
          mission: g.mission,
          phase: 'team_building',
          actorId: userId,
          actorSeat: actorP?.seat ?? 0,
          actorNickname: actorP?.nickname ?? '领队',
          roleId: 'wager_system',
          roleName: '取经军令状',
          skillName: '天眼查验',
          targetId: targetPlayer.id,
          targetSeat: targetPlayer.seat,
          targetNickname: targetPlayer.nickname,
          outcome: 'info',
          detail: `领队【${actorP?.seat}号 · ${actorP?.nickname}】行使军令状特权私密查验【${targetPlayer.seat}号 · ${targetPlayer.nickname}】，天眼显现为【${apparentTeam === 'blue' ? '仙佛清光（蓝方）' : '妖魔邪气（红方）'}】！`,
        });
        break;
      }

      if (payload.action === 'useSkill') {
        const phaseBeforeSkill = g.phase;
        const { shouldCheckTeamVoteComplete } = executeBrawlSkill(
          g,
          userId,
          payload.skillId,
          payload.targetPlayerId,
          rotate,
          rng,
        );
        if (phaseBeforeSkill === 'team_vote' && g.phase === 'proposing') clearBrawlVoteEffects(g, 'cancelled');
        if (payload.skillId === 'hualong_chuyuan' && g.phase === 'team_vote') {
          g.teamVoteStartedAt = new Date(context.now).toISOString();
        }
        if (shouldCheckTeamVoteComplete && g.phase === 'team_vote') {
          if (Object.keys(g.teamVotes).length === g.players.length) {
            resolveTeamVoteIfComplete(g, context, rng);
          }
        }
        break;
      }
      break;
    }

    case 'useTreasure': {
      requireRule(!g.brawl && g.settings.treasuresEnabled && g.players.length >= 8, 'TREASURES_DISABLED');
      const access = treasureAvailabilityFor(g.settings, g.players.length, g.roles[userId], g.rulesetVersion);
      requireRule(access.enabled, access.disabledReason === 'heart_bell_player_count' ? 'HEART_BELL_UNAVAILABLE' : 'BLUE_TREASURES_DISABLED');
      if (!g.treasuresState) g.treasuresState = {};
      const payload = action.payload as Extract<Command, { type: 'useTreasure' }>['payload'];
      const isV7 = Number(g.rulesetVersion.match(/-v(\d+)$/)?.[1] ?? '0') >= 7;
      requireRule(!isV7 || !['savingHair', 'guanyinMirror'].includes(payload.action), 'INVALID_TREASURE_ACTION');
      requireRule(isV7 || payload.action !== 'bambooLots', 'INVALID_TREASURE_ACTION');
      switch (payload.action) {
        case 'heartBell': {
          requireRule(g.roles[userId] === 'minion', 'NOT_MINION');
          requireRule(!g.treasuresState.heartBell?.used, 'ALREADY_USED');
          requireRule(g.phase === 'mission', 'WRONG_PHASE');
          requireRule(failuresRequired(g) === 1, 'HEART_BELL_TWO_FAILURES');
          requireRule(payload.advice === 'protect' || payload.advice === 'sabotage', 'INVALID_INPUT');
          requireRule(heartBellTargets(g, userId).includes(payload.targetId), 'HEART_BELL_UNAVAILABLE');
          g.treasuresState.heartBell = {
            used: true,
            senderId: userId,
            targetId: payload.targetId,
            mission: g.mission,
            roundNumber: g.rounds.at(-1)!.number,
            advice: payload.advice,
          };
          break;
        }
        case 'tinStaff': {
          requireRule(g.roles[userId] === 'percival', 'NOT_PERCIVAL');
          requireRule(!g.treasuresState.tinStaff?.used, 'ALREADY_USED');
          const completedMissions = g.rounds.filter(r => r.result).length;
          requireRule(completedMissions >= 2, 'CANNOT_USE_YET');
          const { targetId } = payload;
          requireRule(targetId && g.players.some(p => p.id === targetId), 'INVALID_TARGET');
          requireRule(targetId !== userId, 'CANNOT_INSPECT_SELF');
          const candidateIds = g.players.filter(p => ['merlin', 'morgana'].includes(g.roles[p.id])).map(p => p.id);
          requireRule(!candidateIds.includes(targetId), 'CANNOT_INSPECT_CANDIDATE');
          const targetRole = g.roles[targetId];
          const inspectedTeam = targetRole === 'mordred' ? 'blue' : teamOf(targetRole);
          g.treasuresState.tinStaff = { used: true, result: { targetId, team: inspectedTeam } };
          break;
        }
        case 'bambooLots': {
          requireRule(g.roles[userId] === 'guinevere', 'NOT_GUINEVERE');
          requireRule(!g.treasuresState.bambooLots?.used, 'ALREADY_USED');
          requireRule(g.mission >= 2, 'CANNOT_USE_YET');
          requireRule(['proposing', 'discussion'].includes(g.phase), 'WRONG_PHASE');
          const currentCaptain = captain(g);
          const pastCaptainIds = new Set(g.rounds.map(r => r.captainId));
          const unseated = g.players.map(p => p.id).filter(id => id !== currentCaptain && !pastCaptainIds.has(id));
          const pool = unseated.length > 0 ? unseated : g.players.map(p => p.id).filter(id => id !== currentCaptain);
          requireRule(pool.length > 0, 'NO_ELIGIBLE_PLAYERS');
          const newCaptainId = pickRandom(pool, rng);
          if (g.phase === 'discussion') {
            if (Number(g.rulesetVersion.match(/-v(\d+)$/)?.[1]) >= 8) {
              const round = g.rounds.at(-1);
              requireRule(round && round.mission === g.mission && round.captainId === currentCaptain &&
                !round.vote && !round.result && !round.cancellation, 'NO_PROPOSED_TEAM');
              round.cancellation = 'captain_changed';
            } else g.rounds.pop();
            g.phase = 'proposing';
          }
          delete g.draftTeam;
          const curIdx = g.captainIndex;
          const targetIdx = g.captainOrder.indexOf(newCaptainId);
          if (targetIdx !== -1 && targetIdx !== curIdx) {
            const tmp = g.captainOrder[curIdx];
            g.captainOrder[curIdx] = g.captainOrder[targetIdx];
            g.captainOrder[targetIdx] = tmp;
          }
          g.treasuresState.bambooLots = { used: true, swappedLeaderId: newCaptainId };
          break;
        }
        case 'savingHair': {
          requireRule(g.roles[userId] === 'guinevere', 'NOT_GUINEVERE');
          requireRule(!g.treasuresState.savingHair?.used, 'ALREADY_USED');
          requireRule(g.phase === 'mission', 'WRONG_PHASE');
          g.treasuresState.savingHair = { used: true, armedMission: g.mission };
          break;
        }
        case 'guanyinMirror': {
          requireRule(g.roles[userId] === 'guinevere', 'NOT_GUINEVERE');
          requireRule(!g.treasuresState.guanyinMirror?.used, 'ALREADY_USED');
          requireRule(g.phase === 'guanyin_window', 'WRONG_PHASE');
          const round = g.rounds.at(-1);
          requireRule(round, 'WRONG_PHASE');
          const guanyinPayload = payload as { action: 'guanyinMirror'; targetId?: string; skip?: boolean };
          if (guanyinPayload.skip) {
            g.phase = 'mission';
            delete g.guanyinEndsAt;
            break;
          }
          const { targetId } = guanyinPayload;
          requireRule(targetId && round.team.includes(targetId), 'TARGET_NOT_ON_TEAM');
          requireRule(targetId !== userId, 'CANNOT_INSPECT_SELF');
          const targetRole = g.roles[targetId];
          const alignment = teamOf(targetRole) === 'red' ? 'evil' : 'pure';
          g.treasuresState.guanyinMirror = { used: true, result: { targetId, alignment } };
          g.phase = 'mission';
          delete g.guanyinEndsAt;
          break;
        }
        case 'humanBag': {
          requireRule(g.roles[userId] === 'mordred', 'NOT_MORDRED');
          requireRule(!g.treasuresState.humanBag?.used, 'ALREADY_USED');
          requireRule(g.mission >= 3, 'CANNOT_USE_YET');
          requireRule(!isV7 || g.mission <= 4, 'TREASURE_UNAVAILABLE');
          requireRule(g.phase === 'proposing', 'WRONG_PHASE');
          const { targetId } = payload;
          requireRule(targetId && g.players.some(p => p.id === targetId), 'INVALID_TARGET');
          requireRule(targetId !== captain(g), 'CANNOT_BAN_CAPTAIN');
          g.treasuresState.humanBag = { used: true, targetId, activeBannedMission: g.mission };
          if (g.draftTeam) {
            g.draftTeam.playerIds = g.draftTeam.playerIds.filter(id => id !== targetId);
          }
          break;
        }
        case 'jinguSeal': {
          requireRule(g.roles[userId] === 'loyal', 'NOT_LOYAL');
          requireRule(!g.treasuresState.jinguSeal?.used, 'ALREADY_USED');
          const failedMissions = g.rounds.filter(r => r.result && !r.result.passed).length;
          requireRule(failedMissions >= 2, 'NOT_IN_PERIL');
          g.treasuresState.jinguSeal = { used: true, activatedBy: userId };
          break;
        }
        case 'bananaFan': {
          requireRule(g.roles[userId] === 'oberon', 'NOT_OBERON');
          requireRule(!g.treasuresState.bananaFan?.used, 'ALREADY_USED');
          requireRule(!isV7 || g.phase !== 'assassination' || !payload.armed, 'WRONG_PHASE');
          const isV8 = Number(g.rulesetVersion.match(/-v(\d+)$/)?.[1]) >= 8;
          requireRule(!isV8 || g.phase !== 'assassination' || g.treasuresState.bananaFan?.armed, 'WRONG_PHASE');
          requireRule(!isV7 || !payload.armed || !payload.targetId || getLiveMissionTeam(g).includes(payload.targetId), 'INVALID_TARGET');
          if (!g.treasuresState.bananaFan) g.treasuresState.bananaFan = { used: false, armed: false };
          g.treasuresState.bananaFan.armed = Boolean(payload.armed);
          if (payload.targetId && (!isV8 || payload.armed)) {
            g.treasuresState.bananaFan.targetId = payload.targetId;
          } else if (!payload.armed) {
            delete g.treasuresState.bananaFan.targetId;
          }
          break;
        }
        default:
          throw new RuleError('INVALID_TREASURE_ACTION');
      }
      break;
    }

    default:
      throw new RuleError('WRONG_PHASE');
  }
  return g;
}

export function projectGame(g: GameState, viewerId?: string): GameView {
  const userId = viewerId && g.players.some(p => p.id === viewerId) ? viewerId : undefined;
  const versionNum = Number(g.rulesetVersion.match(/-v(\d+)$/)?.[1] ?? '0');
  const isV7 = versionNum >= 7;
  const role = userId && g.phase !== 'dealing' ? g.roles[userId] : undefined;
  const ended = isEnded(g);

  let evilIds: string[] = [];
  if (role === 'merlin') {
    const secrets = g.brawl?.secrets;
    evilIds = g.players
      .filter(p => {
        if (secrets?.phantomEvilId && p.id === secrets.phantomEvilId) return true;
        if (teamOf(g.roles[p.id]) !== 'red') return false;
        const brawlRoleId = g.brawl?.playerStates?.[p.id]?.roleId;
        return g.brawl ? brawlRoleId !== 'huangmei_laoguai' : g.roles[p.id] !== 'mordred';
      })
      .map(p => p.id);
  } else if (role && teamOf(role) === 'red') {
    if (g.brawl) {
      const selfPs = userId ? g.brawl?.playerStates?.[userId] : undefined;
      if (selfPs?.roleId === 'niu_mowang') {
        evilIds = [];
      } else {
        evilIds = g.players
          .filter(p => p.id !== userId && teamOf(g.roles[p.id]) === 'red' && g.brawl?.playerStates?.[p.id]?.roleId !== 'niu_mowang')
          .map(p => p.id);
      }
    } else {
      evilIds = role !== 'oberon'
        ? g.players.filter(p => p.id !== userId && teamOf(g.roles[p.id]) === 'red' && g.roles[p.id] !== 'oberon').map(p => p.id)
        : isV7 ? g.players.filter(p => p.id !== userId && teamOf(g.roles[p.id]) === 'red').map(p => p.id) : [];
    }
  }

  const redAssassin = g.players.find(p => g.roles[p.id] === 'assassin' || g.brawl?.playerStates?.[p.id]?.roleId === 'hong_haier');
  const brawlSanitized = g.brawl ? projectBrawlGameState(g.brawl, ended) : undefined;

  let selfBrawl: SelfBrawlView | undefined;
  if (userId && g.brawl && g.phase !== 'dealing') {
    const skillControl = computeSkillControl(g, userId);
    selfBrawl = projectSelfBrawlView(
      g.brawl,
      userId,
      g.mission,
      undefined,
      g.players,
      skillControl,
      g.rulesetVersion,
    );
  }

  const latestRound = g.rounds.at(-1);
  const canRevealVoteBallots = !g.settings.anonymousTeamVote || ended;
  const currentTeamVote = g.phase === 'team_vote'
    ? {
        startedAt: g.teamVoteStartedAt,
        votedIds: Object.keys(g.teamVotes),
        ballots: !g.settings.anonymousTeamVote ? { ...g.teamVotes } : undefined,
      }
    : (latestRound?.vote
      ? {
          votedIds: Object.keys(latestRound.vote.ballots ?? {}),
          ballots: canRevealVoteBallots && latestRound.vote.ballots ? { ...latestRound.vote.ballots } : undefined,
        }
      : undefined);

  const treasureAccess = !g.brawl && role
    ? treasureAvailabilityFor(g.settings, g.players.length, role, g.rulesetVersion)
    : { enabled: false };
  const treasuresEnabled = treasureAccess.enabled;
  const completedMissions = g.rounds.filter(r => r.result).length;
  const failedMissions = g.rounds.filter(r => r.result && !r.result.passed).length;
  const currentRound = g.rounds.at(-1);
  const bell = g.treasuresState?.heartBell;
  const bellMessage = bell ? {
    mission: bell.mission,
    roundNumber: bell.roundNumber,
    advice: bell.advice,
    active: g.phase === 'mission' && !ended && currentRound?.number === bell.roundNumber &&
      g.mission === bell.mission && !(bell.targetId in g.missionVotes),
  } : undefined;
  const bellTargets = role === 'minion' && userId ? heartBellTargets(g, userId) : [];

  const projectedRounds = g.rounds.map(r => {
    let res = r.result ? { ...r.result } : undefined;
    if (res && !ended) {
      if (res.masked) {
        res = { ...res, successes: -1, failures: -1 };
      }
      if (!res.masked && res.settlement) {
        res.failures = res.settlement.reportedFailures;
        res.successes = r.team.length - res.failures;
      }
      const { cards, settlement, ...rest } = res;
      res = rest;
    }
    const vote = r.vote
      ? {
          ...r.vote,
          ballots: canRevealVoteBallots && r.vote.ballots ? { ...r.vote.ballots } : undefined,
        }
      : undefined;
    return {
      ...r,
      ...(vote ? { vote } : {}),
      ...(res ? { result: res } : {}),
    };
  });

  return {
    id: g.id,
    rulesetVersion: g.rulesetVersion,
    phase: g.phase,
    players: structuredClone(g.players),
    mission: g.mission,
    ...(g.phase === 'dealing' ? { dealEndsAt: g.dealEndsAt } : {}),
    ...(g.phase === 'guanyin_window' ? { guanyinEndsAt: g.guanyinEndsAt } : {}),
    missionSizes: missionSizesFor(g.players.length, Boolean(g.brawl)),
    failuresRequired: failuresRequired(g),
    rejectionCount: g.rejectionCount,
    captainId: captain(g),
    captainOrder: [...g.captainOrder],
    rounds: projectedRounds,
    ...(['role_reveal', 'proposing', 'discussion'].includes(g.phase) && g.draftTeam ? { draftTeam: structuredClone(g.draftTeam) } : {}),
    teamVote: currentTeamVote,
    progress: {
      confirmed: g.confirmed.length,
      teamVotes: Object.keys(g.teamVotes).length,
      missionVotes: Object.keys(g.missionVotes).length,
    },
    ...(g.earlyAssassination ? { earlyAssassination: structuredClone(g.earlyAssassination) } : {}),
    ...(g.assassinationMode || g.phase === 'assassination' ? { assassinationMode: g.assassinationMode ?? 'normal' } : {}),
    ...(g.phase === 'assassination' ? { assassinId: redAssassin?.id } : {}),
    ...(g.treasuresState?.humanBag?.activeBannedMission === g.mission && g.treasuresState.humanBag.targetId
      ? { humanBagBannedPlayerId: g.treasuresState.humanBag.targetId } : {}),
    ...(g.bananaFanNotice ? { bananaFanNotice: g.bananaFanNotice } : {}),
    discussion: g.phase === 'discussion' ? {
      mode: g.discussionState ? 'ordered' : 'free',
      ...(g.discussionState ? {
        step: g.discussionState.step,
        speakerId: g.discussionState.speakerId,
        speakerSeat: g.discussionState.speakerSeat,
        speakerEndsAt: g.discussionState.speakerEndsAt,
        order: g.discussionState.order.map(id => g.players.find(p => p.id === id)?.seat ?? 0),
      } : {}),
    } : undefined,
    mutedPlayerIds: g.mutedPlayerIds ? [...g.mutedPlayerIds] : [],
    ...(g.result ? { result: { ...g.result }, revealedRoles: { ...g.roles } } : {}),
    revealedBrawlRoles: ended
      ? (g.brawlRoles ?? (g.brawl?.playerStates
          ? Object.fromEntries(Object.entries(g.brawl.playerStates).map(([id, ps]) => [id, ps.roleId]))
          : undefined))
      : undefined,
    ...(g.abortPoll ? {
      abortPoll: {
        requestedBy: g.abortPoll.requestedBy,
        approvals: g.abortPoll.approvals.length,
        required: Math.floor(g.players.length / 2) + 1,
        voted: !!userId && g.abortPoll.approvals.includes(userId),
      },
    } : {}),
    brawl: brawlSanitized,
    selfBrawl,
    ...(role && userId ? {
      self: {
        role,
        ...(role === 'loyal' ? { loyalGuardian: assignLoyalGuardians(g.id, g.players, g.roles, g.rulesetVersion)[userId] } : {}),
        ...(role === 'minion' ? { femaleDemon: assignFemaleDemons(g.id, g.players, g.roles)[userId] } : {}),
        team: teamOf(role),
        evilIds,
        merlinCandidates: role === 'percival'
          ? g.players.filter(p => ['merlin', 'morgana'].includes(g.roles[p.id])).map(p => p.id)
          : [],
        guinevereCandidates: role === 'guinevere' ? [...(g.guinevereCandidates ?? [])] : [],
        guardianClue: role === 'loyal' && g.guardianClues ? g.guardianClues[userId] : undefined,
        confirmed: g.confirmed.includes(userId),
        teamVoted: userId in g.teamVotes,
        missionVoted: userId in g.missionVotes,
        canDecideEarly: role === 'assassin' && canUseEarlyAssassination(g),
        treasures: {
          ...treasureAccess,
          ...(role === 'minion' && treasuresEnabled ? {
            heartBell: {
              used: Boolean(bell?.used),
              available: bellTargets.length > 0,
              targetIds: bellTargets,
              ...(bell && bellMessage && bell.senderId === userId ? { sent: { ...bellMessage, targetId: bell.targetId } } : {}),
            },
          } : {}),
          ...(treasuresEnabled && bell && bellMessage && bell.targetId === userId ? { incomingHeartBell: { ...bellMessage } } : {}),
          ...(role === 'percival' && treasuresEnabled ? {
            tinStaff: {
              used: Boolean(g.treasuresState?.tinStaff?.used),
              available: !g.treasuresState?.tinStaff?.used && completedMissions >= 2 && !ended,
              result: g.treasuresState?.tinStaff?.result,
            },
            ...(g.treasuresState?.jinguSeal?.activatedBy ? { jinguAllyId: g.treasuresState.jinguSeal.activatedBy } : {}),
          } : {}),
          ...(role === 'guinevere' && treasuresEnabled ? {
            ...(isV7 ? {
              bambooLots: {
                used: Boolean(g.treasuresState?.bambooLots?.used),
                available: !g.treasuresState?.bambooLots?.used && g.mission >= 2 && ['proposing', 'discussion'].includes(g.phase) && !ended,
                swappedLeaderId: g.treasuresState?.bambooLots?.swappedLeaderId,
              },
              ...(g.treasuresState?.guanyinMirror?.result ? {
                guanyinMirror: {
                  used: true,
                  available: false,
                  result: g.treasuresState.guanyinMirror.result,
                },
              } : {}),
            } : {
              guanyinMirror: {
                used: Boolean(g.treasuresState?.guanyinMirror?.used),
                available: !g.treasuresState?.guanyinMirror?.used && Boolean(currentRound && g.phase === 'guanyin_window' && !ended),
                result: g.treasuresState?.guanyinMirror?.result,
              },
            }),
          } : {}),
          ...(role === 'mordred' && treasuresEnabled ? {
            humanBag: {
              used: Boolean(g.treasuresState?.humanBag?.used),
              available: !g.treasuresState?.humanBag?.used && g.mission >= 3 && (!isV7 || g.mission <= 4) && g.phase === 'proposing' && !ended,
              targetId: g.treasuresState?.humanBag?.targetId,
            },
          } : {}),
          ...(role === 'loyal' && treasuresEnabled ? {
            jinguSeal: {
              used: Boolean(g.treasuresState?.jinguSeal?.used),
              available: !g.treasuresState?.jinguSeal?.used && failedMissions >= 2 && !ended,
              ...(g.treasuresState?.jinguSeal?.activatedBy === userId ? { activatedBy: userId } : {}),
            },
          } : {}),
          ...(role === 'oberon' && treasuresEnabled ? {
            bananaFan: {
              used: Boolean(g.treasuresState?.bananaFan?.used),
              armed: Boolean(g.treasuresState?.bananaFan?.armed),
              available: !g.treasuresState?.bananaFan?.used && !ended &&
                (!isV7 || g.phase !== 'assassination' || Boolean(g.treasuresState?.bananaFan?.armed)),
              ...(g.treasuresState?.bananaFan?.targetId ? { targetId: g.treasuresState.bananaFan.targetId } : {}),
            },
          } : {}),
        },
      },
    } : {}),
  };
}

export {
  BRAWL_BASE_ROLE_CONFIG,
  BRAWL_MISSION_SIZES,
  missionSizesFor,
  getLiveMissionTeam,
} from './brawl-types.js';
export * from './brawl-registry.js';
export * from './brawl-engine.js';
export * from './brawl-ordeals.js';
export * from './brawl-skills.js';
export * from './mission-team.js';
export type { BrawlRoleDef } from '@avalon/contracts';
export function hasUnusedGuanyin(): boolean { return false; }

export * from './rejudge.js';
