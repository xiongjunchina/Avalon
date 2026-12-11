import {getRoleGalleryItem} from '../../../web/src/roles.js';
import {PRACTICE_AVATARS} from '../../../web/src/avatar-catalog.js';
import type { Command, Player, RoomView, Settings, User } from '@avalon/contracts';
import {
  assignLoyalGuardians,assignFemaleDemons,BRAWL_ROLE_REGISTRY, canCaptainStakeWager, captain, collectMissionBannedPlayerIds, computeSkillControl,
  createGame, getEffectiveSkillRole, isEnded, missionSizesFor, projectGame, roleHistoryAfterDeal,
  randomBigIntBelow, teamOf, transition, type GameState,
} from '@avalon/game-core';
import { ensureGameClone } from '../platform/clone.js';
import { normalizedModeSettings } from './modes.js';

const SELF_ID = 'practice-self';
function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

function missionBans(game: GameState): Set<string> {
  const banned = collectMissionBannedPlayerIds({ ...game.brawl, mission: game.mission, captainId: captain(game) });
  const humanBag = game.treasuresState?.humanBag;
  if (humanBag?.activeBannedMission === game.mission && humanBag.targetId) banned.add(humanBag.targetId);
  return banned;
}

function completeTeam(game: GameState, preferred: string[], size: number, banned: Set<string>): string[] {
  const captainId = captain(game);
  const wager = game.brawl?.wager;
  const required = wager?.activeCaptainId === captainId || wager?.activeRoundNumber === game.rounds.length + 1
    ? [captainId] : [];
  return [...new Set([...required, ...preferred, ...game.players.map(player => player.id)])]
    .filter(id => !banned.has(id)).slice(0, size);
}

export class PracticeSession {
  private game: GameState;
  readonly settings: Settings;
  readonly user:User = { id: SELF_ID, nickname: '我' };
  private readonly profiles=new Map<string,Pick<User,'avatar'|'avatarUrl'|'wechatAvatarUrl'>>();
  constructor(settings: Settings, nickname: string, previous?: PracticeSession, profile?:User) {
    ensureGameClone();
    this.settings = normalizedModeSettings(settings);
    this.user.nickname = nickname;
    const players: Player[] = Array.from({ length: settings.playerCount }, (_, index) => ({
      id: index === 0 ? SELF_ID : `practice-bot-${index}`, seat: index + 1,
      nickname: index === 0 ? nickname : `仙友${index + 1}号`,
    }));
    for(const player of players)this.profiles.set(player.id,player.id===SELF_ID&&profile?{avatar:profile.avatar,avatarUrl:profile.avatarUrl,wechatAvatarUrl:profile.wechatAvatarUrl}:{avatarUrl:PRACTICE_AVATARS[(player.seat-1)%PRACTICE_AVATARS.length]!.src});
    Object.assign(this.user,this.profiles.get(SELF_ID));
    this.game = createGame(`practice-${Date.now()}`, players, this.settings, shuffle, {
      recentRoles: previous?.settings.playerCount === settings.playerCount ? roleHistoryAfterDeal(previous.game) : undefined,
      // Local bots only. Authoritative online deals always use the server's crypto source.
      randomBelow: upper => randomBigIntBelow(upper, bytes => {
        for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      }),
    });
    this.stepBot();
  }
  view(): RoomView {
    const game = projectGame(this.game, this.user.id);
    return { id: 'local-practice', code: '练习局', hostId: SELF_ID, version: 1,
      settings: this.settings, members: this.game.players.map(player => ({ ...player, ...this.profiles.get(player.id), ready: true, online: true })),
      phase: isEnded(this.game) ? 'finished' : 'playing', acceptingNewMembers: false, game };
  }
  act(action: Pick<Command, 'type' | 'payload'>): void {
    if (action.type === 'returnToLobby') return;
    this.game = transition(this.game, this.user.id, action, this.game.players.map(player => player.id));
    this.stepBot();
  }
  switchSeat(id: string) {
    const player = this.game.players.find(item => item.id === id);
    if (!player) throw new Error('INVALID_TARGET');
    delete this.user.avatar;delete this.user.avatarUrl;delete this.user.wechatAvatarUrl;
    this.user.id = player.id; this.user.nickname = player.nickname;Object.assign(this.user,this.profiles.get(player.id));
  }
  perspectives() {
    const guardians=assignLoyalGuardians(this.game.id,this.game.players,this.game.roles,this.game.rulesetVersion),demons=assignFemaleDemons(this.game.id,this.game.players,this.game.roles);
    return this.game.players.map(player => {
      const state = this.game.brawl?.playerStates?.[player.id];
      const role = state && BRAWL_ROLE_REGISTRY[state.roleId];
      const bonus = state?.bonusRoleId && BRAWL_ROLE_REGISTRY[state.bonusRoleId];
      return {
        ...player, role: this.game.roles[player.id]!,roleName:getRoleGalleryItem(this.game.roles[player.id]!,guardians[player.id],demons[player.id]).name,
        ...(role ? { roleName: role.name, artPrefix: role.artPrefix, bonusRoleName: bonus ? bonus.name : undefined } : {}),
      };
    });
  }
  stepBot(autoSelf = false): boolean {
    if (isEnded(this.game)) return false;
    const game = this.game;
    const online = game.players.map(player => player.id);
    const apply = (userId: string, action: Pick<Command, 'type' | 'payload'>) => { this.game = transition(this.game, userId, action, online); };
    const automated = (id: string) => id !== this.user.id || autoSelf;
    const inspector = game.brawl?.wager?.pendingInspectorId;
    if (inspector && automated(inspector)) {
      const target = game.players.find(player => player.id !== inspector)!;
      apply(inspector, { type: 'brawlCommand', payload: { action: 'wagerInspect', targetPlayerId: target.id } });
      return true;
    }
    if (game.phase === 'role_reveal' || game.phase === 'dealing') {
      for (const player of game.players) if ((player.id !== this.user.id || autoSelf) && !this.game.confirmed.includes(player.id)) apply(player.id, { type: 'confirmRole', payload: {} });
    } else if (game.phase === 'proposing') {
      const id = captain(game);
      if (!automated(id)) return false;
      const baseSize = missionSizesFor(game.players.length, Boolean(game.brawl))[game.mission - 1];
      if (autoSelf) {
        const skill = this.captainSkill(game, id);
        if (skill) apply(id, skill);
      }
      const current = this.game;
      if (captain(current) !== id || current.phase !== 'proposing') return true;
      const size = baseSize + (current.brawl?.extraSeatLimit ?? 0);
      const banned = missionBans(current);
      const playerIds = completeTeam(current, current.draftTeam?.playerIds ?? [], size, banned);
      if (playerIds.length < size) return current !== game;
      const militaryWager = playerIds.includes(id) && canCaptainStakeWager({
        brawlEnabled: Boolean(current.brawl), mission: current.mission, ordeals: current.brawl?.ordeals, wager: current.brawl?.wager,
      });
      apply(id, { type: 'proposeTeam', payload: { playerIds, direction: current.draftTeam?.direction ?? 'clockwise', ...(militaryWager ? { militaryWager } : {}) } });
    } else if (game.phase === 'discussion') {
      const id = captain(game);
      if (!automated(id)) return false;
      const round = game.rounds.at(-1)!;
      const banned = missionBans(game);
      const baseSize = missionSizesFor(game.players.length, Boolean(game.brawl))[game.mission - 1];
      if (game.brawl?.ordeals?.lastSwap?.roundNumber !== round.number &&
           (round.team.length < baseSize || round.team.some(playerId => banned.has(playerId)))) {
        const playerIds = completeTeam(game, round.team, baseSize + (game.brawl?.extraSeatLimit ?? 0), banned);
        if (playerIds.length < baseSize) return false;
        apply(id, { type: 'updateTeamDraft', payload: { playerIds, direction: round.direction } });
      }
      apply(id, { type: 'startTeamVote', payload: {} });
    } else if (game.phase === 'team_vote') {
      for (const player of game.players) {
        if (this.game.phase !== 'team_vote') break;
        if ((player.id !== this.user.id || autoSelf) && !(player.id in this.game.teamVotes)) apply(player.id, { type: 'teamVote', payload: { approve: true } });
      }
    } else if (game.phase === 'mission') {
      for (const id of game.rounds.at(-1)?.team ?? []) {
        if (this.game.phase !== 'mission') break;
        if ((id !== this.user.id || autoSelf) && !(id in this.game.missionVotes)) apply(id, { type: 'missionVote', payload: { success: teamOf(this.game.roles[id]!) !== 'red' || this.game.mission === 1 } });
      }
    } else if (game.phase === 'guanyin_window') {
      const id = game.players.find(player => game.roles[player.id] === 'guinevere')?.id;
      if (!id || (id === this.user.id && !autoSelf)) return false;
      apply(id, { type: 'useTreasure', payload: { action: 'guanyinMirror', skip: true } });
    } else if (game.phase === 'early_window') {
      const id = game.players.find(player => game.roles[player.id] === 'assassin')?.id;
      if (!id || (id === this.user.id && !autoSelf)) return false;
      apply(id, { type: 'earlyAssassinationDecision', payload: { attempt: false } });
    } else if (game.phase === 'assassination') {
      const id = game.players.find(player => game.roles[player.id] === 'assassin' || game.brawl?.playerStates?.[player.id]?.roleId === 'hong_haier')?.id;
      if (!id || (id === this.user.id && !autoSelf)) return false;
      const privateBrawl = game.brawl ? projectGame(game, id).selfBrawl : undefined;
      const target = game.players.find(player => player.id !== id &&
        player.id !== privateBrawl?.dapengExcludedPlayerId && player.id !== privateBrawl?.shituoExcludedPlayerId);
      if (target) apply(id, { type: 'assassinate', payload: { targetId: target.id } });
    } else return false;
    return this.game !== game;
  }

  private captainSkill(game: GameState, id: string): Pick<Command, 'type' | 'payload'> | undefined {
    const control = computeSkillControl(game, id);
    const skill = getEffectiveSkillRole(game.brawl?.playerStates?.[id])?.skill;
    if (!control?.canCast || !skill) return;
    const target = control.targetOptions?.find(option => !option.disabled);
    if (control.requiresTarget && !target) return;
    return { type: 'brawlCommand', payload: { action: 'useSkill', skillId: skill.skillId, targetPlayerId: target?.playerId } };
  }
}
