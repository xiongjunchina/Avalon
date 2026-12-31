import { z } from 'zod';
export { ROOM_CHAT_PHRASES } from './chat-phrases.js';
import { brawlCommandPayloadSchema, type BrawlGameState, type BrawlReplayAction, type SelfBrawlView } from './brawl.js';

export const settingsSchema = z.object({
  playerCount: z.number().int().min(5).max(12),
  captainMode: z.enum(['seat_order', 'random_order']),
  anonymousTeamVote: z.boolean(),
  rejectionScope: z.enum(['game', 'mission']).default('mission'),
  ladyEnabled: z.boolean().optional(),
  earlyAssassinationEnabled: z.boolean(),
  guardianPerksEnabled: z.boolean().default(false),
  voiceChatEnabled: z.boolean().default(false),
  autoRevealRoleEnabled: z.boolean().default(false),
  treasuresEnabled: z.boolean().default(false),
  rolePreferenceEnabled: z.boolean().default(false),
  discussionMode: z.enum(['free', 'ordered']).default('free'),
  // Omitted by existing clients and presets. Wishes keep their original weight.
  preferenceMode: z.enum(['friends', 'deduction']).optional(),
  brawlModeEnabled: z.boolean().default(false),
  brawlOrdealsEnabled: z.boolean().default(false),
  brawlPhantomVisionEnabled: z.boolean().default(false),
}).strict().transform(normalizeRoomSettings);

// Old clients and saved presets may still send the two retired switches.
export function normalizeRoomSettings<T extends {
  voiceChatEnabled: boolean; discussionMode: 'ordered'|'free';
  rolePreferenceEnabled: boolean; brawlPhantomVisionEnabled: boolean;
}>(settings: T): T {
  return {...settings, rolePreferenceEnabled:false, brawlPhantomVisionEnabled:false,
    discussionMode: settings.voiceChatEnabled ? settings.discussionMode : 'free'};
}
export type Settings = z.infer<typeof settingsSchema>;
export const specialCodeSchema = z.string().regex(/^[1-9]\d{5}$/);
export const roomPasswordSchema = z.string().min(4).max(8).nullable();
export const dedicatedRoomSchema = z.object({
  code: specialCodeSchema, name: z.string().trim().min(1).max(30),
  managerId: z.string().uuid(), settings: settingsSchema,
  password: roomPasswordSchema.optional(),
}).strict();
export interface DedicatedRoom {
  id: string; code: string; name: string; managerId: string; managerName: string;
  managerCode?: string; settings: Settings; hasPassword: boolean;
  activeRoomId?: string; activePhase?: 'waiting' | 'playing' | 'finished';
}
export interface PlayerCodeReservation {
  code: string; state: 'reserved' | 'assigned' | 'retired'; userId?: string | null; nickname?: string | null; note: string;
  oldCode?: string | null; assignedAt?: string | null;
  assignmentId?: string | null;
}
export interface PlayerCodeAllocation {
  id: string; userId: string | null; nickname: string | null;
  oldCode: string; newCode: string; retained: boolean; note: string; createdAt: string;
  isReclaim?: boolean; reclaimedAt?: string | null;
}
export interface PlayerCodeHistoryPage {
  history: PlayerCodeAllocation[]; nextCursor: string | null;
}
export interface PlayerCodeAvailability {
  code: string; status: 'available' | 'reserved' | 'occupied' | 'retired' | 'current';
  nickname?: string;
}
export const defaultSettings: Settings = {
  playerCount: 6, captainMode: 'seat_order', anonymousTeamVote: true,
  rejectionScope: 'game', earlyAssassinationEnabled: false,
  guardianPerksEnabled: false,
  voiceChatEnabled: false,
  autoRevealRoleEnabled: false,
  treasuresEnabled: false,
  rolePreferenceEnabled: false,
  discussionMode: 'free',
  brawlModeEnabled: false,
  brawlOrdealsEnabled: false,
  brawlPhantomVisionEnabled: false,
};
export const defaultBrawlSettings: Settings = {
  ...defaultSettings,
  playerCount: 6,
  captainMode: 'random_order',
  anonymousTeamVote: true,
  earlyAssassinationEnabled: true,
  guardianPerksEnabled: false,
  treasuresEnabled: false,
  brawlModeEnabled: true,
  brawlOrdealsEnabled: true,
  brawlPhantomVisionEnabled: false,
};
export function normalizeBrawlSettings(settings: Settings): Settings {
  return {
    ...normalizeRoomSettings(settings),
    rejectionScope: 'mission',
    brawlModeEnabled: true,
    guardianPerksEnabled: false,
    treasuresEnabled: false,
    rolePreferenceEnabled: false,
    brawlPhantomVisionEnabled: false,
  };
}
export const defaultAnonymousTeamVote = (playerCount: number) => playerCount < 8;
export type TeamBallot = boolean | 'abstain';
export const nicknameSchema = z.string().trim().min(1).max(20);
/** First-time room entrants sometimes paste their six-digit room code into the nickname field. */
export const looksLikeRoomNumber = (nickname: string) => /^\d{6}$/.test(nickname.normalize('NFKC').replace(/\s/gu, ''));
// Only use when creating a new guest. Existing accounts and profile names remain compatible.
export const guestNicknameSchema = nicknameSchema.refine(nickname => !looksLikeRoomNumber(nickname), {
  message: 'NICKNAME_LOOKS_LIKE_ROOM_CODE',
});
export const roleSchema = z.enum([
  'merlin',
  'percival',
  'guinevere',
  'loyal',
  'morgana',
  'assassin',
  'mordred',
  'oberon',
  'minion',
]);
export type Role = z.infer<typeof roleSchema>;
const base = { commandId: z.string().uuid(), expectedVersion: z.number().int().min(1) };
export const commandSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('setReady'), payload: z.object({ ready: z.boolean() }).strict() }).strict(),
  z.object({ ...base, type: z.literal('setRolePreferences'), payload: z.object({ preferences: z.array(z.string().min(1).max(32)).max(5).refine(arr => new Set(arr).size === arr.length, 'DUPLICATE_PREFERENCES') }).strict() }).strict(),
  z.object({ ...base, type: z.literal('updateSettings'), payload: settingsSchema }).strict(),
  z.object({ ...base, type: z.literal('setAdmission'), payload: z.object({ acceptingNewMembers: z.boolean() }).strict() }).strict(),
  ...(['startGame', 'confirmRole', 'startTeamVote', 'returnToLobby', 'requestAbort', 'endGame', 'passSpeakerTurn'] as const).map(type =>
    z.object({ ...base, type: z.literal(type), payload: z.object({}).strict() }).strict()),
  z.object({ ...base, type: z.literal('togglePlayerMute'), payload: z.object({ targetUserId: z.string().uuid(), muted: z.boolean() }).strict() }).strict(),
  z.object({ ...base, type: z.literal('proposeTeam'), payload: z.object({ playerIds: z.array(z.string().uuid()).max(7), direction: z.enum(['clockwise', 'counterclockwise']), militaryWager: z.boolean().optional() }).strict() }).strict(),
  z.object({ ...base, type: z.literal('updateTeamDraft'), payload: z.object({ playerIds: z.array(z.string().uuid()).max(7), direction: z.enum(['clockwise', 'counterclockwise']) }).strict() }).strict(),
  z.object({ ...base, type: z.literal('teamVote'), payload: z.object({ approve: z.union([z.boolean(), z.literal('abstain')]) }).strict() }).strict(),
  z.object({ ...base, type: z.literal('missionVote'), payload: z.object({ success: z.boolean() }).strict() }).strict(),
  z.object({ ...base, type: z.literal('earlyAssassinationDecision'), payload: z.object({ attempt: z.boolean() }).strict() }).strict(),
  z.object({ ...base, type: z.literal('assassinate'), payload: z.object({ targetId: z.string().uuid() }).strict() }).strict(),
  z.object({ ...base, type: z.literal('brawlCommand'), payload: brawlCommandPayloadSchema }).strict(),
  z.object({
    ...base,
    type: z.literal('useTreasure'),
    payload: z.discriminatedUnion('action', [
      z.object({ action: z.literal('tinStaff'), targetId: z.string().uuid() }).strict(),
      z.object({ action: z.literal('bambooLots') }).strict(),
      z.object({ action: z.literal('savingHair') }).strict(),
      z.object({ action: z.literal('guanyinMirror'), targetId: z.string().uuid().optional(), skip: z.boolean().optional() }).strict(),
      z.object({ action: z.literal('humanBag'), targetId: z.string().uuid() }).strict(),
      z.object({ action: z.literal('jinguSeal') }).strict(),
      z.object({ action: z.literal('bananaFan'), armed: z.boolean(), targetId: z.string().uuid().optional() }).strict(),
      z.object({ action: z.literal('heartBell'), targetId: z.string().uuid(), advice: z.enum(['protect', 'sabotage']) }).strict(),
    ]),
  }).strict(),
  z.object({ ...base, type: z.literal('voteAbort'), payload: z.object({ approve: z.boolean() }).strict() }).strict(),
  z.object({ ...base, type: z.literal('leaveRoom'), payload: z.object({}).strict() }).strict(),
  z.object({ ...base, type: z.literal('transferHost'), payload: z.object({ userId: z.string().uuid() }).strict() }).strict(),
  z.object({ ...base, type: z.literal('kickMember'), payload: z.object({ userId: z.string().uuid() }).strict() }).strict(),
]);
export type Command = z.infer<typeof commandSchema>;
export const avatarSchema = z.enum(['leaf','moon','sun','mountain','wave','star']);
export type Avatar = z.infer<typeof avatarSchema>;
export const avatarImageUrlSchema = z
  .string()
  .trim()
  .max(65536)
  .regex(/^(data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+|https?:\/\/[^\s"'<>]+|\/art\/[^\s"'<>]+)$/);
export const profileSchema = z.object({
  nickname: nicknameSchema,
  avatar: avatarSchema,
  avatarUrl: avatarImageUrlSchema.nullable().optional(),
  wechatAvatarUrl: avatarImageUrlSchema.nullable().optional(),
}).strict();
export const presetSchema = z.object({name:z.string().trim().min(1).max(24),settings:settingsSchema}).strict();
export interface User {
  id: string;
  nickname: string;
  avatar?: Avatar;
  avatarUrl?: string | null;
  wechatAvatarUrl?: string | null;
  playerCode?: string;
  /** Public security status only; private passphrases never appear in User. */
  hasPassphrase?: boolean;
  mustChangePassphrase?: boolean;
  isVip?: boolean;
  vipUntil?: string | null;
}
export interface Member extends User {
  seat: number;
  ready: boolean;
  online: boolean;
  hasRolePreference?: boolean;
}
export interface RoomView {
  id: string;
  /** Authenticated viewer of this private projection; omitted only for public/internal views. */
  viewerId?: string;
  code: string;
  hostId: string;
  version: number;
  serverTime?: string;
  settings: Settings;
  members: Member[];
  phase: 'waiting' | 'playing' | 'finished';
  acceptingNewMembers: boolean;
  game?: GameView;
  selfRolePreferences?: string[];
  hasPassword?: boolean;
  dedicatedRoomId?: string;
  dedicatedRoomName?: string;
  /** Private room members only; admission still requires server validation. */
  inviteKey?: string;
}
export interface VoiceTokenResponse {
  appId: string;
  channel: string;
  token: string;
  uid: number;
}
export function uuidToRtcUid(uuid: string): number {
  let hash = 0;
  for (let i = 0; i < uuid.length; i++) {
    hash = (Math.imul(31, hash) + uuid.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 2000000000) + 1;
}
export interface FriendSummary {
  id: string;
  nickname: string;
  avatar?: Avatar;
  avatarUrl?: string | null;
  playerCode: string;
  status: 'pending' | 'accepted';
  isSender: boolean;
  online: boolean;
  roomId?: string | null;
  roomCode?: string | null;
}

export interface AdminOverview {
  totalUsers: number;
  todayNewUsers: number;
  activeRoomsCount: number;
  totalGames: number;
  todayGames: number;
  freeAccessMode: boolean;
  onlineConnections: number;
}

export type RegistrationChannel = 'wechat' | 'web';

export interface AdminUserSummary {
  id: string;
  nickname: string;
  playerCode: string;
  registrationChannel?: RegistrationChannel;
  avatar?: Avatar;
  avatarUrl?: string | null;
  isBanned: boolean;
  bannedReason?: string | null;
  vipUntil?: string | null;
  isVip: boolean;
  gamesCount: number;
  friendsCount: number;
  createdAt: string;
  mustChangePassphrase?: boolean;
}

export interface AdminCleanupPreview {
  batchId: string;
  candidates: (Pick<AdminUserSummary, 'id' | 'playerCode' | 'nickname'> & {
    risks: ('friends' | 'messages' | 'sharedRoom')[];
  })[];
}

export interface AdminCleanupConfirmation {
  batchId: string;
  excludedIds: string[];
  acceptedRiskIds: string[];
  selectedCount: number;
}

export function cleanupRiskLabel(risks: AdminCleanupPreview['candidates'][number]['risks']) {
  return risks.map(key => ({friends:'好友关系', messages:'私信', sharedRoom:'他人房间记录'})[key]).join('、');
}

export function defaultCleanupExclusions(preview: AdminCleanupPreview) {
  return new Set(preview.candidates.filter(c => c.risks.length).map(c => c.id));
}

export function confirmCleanup(preview: AdminCleanupPreview, excluded: Set<string>): AdminCleanupConfirmation {
  return {
    batchId: preview.batchId,
    excludedIds: [...excluded],
    acceptedRiskIds: preview.candidates.filter(c => c.risks.length && !excluded.has(c.id)).map(c => c.id),
    selectedCount: preview.candidates.length - excluded.size,
  };
}

export type AdminRoomFilter = 'active' | 'pending' | 'playing';
export interface AdminRoomPage {
  rooms: AdminRoomSummary[];
  hasMore: boolean;
  serverTime: string;
}

export interface AdminRoomSummary {
  id: string;
  code: string;
  hostId: string;
  hostNickname: string;
  phase: string;
  memberCount: number;
  playerCount: number;
  voiceChatEnabled: boolean;
  createdAt: string;
  onlineCount: number;
  offlineSince: string | null;
  recycleAt: string | null;
}

export interface AdminGameSummary {
  id: string;
  roomId: string;
  roomCode: string;
  playerCount: number;
  winner: Team | null;
  reason: string | null;
  createdAt: string;
  endedAt?: string | null;
}

export interface RedemptionCodeItem {
  code: string;
  days: number;
  note?: string | null;
  redeemedBy?: string | null;
  redeemerNickname?: string | null;
  redeemedAt?: string | null;
  createdAt: string;
}

export interface SystemAnnouncement {
  text: string;
  enabled: boolean;
}

export interface RoomChatMessage {
  messageId: string;
  fromUserId: string;
  seat: number;
  nickname: string;
  text: string;
  timestamp: string;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  receiverId: string;
  message: string;
  createdAt: string;
  isSelf?: boolean;
}

export type ServerMessage = { type: 'playerCodeChanged'; playerCode: string }
  | { type: 'snapshot'; room: RoomView }
  | { type: 'commandResult'; commandId: string; ok: boolean; error?: string }
  | { type: 'roomClosed' }
  | { type: 'error'; error: string }
  | { type: 'takenOver' }
  | { type: 'left' }
  | { type: 'roomInvitation'; fromUser: User; roomId: string; roomCode: string }
  | { type: 'systemAnnouncement'; text: string; enabled: boolean }
  | { type: 'roomChat'; messageId: string; fromUserId: string; seat: number; nickname: string; text: string; timestamp: string }
  | { type: 'directChat'; messageId: string; fromUser: User; text: string; timestamp: string };

export type LoyalGuardian = 'zhubajie' | 'shawujing' | 'bailong' | 'jingang';
export type FemaleDemon = 'spider' | 'baigu' | 'yutu' | 'laoshu';
export type Team = 'blue' | 'red';
export type GamePhase = 'dealing' | 'role_reveal' | 'proposing' | 'discussion' | 'team_vote' | 'guanyin_window' | 'mission' | 'early_window' | 'assassination' | 'finished' | 'aborted';
export type Player = User & { seat: number };
export interface RoundView {
  number: number; mission: number; captainId: string; team: string[];
  direction: 'clockwise' | 'counterclockwise';
  militaryWager?: boolean;
  wagerCancelled?: boolean;
  cancellation?: 'captain_changed' | 'team_disbanded' | 'member_banned';
  vote?: { approvals: number; rejections: number; abstentions?: number; passed: boolean; forced?: boolean; ballots?: Record<string, TeamBallot> };
  result?: { successes: number; failures: number; passed: boolean; savingHairSaved?: boolean; cards?: Record<string, boolean>; masked?: boolean;
    /** End-only. An active player's report must never expose the real tally. */
    settlement?: { rawFailures: number; afterSkills: number; effectiveFailures: number; reportedFailures: number };
  };
}
export function proposalNotice(round: RoundView) {
  const reason = round.cancellation && {
    captain_changed: '领队更换，原提案已撤回。',
    team_disbanded: '队伍解散，本次提案取消。',
    member_banned: '队员受限，本次提案取消。',
  }[round.cancellation];
  return (reason ?? '') + (round.wagerCancelled ? '本轮军令状已取消。' : '');
}

// For terminal replays only. Never reconstruct missing historical effects.
export function settlementText(result: NonNullable<RoundView['result']>) {
  const s=result.settlement;
  if(!s) return '';
  const report=result.masked ? '迷雾隐藏' : s.reportedFailures+'败';
  return '原牌 '+s.rawFailures+'败 → 法宝后 '+s.afterSkills+'败 → 判定 '+s.effectiveFailures+'败 · 局中战报 '+report;
}

export function adjustedVoteText(vote: NonNullable<RoundView['vote']>) {
  if(!vote.ballots || vote.forced) return '';
  const raw=Object.values(vote.ballots);
  const yes=raw.filter(b=>b===true).length, no=raw.filter(b=>b===false).length, held=raw.length-yes-no;
  if(yes===vote.approvals && no===vote.rejections && held===(vote.abstentions??0)) return '';
  return '原票 '+yes+' 赞成、'+no+' 反对、'+held+' 弃权，以上为结算后票数。';
}

export interface GameResult {
  winner: Team | null;
  reason: 'three_failures' | 'five_rejections' | 'merlin_found' | 'merlin_survived' | 'early_merlin_found' | 'early_merlin_survived' | 'unanimous_abort' | 'host_ended' | 'offline_timeout';
  targetId?: string;
}
export interface Inspection { afterMission: number; inspectorId: string; targetId: string }
export interface PrivateInspection extends Inspection { team: Team }
export interface EarlyWindow { afterMission: number; afterProposal: number; decision: 'skip' | 'attempt' }
export interface GuardianClue {
  kind: LoyalGuardian;
  title: string;
  description: string;
  targetIds: string[];
}
export type HeartBellAdvice = 'protect' | 'sabotage';
export interface HeartBellMessage {
  mission: number;
  roundNumber: number;
  advice: HeartBellAdvice;
  active: boolean;
}
/** A player can be restricted even when other players on the same team have treasures. */
export interface TreasureAvailability {
  enabled: boolean;
  disabledReason?: 'guardian_perks' | 'heart_bell_player_count';
}
export interface SelfTreasures extends TreasureAvailability {
  heartBell?: {
    used: boolean;
    available: boolean;
    targetIds: string[];
    sent?: HeartBellMessage & { targetId: string };
  };
  // Only the addressee receives this field; no sender identity or role is disclosed.
  incomingHeartBell?: HeartBellMessage;
  tinStaff?: {
    used: boolean;
    available: boolean;
    result?: { targetId: string; team: Team };
  };
  guanyinMirror?: {
    used: boolean;
    available: boolean;
    result?: { targetId: string; alignment: 'pure' | 'evil' };
  };
  bambooLots?: {
    used: boolean;
    available: boolean;
    swappedLeaderId?: string;
  };
  savingHair?: {
    used: boolean;
    available: boolean;
    armed: boolean;
  };
  humanBag?: {
    used: boolean;
    available: boolean;
    targetId?: string;
  };
  jinguSeal?: {
    used: boolean;
    available: boolean;
    activatedBy?: string;
  };
  jinguAllyId?: string;
  bananaFan?: {
    used: boolean;
    armed: boolean;
    available: boolean;
    targetId?: string;
  };
}
export interface DiscussionState {
  mode: 'free' | 'ordered';
  step?: 'captain_intro' | 'member_speech' | 'captain_summary';
  speakerId?: string;
  speakerSeat?: number;
  speakerEndsAt?: string;
  secondsRemaining?: number;
  order?: number[];
}

export type MicMode = 'open' | 'hold' | 'listen';
/** Both voice providers use the same room authority. No automatic unmute on a turn change. */
export function micModeFor(game: Pick<GameView,'phase'|'discussion'|'mutedPlayerIds'> | undefined, userId: string, now: number): MicMode {
  if (!game || game.phase === 'finished' || game.phase === 'aborted') return 'open';
  if (game.mutedPlayerIds?.includes(userId)) return 'listen';
  const turn = game.discussion;
  if (game.phase !== 'discussion' || turn?.mode !== 'ordered') return 'open';
  return turn.speakerId === userId && Date.parse(turn.speakerEndsAt ?? '') > now ? 'hold' : 'listen';
}

export interface GameView {
  id: string; rulesetVersion: string; phase: GamePhase; players: Player[];
  dealEndsAt?: string;
  guanyinEndsAt?: string;
  mission: number; missionSizes: number[]; failuresRequired: number; rejectionCount: number;
  captainId: string; captainOrder: string[]; rounds: RoundView[];
  draftTeam?: { playerIds: string[]; direction: RoundView['direction'] };
  teamVote?: { startedAt?: string; votedIds: string[]; ballots?: Record<string, TeamBallot> };
  progress: { confirmed: number; teamVotes: number; missionVotes: number };
  lady?: { holderId: string; holderIds: string[]; inspections: Inspection[] };
  earlyAssassination?: { used: boolean; windows: EarlyWindow[] };
  assassinationMode?: 'normal' | 'early';
  assassinId?: string;
  humanBagBannedPlayerId?: string;
  bananaFanNotice?: string;
  discussion?: DiscussionState;
  mutedPlayerIds?: string[];
  result?: GameResult; revealedRoles?: Record<string, Role>;
  revealedBrawlRoles?: Record<string, string>;
  abortPoll?: { requestedBy: string; approvals: number; required: number; voted: boolean };
  brawl?: BrawlGameState;
  selfBrawl?: SelfBrawlView;
  self?: { role: Role; loyalGuardian?: LoyalGuardian; femaleDemon?: FemaleDemon; team: Team; evilIds: string[]; merlinCandidates: string[]; guinevereCandidates?: string[];
    guardianClue?: GuardianClue;
    confirmed: boolean; teamVoted: boolean; missionVoted: boolean;
    inspections?: PrivateInspection[]; canInspect?: boolean; canConfirmInspection?: boolean; canDecideEarly: boolean;
    treasures?: SelfTreasures };
}

export interface Score { completed:number; wins:number; losses:number; aborted:number; winRate:number|null }
export interface Statistics extends Score { byRole:Record<Role,Score>; byBrawlRole?:Record<string,Score>; byTeam:Record<Team,Score> }
export interface GameSummary {
  id:string; startedAt:string; endedAt:string; rulesetVersion:string; playerCount:number;
  self: {nickname:string;seat:number;role:Role;team:Team;brawlRoleId?:string;brawlRoleName?:string}; result:GameResult; favorite:boolean;
}
export interface HistoryPage { games:GameSummary[]; nextCursor:string|null }
/** Server-side deal evidence; exposed only in an administrator's completed-game replay. */
export interface RoleAssignmentAudit {
  algorithmVersion: string;
  weightVersion: string;
  /** 0: all protections; 1: release boss cooldown; 2: also release blue; 3: also release vision. */
  protectionLevel: 0 | 1 | 2 | 3;
  playerOrder: string[];
  /** Explicit draw interval order; JSONB object keys cannot preserve this ordering. */
  roleOrder?: Role[];
  players: Record<string, {
    preferences: Role[];
    /** Up to five most recently dealt roles, newest first, including aborted games. */
    recentRoles: Role[];
    weights: Partial<Record<Role, number>>;
    protections: { visionGuaranteed: boolean; blueGuaranteed: boolean; bossCooldown: boolean };
    assignedRole: Role;
  }>;
  /** Decimal strings preserve exact bigint draw values across JSON storage and transport. */
  draws: { userId: string; totalWeight: string; ticket: string }[];
}
export interface Replay extends GameSummary {
  settings:Settings; players:Player[]; roles:Record<string,Role>; rounds:RoundView[];
  inspections:Inspection[]; earlyWindows:EarlyWindow[];
  brawlRoles?: Record<string, string>;
  brawlBonusRoles?: Record<string, string>;
  brawlReplayTimeline?: BrawlReplayAction[];
  roleAssignmentAudit?: RoleAssignmentAudit;
}
export interface SettingPreset { id:string; name:string; settings:Settings; updatedAt:string }
export * from './brawl.js';
