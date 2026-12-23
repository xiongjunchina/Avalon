import { sendLetter, windClue } from './brawl-intel.js';
import type {
  BrawlCamp,
  BrawlRoleDef,
  BrawlSkillControlState,
  BrawlSkillTargetOption,
  BrawlTriggerPhase,
  Player,
  RoundView,
} from '@avalon/contracts';
import {
  BRAWL_ROLE_REGISTRY,
  BRAWL_SKILL_PROBS,
} from './brawl-registry.js';
import {
  appendBattleEvent,
  doubleVotePlayerIds,
  ensureBrawlSecrets,
  getEffectiveSkillRole,
  hasBrawlSkillRole,
  recordBrawlReplayAction,
  setBrawlPrivateReceipt,
} from './brawl-engine.js';
import {
  BRAWL_MAX_REJECTIONS_BEFORE_FORCE,
  canSafelyBanPlayer,
  collectMissionBannedPlayerIds,
  getActiveOrdealId,
  isPlayerBannedFromMission,
  shouldHideFailureCountInReport,
  triggerDapengExclude,
} from './brawl-ordeals.js';
import {
  captain,
  failuresRequired,
  getLiveMissionTeam,
  isBrawlV3OrLater,
  missionSizesFor,
  requireRule,
  RuleError,
  type GameState,
} from './brawl-types.js';

const LONGMA_EXTRA_SEATS = 1;

function reachableMissionBans(g: GameState): Set<string>[] {
  const collect = (captainId: string) => collectMissionBannedPlayerIds({ ...g.brawl, mission: g.mission, captainId });
  if (getActiveOrdealId(g.brawl?.ordeals, g.mission) !== 'selfless_captain') return [collect(captain(g))];

  // Rejections and an unused sleeve skill can rotate the captain before this ordeal
  // ends. Skill bans and extra seats persist during all such rotations.
  const remainingRejections = Math.max(0, BRAWL_MAX_REJECTIONS_BEFORE_FORCE - g.rejectionCount);
  const hasSleeveRotation = Object.values(g.brawl?.playerStates ?? {}).some(
    player => !player.skillUsed && getEffectiveSkillRole(player, g.rulesetVersion)?.skill.skillId === 'xiuli_qiankun',
  );
  const captainCount = Math.min(g.captainOrder.length, 1 + remainingRejections + Number(hasSleeveRotation));
  return Array.from({ length: captainCount }, (_, offset) => collect(
    g.captainOrder[(g.captainIndex + offset) % g.captainOrder.length],
  ));
}

function missionTeamSize(g: GameState, extraSeatLimit = g.brawl?.extraSeatLimit ?? 0): number {
  return missionSizesFor(g.players.length, true)[g.mission - 1] + extraSeatLimit;
}

function canAddLongmaSeat(g: GameState): boolean {
  const required = missionTeamSize(g, LONGMA_EXTRA_SEATS);
  return reachableMissionBans(g).every(banned => g.players.length - banned.size >= required);
}

function canBanForMission(g: GameState, bannedOptions: Set<string>[], targetId: string): boolean {
  const required = missionTeamSize(g);
  return bannedOptions.every(banned => canSafelyBanPlayer(g.players.length, banned, targetId, required));
}

const voteSkills = new Set(['santou_liubi','pingtian_handi','yishan_yading','xiangyao_baozhang','daoda_yipa']);
const banSkills = new Set(['wuxingshan_zhang','pansi_jiejian','dakou_tuntian']);
type SkillBlock = {code:string; reason:string};

// Both the private controls and the command handler use these checks. The
// handler must re-evaluate on the authoritative snapshot before any effects.
function phaseBlock(g:GameState, skillId:string, casterId?:string): SkillBlock | undefined {
  if (g.phase==='finished' || g.phase==='aborted') return {code:'WRONG_PHASE', reason:'对局已终局'};
  if (g.phase==='dealing') return {code:'DEAL_PENDING', reason:'正在发牌，请等待身份开放后施展法宝'};
  if (voteSkills.has(skillId)) {
    if (g.phase==='mission' || g.phase==='assassination') return {code:'WRONG_PHASE',reason:'仅在组队及表决阶段可用'};
    if (g.rejectionCount>=BRAWL_MAX_REJECTIONS_BEFORE_FORCE) return {code:'FORCED_LAUNCH_NO_VOTE',reason:'2次流局强行发车，无须表决'};
  } else if (skillId==='hualong_chuyuan') {
    if (!['discussion','team_vote'].includes(g.phase)) return {code:'WRONG_PHASE',reason:'仅在论道或表决阶段可用'};
    if (g.rejectionCount>=BRAWL_MAX_REJECTIONS_BEFORE_FORCE) return {code:'FORCED_LAUNCH_NO_VOTE',reason:'2次流局强行发车，无法替位换队'};
    const round=g.rounds.at(-1);
    if (!round || round.mission!==g.mission || round.vote || round.result || round.cancellation) {
      return {code:'WRONG_PHASE',reason:'当前提案无法替位换队'};
    }
    if (casterId) {
      if (getLiveMissionTeam(g).includes(casterId)) return {code:'ALREADY_ON_TEAM',reason:'你已在车队中，无法替位'};
      if (isPlayerBannedFromMission(casterId, { ...g.brawl, mission: g.mission, captainId: captain(g) })) {
        return {code:'CASTER_BANNED',reason:'你本难被禁选，无法替位出征'};
      }
    }
  } else if (skillId==='longma_fuzhong') {
    if (!['role_reveal','proposing','discussion'].includes(g.phase)) return {code:'WRONG_PHASE',reason:'仅在挑选队员阶段可用'};
    if (!canAddLongmaSeat(g)) return {code:'TOO_MANY_BANNED',reason:'本难组队或轮换领队后可能缺人，无法增加席位'};
  } else if (banSkills.has(skillId) || skillId==='xiuli_qiankun') {
    if (!['role_reveal','proposing','discussion','team_vote'].includes(g.phase)) return {code:'WRONG_PHASE',reason:'仅在组队及表决阶段可用'};
  } else if (skillId!=='yuncheng_wanli' && g.phase==='assassination') {
    return {code:'WRONG_PHASE',reason:'刺杀阶段不可用'};
  }
  if (skillId==='zhaoyao_baojing' && !getLiveMissionTeam(g).length) {
    return {code:'TEAM_NOT_READY',reason:'需先有队员入选车队后方可照妖'};
  }
  if (isBrawlV3OrLater(g.rulesetVersion) && ['daofa_dianhua','jiashe_leiyin'].includes(skillId)) {
    const reason='第 2 难起，点将或论道时可以传信';
    if (g.mission<2) return {code:'MISSION_NOT_REACHED',reason};
    if (g.phase!=='proposing' && g.phase!=='discussion') return {code:'WRONG_PHASE',reason};
  } else if (skillId==='daofa_dianhua' && g.mission<2) {
    return {code:'MISSION_NOT_REACHED',reason:'需第 2 难及之后方可传法点化'};
  }
}

function targetBlock(g:GameState, caster:string, skillId:string, id:string, bans:Set<string>[]): SkillBlock | undefined {
  if (['wuxingshan_zhang','yishan_yading'].includes(skillId) && id===caster) {
    return {code:'CANNOT_TARGET_SELF',reason:'你自己·不可选'};
  }
  if (skillId==='hualong_chuyuan') {
    if (id===caster) return {code:'CANNOT_TARGET_SELF',reason:'你自己·不可选'};
    if (id===captain(g)) return {code:'CANNOT_BAN_CAPTAIN',reason:'队长·不可替'};
    if (!getLiveMissionTeam(g).includes(id)) return {code:'NOT_ON_TEAM',reason:'未在车队中'};
  }
  if (['dakou_tuntian','pansi_jiejian'].includes(skillId)) {
    if (id===captain(g)) return {code:'CANNOT_BAN_CAPTAIN',reason:'队长·不可禁'};
    if (id===caster) return {code:'CANNOT_BAN_SELF',reason:'你自己·不可选'};
  }
  if (banSkills.has(skillId) && !canBanForMission(g,bans,id)) return {code:'TOO_MANY_BANNED',reason:'防死锁·不可禁'};
}

export function getEligibleSkillTargetPlayers(
  g: GameState,
  casterId: string,
  skillId: string,
): BrawlSkillTargetOption[] {
  const liveTeam = getLiveMissionTeam(g);
  const bans = banSkills.has(skillId) ? reachableMissionBans(g) : [];
  return g.players.map(p => {
    const onTeam = liveTeam.includes(p.id);
    const blocked = targetBlock(g,casterId,skillId,p.id,bans);
    return {
      playerId:p.id, seat:p.seat, nickname:p.nickname,
      disabled:Boolean(blocked), tag:blocked?.reason ?? (onTeam?'已入选车队':'未入队'),
      priority:onTeam?0:1,
    };
  });
}

export function computeSkillControl(g: GameState, userId: string): BrawlSkillControlState | undefined {
  const playerState=g.brawl?.playerStates?.[userId];
  if (!playerState) return;
  const skill=getEffectiveSkillRole(playerState, g.rulesetVersion)?.skill;
  if (!skill || skill.actionType==='passive' || skill.skillId==='sanmei_zhenhuo') return;
  const skillId=skill.skillId;
  const block=phaseBlock(g,skillId,userId);
  if (g.phase==='finished' || g.phase==='aborted') {
    return {visible:false,canCast:false,blockedReason:block?.reason,requiresTarget:false};
  }
  if (playerState.skillUsed) {
    return {visible:true,canCast:false,blockedReason:'本局法宝已施展',requiresTarget:false};
  }
  const requiresTarget = skill.actionType === 'target_player';
  const targetOptions = requiresTarget && g.phase!=='dealing' ? getEligibleSkillTargetPlayers(g, userId, skillId) : undefined;

  return {
    visible: true,
    canCast: !block,
    blockedReason:block?.reason,
    requiresTarget,
    targetOptions,
  };
}

// The draft can lose a member. The public record keeps the roster that
// was actually submitted, without identifying the skill's private caster.
function withdrawBrawlProposal(g: GameState, bannedId?: string): boolean {
  if (bannedId && g.draftTeam) {
    g.draftTeam.playerIds = g.draftTeam.playerIds.filter(id => id !== bannedId);
  }
  if (g.phase !== 'discussion' && g.phase !== 'team_vote') return false;
  const round = g.rounds.at(-1);
  if (!round || round.mission !== g.mission || round.vote || round.result || round.cancellation ||
      (bannedId && !round.team.includes(bannedId))) return false;
  if (isBrawlV3OrLater(g.rulesetVersion)) {
    round.cancellation = bannedId ? 'member_banned' : 'team_disbanded';
    if (round.militaryWager) round.wagerCancelled = true;
  } else if (bannedId) {
    round.team = round.team.filter(id => id !== bannedId);
  }
  const wager = g.brawl?.wager;
  if (wager?.activeRoundNumber === round.number) {
    delete wager.activeRoundNumber;
    delete wager.activeCaptainId;
  }
  g.phase = 'proposing';
  g.teamVotes = {};
  delete g.teamVoteStartedAt;
  return true;
}

function refundMissionSkillsTargetingPlayer(g: GameState, targetId: string, reasonLabel: string): void {
  if (!g.brawl) return;
  const brawl = g.brawl;
  const secrets = ensureBrawlSecrets(brawl);
  const roundNumber = g.rounds.at(-1)?.number ?? (g.rounds.length || 1);
  const refundOne = (roleId: string, clearFn: () => void) => {
    const actor = g.players.find(p => hasBrawlSkillRole(brawl.playerStates?.[p.id], roleId));
    clearFn();
    if (!actor || !brawl.playerStates) return;
    const ps = brawl.playerStates[actor.id];
    const roleDef = BRAWL_ROLE_REGISTRY[roleId];
    if (ps) ps.skillUsed = false;
    setBrawlPrivateReceipt(
      brawl,
      actor.id,
      `♻️ 因目标被${reasonLabel}，你的【${roleDef?.skill.skillName ?? '法宝'}】已自动退还保留，可在后续出征车队确定后再次施展！`,
    );
    recordBrawlReplayAction(brawl, {
      roundNumber,
      mission: g.mission,
      phase: 'team_voting',
      actorId: actor.id,
      actorSeat: actor.seat,
      actorNickname: actor.nickname,
      roleId,
      roleName: roleDef?.name ?? roleId,
      skillName: roleDef?.skill.skillName ?? '法宝',
      outcome: 'miss',
      detail: `因目标被${reasonLabel}，先前锁定的【${roleDef?.skill.skillName ?? '法宝'}】未消耗并已自动退还保留。`,
    });
  };
  if (secrets.guanyinGanluTargetId === targetId) refundOne('guanyin_pusa', () => { secrets.guanyinGanluTargetId = undefined; });
  if (secrets.jinjiaoHuluTargetId === targetId) refundOne('jinjiao_dawang', () => { secrets.jinjiaoHuluTargetId = undefined; });
  if (secrets.yutuMihunTargetId === targetId) refundOne('yutu_jing', () => { secrets.yutuMihunTargetId = undefined; });
  if (secrets.baiyanDuchaTargetId === targetId) refundOne('baiyan_mojun', () => { secrets.baiyanDuchaTargetId = undefined; });
}

export function refundArmedMissionSkillsOnProposalAbort(g: GameState, reasonLabel: string): void {
  if (!g.brawl) return;
  const brawl = g.brawl;
  const roundNumber = g.rounds.at(-1)?.number ?? (g.rounds.length || 1);
  const refundOne = (roleId: string, clearFn: () => void) => {
    const actor = g.players.find(p => hasBrawlSkillRole(brawl.playerStates?.[p.id], roleId));
    clearFn();
    if (!actor || !brawl.playerStates) return;
    const ps = brawl.playerStates[actor.id];
    const roleDef = BRAWL_ROLE_REGISTRY[roleId];
    if (ps) ps.skillUsed = false;
    setBrawlPrivateReceipt(
      brawl,
      actor.id,
      `♻️ 因${reasonLabel}未发车，你的【${roleDef?.skill.skillName ?? '法宝'}】已自动退还保留，可在后续出征车队确定后再次施展！`,
    );
    recordBrawlReplayAction(brawl, {
      roundNumber,
      mission: g.mission,
      phase: 'team_voting',
      actorId: actor.id,
      actorSeat: actor.seat,
      actorNickname: actor.nickname,
      roleId,
      roleName: roleDef?.name ?? roleId,
      skillName: roleDef?.skill.skillName ?? '法宝',
      outcome: 'miss',
      detail: `因${reasonLabel}未发车，先前蓄力的【${roleDef?.skill.skillName ?? '法宝'}】未消耗并已自动退还保留。`,
    });
  };

  const secrets = ensureBrawlSecrets(brawl);
  if (secrets.guanyinGanluTargetId) refundOne('guanyin_pusa', () => { secrets.guanyinGanluTargetId = undefined; });
  if (secrets.jinjiaoHuluTargetId) refundOne('jinjiao_dawang', () => { secrets.jinjiaoHuluTargetId = undefined; });
  if (secrets.yutuMihunTargetId) refundOne('yutu_jing', () => { secrets.yutuMihunTargetId = undefined; });
  if (secrets.baiyanDuchaTargetId) refundOne('baiyan_mojun', () => { secrets.baiyanDuchaTargetId = undefined; });
  if (secrets.baiguLijianArmed) refundOne('bai_gujing', () => { secrets.baiguLijianArmed = false; });
  if (brawl.taoshouActive) refundOne('wangmu_niangniang', () => { brawl.taoshouActive = false; });
  if (brawl.yuhuangYuzhiArmed) refundOne('yuhuang_dadi', () => { brawl.yuhuangYuzhiArmed = false; });
}

export function executeBrawlSkill(
  g: GameState,
  userId: string,
  skillId: string,
  targetPlayerId?: string,
  onRotate?: (g: GameState) => void,
  rng: () => number = Math.random,
): { shouldCheckTeamVoteComplete?: boolean } {
  requireRule(g.brawl && g.brawl.playerStates, 'BRAWL_NOT_ENABLED');
  const playerState = g.brawl.playerStates[userId];
  requireRule(playerState, 'PLAYER_NOT_FOUND');
  requireRule(!playerState.skillUsed, 'SKILL_ALREADY_USED');
  const role = getEffectiveSkillRole(playerState, g.rulesetVersion);
  requireRule(role, 'ROLE_NOT_FOUND');
  requireRule(skillId === role.skill.skillId, 'INVALID_SKILL');
  // Passive vision and the assassin's dedicated command are never casts.
  // Reject before the interception logic can consume an active relic.
  requireRule(role.skill.actionType !== 'passive' && skillId !== 'sanmei_zhenhuo', 'INVALID_SKILL');

  const phaseError=phaseBlock(g,skillId,userId);
  if (phaseError) throw new RuleError(phaseError.code);

  const currentRoundNumber = g.phase === 'proposing'
    ? g.rounds.length + 1
    : (g.rounds.at(-1)?.number ?? (g.rounds.length || 1));

  let targetText = '';
  let targetPlayer: Player | undefined;
  if (role.skill.actionType === 'target_player' && targetPlayerId) {
    targetPlayer = g.players.find(p => p.id === targetPlayerId);
    if (targetPlayer) {
      targetText = `对【${targetPlayer.seat}号 · ${targetPlayer.nickname}】`;
    }
  }

  if (role.skill.actionType === 'target_player') {
    requireRule(targetPlayer, 'TARGET_REQUIRED');
  }
  if (targetPlayer) {
    const error=targetBlock(g,userId,skillId,targetPlayer.id,banSkills.has(skillId) ? reachableMissionBans(g) : []);
    if (error) throw new RuleError(error.code);
  }
  const newRules = isBrawlV3OrLater(g.rulesetVersion);

  // 太上老君金刚琢拦截红方主动法宝
  if (playerState.camp === 'red' && g.brawl.laojunZhuoActive) {
    g.brawl.laojunZhuoActive = false;
    playerState.skillUsed = true;
    const interceptSummary = `【太上老君】金刚琢凌空显圣，半空中一道金光当场将【${role.name}】祭出的【${role.skill.skillName}】套走收缴，妖法作废失效！`;
    appendBattleEvent(g.brawl, 'taishang_laojun', interceptSummary, '金刚琢套走妖魔绝技，收缴其法宝效果使其失效。', 'anonymous_broadcast');
    const actorP = g.players.find(p => p.id === userId);
    const laojunP = g.players.find(p => hasBrawlSkillRole(g.brawl?.playerStates?.[p.id], 'taishang_laojun'));
    setBrawlPrivateReceipt(
      g.brawl,
      userId,
      `⭕ 你的法宝【${role.skill.skillName}】在第 ${g.mission} 难发动瞬间被太上老君【金刚琢】凌空套走收缴，妖法作废未能生效！`,
    );
    setBrawlPrivateReceipt(
      g.brawl,
      laojunP?.id,
      `⭕ 金刚琢大显神威！第 ${g.mission} 难已凌空套走收缴【${role.name}】的【${role.skill.skillName}】，使其妖法作废！`,
    );
    recordBrawlReplayAction(g.brawl, {
      roundNumber: currentRoundNumber,
      mission: g.mission,
      phase: 'team_building',
      actorId: userId,
      actorSeat: actorP?.seat ?? 0,
      actorNickname: actorP?.nickname ?? role.name,
      roleId: role.id,
      roleName: role.name,
      skillName: role.skill.skillName,
      outcome: 'blocked',
      detail: `祭出绝技【${role.skill.skillName}】，被太上老君金刚琢当场套走收缴，妖法作废失效！`,
    });
    recordBrawlReplayAction(g.brawl, {
      roundNumber: currentRoundNumber,
      mission: g.mission,
      phase: 'team_building',
      actorId: laojunP?.id ?? '',
      actorSeat: laojunP?.seat ?? 0,
      actorNickname: laojunP?.nickname ?? '太上老君',
      roleId: 'taishang_laojun',
      roleName: '太上老君',
      skillName: '金刚琢',
      targetId: userId,
      targetSeat: actorP?.seat,
      targetNickname: actorP?.nickname,
      outcome: 'success',
      detail: `金刚琢凌空显圣，成功收缴套走【${actorP?.seat}号 · ${actorP?.nickname}】（${role.name}）的【${role.skill.skillName}】！`,
    });
    return {};
  }

  playerState.skillUsed = true;
  let customSummary: string | undefined;
  let shouldCheckTeamVoteComplete = false;
  const secrets = ensureBrawlSecrets(g.brawl);

  if (role.skill.skillId === 'jingang_zhuo') {
    g.brawl.laojunZhuoActive = true;
    setBrawlPrivateReceipt(g.brawl, userId, `⭕ 第 ${g.mission} 难金刚琢已悬空待命：下一次任意妖魔发动主动法宝时，将当场凌空套走收缴！`);
  } else if (role.skill.skillId === 'dakou_tuntian') {
    requireRule(targetPlayer, 'TARGET_REQUIRED');
    g.brawl.qingshiTuntianTargetId = targetPlayer.id;

    withdrawBrawlProposal(g, targetPlayer.id);
    setBrawlPrivateReceipt(
      g.brawl,
      userId,
      `🦁 第 ${g.mission} 难大口吞天已生效：已将【${targetPlayer.seat}号 · ${targetPlayer.nickname}】吞走剔除出队，本难禁止其入队！`,
    );
  } else if (role.skill.skillId === 'jiashe_leiyin') {
    let detail = '施展假设雷音佛音暗传';
    if (newRules && targetPlayer) {
      const letter = sendLetter(secrets, g.players, g.brawl.playerStates, rng, targetPlayer);
      requireRule(letter, 'TARGET_REQUIRED');
      detail = `黄眉假信发给 ${letter.recipient.seat} 号。${letter.text}`;
    } else if (targetPlayer) {
      const candidateBlues = g.players.filter(p => {
        const ps = g.brawl?.playerStates?.[p.id];
        return ps?.camp === 'blue' && ps?.roleId !== 'sun_wukong';
      });
      if (candidateBlues.length > 0) {
        const randomBlue = candidateBlues[Math.floor(rng() * candidateBlues.length)];
        secrets.huangmeiDianhuaNotice = {
          targetBlueUserId: randomBlue.id,
          targetSeat: targetPlayer.seat,
          targetNickname: targetPlayer.nickname,
        };
        detail = `假托菩提祖师名义向蓝方【${randomBlue.seat}号 · ${randomBlue.nickname}】私发密信，栽赃诬陷【${targetPlayer.seat}号 · ${targetPlayer.nickname}】身上妖氛缠绕！`;
      }
    }
    const actorP = g.players.find(p => p.id === userId);
    recordBrawlReplayAction(g.brawl, {
      roundNumber: currentRoundNumber,
      mission: g.mission,
      phase: 'team_building',
      actorId: userId,
      actorSeat: actorP?.seat ?? 0,
      actorNickname: actorP?.nickname ?? role.name,
      roleId: role.id,
      roleName: role.name,
      skillName: role.skill.skillName,
      targetId: targetPlayer?.id,
      targetSeat: targetPlayer?.seat,
      targetNickname: targetPlayer?.nickname,
      outcome: 'success',
      detail,
    });
    return {};
  } else if (role.skill.skillId === 'huapi_lijian') {
    secrets.baiguLijianArmed = true;
    const actorP = g.players.find(p => p.id === userId);
    recordBrawlReplayAction(g.brawl, {
      roundNumber: currentRoundNumber,
      mission: g.mission,
      phase: 'team_building',
      actorId: userId,
      actorSeat: actorP?.seat ?? 0,
      actorNickname: actorP?.nickname ?? role.name,
      roleId: role.id,
      roleName: role.name,
      skillName: role.skill.skillName,
      outcome: 'info',
      detail: '暗中埋下离间魔骨：待命若本轮出征任务失败，将静默虚增 1 张失败牌引车内好人自相残杀！',
    });
    return {};
  } else if (role.skill.skillId === 'huanghua_ducha') {
    if (targetPlayer) {
      secrets.baiyanDuchaTargetId = targetPlayer.id;
    }
    const actorP = g.players.find(p => p.id === userId);
    recordBrawlReplayAction(g.brawl, {
      roundNumber: currentRoundNumber,
      mission: g.mission,
      phase: 'team_building',
      actorId: userId,
      actorSeat: actorP?.seat ?? 0,
      actorNickname: actorP?.nickname ?? role.name,
      roleId: role.id,
      roleName: role.name,
      skillName: role.skill.skillName,
      targetId: targetPlayer?.id,
      targetSeat: targetPlayer?.seat,
      targetNickname: targetPlayer?.nickname,
      outcome: 'info',
      detail: `暗中向出征队员【${targetPlayer?.seat}号 · ${targetPlayer?.nickname}】的茶杯中下黄花毒茶，待命出征结算！`,
    });
    return {};
  } else if (role.skill.skillId === 'wuxingshan_zhang') {
    if (targetPlayer) {
      g.brawl.imprisonedTargetId = targetPlayer.id;

      if (!withdrawBrawlProposal(g, targetPlayer.id) && g.phase === 'team_vote') {
        g.teamVotes[targetPlayer.id] = 'abstain';
        shouldCheckTeamVoteComplete = true;
      }
      setBrawlPrivateReceipt(
        g.brawl,
        userId,
        `🪷 第 ${g.mission} 难五行山掌已生效：已将【${targetPlayer.seat}号 · ${targetPlayer.nickname}】镇压于五行山下，本难禁止入队与表决！`,
      );
    }
  } else if (role.skill.skillId === 'jiuzhuan_xiantao') {
    g.brawl.taoshouActive = true;
    setBrawlPrivateReceipt(
      g.brawl,
      userId,
      `🍑 第 ${g.mission} 难九转仙桃已赐下护体：本难若出现失败牌，将有 ${Math.round(BRAWL_SKILL_PROBS.WANGMU_PARDON * 100)}% 概率化解 1 败（流局自动退还）！`,
    );
  } else if (role.skill.skillId === 'hualong_chuyuan') {
    requireRule(targetPlayer, 'TARGET_REQUIRED');
    const round = g.rounds.at(-1);
    requireRule(round && round.mission === g.mission && !round.vote && !round.result && !round.cancellation, 'WRONG_PHASE');
    const idx = round.team.indexOf(targetPlayer.id);
    requireRule(idx >= 0, 'NOT_ON_TEAM');
    round.team = [...round.team];
    round.team[idx] = userId;
    if (g.draftTeam) g.draftTeam = { ...g.draftTeam, playerIds: [...round.team] };
    g.teamVotes = {};
    // Preserve mandatory abstentions from active control skills so the fresh vote cannot deadlock.
    if (g.brawl.imprisonedTargetId) g.teamVotes[g.brawl.imprisonedTargetId] = 'abstain';
    if (g.brawl.yishanTargetId) g.teamVotes[g.brawl.yishanTargetId] = 'abstain';
    g.phase = 'team_vote';
    refundMissionSkillsTargetingPlayer(g, targetPlayer.id, '白龙马化龙出渊替下');
    const actorP = g.players.find(p => p.id === userId);
    customSummary = `白龙马【化龙出渊】：将【${targetPlayer.seat}号 · ${targetPlayer.nickname}】请下车队，由【${actorP?.seat ?? ''}号 · ${actorP?.nickname ?? ''}】顶替出征！已清空已投选票，锁定新阵容进入表决（不增加流局计数）。`;
    setBrawlPrivateReceipt(
      g.brawl,
      userId,
      `🐉 第 ${g.mission} 难化龙出渊已生效：已将【${targetPlayer.seat}号 · ${targetPlayer.nickname}】请下车队并由你顶替出征，已清空选票并锁定新阵容重新表决！`,
    );
  } else if (role.skill.skillId === 'longma_fuzhong') {
    g.brawl.extraSeatLimit = LONGMA_EXTRA_SEATS;
    setBrawlPrivateReceipt(g.brawl, userId, `🐴 第 ${g.mission} 难龙马负重已生效：本难出征车队席位上限临时 +1！`);
  } else if (role.skill.skillId === 'pansi_jiejian') {
    if (targetPlayer) {
      g.brawl.zhizhuBannedTargetId = targetPlayer.id;

      withdrawBrawlProposal(g, targetPlayer.id);
      setBrawlPrivateReceipt(
        g.brawl,
        userId,
        `🕸️ 第 ${g.mission} 难盘丝结茧已生效：已将【${targetPlayer.seat}号 · ${targetPlayer.nickname}】结茧缠缚，本难禁止其入队出征！`,
      );
    }
  } else if (role.skill.skillId === 'xiuli_qiankun') {
    delete g.draftTeam;
    g.teamVotes = {};
    g.missionVotes = {};
    withdrawBrawlProposal(g);
    refundArmedMissionSkillsOnProposalAbort(g, '镇元大仙袖里乾坤收队');
    if (onRotate) onRotate(g);
    g.phase = 'proposing';
    setBrawlPrivateReceipt(g.brawl, userId, `🌀 第 ${g.mission} 难袖里乾坤已生效：已收走争议车队并轮换下任队长重选，不增加本难流局计数！`);
  } else if (role.skill.skillId === 'zhaoyao_baojing') {
    const currentTeam = getLiveMissionTeam(g);
    requireRule(currentTeam.length > 0, 'TEAM_NOT_READY');
    const hasDemon = currentTeam.some(id => g.brawl?.playerStates?.[id]?.camp === 'red');
    const teamSummary = currentTeam
      .map(id => {
        const tp = g.players.find(p => p.id === id);
        return tp ? `${tp.seat}号${tp.nickname}` : '';
      })
      .filter(Boolean)
      .join('、');
    secrets.zhaoyaoResult = {
      hasDemon,
      teamPlayerIds: [...currentTeam],
      mission: g.mission,
      roundNumber: currentRoundNumber,
      teamSummary,
    };
    setBrawlPrivateReceipt(
      g.brawl,
      userId,
      `🪞 第 ${g.mission} 难照妖宝镜探查【${teamSummary}】：车队中【${hasDemon ? '有妖魔潜伏！' : '无妖魔，皆是正道仙友！'}】`,
    );
  } else if (role.skill.skillId === 'yuncheng_wanli') {
    secrets.dapengArmed = true;
    if (g.phase === 'assassination') triggerDapengExclude(g);
    setBrawlPrivateReceipt(
      g.brawl,
      userId,
      secrets.dapengExcludedPlayerId
        ? '🦅 云程万里已生效：已为红孩儿排除 1 个绝非孙悟空的席位！'
        : '🦅 云程万里已蓄力待命：进入刺杀阶段将自动为红孩儿排除 1 个绝非孙悟空的席位！',
    );
  } else if (role.skill.skillId === 'santou_liubi' || role.skill.skillId === 'pingtian_handi') {
    g.brawl.doubleVoteUserIds = [...new Set([...doubleVotePlayerIds(g.brawl), userId])];
    g.brawl.doubleVoteUserId = userId;
    setBrawlPrivateReceipt(g.brawl, userId, `🔥 第 ${g.mission} 难双倍表决权已激活：本次组队表决你的选票将计为 2 票！`);
  } else if (role.skill.skillId === 'yishan_yading') {
    if (targetPlayer) {
      g.brawl.yishanTargetId = targetPlayer.id;
      if (g.phase === 'team_vote') {
        g.teamVotes[targetPlayer.id] = 'abstain';
        shouldCheckTeamVoteComplete = true;
      }
      setBrawlPrivateReceipt(g.brawl, userId, `⛰️ 第 ${g.mission} 难移山压顶已生效：已将【${targetPlayer.seat}号 · ${targetPlayer.nickname}】本次表决票强制压制为弃权！`);
    }
  } else if (role.skill.skillId === 'tianzun_yuzhi') {
    g.brawl.yuhuangYuzhiArmed = true;
    setBrawlPrivateReceipt(g.brawl, userId, '📜 天尊玉旨已降旨蓄力：后续任一难出征溃败时将自动降旨尝试赦免逆转（1败60%/2败30%）！');
  } else if (role.skill.skillId === 'xiangyao_baozhang') {
    g.brawl.shawujingBaozhangArmed = true;
    setBrawlPrivateReceipt(g.brawl, userId, '🌊 降妖宝杖定海已蓄势：本次组队表决若流局，将有 50% 概率强行镇压反转为发车通过！');
  } else if (role.skill.skillId === 'daoda_yipa') {
    g.brawl.zhubajieDaodaArmed = true;
    setBrawlPrivateReceipt(g.brawl, userId, '🌾 倒打一耙已蓄势：本次组队表决若流局，将强制反转 1 张反对票为赞成票！');
  } else if (role.skill.skillId === 'bajiao_shenfeng' && newRules) {
    secrets.tieshanSecret = windClue(Object.values(g.brawl.playerStates), rng);
  } else if (role.skill.skillId === 'bajiao_shenfeng') {
    const supremeRoleIds = ['rulai_fozu', 'yuhuang_dadi', 'guanyin_pusa', 'taishang_laojun', 'wangmu_niangniang', 'zhenyuan_daxian', 'puti_zhushi'];
    const blueInPlay = g.players
      .map(p => g.brawl?.playerStates?.[p.id])
      .filter(ps => ps?.camp === 'blue')
      .map(ps => ps!.roleId);
    const inPlaySupreme = blueInPlay.filter(id => supremeRoleIds.includes(id));
    const hasSupreme = inPlaySupreme.length > 0;
    let tierText = hasSupreme
      ? '🍃 芭蕉神风窥得天机：本局蓝方入局阵容包含【天庭至尊/灵山大能】（如来/玉帝/王母/老君/观音/镇元/菩提等顶级神仙）！'
      : '🍃 芭蕉神风窥得天机：本局蓝方无大能坐镇，全员皆为【散仙护法】（八戒/沙僧/白龙/哪吒等，无五行山或金刚琢威胁）！';
    if (rng() < BRAWL_SKILL_PROBS.TIESHAN_BONUS_ROLE) {
      const nonCoreBlues = blueInPlay.filter(id => id !== 'sun_wukong' && id !== 'tang_seng');
      const targetId = nonCoreBlues.length > 0 ? nonCoreBlues[Math.floor(rng() * nonCoreBlues.length)] : blueInPlay[0];
      const def = BRAWL_ROLE_REGISTRY[targetId];
      if (def) {
        tierText += ` 且灵光乍现探得仙班之一为【${def.name}】！`;
      }
    }
    secrets.tieshanSecret = tierText;
  } else if (role.skill.skillId === 'sanmei_shenfeng') {
    if (rng() < BRAWL_SKILL_PROBS.HUANGFENG_PEEK) {
      const blueRoles = newRules
        ? g.brawl.blindBox?.bluePoolRoles ?? []
        : g.players
          .map(p => g.brawl?.playerStates?.[p.id])
          .filter(ps => ps?.camp === 'blue' && ps?.roleId !== 'sun_wukong')
          .map(ps => ps!.roleId);
      if (blueRoles.length > 0) {
        const targetRole = BRAWL_ROLE_REGISTRY[blueRoles[Math.floor(rng() * blueRoles.length)]];
        if (targetRole) {
          customSummary = `【黄风怪】祭起【三昧神风】黄风蔽日！狂风大作吹探出蓝方盲盒中暗藏【${targetRole.name}】气机！`;
        }
      }
    }
    if (!customSummary) {
      customSummary = '【黄风怪】祭起【三昧神风】黄风蔽日，但神佛宝相庄严，未能吹探出仙佛名号。';
    }
    secrets.huangfengSecret = customSummary;
  } else if (role.skill.skillId === 'jingping_ganlu') {
    if (targetPlayer) {
      secrets.guanyinGanluTargetId = targetPlayer.id;
      setBrawlPrivateReceipt(
        g.brawl,
        userId,
        `🪷 第 ${g.mission} 难净瓶甘露已洒向【${targetPlayer.seat}号 · ${targetPlayer.nickname}】：待其随队出征结算后将私密验其票底（流局自动退还）！`,
      );
    }
  } else if (role.skill.skillId === 'daofa_dianhua' && newRules) {
    const letter = rng() < BRAWL_SKILL_PROBS.PUTI_REVEAL
      ? sendLetter(secrets, g.players, g.brawl.playerStates, rng) : undefined;
    setBrawlPrivateReceipt(g.brawl, userId, letter
      ? '道法点化已送达一位同修。' + letter.text : '道法点化未命中，未发出密信。');
    const actor = g.players.find(p => p.id === userId)!;
    recordBrawlReplayAction(g.brawl, {
      roundNumber: currentRoundNumber, mission: g.mission, phase: 'team_building',
      actorId: userId, actorSeat: actor.seat, actorNickname: actor.nickname,
      roleId: role.id, roleName: role.name, skillName: role.skill.skillName,
      outcome: letter ? 'success' : 'miss',
      detail: letter ? `菩提真信发给 ${letter.recipient.seat} 号。${letter.text}` : '菩提未命中，未发出密信。',
    });
    return {};
  } else if (role.skill.skillId === 'daofa_dianhua') {
    requireRule(g.mission >= 2, 'MISSION_NOT_REACHED');
    const candidateBlues = g.players.filter(p => {
      const ps = g.brawl?.playerStates?.[p.id];
      return ps?.camp === 'blue' && ps?.roleId !== 'sun_wukong';
    });
    const candidateReds = g.players.filter(p => {
      const ps = g.brawl?.playerStates?.[p.id];
      return ps?.camp === 'red';
    });
    if (candidateBlues.length > 0 && candidateReds.length > 0 && rng() < BRAWL_SKILL_PROBS.PUTI_REVEAL) {
      const targetBlue = candidateBlues[Math.floor(rng() * candidateBlues.length)];
      const targetRed = candidateReds[Math.floor(rng() * candidateReds.length)];
      const redDef = BRAWL_ROLE_REGISTRY[g.brawl.playerStates[targetRed.id].roleId];
      secrets.putiDianhuaNotice = {
        targetBlueUserId: targetBlue.id,
        redRoleName: redDef ? redDef.name : '未知妖魔',
      };
      setBrawlPrivateReceipt(
        g.brawl,
        userId,
        `🔮 第 ${g.mission} 难道法点化显灵（50% 命中）：已将潜伏妖魔【${secrets.putiDianhuaNotice.redRoleName}】真名密授给 1 位蓝方同修！`,
      );
    } else {
      setBrawlPrivateReceipt(
        g.brawl,
        userId,
        `🔮 第 ${g.mission} 难道法点化未显灵（50% 概率未命中）：本次天机未现，未能点化传信。`,
      );
    }
  } else if (role.skill.skillId === 'zijin_hulu') {
    if (targetPlayer) {
      secrets.jinjiaoHuluTargetId = targetPlayer.id;
    }
  } else if (role.skill.skillId === 'daoyao_mihun') {
    if (targetPlayer) {
      secrets.yutuMihunTargetId = targetPlayer.id;
    }
  }

  const summaryText = customSummary || `【${role.name}】祭出绝技【${role.skill.skillName}】${targetText}！效用：${role.skill.description}`;
  appendBattleEvent(g.brawl, role.id, summaryText, role.skill.description);

  const actorP = g.players.find(p => p.id === userId);
  let actionPhase: BrawlTriggerPhase = 'team_building';
  if (voteSkills.has(skillId) || skillId==='xiuli_qiankun' || g.phase === 'team_vote') {
    actionPhase = 'team_voting';
  } else if (['jingping_ganlu', 'zijin_hulu', 'daoyao_mihun', 'jiuzhuan_xiantao', 'tianzun_yuzhi'].includes(role.skill.skillId)) {
    actionPhase = 'mission_exec';
  }

  let replayDetail = summaryText;
  let replayOutcome: 'success' | 'blocked' | 'miss' | 'info' = 'success';
  if (role.skill.skillId === 'bajiao_shenfeng' && secrets.tieshanSecret) {
    replayDetail = secrets.tieshanSecret;
    replayOutcome = 'info';
  } else if (role.skill.skillId === 'sanmei_shenfeng') {
    replayOutcome = secrets.huangfengSecret?.includes('暗藏【') ? 'info' : 'miss';
  } else if (role.skill.skillId === 'daofa_dianhua') {
    if (secrets.putiDianhuaNotice) {
      const recvP = g.players.find(p => p.id === secrets.putiDianhuaNotice?.targetBlueUserId);
      replayDetail = `施展道法点化真传（50% 命中），向蓝方【${recvP?.seat}号 · ${recvP?.nickname}】暗授天机：场上潜伏群妖之一为【${secrets.putiDianhuaNotice.redRoleName}】！`;
      replayOutcome = 'success';
    } else {
      replayDetail = '施展道法点化真传（50% 概率未命中）：天机未显，未能向蓝方同修传信。';
      replayOutcome = 'miss';
    }
  } else if (role.skill.skillId === 'zhaoyao_baojing' && secrets.zhaoyaoResult) {
    const teamStr = secrets.zhaoyaoResult.teamSummary ? `【${secrets.zhaoyaoResult.teamSummary}】` : '当前车队';
    replayDetail = `举起照妖宝镜密照${teamStr}：探查结果显示车内【${secrets.zhaoyaoResult.hasDemon ? '妖氛弥漫（有妖魔）' : '清光纯正（无妖魔）'}】。`;
    replayOutcome = 'info';
  } else if (['jingping_ganlu', 'zijin_hulu', 'daoyao_mihun', 'jiuzhuan_xiantao', 'tianzun_yuzhi', 'xiangyao_baozhang', 'daoda_yipa', 'jingang_zhuo', 'yuncheng_wanli', 'santou_liubi', 'pingtian_handi'].includes(role.skill.skillId)) {
    replayOutcome = 'info';
  }

  recordBrawlReplayAction(g.brawl, {
    roundNumber: currentRoundNumber,
    mission: g.mission,
    phase: actionPhase,
    actorId: userId,
    actorSeat: actorP?.seat ?? 0,
    actorNickname: actorP?.nickname ?? role.name,
    roleId: role.id,
    roleName: role.name,
    skillName: role.skill.skillName,
    targetId: targetPlayer?.id,
    targetSeat: targetPlayer?.seat,
    targetNickname: targetPlayer?.nickname,
    outcome: replayOutcome,
    detail: replayDetail,
  });

  return { shouldCheckTeamVoteComplete };
}

export function resolveMissionSkillEffects(
  g: GameState,
  round: RoundView,
  missionVotes: Record<string, boolean>,
  initialFailures: number,
  initialSuccesses: number,
  rng: () => number = Math.random,
): { failures: number; successes: number; passed: boolean } {
  let failures = initialFailures;
  let successes = initialSuccesses;
  if (!g.brawl) {
    const required = failuresRequired(g);
    return { failures, successes, passed: failures < required };
  }
  const brawl = g.brawl;
  const secrets = ensureBrawlSecrets(brawl);
  const convertedSuccessCards = new Set<string>();

  // 金角大王【紫金葫芦】
  if (secrets.jinjiaoHuluTargetId) {
    const targetId = secrets.jinjiaoHuluTargetId;
    const targetP = g.players.find(p => p.id === targetId);
    const jinjiaoPlayer = g.players.find(p => hasBrawlSkillRole(brawl?.playerStates?.[p.id], 'jinjiao_dawang'));

    if (!round.team.includes(targetId)) {
      if (targetP) {
        secrets.jinjiaoResult = {
          targetSeat: targetP.seat,
          targetNickname: targetP.nickname,
          absorbed: false,
          notOnTeam: true,
        };
      }
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: jinjiaoPlayer?.id ?? '',
        actorSeat: jinjiaoPlayer?.seat ?? 0,
        actorNickname: jinjiaoPlayer?.nickname ?? '金角大王',
        roleId: 'jinjiao_dawang',
        roleName: '金角大王',
        skillName: '紫金葫芦',
        targetId: targetP?.id,
        targetSeat: targetP?.seat,
        targetNickname: targetP?.nickname,
        outcome: 'miss',
        detail: `所选目标【${targetP?.seat}号 · ${targetP?.nickname}】未随队出征，紫金红葫芦吸空未能生效。`,
      });
    } else {
      const alreadyConverted = convertedSuccessCards.has(targetId);
      const targetVotedSuccess = missionVotes[targetId] && !alreadyConverted;
      const absorbed = targetVotedSuccess && rng() < BRAWL_SKILL_PROBS.JINJIAO_ABSORB;
      if (absorbed) {
        convertedSuccessCards.add(targetId);
        failures += 1;
        successes = Math.max(0, successes - 1);
        appendBattleEvent(
          brawl,
          'jinjiao_dawang',
          '【金角大王】紫金红葫芦灵光大盛！出征队伍中 1 名仙友的浩然正气被宝葫芦暗中化解吸收！',
          '手机私密选定出征队员 1 人，若其投成功，60% 概率被葫芦化解吸收。',
        );
      }
      if (targetP) {
        secrets.jinjiaoResult = {
          targetSeat: targetP.seat,
          targetNickname: targetP.nickname,
          absorbed: Boolean(absorbed),
        };
      }
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: jinjiaoPlayer?.id ?? '',
        actorSeat: jinjiaoPlayer?.seat ?? 0,
        actorNickname: jinjiaoPlayer?.nickname ?? '金角大王',
        roleId: 'jinjiao_dawang',
        roleName: '金角大王',
        skillName: '紫金葫芦',
        targetId: targetP?.id,
        targetSeat: targetP?.seat,
        targetNickname: targetP?.nickname,
        outcome: absorbed ? 'success' : 'miss',
        detail: absorbed
          ? `紫金红葫芦神威显圣（60% 概率命中）：暗中化解吸收了【${targetP?.seat}号 · ${targetP?.nickname}】投出的 1 张成功牌！`
          : (alreadyConverted
            ? `所选目标【${targetP?.seat}号 · ${targetP?.nickname}】的成功牌已被先前法宝转换，本次紫金红葫芦未重复吸收。`
            : targetVotedSuccess
            ? `紫金红葫芦判定未命中（60% 概率未生效）：未能化解【${targetP?.seat}号 · ${targetP?.nickname}】的成功牌。`
            : `所选目标【${targetP?.seat}号 · ${targetP?.nickname}】未投出成功牌，紫金红葫芦未能化解吸收。`),
      });
    }
    secrets.jinjiaoHuluTargetId = undefined;
  }

  // 玉兔精【捣药迷魂】
  if (secrets.yutuMihunTargetId) {
    const targetId = secrets.yutuMihunTargetId;
    const targetP = g.players.find(p => p.id === targetId);
    const yutuPlayer = g.players.find(p => hasBrawlSkillRole(brawl?.playerStates?.[p.id], 'yutu_jing'));

    if (!round.team.includes(targetId)) {
      if (targetP) {
        secrets.yutuResult = {
          targetSeat: targetP.seat,
          targetNickname: targetP.nickname,
          discarded: false,
          notOnTeam: true,
        };
      }
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: yutuPlayer?.id ?? '',
        actorSeat: yutuPlayer?.seat ?? 0,
        actorNickname: yutuPlayer?.nickname ?? '玉兔精',
        roleId: 'yutu_jing',
        roleName: '玉兔精',
        skillName: '捣药迷魂',
        targetId: targetP?.id,
        targetSeat: targetP?.seat,
        targetNickname: targetP?.nickname,
        outcome: 'miss',
        detail: `所选目标【${targetP?.seat}号 · ${targetP?.nickname}】未随队出征，捣药迷魂未能生效。`,
      });
    } else {
      const alreadyConverted = convertedSuccessCards.has(targetId);
      const targetVotedSuccess = missionVotes[targetId] && !alreadyConverted;
      const discarded = targetVotedSuccess && rng() < BRAWL_SKILL_PROBS.YUTU_DISCARD;
      if (discarded) {
        convertedSuccessCards.add(targetId);
        failures += 1;
        successes = Math.max(0, successes - 1);
        appendBattleEvent(
          brawl,
          'yutu_jing',
          '【玉兔精】广寒仙药捣药迷魂！出征队伍中受迷香干扰，1 名仙友的成功牌转为失败牌！',
          '队伍敲定后暗中迷魂车上 1 名好人，其出征时 50% 概率成功牌转为失败牌。',
        );
      }
      if (targetP) {
        secrets.yutuResult = {
          targetSeat: targetP.seat,
          targetNickname: targetP.nickname,
          discarded: Boolean(discarded),
          ...(alreadyConverted ? { alreadyConverted: true } : {}),
        };
      }
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: yutuPlayer?.id ?? '',
        actorSeat: yutuPlayer?.seat ?? 0,
        actorNickname: yutuPlayer?.nickname ?? '玉兔精',
        roleId: 'yutu_jing',
        roleName: '玉兔精',
        skillName: '捣药迷魂',
        targetId: targetP?.id,
        targetSeat: targetP?.seat,
        targetNickname: targetP?.nickname,
        outcome: discarded ? 'success' : 'miss',
        detail: discarded
          ? `捣药迷魂生效（50% 概率命中）：迷魂封印了【${targetP?.seat}号 · ${targetP?.nickname}】投出的成功牌（已转为失败牌）！`
          : (alreadyConverted
            ? `所选目标【${targetP?.seat}号 · ${targetP?.nickname}】的成功牌已被先前法宝转换，本次捣药迷魂未重复封印。`
            : targetVotedSuccess
            ? `捣药迷魂判定未命中（50% 概率未生效）：未能迷魂封印【${targetP?.seat}号 · ${targetP?.nickname}】。`
            : `所选目标【${targetP?.seat}号 · ${targetP?.nickname}】未投出成功牌，捣药迷魂未能封印。`),
      });
    }
    secrets.yutuMihunTargetId = undefined;
  }

  // 百眼魔君【黄花毒茶】
  if (secrets.baiyanDuchaTargetId) {
    const targetId = secrets.baiyanDuchaTargetId;
    const targetP = g.players.find(p => p.id === targetId);
    const baiyanPlayer = g.players.find(p => hasBrawlSkillRole(brawl?.playerStates?.[p.id], 'baiyan_mojun'));

    if (!round.team.includes(targetId)) {
      secrets.baiyanDuchaResult = false;
      secrets.baiyanDuchaNotOnTeam = true;
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: baiyanPlayer?.id ?? '',
        actorSeat: baiyanPlayer?.seat ?? 0,
        actorNickname: baiyanPlayer?.nickname ?? '百眼魔君',
        roleId: 'baiyan_mojun',
        roleName: '百眼魔君',
        skillName: '黄花毒茶',
        targetId: targetP?.id,
        targetSeat: targetP?.seat,
        targetNickname: targetP?.nickname,
        outcome: 'miss',
        detail: `下毒目标【${targetP?.seat}号 · ${targetP?.nickname}】未随队出征，黄花毒茶未能生效。`,
      });
    } else {
      const alreadyConverted = convertedSuccessCards.has(targetId);
      const targetVotedSuccess = missionVotes[targetId] && !alreadyConverted;
      secrets.baiyanDuchaAlreadyConverted = alreadyConverted;
      const isBig = round.team.length >= 4;
      const chance = isBig ? BRAWL_SKILL_PROBS.BAIYAN_BIG_TEAM : BRAWL_SKILL_PROBS.BAIYAN_SMALL_TEAM;
      const poisoned = targetVotedSuccess && rng() < chance;
      if (poisoned) {
        convertedSuccessCards.add(targetId);
        failures += 1;
        successes = Math.max(0, successes - 1);
        secrets.baiyanDuchaResult = true;
      } else {
        secrets.baiyanDuchaResult = false;
      }
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: baiyanPlayer?.id ?? '',
        actorSeat: baiyanPlayer?.seat ?? 0,
        actorNickname: baiyanPlayer?.nickname ?? '百眼魔君',
        roleId: 'baiyan_mojun',
        roleName: '百眼魔君',
        skillName: '黄花毒茶',
        targetId: targetP?.id,
        targetSeat: targetP?.seat,
        targetNickname: targetP?.nickname,
        outcome: poisoned ? 'success' : 'miss',
        detail: poisoned
          ? `黄花毒茶毒发成功（${isBig ? '大车 60%' : '小车 50%'} 概率命中）：暗中将【${targetP?.seat}号 · ${targetP?.nickname}】投出的【成功牌】静默毒化为【失败牌】！导致本轮出征翻车！`
          : (alreadyConverted
            ? `所选目标【${targetP?.seat}号 · ${targetP?.nickname}】的成功牌已被先前法宝转换，本次黄花毒茶未重复毒化。`
            : targetVotedSuccess
            ? `黄花毒茶未能毒发（${isBig ? '大车 60%' : '小车 50%'} 概率未命中）：【${targetP?.seat}号 · ${targetP?.nickname}】未受毒化影响。`
            : `下毒目标【${targetP?.seat}号 · ${targetP?.nickname}】未投出成功牌，黄花毒茶未生效。`),
      });
    }
    secrets.baiyanDuchaTargetId = undefined;
  }

  // Persisted v2 games resolve the illusion before rescues. v3 waits for the final ruling.
  if (!isBrawlV3OrLater(g.rulesetVersion) && secrets.baiguLijianArmed) {
    secrets.baiguLijianArmed = false;
    const baiguPlayer = g.players.find(p => hasBrawlSkillRole(brawl?.playerStates?.[p.id], 'bai_gujing'));
    if (failures >= failuresRequired(g)) {
      failures += 1;
      successes = Math.max(0, successes - 1);
      secrets.baiguLijianResult = true;
      setBrawlPrivateReceipt(
        brawl,
        baiguPlayer?.id,
        `💀 第 ${g.mission} 难画皮离间得逞：战报已静默虚增 1 张失败牌（实 ${failures - 1} 败 → 显 ${failures} 败）！`,
      );
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: baiguPlayer?.id ?? '',
        actorSeat: baiguPlayer?.seat ?? 0,
        actorNickname: baiguPlayer?.nickname ?? '白骨精',
        roleId: 'bai_gujing',
        roleName: '白骨精',
        skillName: '画皮离间',
        outcome: 'success',
        detail: `画皮离间魔功得逞：出征战报静默虚增 1 张失败牌（实际失败牌数 ${failures - 1}，虚增后展示为 ${failures} 张），成功引车内好人同室操戈！`,
      });
    } else {
      secrets.baiguLijianResult = false;
      setBrawlPrivateReceipt(
        brawl,
        baiguPlayer?.id,
        failures === 0
          ? `💀 第 ${g.mission} 难全员投出成功牌，离间魔骨无失败牌可借势，本次未能触发虚增。`
          : `💀 第 ${g.mission} 难任务未失败：${failures} 张失败牌未达到 ${failuresRequired(g)} 张失败阈值，本次未触发虚增。`,
      );
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: baiguPlayer?.id ?? '',
        actorSeat: baiguPlayer?.seat ?? 0,
        actorNickname: baiguPlayer?.nickname ?? '白骨精',
        roleId: 'bai_gujing',
        roleName: '白骨精',
        skillName: '画皮离间',
        outcome: 'miss',
        detail: failures === 0
          ? '本难出征全员投出成功牌（0 张失败牌），离间魔骨未能借势虚增。'
          : `本难出征仅 ${failures} 张失败牌，未达到 ${failuresRequired(g)} 张失败阈值，任务成功，离间魔骨未能借势虚增。`,
      });
    }
  }

  // 王母娘娘【九转仙桃】
  if (brawl.taoshouActive) {
    brawl.taoshouActive = false;
    const wangmuPlayer = g.players.find(p => hasBrawlSkillRole(brawl?.playerStates?.[p.id], 'wangmu_niangniang'));
    if (failures > 0) {
      const taoSuccess = rng() < BRAWL_SKILL_PROBS.WANGMU_PARDON;
      if (taoSuccess) {
        failures = Math.max(0, failures - 1);
        successes = round.team.length - failures;
        appendBattleEvent(
          brawl,
          'wangmu_niangniang',
          '【王母娘娘】瑶池九转仙桃神力显圣！仙桃延寿护体，当场化解吸收了队伍中的 1 张失败牌！',
          '出征前赐九转仙桃护体：本轮任务若出现失败牌，仙桃有 50% 概率当场化解赦免 1 张失败牌！',
        );
      } else {
        appendBattleEvent(
          brawl,
          'wangmu_niangniang',
          '【王母娘娘】九转仙桃护体，劫数深重未能抵消失败牌。',
          '出征前赐九转仙桃护体：本轮任务若出现失败牌，仙桃有 50% 概率当场化解赦免 1 张失败牌！',
        );
      }
      setBrawlPrivateReceipt(
        brawl,
        wangmuPlayer?.id,
        taoSuccess
          ? `🍑 第 ${g.mission} 难九转仙桃显圣（50% 命中）：已当场化解赦免 1 张失败牌！`
          : `🍑 第 ${g.mission} 难九转仙桃触发（50% 未命中）：未能抵消队伍中的失败牌。`,
      );
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: wangmuPlayer?.id ?? '',
        actorSeat: wangmuPlayer?.seat ?? 0,
        actorNickname: wangmuPlayer?.nickname ?? '王母娘娘',
        roleId: 'wangmu_niangniang',
        roleName: '王母娘娘',
        skillName: '九转仙桃',
        outcome: taoSuccess ? 'success' : 'miss',
        detail: taoSuccess
          ? '九转仙桃仙气护体（50% 概率命中）：出征战报当场化解赦免了队伍中的 1 张失败牌！'
          : '九转仙桃护体判定未命中（50% 概率）：劫数深重未能抵消失败牌。',
      });
    } else {
      setBrawlPrivateReceipt(
        brawl,
        wangmuPlayer?.id,
        `🍑 第 ${g.mission} 难全员投出成功牌，九转仙桃平安护体无需化解失败牌。`,
      );
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: wangmuPlayer?.id ?? '',
        actorSeat: wangmuPlayer?.seat ?? 0,
        actorNickname: wangmuPlayer?.nickname ?? '王母娘娘',
        roleId: 'wangmu_niangniang',
        roleName: '王母娘娘',
        skillName: '九转仙桃',
        outcome: 'miss',
        detail: '本难出征全员投出成功牌（0 张失败牌），九转仙桃护体未遇败牌无需触发。',
      });
    }
  }

  let passed = failures < failuresRequired(g);

  // 玉皇大帝【天尊玉旨】
  if (!passed && failures > 0 && brawl.yuhuangYuzhiArmed) {
    brawl.yuhuangYuzhiArmed = false;
    const failuresBefore = failures;
    const pardonChance = failures === 1 ? BRAWL_SKILL_PROBS.YUHUANG_ONE_FAIL : (failures === 2 ? BRAWL_SKILL_PROBS.YUHUANG_TWO_FAIL : 0);
    const yuhuangSuccess = pardonChance > 0 && rng() < pardonChance;
    const yuhuangPlayer = g.players.find(p => hasBrawlSkillRole(brawl?.playerStates?.[p.id], 'yuhuang_dadi'));
    if (yuhuangSuccess) {
      passed = true;
      failures = 0;
      successes = round.team.length;
      appendBattleEvent(
        brawl,
        'yuhuang_dadi',
        '【玉皇大帝】昊天金阙降下天尊玉旨！三界至尊金口御言赦免此难劫数，任务绝境逆转为大获全胜！',
        '任一轮任务失败时降旨赦免（若为 1 败则 60% 概率逆转为胜，若为 2 败则 30% 概率逆转为胜）！',
      );
    } else {
      appendBattleEvent(
        brawl,
        'yuhuang_dadi',
        '【玉皇大帝】天尊降旨，群魔势大劫数难消，未能化解此次失败。',
        '任一轮任务失败时降旨赦免（若为 1 败则 60% 概率逆转为胜，若为 2 败则 30% 概率逆转为胜）！',
      );
    }
    setBrawlPrivateReceipt(
      brawl,
      yuhuangPlayer?.id,
      yuhuangSuccess
        ? `📜 第 ${g.mission} 难天尊玉旨显圣（${failuresBefore}败 · ${Math.round(pardonChance * 100)}%命中）：已将本次溃败绝境逆转为大获全胜！`
        : `📜 第 ${g.mission} 难天尊玉旨触发（${failuresBefore}败 · ${Math.round(pardonChance * 100)}%概率未命中）：未能化解此次失败。`,
    );
    recordBrawlReplayAction(brawl, {
      roundNumber: round.number,
      mission: g.mission,
      phase: 'mission_resolved',
      actorId: yuhuangPlayer?.id ?? '',
      actorSeat: yuhuangPlayer?.seat ?? 0,
      actorNickname: yuhuangPlayer?.nickname ?? '玉皇大帝',
      roleId: 'yuhuang_dadi',
      roleName: '玉皇大帝',
      skillName: '天尊玉旨',
      outcome: yuhuangSuccess ? 'success' : 'miss',
      detail: yuhuangSuccess
        ? `天尊降旨赦免此难劫数（${failuresBefore}败 · ${Math.round(pardonChance * 100)}%命中）：三界至尊金口御言，将本次出征溃败绝境逆转为【大获全胜】！`
        : `天尊降旨（${failuresBefore}败 · ${Math.round(pardonChance * 100)}%未命中）：群妖势大劫数难消，未能化解此次失败。`,
    });
  }

  // 观音菩萨【净瓶甘露】
  if (secrets.guanyinGanluTargetId) {
    const targetId = secrets.guanyinGanluTargetId;
    const targetP = g.players.find(p => p.id === targetId);
    const guanyinPlayer = g.players.find(p => hasBrawlSkillRole(brawl?.playerStates?.[p.id], 'guanyin_pusa'));
    if (round.team.includes(targetId)) {
      const targetVote = missionVotes[targetId];
      secrets.guanyinGanluResult = {
        targetId,
        targetSuccess: Boolean(targetVote),
      };
      setBrawlPrivateReceipt(
        brawl,
        guanyinPlayer?.id,
        `🪷 第 ${g.mission} 难净瓶甘露显圣：目标【${targetP?.seat}号 · ${targetP?.nickname}】真实投出了【${targetVote ? '成功牌 🟢' : '失败牌 🔴'}】！`,
      );
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: guanyinPlayer?.id ?? '',
        actorSeat: guanyinPlayer?.seat ?? 0,
        actorNickname: guanyinPlayer?.nickname ?? '观音菩萨',
        roleId: 'guanyin_pusa',
        roleName: '观音菩萨',
        skillName: '净瓶甘露',
        targetId: targetP?.id,
        targetSeat: targetP?.seat,
        targetNickname: targetP?.nickname,
        outcome: 'info',
        detail: `净瓶甘露显圣：私密验看【${targetP?.seat}号 · ${targetP?.nickname}】票底为【${targetVote ? '成功牌 🟢' : '失败牌 🔴'}】！`,
      });
    } else {
      secrets.guanyinGanluNotOnTeam = targetId;
      setBrawlPrivateReceipt(
        brawl,
        guanyinPlayer?.id,
        `🪷 第 ${g.mission} 难净瓶甘露未能显圣：选定目标【${targetP?.seat}号 · ${targetP?.nickname}】未随队出征，甘露未被饮用。`,
      );
      recordBrawlReplayAction(brawl, {
        roundNumber: round.number,
        mission: g.mission,
        phase: 'mission_resolved',
        actorId: guanyinPlayer?.id ?? '',
        actorSeat: guanyinPlayer?.seat ?? 0,
        actorNickname: guanyinPlayer?.nickname ?? '观音菩萨',
        roleId: 'guanyin_pusa',
        roleName: '观音菩萨',
        skillName: '净瓶甘露',
        targetId: targetP?.id,
        targetSeat: targetP?.seat,
        targetNickname: targetP?.nickname,
        outcome: 'miss',
        detail: `所选目标【${targetP?.seat}号 · ${targetP?.nickname}】未随队出征，净瓶甘露未能显圣。`,
      });
    }
    secrets.guanyinGanluTargetId = undefined;
  }

  return { failures, successes, passed };
}

/** Only the in-play report can be inflated. The immutable result drives rewards and victory. */
export function reportFailureCount(g: GameState, round: RoundView, result: { failures: number; passed: boolean }): number {
  const brawl = g.brawl;
  const secrets = brawl?.secrets;
  if (!isBrawlV3OrLater(g.rulesetVersion) || !brawl || !secrets?.baiguLijianArmed) return result.failures;
  secrets.baiguLijianArmed = false;
  const actor = g.players.find(p => hasBrawlSkillRole(brawl.playerStates?.[p.id], 'bai_gujing'));
  const applied = !result.passed && result.failures < round.team.length && !shouldHideFailureCountInReport(brawl.ordeals);
  secrets.baiguLijianResult = applied;
  const count = result.failures + Number(applied);
  const detail = applied ? `画皮离间只改战报，实际 ${result.failures} 败，显示 ${count} 败。`
    : result.passed ? `任务成功（结算后 ${result.failures} 张失败牌），画皮离间未能触发。`
    : shouldHideFailureCountInReport(brawl.ordeals) ? '迷雾已隐藏票数，画皮离间未触发。' : '全部为失败牌，无法再虚增。';
  if (actor) {
    setBrawlPrivateReceipt(brawl, actor.id, detail);
    recordBrawlReplayAction(brawl, {
      roundNumber: round.number, mission: g.mission, phase: 'mission_resolved',
      actorId: actor.id, actorSeat: actor.seat, actorNickname: actor.nickname,
      roleId: 'bai_gujing', roleName: '白骨精', skillName: '画皮离间',
      outcome: applied ? 'success' : 'miss', detail,
    });
  }
  return count;
}
