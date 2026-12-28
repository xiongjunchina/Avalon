import { dealTimeLeft } from '../../../web/src/deal-card.js';
import { reasons as resultReasons } from '../../../web/src/game-presentation.js';
import { guardianSealReceipt } from '../../../web/src/identity-presentation.js';
import { missionSizeLabel } from '../../../web/src/game-presentation.js';
import { brawlCommand, brawlPrivateItems, brawlPublicRows, canStake, filterTeamSelection, privateBrawlOpen, validSkillTarget, validWagerTarget, voteSuppressed } from './brawl.js';
export { gameTeamSize, canSelectGamePlayer, filterTeamSelection } from './brawl.js';
import {BRAWL_ROLE_REGISTRY, GUANYIN_WINDOW_MS, getLiveMissionTeam, missionTeamRules} from '@avalon/game-core';
import type { Command, GameView, RoomView, User } from '@avalon/contracts';
import { commandId } from './lobby.js';
import { formatRoleName } from '../../../web/src/roles.js';
import type { ScreenModel } from '../ui/widgets.js';
import { roleDescriptions } from '../../../../packages/contracts/src/role-descriptions.js';
import { getRoleGalleryItem, WUYUE_MISSIONS } from '../../../web/src/roles.js';
import { treasureRestriction } from '../../../web/src/treasure-access.js';

export interface GameUiState {
  noticeKind?:'mirror'|'bell'|'jingu';
  jinguReadKey?:string;
  heartBellReadKey?:string;
  guanyinResultReadKey?:string;
  privateRoleVisible: boolean;
  ballotVisible: boolean;
  stakeWager?: boolean;
  brawlSkillTargetId?: string;
  brawlWagerTargetId?: string;
  viewUserId?: string;
  selectedIds?: string[];
  direction?: 'clockwise' | 'counterclockwise';
  targetId?: string;
  treasureTargetsExpanded?:boolean;
  snapshotKey?: string;
  draftKey?: string;
  overlay?: 'guanyin-window' | 'private-notice' | 'identity' | 'vote' | 'mission' | 'history' | 'report' | 'treasures' | 'result' | 'more' | 'art';
  overlayReturn?: 'identity'|'treasures';
  earlyHistoryExpanded?: boolean;
  recordsExpanded?: boolean;
  voteChoice?: boolean | 'abstain';
  missionChoice?: boolean;
  reportMission?: number;
  completedCount?: number;
  warning?: string;
}

export function syncGameUi(ui: GameUiState, room: RoomView, allowAutoReveal = true, userId?: string): void {
  const game = room.game;
  if (!game) { ui.recordsExpanded=false;ui.stakeWager=false; ui.brawlSkillTargetId=undefined; ui.brawlWagerTargetId=undefined; ui.snapshotKey = undefined; ui.draftKey = undefined; ui.selectedIds = []; ui.targetId = undefined; return; }
  const key = `${game.id}:${game.mission}:${game.captainId}:${game.phase}`;
  if(!ui.snapshotKey?.startsWith(game.id+':')||!['finished','aborted'].includes(game.phase))ui.recordsExpanded=false;
  const keepNotice=allowAutoReveal&&ui.overlay==='private-notice'&&ui.privateRoleVisible&&ui.snapshotKey?.startsWith(game.id+':')&&Boolean(
    ui.noticeKind==='mirror'?game.self?.role==='guinevere'&&game.self.treasures?.guanyinMirror?.result:
    ui.noticeKind==='bell'?game.self?.treasures?.incomingHeartBell:
    ui.noticeKind==='jingu'&&game.self?.role==='percival'&&game.self.treasures?.jinguAllyId);
  const changed = ui.snapshotKey !== key || !!(userId && ui.viewUserId && ui.viewUserId!==userId);
  if(userId)ui.viewUserId=userId;
  if(changed || !validSkillTarget(game,ui.brawlSkillTargetId))ui.brawlSkillTargetId=undefined;
  if(changed || !validWagerTarget(game,userId??ui.viewUserId??'',ui.brawlWagerTargetId))ui.brawlWagerTargetId=undefined;
  if(changed || !canStake(game,userId??ui.viewUserId??''))ui.stakeWager=false;
  if(game.phase==='assassination' && userId && !canAssassinate(game,userId,ui.targetId))ui.targetId=undefined;
  if (changed) {
    ui.privateRoleVisible = Boolean(allowAutoReveal && room.settings.autoRevealRoleEnabled && game.phase === 'role_reveal' && game.self);
    ui.ballotVisible = false;
    ui.targetId = undefined;ui.treasureTargetsExpanded=false;
    ui.selectedIds = [];
    ui.direction = 'clockwise';
    ui.snapshotKey = key;
    ui.voteChoice = undefined; ui.missionChoice = undefined; ui.warning = undefined; ui.overlayReturn = undefined; ui.earlyHistoryExpanded = false;
    if(allowAutoReveal&&game.phase==='guanyin_window'&&game.self?.treasures?.guanyinMirror?.available)ui.privateRoleVisible=true;
    ui.overlay = allowAutoReveal&&game.phase==='guanyin_window'?'guanyin-window':ui.privateRoleVisible ? 'identity' : game.phase === 'team_vote' && game.self ? 'vote' : undefined;
  }
  const completed = game.rounds.filter(round => round.result).length;
  if (ui.completedCount !== undefined && completed > ui.completedCount && !game.result) { ui.overlay = 'report'; ui.reportMission = game.rounds.filter(round => round.result).at(-1)?.mission; }
  ui.completedCount = completed;
  if(keepNotice){ui.overlay='private-notice';ui.privateRoleVisible=true;}
  const bell=game.self?.treasures?.incomingHeartBell;
  const bellKey=bell?`${game.id}:${bell.roundNumber}:${bell.mission}:${bell.advice}`:undefined;
  const mirror=game.self?.role==='guinevere'&&game.self.treasures?.enabled?game.self.treasures.guanyinMirror?.result:undefined;
  const mirrorKey=mirror?`${game.id}:${mirror.targetId}:${mirror.alignment}`:undefined;
  const jinguKey=game.self?.role==='percival'&&game.self.treasures?.jinguAllyId?`${game.id}:${game.self.treasures.jinguAllyId}`:undefined;
  if(allowAutoReveal&&ui.overlay!=='private-notice'){
    const notice=mirrorKey&&ui.guanyinResultReadKey!==mirrorKey?'mirror':bellKey&&ui.heartBellReadKey!==bellKey?'bell':jinguKey&&ui.jinguReadKey!==jinguKey?'jingu':undefined;
    if(notice){ui.privateRoleVisible=true;ui.overlay='private-notice';ui.noticeKind=notice;ui.overlayReturn=undefined;
      if(notice==='mirror')ui.guanyinResultReadKey=mirrorKey;else if(notice==='bell')ui.heartBellReadKey=bellKey;else ui.jinguReadKey=jinguKey;}
  }
  const submitted = game.phase === 'discussion' ? game.rounds.at(-1) : undefined;
  const draft = game.draftTeam ?? (submitted ? { playerIds: submitted.team, direction: submitted.direction } : undefined);
  const selectedIds = filterTeamSelection(game,draft?.playerIds ?? []);
  const draftKey = draft ? JSON.stringify({ ...draft, playerIds: selectedIds }) : '';
  if (changed || ui.draftKey !== draftKey) {
    ui.selectedIds = selectedIds;
    ui.direction = draft?.direction ?? 'clockwise';
    ui.draftKey = draftKey;
  }
  if(ui.selectedIds)ui.selectedIds=filterTeamSelection(game,ui.selectedIds);
}

const phaseName: Record<GameView['phase'], string> = {
  dealing: '正在发牌', role_reveal: '查看身份', proposing: '队长提名', discussion: '商议队伍',
  team_vote: '表决队伍', mission: '执行任务', guanyin_window: '慈航照妖镜',
  early_window: '提前刺杀', assassination: '终局刺杀', finished: '对局结束', aborted: '对局中止',
};

export function gameScreen(room: RoomView, user: User, ui: GameUiState, now = Date.now()): ScreenModel {
  const game = room.game;
  if (!game) return { title: '等待牌局', rows: [{ id: 'back', text: '返回房间' }] };
  if (game.phase === 'dealing') {
    const remainingMs = dealTimeLeft(game.dealEndsAt ? Date.parse(game.dealEndsAt) - now : 0);
    const text = remainingMs ? `正在发牌，还需${Math.ceil(remainingMs / 1000)}秒` : '正在同步身份牌…';
    const { playerCount, brawlModeEnabled, autoRevealRoleEnabled } = room.settings;
    return { title: '正在发牌', rows: [{ id: 'dealCountdown', text }],
      web: { page: 'sheet', sheet: 'dealing', background: 'sword', backId: 'noop',
        deal: { remainingMs, rulesetVersion: game.rulesetVersion, playerCount, brawlModeEnabled, autoRevealRoleEnabled } } };
  }
  const self = game.self;
  const round = game.rounds?.at(-1);
  const playerLabel = (id: string) => { const player = game.players.find(value => value.id === id); return player ? `${player.seat}号 ${player.nickname}` : '未知玩家'; };
  const privateClassic = ui.privateRoleVisible && !game.brawl?.enabled;
  const rows = [
    { id: 'status', text: `第${game.mission}轮 · ${phaseName[game.phase]}` },
    { id: 'progress', text: `流局 ${game.rejectionCount}/${game.brawl?.enabled?'2 · 两流必发':'5'} · 本轮${missionSizeLabel(game)}人出征 · ${game.failuresRequired}张失败牌才失败` },
    ...game.rounds.filter(value => value.result).map(value => ({ id: `round:${value.number}`, text: `第${value.number}轮任务${value.result!.passed ? '成功' : '失败'} · ${value.result!.masked?'迷雾隐藏牌数':value.result!.failures+'张失败牌'}` })),
    ...(round?.team.length ? [{ id: 'team', text: `出征队伍：${round.team.map(playerLabel).join('、')}` }] : []),
    ...(game.phase === 'team_vote' ? [{ id: 'teamVoteProgress', text: `组队表决 ${game.progress.teamVotes}/${game.players.length}` }] : []),
    ...(game.phase === 'mission' ? [{ id: 'missionProgress', text: `任务投票 ${game.progress.missionVotes}/${round?.team.length ?? 0}` }] : []),
    ...(game.humanBagBannedPlayerId ? [{ id: 'treasure:banNotice', text: `本轮人种袋禁选：${playerLabel(game.humanBagBannedPlayerId)}` }] : []),
    ...(game.bananaFanNotice ? [{ id: 'treasure:fanNotice', text: game.bananaFanNotice }] : []),
    ...game.players.map(player => ({ id: `player:${player.id}`, text: `${player.seat}号 ${player.nickname}${player.id === game.captainId ? ' · 队长' : ''}${ui.selectedIds?.includes(player.id) ? ' · 已选队员' : ''}${ui.targetId === player.id ? ' · 已选目标' : ''}` })),
    { id: 'role', text: privateClassic && self ? `你的身份：${formatRoleName(self.role, self.loyalGuardian, self.femaleDemon)} · ${self.team === 'blue' ? '取经阵营' : '妖魔阵营'}` : '点此查看自己的身份' },
  ];
  if (privateClassic && self?.guardianClue) rows.push({ id: 'clue', text: self.guardianClue.description });
  if (privateClassic && self?.evilIds.length) rows.push({ id: 'evil', text: `已知妖魔：${self.evilIds.map(playerLabel).join('、')}` });
  if (privateClassic && self?.merlinCandidates.length) rows.push({ id: 'merlinCandidates', text: `真假悟空候选：${self.merlinCandidates.map(playerLabel).join('、')}` });
  if (privateClassic && self?.guinevereCandidates?.length) rows.push({ id: 'guinevereCandidates', text: `线索候选：${self.guinevereCandidates.map(playerLabel).join('、')}` });
  if (privateClassic && room.settings.treasuresEnabled && game.players.length >= 8 && self?.treasures?.enabled) {
    const treasure = self.treasures;
    if (treasure.tinStaff) rows.push({ id: 'treasure:tinStaff', text: treasure.tinStaff.result
      ? `锡杖查验：${playerLabel(treasure.tinStaff.result.targetId)}属${treasure.tinStaff.result.team === 'red' ? '妖魔' : '取经'}阵营`
      : treasure.tinStaff.available ? '九环锡杖：选一名非候选仙友查验' : `九环锡杖：${treasure.tinStaff.used ? '已使用' : '完成两轮任务后可用'}` });
    if (treasure.bambooLots) rows.push({ id: 'treasure:bambooLots', text: treasure.bambooLots.used
      ? (treasure.bambooLots.swappedLeaderId ? `紫竹灵签：已移交队长令至${playerLabel(treasure.bambooLots.swappedLeaderId)}` : '紫竹灵签：已使用')
      : treasure.bambooLots.available ? '紫竹灵签：摇动灵签随机更换队长' : '紫竹灵签：第2轮起表决发起前可用' });
    if (treasure.savingHair) rows.push({ id: 'treasure:savingHair', text: treasure.savingHair.used
      ? (treasure.savingHair.armed ? '救命毫毛：本轮已祭起' : '救命毫毛：已使用')
      : treasure.savingHair.available ? '救命毫毛：祭起庇护本轮出征车队' : '救命毫毛：发车后可用' });
    if (treasure.guanyinMirror) rows.push({ id: 'treasure:guanyinMirror', text: treasure.guanyinMirror.result
      ? `观音镜查验：${playerLabel(treasure.guanyinMirror.result.targetId)}心性${treasure.guanyinMirror.result.alignment === 'evil' ? '妖魔' : '纯良'}`
      : treasure.guanyinMirror.available ? '观音镜：选一名出征队员查验' : `观音镜：${treasure.guanyinMirror.used ? '已使用' : '发车后可用'}` });
    if(treasure.guanyinMirror?.available&&game.phase==='guanyin_window')rows.push({id:'treasure:guanyinSkip',text:'跳过本次查验'});
    if(treasure.heartBell?.available)rows.push({id:'treasure:heartProtect',text:'同心铃 · 建议所选同伙护经'},{id:'treasure:heartSabotage',text:'同心铃 · 建议所选同伙作祟'});
    for(const [key,msg] of [['sent',treasure.heartBell?.sent],['incoming',treasure.incomingHeartBell]] as const)if(msg)rows.push({id:'treasure:bell-'+key,text:`同心铃 · 第${msg.mission}难 · ${msg.advice==='protect'?'建议护经':'建议作祟'} · ${msg.active?'仅私密建议，不改变出牌':'已过出牌时机，仅供回看'}`});
    if (treasure.humanBag) rows.push({ id: 'treasure:humanBag', text: treasure.humanBag.targetId
      ? `人种袋已禁选：${playerLabel(treasure.humanBag.targetId)}`
      : treasure.humanBag.available ? '人种袋：选一名非队长仙友禁选' : `人种袋：${treasure.humanBag.used ? '已使用' : '第三轮提名前可用'}` });
    if (treasure.jinguSeal) rows.push({ id: 'treasure:jinguSeal', text: treasure.jinguSeal.available ? '紧箍佛印：向圣僧自证身份'
      : treasure.jinguSeal.used ? guardianSealReceipt(treasure.jinguSeal.activatedBy,user.id).summary : '紧箍佛印：两次任务失败后可用' });
    if (treasure.jinguAllyId) rows.push({ id: 'treasure:ally', text: `紧箍佛印盟友：${playerLabel(treasure.jinguAllyId)}` });
    if (treasure.bananaFan) rows.push({ id: 'treasure:bananaFan', text: treasure.bananaFan.used ? '芭蕉扇：已使用'
      : `芭蕉扇：${treasure.bananaFan.armed ? '已蓄力，点击取消' : '点击蓄力'}` });
  }
  const localPractice=room.id==='local-practice';
  rows.push(...brawlPublicRows(game,user.id,ui).filter(row=>
    row.id!=='brawl-public:treasure-status' &&
    !(localPractice && (row.id==='brawl-private-prompt'||row.id.startsWith('brawl-public:event:')))));
  if (game.abortPoll) rows.push({ id: 'abortPoll', text: `终止投票 ${game.abortPoll.approvals}/${game.abortPoll.required}` });
  if (game.phase === 'role_reveal' && self?.confirmed) rows.push({ id: 'submitted', text: `身份已确认，等待其余仙友（${game.progress.confirmed}/${game.players.length}）` });
  if (game.phase === 'team_vote' && self?.teamVoted) rows.push({ id: 'submitted', text: '已提交组队投票，等待其余仙友' });
  if (game.phase === 'mission') rows.push({ id: 'submitted', text: self?.missionVoted ? '已提交任务牌，等待其余队员' : round?.team.includes(user.id) ? '请提交本次任务牌' : '本轮无需出牌，等待出征队员完成任务' });
  if (game.phase === 'mission' && self && round?.team.includes(user.id) && !self.missionVoted) rows.push(
    { id:'mission-choice:success',text:(ui.missionChoice===true?'✓ ':'')+'任务成功' },
    { id:'mission-choice:fail',text:(ui.missionChoice===false?'✓ ':'')+'任务失败' },
    { id:'submitMission',text:ui.missionChoice===undefined?'请先选择任务牌':ui.missionChoice?'✨ 确认提交【任务成功】':'🔥 确认提交【任务失败】' },
    ...(ui.warning?[{id:'error',text:ui.warning}]:[]),
  );
  const ballots = game.teamVote?.ballots ?? round?.vote?.ballots;
  if (ballots) rows.push(...Object.entries(ballots).map(([id, ballot]) => ({ id: `ballot:${id}`, text: `${playerLabel(id)}：${ballot === 'abstain' ? '弃权' : ballot ? '赞成' : '反对'}` })));
  if (game.phase === 'role_reveal' && self && !self.confirmed) rows.push({ id: 'confirmRole', text: '已看清身份' });
  if (['proposing', 'role_reveal'].includes(game.phase) && game.captainId === user.id) rows.push(
    { id: 'direction', text: `方向：${ui.direction === 'counterclockwise' ? '逆时针' : '顺时针'}` },
    { id: 'draft', text: `同步队伍草稿 ${ui.selectedIds?.length ?? 0}人` },
    { id: 'propose', text: `提交队伍 ${ui.selectedIds?.length ?? 0}/${missionSizeLabel(game)}` },
  );
  if (game.phase === 'discussion' && game.captainId === user.id) rows.push(
    { id: 'direction', text: `方向：${ui.direction === 'counterclockwise' ? '逆时针' : '顺时针'}` },
    { id: 'draft', text: `同步队伍草稿 ${ui.selectedIds?.length ?? 0}人` },
    { id: 'startTeamVote', text: game.brawl?.enabled && game.rejectionCount>=2 ? '两流必发 · 确认出征' : '发起组队表决' },
  );
  if (game.phase === 'team_vote' && self && !self.teamVoted && !voteSuppressed(game,user.id)) rows.push(
    { id: 'approve', text: '赞成队伍' }, { id: 'reject', text: '反对队伍' }, { id: 'abstain', text: '弃权' },
  );
  if (privateClassic && self?.canDecideEarly) {
    rows.push({ id: 'earlyAttempt', text: '启用提前刺杀（刺错立即失败）' });
    if (game.phase === 'early_window') rows.push({ id: 'earlySkip', text: '继续对局' });
  }
  if (game.phase === 'assassination' && self?.role === 'assassin') rows.push({ id: 'assassinate', text: `刺杀所选玩家${ui.targetId ? ' ✓' : ''}` });
  if (game.phase === 'finished' || game.phase === 'aborted') rows.push(
    { id: 'result', text: `结果：${game.result?.winner === 'blue' ? '取经阵营获胜' : game.result?.winner === 'red' ? '妖魔阵营获胜' : '对局中止'} · ${resultReasons[game.result?.reason??''] ?? '对局已结束'}` },
    ...Object.entries(game.revealedRoles ?? {}).map(([id, role]) => ({ id: `revealed:${id}`, text: `${playerLabel(id)} · ${BRAWL_ROLE_REGISTRY[game.revealedBrawlRoles?.[id]??'']?.name ?? formatRoleName(role)}` })),
    ...(room.hostId === user.id || room.id === 'local-practice' ? [{ id: 'rematch', text: '返回房间再来一局' }] : [{ id: 'result:waiting', text: '等待房主返回房间' }]),
  );
  if (!['finished', 'aborted'].includes(game.phase)) {
    if (room.hostId === user.id) rows.push(...(game.abortPoll ? [
      { id: 'approveAbort', text: '同意结束对局' }, { id: 'rejectAbort', text: '拒绝结束对局' },
    ] : [{ id: 'endGame', text: '结束游戏并关闭房间' }]));
    else if (!game.abortPoll) rows.push({ id: 'requestAbort', text: '向房主申请结束对局' });
  }
  rows.push({ id: 'chat', text: '房间聊天' });
  // Keep the current decision and private identity above the seat board on small phones.
  const first = new Set(['status', 'progress', 'role', 'confirmRole', 'submitted', 'approve', 'reject', 'abstain', 'confirmInspection', 'earlyAttempt', 'earlySkip']);
  const ordered = [...rows.filter(row => first.has(row.id)), ...rows.filter(row => !first.has(row.id))];
  if (game.phase === 'team_vote') ordered.push({ id: 'openVote', text: self?.teamVoted ? '查看表决进度' : '全员落印表决' });
  ordered.push({ id: 'history', text: '取经战况' }, { id: 'guide', text: '识妖谱' });
  const {self: _self,selfBrawl: _private,...publicGame}=game;
  if(publicGame.brawl){
    const {secrets, ...brawl}=publicGame.brawl;
    const terminal=game.phase==='finished'||game.phase==='aborted';
    publicGame.brawl={...brawl,events:brawl.events.filter(e=>e.visibility==='anonymous_broadcast'),
      ...(terminal?{}:{playerStates:undefined,blindBox:undefined,replayTimeline:undefined}),
      ...(brawl.wager?{wager:{...brawl.wager,inspectResult:undefined,pendingInspectorId:undefined}}:{}),
      ...(brawl.ordeals?{ordeals:{...brawl.ordeals,shituoExcludedPlayerId:undefined}}:{})};
  }
  const {selfRolePreferences, ...publicRoom}=room;
  const base: ScreenModel = { title: `房间 ${room.code}`, subtitle: `${game.players.length}人 · ${phaseName[game.phase]}`, rows: ordered,
    web: { page: 'table', room: { ...publicRoom, game: publicGame }, user, selectedIds: ui.selectedIds, targetId: ui.targetId, missionChoice: ui.missionChoice,
      missionSubmittedId:game.phase==='mission'&&self?.missionVoted?user.id:undefined,
      seatAllyId:!game.result&&self?.role==='percival'?self.treasures?.jinguAllyId:undefined,
      ownTeam:game.result ? self?.team : undefined, warning:ui.warning, recordsExpanded:ui.recordsExpanded,
      brawlActionPending:Boolean(!game.result&&game.selfBrawl&&(game.selfBrawl.skillControl?.canCast||game.selfBrawl.canWagerInspect)),
      brawlRolePending:Boolean(!game.result&&game.phase==='role_reveal'&&self&&!self.confirmed),
      canAssassinate:Boolean(game.phase==='assassination'&&self?.role==='assassin'),
      assassinExcludedIds:game.phase==='assassination'&&self?.role==='assassin'?[user.id,...(game.selfBrawl?.dapengExcludedPlayerId?[game.selfBrawl.dapengExcludedPlayerId]:[]),...(game.selfBrawl?.shituoExcludedPlayerId?[game.selfBrawl.shituoExcludedPlayerId]:[])]:undefined } };
  return ui.overlay && ui.overlay!=='result' ? gameOverlayScreen(room, user, ui, base, now) : base;
}

/** Build modal backdrops from the public projection before deriving any role-dependent controls. */
export function gameUnderlay(room:RoomView,user:User,now=Date.now()):ScreenModel {
  const {selfRolePreferences, ...table}=room;
  if(table.game){
    const {self,selfBrawl,...publicGame}=table.game;
    table.game=publicGame;
  }
  return gameScreen(table,user,{privateRoleVisible:false,ballotVisible:false},now);
}

function canAssassinate(game:GameView,actor:string,target:string|undefined):boolean {
  return game.phase==='assassination' && game.self?.role==='assassin' && !!target && target!==actor
    && game.players.some(p=>p.id===target)
    && target!==game.selfBrawl?.dapengExcludedPlayerId && target!==game.selfBrawl?.shituoExcludedPlayerId;
}

export function handleGameOverlay(ui: GameUiState, room: RoomView, id: string, userId?:string): boolean {
  const game=room.game, actor=userId??ui.viewUserId;
  if(id==='toggleGameRecords'&&game&&['finished','aborted'].includes(game.phase)){ui.recordsExpanded=!ui.recordsExpanded;return true;}
  if(id.startsWith('player:') && !ui.overlay && game?.phase==='assassination' && game.self?.role==='assassin'){
    const target=id.slice('player:'.length);
    ui.targetId=actor && canAssassinate(game,actor,target) ? target : undefined;
    return true;
  }
  if(id==='brawl:wager:toggle'){
    if(game && actor && canStake(game,actor))ui.stakeWager=!ui.stakeWager;
    return true;
  }
  if(id.startsWith('brawlTarget:')){
    if(game && actor && privateBrawlOpen(game,ui)){
      if(id.startsWith('brawlTarget:skill:')){
        const target=id.slice('brawlTarget:skill:'.length);
        if(validSkillTarget(game,target))ui.brawlSkillTargetId=target;
      }else if(id.startsWith('brawlTarget:wager:')){
        const target=id.slice('brawlTarget:wager:'.length);
        if(validWagerTarget(game,actor,target))ui.brawlWagerTargetId=target;
      }
    }
    return true;
  }
  if(id==='overlayClose'||id==='role'||id==='brawl-private-prompt'||id==='treasures'){
    ui.brawlSkillTargetId=undefined;ui.brawlWagerTargetId=undefined;
  }
  if(id==='treasureTargets'&&ui.overlay==='treasures'){ui.treasureTargetsExpanded=!ui.treasureTargetsExpanded;return true;}
  if(id.startsWith('player:'))ui.treasureTargetsExpanded=false;
  if(id==='overlayClose'&&ui.overlay==='private-notice'){ui.overlay=undefined;ui.noticeKind=undefined;ui.privateRoleVisible=false;syncGameUi(ui,room,true);return true;}
  if (id === 'overlayClose') { ui.overlay = ui.overlayReturn; ui.overlayReturn = undefined; ui.privateRoleVisible = ui.overlay === 'identity' || ui.overlay === 'treasures'; ui.ballotVisible = false; ui.warning = undefined; return true; }
  if(id==='treasures'&&!game?.brawl?.enabled&&room.game?.self?.role==='guinevere'){if(room.game.self.treasures?.guanyinMirror?.result){ui.overlay='private-notice';ui.noticeKind='mirror';ui.privateRoleVisible=true;return true;}if(room.game.phase==='guanyin_window'){ui.overlay='guanyin-window';ui.privateRoleVisible=true;return true;}}
  if (id === 'identityArt' && ui.privateRoleVisible && room.game?.self) { ui.overlayReturn=ui.overlay==='treasures'?'treasures':'identity'; ui.overlay='art'; return true; }
  if (id === 'earlyHistory') { ui.earlyHistoryExpanded=!ui.earlyHistoryExpanded; return true; }
  if (id === 'role' || id === 'brawl-private-prompt') { ui.overlay = 'identity'; ui.privateRoleVisible = true; return true; }
  const overlays: Record<string, GameUiState['overlay']> = { openVote: 'vote', openMission: 'mission', history: 'history', treasures: 'treasures', more: 'more' };
  if (overlays[id]) { if(id==='treasures'&&ui.overlay==='identity')ui.overlayReturn='identity';else ui.overlayReturn=undefined; if(id==='history')ui.reportMission=undefined; ui.overlay = overlays[id]; ui.ballotVisible = id === 'openVote'; ui.privateRoleVisible = id === 'treasures'; return true; }
  if (id.startsWith('historyMission:')) { ui.reportMission=Number(id.slice(15)); ui.overlay='history'; return true; }
  if (id.startsWith('mission:')) { ui.reportMission = Number(id.slice(8)); ui.overlay = room.game?.rounds.some(r=>r.mission===ui.reportMission&&r.result)?'report':'history'; return true; }
  if (id.startsWith('vote-choice:') && room.game?.phase === 'team_vote' && room.game.self && !room.game.self.teamVoted) {
    ui.voteChoice = id.endsWith('approve') ? true : id.endsWith('reject') ? false : 'abstain'; return true;
  }
  if (id.startsWith('mission-choice:') && room.game?.phase === 'mission' && room.game.self && !room.game.self.missionVoted) {
    if (id.endsWith('fail') && room.game.self?.team === 'blue') { ui.warning = '⚠️ 蓝方（好人）阵营只能出成功牌，不可出失败牌'; ui.missionChoice = undefined; return true; }
    ui.missionChoice = !id.endsWith('fail'); ui.warning = undefined; return true;
  }
  return false;
}

function gameOverlayScreen(room: RoomView, user: User, ui: GameUiState, base: ScreenModel, now=Date.now()): ScreenModel {
  const game = room.game!, self = game.self;
  const name = (id: string) => { const player = game.players.find(item => item.id === id); return player ? `${player.seat}号 ${player.nickname}` : '未知成员'; };
  const round = game.rounds.at(-1);
  let title = '', rows: ScreenModel['rows'] = [], portrait: string | undefined;
  const brawlPrivate=game.brawl?.enabled && privateBrawlOpen(game,ui);
  const brawlItems=brawlPrivate?brawlPrivateItems(game,user.id,ui):undefined;
  if(ui.overlay==='art'&&ui.privateRoleVisible&&game.selfBrawl){
    title=game.selfBrawl.roleName+' · 神魔法相';portrait=game.selfBrawl.artPrefix+'-160.webp';
  }else if(brawlItems){
    title=ui.overlay==='identity'?'我的仙魔真身':'我的乱斗法宝';
    rows=brawlItems;
    portrait=game.selfBrawl?.artPrefix && game.selfBrawl.artPrefix+'-160.webp';
  }else if(ui.overlay==='guanyin-window'){title='慈航照妖镜';}
  else if(ui.overlay==='private-notice'){title=ui.noticeKind==='mirror'?'慈航照妖镜':ui.noticeKind==='bell'?'同心铃 · 私密传音':'金箍显圣 · 护法归位';}
  else if (ui.overlay === 'identity' && self && ui.privateRoleVisible) {
    title = '我的身份法相';
    portrait = (self.loyalGuardian ? self.loyalGuardian + '-loyal' : self.femaleDemon ? 'minion-' + self.femaleDemon : self.role) + '-160.webp';
    const description = roleDescriptions[self.role];
    rows = [{ id: 'role-name', text: formatRoleName(self.role, self.loyalGuardian, self.femaleDemon) + ' · ' + (self.team === 'blue' ? '取经正果' : '群妖乱道') },
      { id: 'role-ability', text: '身份能力：' + description.ability }, { id: 'role-visibility', text: '身份关联：' + description.visibility },
      ...base.rows.filter(row => row.id === 'clue' || row.id === 'evil' || row.id.endsWith('Candidates') || row.id.startsWith('inspection:')),
      { id: 'role-tip', text: '取经锦囊：' + description.tip }, { id: 'treasures', text: '专属法宝与神兵' },
      ...base.rows.filter(row => ['confirmRole','confirmInspection','earlyAttempt','earlySkip'].includes(row.id))];
  } else if (ui.overlay === 'vote') {
    title = '出征组队表决';
    rows = [{ id: 'notice', text: `第${game.mission}难 · ${WUYUE_MISSIONS[game.mission - 1]?.subtitle ?? ''}` },
      { id: 'team', text: '领队：' + name(game.captainId) + '\n出征阵容：' + (round?.team.map(name).join('、') ?? '') },
      { id: 'guide:vote-rule', text: '准行多于封驳即准予出征；平票或全员旁观记为流局。' },
      ...(!self?.teamVoted ? [
        { id: 'vote-choice:approve', text: (ui.voteChoice === true ? '✓ ' : '') + '准行' },
        { id: 'vote-choice:reject', text: (ui.voteChoice === false ? '✓ ' : '') + '封驳' },
        { id: 'vote-choice:abstain', text: (ui.voteChoice === 'abstain' ? '✓ ' : '') + '旁观' },
        { id: 'submitVote', text: ui.voteChoice === undefined ? '请先选择落印' : '确认落印 · 不可更改' },
      ] : [{ id: 'submitted', text: '你已落印，等待其余仙友' }]),
      { id: 'progress', text: `已落印 ${game.progress.teamVotes}/${game.players.length}` },
      ...game.players.map(player => ({ id: 'ballot:' + player.id, text: name(player.id) + ' · ' + (game.teamVote?.votedIds.includes(player.id) ? '已落印' : '待落印') })),
      { id: 'history', text: '往难前情 · 查看历史' }];
  } else if (ui.overlay === 'mission') {
    title = '取经出征 · 任务牌';
    rows = [{ id: 'team', text: '出征阵容：' + (round?.team.map(name).join('、') ?? '') },
      { id: 'guide:mission-rule', text: `本轮需${game.failuresRequired}张失败牌才失败；任务牌局中匿名，终局公开。` },
      ...(!self?.missionVoted ? [{ id: 'mission-choice:success', text: (ui.missionChoice === true ? '✓ ' : '') + '取经成功' },
        { id: 'mission-choice:fail', text: (ui.missionChoice === false ? '✓ ' : '') + '阻断取经' },
        { id: 'submitMission', text: ui.missionChoice === undefined ? '请先选择任务牌' : '确认出牌 · 不可更改' }] : [{ id: 'submitted', text: '任务牌已提交，等待其余队员' }]),
      ...(ui.warning ? [{ id: 'error', text: ui.warning }] : [])];
  } else if (ui.overlay === 'treasures') {
    title = '专属法宝与神兵';
    const t=self?.treasures;
    const targetIds=new Set<string>();
    if(t?.tinStaff?.available)game.players.filter(p=>p.id!==user.id&&!self?.merlinCandidates.includes(p.id)).forEach(p=>targetIds.add(p.id));
    if(t?.guanyinMirror?.available)game.rounds.at(-1)?.team.filter(id=>id!==user.id).forEach(id=>targetIds.add(id));
    if(t?.humanBag?.available)game.players.filter(p=>p.id!==game.captainId).forEach(p=>targetIds.add(p.id));
    if(t?.bananaFan?.available)getLiveMissionTeam(game).forEach(id=>targetIds.add(id));
    t?.heartBell?.available&&t.heartBell.targetIds.forEach(id=>targetIds.add(id));
    if(base.rows.some(r=>['earlyAttempt','assassinate'].includes(r.id)))game.players.filter(p=>p.id!==user.id&&!self?.evilIds.includes(p.id)).forEach(p=>targetIds.add(p.id));
    const restriction=self&&treasureRestriction(self);
    rows = restriction
      ? [{ id: 'treasure-disabled', text: restriction.reason }]
      : [...base.rows.filter(row => row.id.startsWith('treasure:') || ['earlyAttempt', 'earlySkip', 'assassinate'].includes(row.id)),
        ...game.players.filter(player => targetIds.has(player.id)).map(player => ({ id: 'player:' + player.id, text: name(player.id) + (ui.targetId === player.id ? ' · 已选目标' : '') }))];
    if (!rows.length) rows.push({ id: 'empty', text: '本局未开启专属法宝或当前尚未解锁。' });
  } else if (ui.overlay === 'more') {
    title = '法坛工具';
    rows = base.rows.filter(row => ['endGame', 'requestAbort', 'approveAbort', 'rejectAbort', 'chat', 'guide', 'rematch'].includes(row.id));
  } else {
    title = ui.overlay === 'result' ? '本局功果' : ui.overlay === 'report' ? `第${ui.reportMission}难 · 取经战报` : '取经战况';
    const rounds = ui.overlay === 'report' ? game.rounds.filter(item => item.mission === ui.reportMission) : game.rounds;
    rows = rounds.flatMap(item => [
      { id: 'replay:round:' + item.number, text: `第${item.mission}难 · 第${item.number}次组队\n领队：${name(item.captainId)}\n出征：${item.team.map(name).join('、')}` },
      ...(item.vote ? [{ id: 'replay:vote:' + item.number, text: `准行${item.vote.approvals} · 封驳${item.vote.rejections} · 旁观${item.vote.abstentions ?? 0} · ${item.vote.forced?'两流必发 · 强制出征':item.vote.passed ? '通过' : '流局'}` }] : []),
      ...((!room.settings.anonymousTeamVote||game.phase==='finished'||game.phase==='aborted')&&item.vote?.ballots?Object.entries(item.vote.ballots).map(([id,ballot])=>({id:'replay:ballot:'+item.number+':'+id,text:name(id)+' · '+(ballot==='abstain'?'旁观':ballot?'准行':'封驳')})):[]),
      ...(item.result ? [{ id: 'replay:mission:' + item.number, text: `任务${item.result.passed ? '成功' : '失败'} · ${item.result.masked?'迷雾隐藏牌数':'成功牌'+item.result.successes+' / 失败牌'+item.result.failures}` }] : []),
    ]);
    if (!rows.length) rows.push({ id: 'empty', text: '这一难尚无组队记录' });
    if (ui.overlay === 'result') rows.unshift(...base.rows.filter(row => row.id === 'result' || row.id.startsWith('revealed:') || row.id === 'rematch'));
  }
  const kind = ui.overlay === 'more' ? 'tools' : ui.overlay === 'result' ? 'history' : ui.overlay!;
  const underlay = gameUnderlay(base.web!.room!,user,now);
  return { title, rows, portrait, web: { page:'sheet',sheet:ui.overlay,targetId:ui.privateRoleVisible ? ui.targetId : undefined,background:ui.overlay==='guanyin-window'?'mirror':ui.overlay==='private-notice'?(ui.noticeKind==='jingu'?'dawn':'mirror'):ui.overlay==='identity'?'mirror':game.phase==='finished'?'dawn':'sword',backId:'overlayClose',underlay,
    document: {kind,remainingSeconds:game.guanyinEndsAt?Math.max(0,Math.ceil((Date.parse(game.guanyinEndsAt)-now)/1000)):GUANYIN_WINDOW_MS/1000,noticeKind:ui.noticeKind,modal:true,treasureTargetsExpanded:ui.treasureTargetsExpanded,game:{...base.web!.room!.game!,players:game.players.map(p=>({...room.members.find(m=>m.id===p.id),...p}))},...(brawlItems?{brawlItems,brawlIdentity:game.selfBrawl}:{}),...(ui.privateRoleVisible && ['identity','treasures','art','private-notice','guanyin-window'].includes(ui.overlay??'')?{self}:{}),user,
      ...(ui.overlay==='art'&&ui.privateRoleVisible&&game.selfBrawl?{brawlMode:true,brawlRoleId:game.selfBrawl.roleId}:{}),
      roleItem:ui.overlay==='art'&&ui.privateRoleVisible&&self&&!game.brawl?.enabled?getRoleGalleryItem(self.role,self.loyalGuardian,self.femaleDemon):undefined,
      missionChoice:ui.overlay==='mission'?ui.missionChoice:undefined,voteChoice:ui.overlay==='vote' ? ui.voteChoice : undefined,submitted:ui.overlay==='mission'?self?.missionVoted:ui.overlay==='vote' ? self?.teamVoted||voteSuppressed(game,user.id) : undefined,earlyHistoryExpanded:ui.earlyHistoryExpanded,reportMission:ui.reportMission,
      discussionOrder:game.phase==='discussion'?[...game.players].sort((a,b)=>a.seat-b.seat).map(p=>p.seat).join(game.rounds.at(-1)?.direction==='counterclockwise'?' ← ':' → '):undefined} } };

}

export function gameAction(room: RoomView, user: User, action: string, ui: Partial<GameUiState> = {}): Command | undefined {
  if (action.startsWith('treasure:guanyinPick:'))return room.game?.phase==='guanyin_window'&&room.game.self?.role==='guinevere'?gameAction(room,user,'treasure:guanyinMirror',{...ui,targetId:action.slice('treasure:guanyinPick:'.length)}):undefined;
  if (action === 'submitVote') return ui.voteChoice === undefined ? undefined : gameAction(room, user, ui.voteChoice === 'abstain' ? 'abstain' : ui.voteChoice ? 'approve' : 'reject', ui);
  if (action === 'submitMission') return ui.missionChoice === undefined ? undefined : gameAction(room, user, ui.missionChoice ? 'missionSuccess' : 'missionFail', ui);
  const game = room.game;
  if (!game || !game.players.some(player => player.id === user.id)) return undefined;
  const self = game.self;
  const round = game.rounds?.at(-1);
  let command: { type: Command['type']; payload: Command['payload'] } | undefined;
  if (action === 'passSpeakerTurn' || action === 'discussion:pass') command = { type: 'passSpeakerTurn', payload: {} };
  if (action.startsWith('togglePlayerMute:')) {
    const targetUserId = action.slice('togglePlayerMute:'.length);
    const muted = !room.game?.mutedPlayerIds?.includes(targetUserId);
    command = { type: 'togglePlayerMute', payload: { targetUserId, muted } };
  }
  if (action === 'confirmRole' && game.phase === 'role_reveal' && self && !self.confirmed) command = { type: 'confirmRole', payload: {} };
  const selection=filterTeamSelection(game,ui.selectedIds??[]);
  const team=missionTeamRules(game);
  const validDraft=!team.locked && selection.length<=team.max && new Set(selection).size===selection.length
    && (!team.requiredId || selection.includes(team.requiredId));
  const validWager=!ui.stakeWager || (canStake(game,user.id) && selection.includes(user.id));
  const brawlPayload=action.startsWith('brawl:')?brawlCommand(game,user.id,action,ui):undefined;
  if(brawlPayload)command={type:'brawlCommand',payload:brawlPayload};
  if (action === 'draft' && validDraft && ['role_reveal', 'proposing', 'discussion'].includes(game.phase) && game.captainId === user.id) command = { type: 'updateTeamDraft', payload: { playerIds: selection, direction: ui.direction ?? 'clockwise' } };
  if (action === 'propose' && validWager && validDraft && ['proposing', 'role_reveal'].includes(game.phase) && game.captainId === user.id && team.valid(selection)) command = { type: 'proposeTeam', payload: { ...(ui.stakeWager ? {militaryWager:true}:{}), playerIds: selection, direction: ui.direction ?? 'clockwise' } };
  if (action === 'startTeamVote' && game.phase === 'discussion' && (game.discussion?.mode!=='ordered'||game.discussion.step==='captain_summary') && game.captainId === user.id && round && team.valid(round.team)) command = { type: 'startTeamVote', payload: {} };
  if (game.phase === 'team_vote' && self && !self.teamVoted && !voteSuppressed(game,user.id) && ['approve', 'reject', 'abstain'].includes(action)) command = { type: 'teamVote', payload: { approve: action === 'abstain' ? 'abstain' : action === 'approve' } };
  if (game.phase === 'mission' && self && !self.missionVoted && round?.team.includes(user.id) && ['missionSuccess', 'missionFail'].includes(action) && (action !== 'missionFail' || self.team === 'red')) command = { type: 'missionVote', payload: { success: action === 'missionSuccess' } };
  if (ui.privateRoleVisible && self?.canDecideEarly && !['dealing', 'role_reveal', 'assassination', 'finished', 'aborted'].includes(game.phase)
    && (action === 'earlyAttempt' || action === 'earlySkip' && game.phase === 'early_window'))
    command = { type: 'earlyAssassinationDecision', payload: { attempt: action === 'earlyAttempt' } };
  if (action === 'assassinate' && ui.targetId && canAssassinate(game,user.id,ui.targetId)) command = { type: 'assassinate', payload: { targetId: ui.targetId } };
  const treasures = self?.treasures;
  if (action.startsWith('treasure:') && ui.privateRoleVisible && room.settings.treasuresEnabled && game.players.length >= 8 && self && treasures?.enabled && !treasures.disabledReason) {
    const targetId = ui.targetId;
    const validTarget = Boolean(targetId && game.players.some(player => player.id === targetId) && targetId !== user.id);
    if (action === 'treasure:tinStaff' && treasures.tinStaff?.available && validTarget && !self.merlinCandidates.includes(targetId!))
      command = { type: 'useTreasure', payload: { action: 'tinStaff', targetId: targetId! } };
    if (action === 'treasure:bambooLots' && treasures.bambooLots?.available)
      command = { type: 'useTreasure', payload: { action: 'bambooLots' } };
    if (action === 'treasure:savingHair' && treasures.savingHair?.available)
      command = { type: 'useTreasure', payload: { action: 'savingHair' } };
    if (action === 'treasure:guanyinMirror' && treasures.guanyinMirror?.available && validTarget && round?.team.includes(targetId!))
      command = { type: 'useTreasure', payload: { action: 'guanyinMirror', targetId: targetId! } };
    if(action==='treasure:guanyinSkip'&&treasures.guanyinMirror?.available&&game.phase==='guanyin_window')command={type:'useTreasure',payload:{action:'guanyinMirror',skip:true}};
    if(['treasure:heartProtect','treasure:heartSabotage'].includes(action)&&treasures.heartBell?.available&&validTarget&&treasures.heartBell.targetIds.includes(targetId!))command={type:'useTreasure',payload:{action:'heartBell',targetId:targetId!,advice:action==='treasure:heartProtect'?'protect':'sabotage'}};
    if (action === 'treasure:humanBag' && treasures.humanBag?.available && targetId && game.players.some(p=>p.id===targetId) && targetId !== game.captainId)
      command = { type: 'useTreasure', payload: { action: 'humanBag', targetId: targetId! } };
    if (action === 'treasure:jinguSeal' && treasures.jinguSeal?.available)
      command = { type: 'useTreasure', payload: { action: 'jinguSeal' } };
    if (action === 'treasure:bananaFan' && treasures.bananaFan?.available
      && (treasures.bananaFan.armed || !!targetId && getLiveMissionTeam(game).includes(targetId)))
      command = { type: 'useTreasure', payload: { action: 'bananaFan', armed: !treasures.bananaFan.armed,
        ...(!treasures.bananaFan.armed && targetId ? { targetId } : {}) } };
  }
  if (action === 'rematch' && (game.phase === 'finished' || game.phase === 'aborted') && room.hostId === user.id) command = { type: 'returnToLobby', payload: {} };
  if (action === 'requestAbort' && !game.abortPoll && !['finished', 'aborted'].includes(game.phase)) command = { type: 'requestAbort', payload: {} };
  if (action === 'endGame' && room.hostId === user.id && !['finished', 'aborted'].includes(game.phase)) {
    command = game.abortPoll ? { type: 'voteAbort', payload: { approve: true } } : { type: 'endGame', payload: {} };
  }
  if (room.hostId === user.id && game.abortPoll && !['finished', 'aborted'].includes(game.phase) && ['approveAbort', 'rejectAbort'].includes(action)) command = { type: 'voteAbort', payload: { approve: action === 'approveAbort' } };
  if (!command) return undefined;
  return { ...command, commandId: commandId(), expectedVersion: room.version } as Command;
}
