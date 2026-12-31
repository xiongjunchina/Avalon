import { canTransferHost } from '../../../packages/contracts/src/host-transfer';
import { TeamVoteStamp, useVoteStamp } from './TeamVoteStamp';
import { PrivateExtensions, ExtensionHistory } from './Extensions';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Command, GameView, Player, RoomView, RoundView } from '@avalon/contracts';
import { uuidToRtcUid } from '@avalon/contracts';
import {
  classicRolesFor,
  assignFemaleDemons,
  assignLoyalGuardians,
  failuresRequiredFor,
  BRAWL_ROLE_REGISTRY,
  BRAWL_PLAYER_CONFIG,
  BRAWL_ORDEAL_REGISTRY,
  BRAWL_MAX_REJECTIONS_BEFORE_FORCE,
  canCaptainStakeWager,
  getActiveOrdealId,
  missionTeamRules,
} from '@avalon/game-core';
import { BrawlPanel } from './BrawlPanel';
import { Emblem, PlayerAvatar, roleTeam, CloudFlourish, DragonPlinthDecor } from './Heraldry';
import { RolePortrait } from './RolePortrait';
import { WUYUE_MISSIONS, formatRoleName, getRoleGalleryItem, roleNames } from './roles';
import { DealCountdown } from './DealCountdown';
import { QuestMedallion } from './QuestMedallion';
import { BattleHistory } from './BattleRound';
import { BrawlReplayTimeline } from './BrawlReplayTimeline';
import { brawlActionLabel, brawlReplaySkills } from './brawl-replay-labels';
import { TeamVoteDialog } from './TeamVoteDialog';
import { GuanyinWindowDialog } from './GuanyinWindowDialog';
import { GuanyinResultDialog } from './GuanyinResultDialog';
import { TreasureModal } from './TreasureModal';
import { treasureAccess } from './treasure-access';
import { useGuanyinNotice } from './guanyin-notice';
import { usePrivateNotice } from './private-notice';
import { HeartBellDialog, heartBellNoticeKey } from './HeartBell';
import { MissionReportDialog } from './MissionReportDialog';
import { PartyBanner } from './PlayerToken';
import { Modal } from './Modal';
import { PlayerCardModal } from './PlayerCardModal';
import { IdentityDetails } from './IdentityDetails';
import { SeatMicBadge } from './SeatMicBadge';
import { AssassinationSword, SeatCornerBadges, SeatMetadataStrip } from './SeatMetadataStrip';
import { assassinationResult } from './assassination-result';
import type { VoiceState } from './agora-voice';
import type { EffectCue } from './audio-events';
import { assetUrl } from './deployment';
import { roundTableArtwork } from './web-arena-layout';
import { fitStableTableScene } from '../../../packages/contracts/src/table-layout/index.js';
import { CORE_ACTION_STYLE } from './core-action-style';
import { observeElementSizes } from './browser-support';
export { roleNames } from './roles';

const coreActionVariables = {
  '--core-action-height': `${CORE_ACTION_STYLE.height}px`,
  '--core-action-font-size': `${CORE_ACTION_STYLE.fontSize}px`,
  '--core-action-font-weight': CORE_ACTION_STYLE.fontWeight,
  '--core-action-radius': `${CORE_ACTION_STYLE.radius}px`,
  '--core-action-gap': `${CORE_ACTION_STYLE.gap}px`,
  '--core-action-padding-x': `${CORE_ACTION_STYLE.paddingX}px`,
} as CSSProperties;

const phaseNames: Record<GameView['phase'], string> = {
  dealing: '即将发牌',
  role_reveal: '查看身份',
  proposing: '队长组队',
  discussion: '真假论道',
  team_vote: '组队表决',
  guanyin_window: '宝镜决断',
  mission: '取经出征',
  early_window: '轮间确认中',
  assassination: '刺杀孙悟空',
  finished: '本局结束',
  aborted: '本局中断',
};

import { missionSizeLabel, reasons } from './game-presentation';

export function GamePanel({
  room,
  userId,
  disabled,
  connected,
  send,
  onOpenGuide,
  onOpenReplay,
  onSound,
  speakingUids,
  voiceState,
  voiceControls, onHoldTalk, micMode, speechClockOffset=0,
  onToggleMute,
  chatBubbles,
  onOpenChat,
  hasUnreadChat,
}: {
  room: RoomView;
  userId: string;
  disabled: boolean;
  connected: boolean;
  send: (action: Pick<Command, 'type' | 'payload'>) => void;
  onOpenGuide?: () => void;
  onOpenReplay?: (gameId: string) => void;
  onSound?: (cue: EffectCue) => void;
  speakingUids?: Set<number>;
  voiceState?: VoiceState;
  voiceControls?: ReactNode;
  onHoldTalk?:(pressed:boolean)=>void;
  micMode?:import('@avalon/contracts').MicMode;
  speechClockOffset?:number;
  onToggleMute?: () => void;
  chatBubbles?: Record<string, { text: string; expiresAt: number }>;
  onOpenChat?: () => void;
  hasUnreadChat?: boolean;
}) {
  const g = room.game!;
  const stamp = useVoteStamp(g, room.settings.rejectionScope, connected);
  const self = g.self;
  const speechEnd=Date.parse(g.discussion?.speakerEndsAt??'');
  const [tick,setTick]=useState(Date.now);
  const seconds=speechEnd?Math.max(0,Math.ceil((speechEnd-Math.max(tick,Date.now())-speechClockOffset)/1000)):0;
  const held=useRef(false);
  const release=()=>{if(held.current){held.current=false;onHoldTalk?.(false);}};
  const canTalk=micMode==='hold'&&voiceState?.status==='connected'&&!voiceState.deafened&&!voiceState.recovering&&seconds>0;
  useLayoutEffect(()=>{
    if(!canTalk){release();return;}
    window.addEventListener('blur',release);
    document.addEventListener('visibilitychange',release);
    return ()=>{
      window.removeEventListener('blur',release);
      document.removeEventListener('visibilitychange',release);
      release();
    };
  },[canTalk,speechEnd,userId]);
  useEffect(()=>{
    if(!speechEnd)return;
    const timer=setInterval(()=>setTick(Date.now()),500);
    return ()=>clearInterval(timer);
  },[speechEnd]);
  const round = g.rounds.at(-1);
  const ended = !!g.result;
  const arenaRef = useRef<HTMLDivElement>(null);
  const [{arenaWidth,openingHeight},setArena] = useState({arenaWidth:0,openingHeight:0});
  // Measure horizontal space only. Stage banners, browser chrome, scrolling,
  // role reveals and badge updates cannot feed a different seating plan back.
  useLayoutEffect(() => {
    const arena = arenaRef.current;
    if (!arena) return;
    const root=document.documentElement;
    const hadArenaClass=root.classList.contains('game-arena-page');
    root.classList.add('game-arena-page');
    const measure = () => {
      const width=arena.clientWidth;
      if(width)setArena(old=>old.arenaWidth===width?old:{arenaWidth:width,openingHeight:window.innerHeight});
    };
    measure();
    const resize = () => measure();
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize',resize);
    const stopObserving=observeElementSizes([arena],measure);
    let active=true;
    void document.fonts?.ready.then(()=>{if(active)measure();});
    return () => { active=false;stopObserving();if(!hadArenaClass)root.classList.remove('game-arena-page');window.removeEventListener('resize', resize);window.visualViewport?.removeEventListener('resize',resize); };
  }, [g.id, g.players.length, g.phase==='dealing']);
  const tableArtwork=roundTableArtwork();
  // Roster transport order is not the seating order. Keep physical seats
  // continuous clockwise even after reconnect/projection reorders players.
  const arenaPlayers=[...g.players].sort((a,b)=>a.seat-b.seat);
  const isBrawl = Boolean(g.brawl || room.settings.brawlModeEnabled);
  const replayActions = ended ? g.brawl?.replayTimeline?.map(action => {
    const actor = g.brawl?.playerStates?.[action.actorId];
    return { ...action, ...brawlActionLabel(action, g.revealedBrawlRoles?.[action.actorId] ?? actor?.roleId, actor?.bonusRoleId) };
  }) : undefined;
  const [identityOpen, setIdentityOpen] = useState(false);
  const [treasureOpen, setTreasureOpen] = useState(false);
  const [seatDetailsId, setSeatDetailsId] = useState<string>();
  const [resultDetails, setResultDetails] = useState<string>();
  const treasureEntry = treasureAccess(g, room.settings.treasuresEnabled);
  const guanyinNotice = useGuanyinNotice(g, userId, connected);
  const guanyinResult = self?.role === 'guinevere' ? self.treasures?.guanyinMirror?.result : undefined;
  const bellNotice = usePrivateNotice(heartBellNoticeKey(g, userId), connected);
  const bellMessage = self?.treasures?.incomingHeartBell;
  const privateNoticeVisible = guanyinNotice.visible || bellNotice.visible;
  const privateUnread = guanyinNotice.unread || bellNotice.unread;
  const privateResultPending = guanyinNotice.unread || privateNoticeVisible;
  const sendTreasure = (action: Pick<Command, 'type' | 'payload'>) => {
    if (action.type === 'useTreasure' && 'action' in action.payload && action.payload.action === 'guanyinMirror') {
      guanyinNotice.allowAutomatic();
    }
    send(action);
  };
  const openTreasure = () => {
    if (isBrawl) {
      setIdentityOpen(true);
      return;
    }
    if (!treasureEntry.canOpen || !connected) return;
    if (bellNotice.unread) { bellNotice.open(); return; }
    if (guanyinResult) { guanyinNotice.open(); return; }
    if (self?.role === 'guinevere' && g.phase === 'guanyin_window') { setGuanyinWindowDismissed(false); return; }
    setTreasureOpen(true);
  };
  const [historyOpen, setHistoryOpen] = useState(false);
  const [inspectMission, setInspectMission] = useState<number | null>(null);
  const team = missionTeamRules(g);
  const selected = (g.phase === 'discussion' ? round?.team ?? [] : g.draftTeam?.playerIds ?? [])
    .filter(team.eligible);
  const direction = g.phase === 'discussion' ? round?.direction ?? 'clockwise' : g.draftTeam?.direction ?? 'clockwise';
  const setSelected = (update: (ids: string[]) => string[]) => send({ type: 'updateTeamDraft', payload: { playerIds: update(selected).filter(team.eligible), direction } });
  const setDirection = (value: 'clockwise' | 'counterclockwise') => send({ type: 'updateTeamDraft', payload: { playerIds: selected, direction: value } });
  const [voteDismissed, setVoteDismissed] = useState(false);
  const [guanyinWindowDismissed, setGuanyinWindowDismissed] = useState(false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [blueFailWarning, setBlueFailWarning] = useState(false);
  const [target, setTarget] = useState('');
  const [abortConfirm, setAbortConfirm] = useState(false);
  const [stakeRequested, setMilitaryWager] = useState(false);
  useEffect(() => setMilitaryWager(false), [g.id, g.mission, g.phase, g.captainId, userId]);
  const [liveEventsOpen, setLiveEventsOpen] = useState(false);
  const completedMissions = g.rounds.filter(r => r.result);
  const lastCompletedRound = completedMissions.at(-1);
  const [missionReportRound, setMissionReportRound] = useState<RoundView | null>(null);
  const prevCompletedCountRef = useRef<number | null>(null);

  const jinguAllyId = self?.treasures?.jinguAllyId;
  const [dismissedJinguAllyId, setDismissedJinguAllyId] = useState<string | null>(null);
  const isJinguAlertOpen = Boolean(self?.role === 'percival' && jinguAllyId && dismissedJinguAllyId !== jinguAllyId);
  const chimePlayedRef = useRef<string | null>(null);

  useEffect(() => {
    if (isJinguAlertOpen && jinguAllyId && chimePlayedRef.current !== jinguAllyId) {
      chimePlayedRef.current = jinguAllyId;
      onSound?.('chime');
    }
  }, [isJinguAlertOpen, jinguAllyId, onSound]);

  useEffect(() => {
    if (prevCompletedCountRef.current === null) {
      prevCompletedCountRef.current = completedMissions.length;
      return;
    }
    if (completedMissions.length > prevCompletedCountRef.current && lastCompletedRound) {
      prevCompletedCountRef.current = completedMissions.length;
      setMissionReportRound(lastCompletedRound);
    }
  }, [completedMissions.length, lastCompletedRound]);

  const [discussionCooldown, setDiscussionCooldown] = useState(false);
  useEffect(() => {
    if (g.phase === 'discussion') {
      setDiscussionCooldown(true);
      const timer = setTimeout(() => setDiscussionCooldown(false), 900);
      return () => clearTimeout(timer);
    }
  }, [g.phase]);


  useEffect(() => {
    const hide = () => {
      if (document.visibilityState !== 'visible') { setIdentityOpen(false); setTreasureOpen(false); }
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);

  useEffect(() => {
    if (!connected) { setIdentityOpen(false); setTreasureOpen(false); }
  }, [connected]);

  useEffect(() => {
    if (privateNoticeVisible) {
      setIdentityOpen(false);
      setTreasureOpen(false);
      setHistoryOpen(false);
      setInspectMission(null);
    }
  }, [privateNoticeVisible]);

  useEffect(() => { setTreasureOpen(false); }, [g.id, userId]);

  const prevPhaseRef = useRef(g.phase);
  const autoRevealedGameIdRef = useRef<string | null>(null);

  useEffect(() => {
    setVoteDismissed(false);
    setGuanyinWindowDismissed(false);
    setChoice(null);
    setBlueFailWarning(false);
    setTarget('');
    setResultDetails(undefined);

    const justFinishedDealing = prevPhaseRef.current === 'dealing' && g.phase !== 'dealing';
    const isInitialReveal = g.phase === 'role_reveal' && autoRevealedGameIdRef.current !== g.id;

    if (room.settings.autoRevealRoleEnabled && (justFinishedDealing || isInitialReveal) && autoRevealedGameIdRef.current !== g.id) {
      autoRevealedGameIdRef.current = g.id;
      setIdentityOpen(true);
    } else if (prevPhaseRef.current !== g.phase) {
      setIdentityOpen(false);
    }

    prevPhaseRef.current = g.phase;
  }, [g.id, g.phase, round?.number, room.settings.autoRevealRoleEnabled]);

  const abortRequester = g.abortPoll?.requestedBy;
  useEffect(() => {
    setAbortConfirm(Boolean(abortRequester));
    if (abortRequester) {
      setIdentityOpen(false);
      setTreasureOpen(false);
      setHistoryOpen(false);
      setInspectMission(null);
    }
  }, [g.id, abortRequester, room.hostId, userId]);

  const name = (id: string) => {
    const p = g.players.find(p => p.id === id);
    return p ? `${p.seat} 号 ${p.nickname}${id === userId ? '（你）' : ''}` : '未知成员';
  };
  const names = (ids: string[]) => ids.map(name).join('、');
  const publicPlayers = g.players.map(p => ({ ...room.members.find(m => m.id === p.id), ...p }));
  const captain = g.captainId === userId;
  const captainPlayer = g.players.find(p => p.id === g.captainId);
  const size = team.max;
  const sizeLabel = missionSizeLabel(g);
  const modeIcon = isBrawl ? '⚔️' : '📜';
  const modeName = isBrawl ? '仙魔乱斗' : '经典模式';
  const isTeamCountValid = team.valid(g.phase === 'discussion' ? round?.team ?? [] : selected);
  const identityVisible = identityOpen && connected;
  const successes = g.rounds.filter(r => r.result?.passed).length;
  const failures = g.rounds.filter(r => r.result && !r.result.passed).length;
  const isForcedLaunchTurn = isBrawl && g.rejectionCount >= BRAWL_MAX_REJECTIONS_BEFORE_FORCE;
  const activeOrdealId = getActiveOrdealId(g.brawl?.ordeals, g.mission);
  const activeOrdeal = activeOrdealId ? BRAWL_ORDEAL_REGISTRY[activeOrdealId] : undefined;
  const isCelestialSwappedRound = team.locked;
  const canStakeWager = team.eligible(g.captainId) && canCaptainStakeWager({
    brawlEnabled: Boolean(g.brawl),
    mission: g.mission,
    ordeals: g.brawl?.ordeals,
    wager: g.brawl?.wager,
  });
  const militaryWager = stakeRequested && canStakeWager;
  const livePublicEvents = !ended && g.brawl?.events ? g.brawl.events : [];
  const brawlConfig = isBrawl ? BRAWL_PLAYER_CONFIG[g.players.length] : undefined;
  const roleList = classicRolesFor(g.players.length, g.rulesetVersion);
  const blueCount = brawlConfig
    ? brawlConfig.blueTotal
    : roleList.length > 0
      ? roleList.filter(r => roleTeam(r) === 'blue').length
      : Math.ceil(g.players.length * 0.6);
  const redCount = brawlConfig
    ? brawlConfig.redTotal
    : roleList.length > 0
      ? roleList.filter(r => roleTeam(r) === 'red').length
      : Math.max(0, g.players.length - blueCount);
  const effectivePhase: GameView['phase'] =
    g.phase === 'role_reveal' ? 'proposing' : g.phase;
  const assassinPlayer = g.assassinId ? g.players.find(p => p.id === g.assassinId) : undefined;

  const speakingOrder = () => {
    const start = g.players.findIndex(p => p.id === g.captainId);
    const delta = round?.direction === 'counterclockwise' ? -1 : 1;
    return g.players.map((_, i) => g.players[(start + delta * i + g.players.length) % g.players.length].id);
  };

  if (g.phase === 'dealing') {
    return (
      <DealCountdown
        deadline={g.dealEndsAt}
        serverTime={room.serverTime}
        connected={connected}
        onTick={() => onSound?.('tick')}
        settings={room.settings}
        rulesetVersion={g.rulesetVersion}
      />
    );
  }


  // Only compute and display team vote status during active team voting or immediately upon mission resolution.
  // CRITICAL FIX: During 'proposing' and 'discussion', no vote has taken place on the new proposed team.
  // Historical ballots from previous missions must NEVER bleed into the new proposal!
  const voteStatusMap: Record<string, { label: string; icon: string; className: string; text: string }> = {};

  if (!ended && effectivePhase === 'team_vote') {
    g.players.forEach(p => {
      const hasVotedInLiveVote = Boolean(g.teamVote?.votedIds?.includes(p.id));
      const liveBallot =
        !room.settings.anonymousTeamVote
          ? g.teamVote?.ballots?.[p.id]
          : undefined;
      if (liveBallot !== undefined) {
        voteStatusMap[p.id] = {
          className:
            liveBallot === 'abstain'
              ? 'chip-abstain'
              : liveBallot
                ? 'chip-approve'
                : 'chip-reject',
          label:
            liveBallot === 'abstain'
              ? '− 旁观'
              : liveBallot
                ? '✓ 准行'
                : '× 封驳',
          icon:
            liveBallot === 'abstain'
              ? '−'
              : liveBallot
                ? '✓'
                : '×',
          text:
            liveBallot === 'abstain'
              ? '旁观'
              : liveBallot
                ? '准行'
                : '封驳',
        };
      } else if (hasVotedInLiveVote) {
        voteStatusMap[p.id] = { className: 'chip-submitted', label: '已落印', icon: '▣', text: '已投' };
      } else {
        voteStatusMap[p.id] = { className: 'chip-pending', label: '⏳ 待落印', icon: '⏳', text: '待投' };
      }
    });
  } else if (!ended && effectivePhase === 'mission' && round?.vote?.ballots && !room.settings.anonymousTeamVote) {
    g.players.forEach(p => {
      const b = round.vote?.ballots?.[p.id];
      if (b !== undefined) {
        voteStatusMap[p.id] = {
          className:
            b === 'abstain'
              ? 'chip-abstain'
              : b
                ? 'chip-approve'
                : 'chip-reject',
          label:
            b === 'abstain'
              ? '− 旁观'
              : b
                ? '✓ 准行'
                : '× 封驳',
          icon:
            b === 'abstain'
              ? '−'
              : b
                ? '✓'
                : '×',
          text:
            b === 'abstain'
              ? '旁观'
              : b
                ? '准行'
                : '封驳',
        };
      }
    });
  }

  // Only this viewer's submission is known to this client; never infer other
  // mission cards from team ballots or their private success/failure choices.
  if (!ended && effectivePhase === 'mission' && self?.missionVoted) {
    voteStatusMap[userId] = {className:'chip-submitted',label:'任务牌已提交',icon:'▣',text:'任务牌已提交（牌型保密）'};
  }

  const revealedLoyalGuardians = g.revealedRoles
    ? assignLoyalGuardians(g.id, g.players, g.revealedRoles, g.rulesetVersion)
    : {};
  const revealedFemaleDemons = g.revealedRoles
    ? assignFemaleDemons(g.id, g.players, g.revealedRoles)
    : {};
  const assassination = assassinationResult(g, revealedLoyalGuardians, revealedFemaleDemons);

  // Count precisely the rows that are actually rendered. Status text belongs
  // to the complete horizontal card footprint, never over a neighbour's face.
  const arenaBadges=new Map(arenaPlayers.map(p=>{
    const badges:{className:string;text:string;title?:string;critical?:boolean}[]=[];
    const add=(condition:unknown,className:string,text:string,title?:string)=>{if(condition)badges.push({className,text,title,critical:!ended&&className==='badge-banned'});};
    const isCaptain=!ended&&g.phase!=='assassination'&&p.id===g.captainId;
    const isProposed=!ended&&(effectivePhase==='proposing'?selected.includes(p.id):['discussion','team_vote','guanyin_window','mission'].includes(effectivePhase)&&Boolean(round?.team.includes(p.id)));
    const nextCaptain=isCaptain&&effectivePhase==='early_window';
    const activeRestrictions=!ended&&g.phase!=='assassination';
    add(isCaptain,nextCaptain?'badge-next-captain':'badge-captain',nextCaptain?'候任领队':'👑 队长');
    add(isProposed,'badge-team',['guanyin_window','mission'].includes(effectivePhase)?'出征':'已选');
    add(self?.role==='percival'&&jinguAllyId===p.id,'badge-jingu-ally','📿 护法','取经护法同修（紧箍佛印自证，百分百纯正蓝方！）');
    add(activeRestrictions&&g.humanBagBannedPlayerId===p.id,'badge-banned','禁选','被收入后天人种袋，本轮禁选上车');
    add(activeRestrictions&&g.brawl?.zhizhuBannedTargetId===p.id,'badge-banned','结茧','被蜘蛛精盘丝结茧，当轮禁止入选车队');
    add(activeRestrictions&&g.brawl?.qingshiTuntianTargetId===p.id,'badge-banned','吞天','被青毛狮子怪大口吞天剔除，本难禁止入选车队');
    add(activeRestrictions&&g.brawl?.imprisonedTargetId===p.id,'badge-banned','镇压','被如来佛祖压入五行山，当轮禁选禁投');
    add(activeRestrictions&&g.brawl?.ordeals?.quicksandBannedPlayerId===p.id,'badge-banned','流沙','触发弱水流沙奇劫，本难禁止入选出征阵容');
    add(activeRestrictions&&g.brawl?.wager?.bannedMission===g.mission&&g.brawl.wager.bannedPlayerId===p.id,'badge-banned','罚禁','上一难军令状翻车受罚，本难全程禁止上车');
    add(activeRestrictions&&g.brawl?.yishanTargetId===p.id,'badge-banned','禁投','移山镇海，本轮禁止组队投票');
    add(!ended&&(g.brawl?.doubleVoteUserIds?.includes(p.id)||g.brawl?.doubleVoteUserId===p.id),'badge-team','双倍票','本次组队表决中拥有两票');
    add(!ended&&activeOrdealId==='selfless_captain'&&isCaptain&&['proposing','discussion'].includes(effectivePhase),'badge-banned','避嫌','触发舍己为公奇劫，队长本难不可自选上车');
    add(g.phase==='assassination'&&self?.role==='assassin'&&(g.selfBrawl?.dapengExcludedPlayerId===p.id||g.selfBrawl?.shituoExcludedPlayerId===p.id),'badge-banned','排除','已排除此人非齐天大圣');
    add(g.phase==='assassination'&&target===p.id,'badge-assassinated','锁定');
    add(assassination?.targetId===p.id,'badge-assassinated','被刺');
    const vote=voteStatusMap[p.id];
    if(vote)badges.push({className:vote.className,text:vote.label,title:vote.text});
    return [p.id,badges] as const;
  }));
  const fittedArena=arenaWidth?fitStableTableScene(g.players.length,{width:arenaWidth,compact:openingHeight<600}):undefined;
  const arenaScene=fittedArena?.scene;
  const seats=arenaScene?.positions;
  const arenaStyle=arenaScene?{
    '--arena-height':`${arenaScene.height}px`,
    '--seat-card-width':`${arenaScene.cardWidth}px`,
    '--table-art-width':`${arenaScene.table.width}px`,
    '--table-art-height':`${arenaScene.table.height}px`,
    '--table-art-left':`${arenaScene.table.x+arenaScene.table.width/2}px`,
    '--table-art-top':`${arenaScene.table.y+arenaScene.table.height/2}px`,
    '--table-art-rotation':`${arenaScene.table.rotation}deg`,
    '--arena-avatar-size':`${fittedArena.avatarSize}px`,
    '--arena-avatar-half':`${fittedArena.avatarSize/2}px`,
  } as React.CSSProperties:undefined;

  const canEditSeat = (id: string) => !team.locked && team.eligible(id)
    && !(id === team.requiredId && selected.includes(id));

  function handleSeatTap(playerId: string) {
    if (disabled) return;
    if (['proposing', 'discussion'].includes(effectivePhase) && captain) {
      if (!canEditSeat(playerId)) return;
      setSelected(ids =>
        ids.includes(playerId)
          ? ids.filter(id => id !== playerId)
          : ids.length < size
            ? [...ids, playerId]
            : ids
      );
      return;
    }
    if (g.phase === 'assassination' && self?.role === 'assassin' && playerId !== userId) {
      if (
        g.selfBrawl?.dapengExcludedPlayerId === playerId ||
        g.selfBrawl?.shituoExcludedPlayerId === playerId
      ) return;
      setTarget(prev => (prev === playerId ? '' : playerId));
      return;
    }
    if (room.id !== 'practice-room' && room.members.some(m => m.id === playerId)) {
      setSeatDetailsId(playerId);
    }
  }

  const missionRounds = inspectMission
    ? g.rounds.filter(r => r.mission === inspectMission)
    : [];
  const missionBallot = (
    <form
      className="mission-vote-form"
      onSubmit={e => {
        e.preventDefault();
        if (choice !== null) send({ type: 'missionVote', payload: { success: choice } });
      }}
    >
      <fieldset disabled={disabled} className="ballot-controls mission-vote-fieldset">
        <legend className="sr-only">私下选择任务牌，提交后不可更改</legend>

        <div className="mission-cards-pair">
          {/* Card 1: 任务成功 */}
          <button
            type="button"
            className={`mission-card core-action core-action-success card-success ${choice === true ? 'is-selected' : ''}`}
            onClick={() => {
              setChoice(true);
              setBlueFailWarning(false);
            }}
            aria-pressed={choice === true}
          >
            <div className="mission-card-inner">
              <strong className="mission-card-title">任务成功</strong>
            </div>
          </button>

          {/* Card 2: 任务失败 */}
          <button
            type="button"
            className={`mission-card core-action core-action-fail card-fail ${choice === false ? 'is-selected' : ''}`}
            onClick={() => {
              if (self?.team === 'blue') {
                setBlueFailWarning(true);
                setChoice(null);
              } else {
                setBlueFailWarning(false);
                setChoice(false);
              }
            }}
            aria-pressed={choice === false}
          >
            <div className="mission-card-inner">
              <strong className="mission-card-title">任务失败</strong>
            </div>
          </button>
        </div>

        <button
          type="submit"
          disabled={choice === null}
          aria-label="确认提交任务牌"
          className={`btn-primary-cta btn-dragon-cta core-action core-action-primary mission-submit-btn ${
            choice === false ? 'is-fail-btn' : ''
          }`}
        >
          <span className="btn-cloud-flourish left" aria-hidden="true"><CloudFlourish side="left" /></span>
          <span className="btn-cta-text">确认提交</span>
          <span className="btn-cloud-flourish right" aria-hidden="true"><CloudFlourish side="right" /></span>
        </button>
      </fieldset>
    </form>
  );

  return (
    <div className="game table-game-screen game-play-priority" style={{...coreActionVariables,
      '--stage-clearance':openingHeight>=800&&g.players.length<=8?'26px':openingHeight>=700?'14px':'8px',
    } as CSSProperties} data-sound="tap" data-phase={effectivePhase} data-player-count={g.players.length}>
      <div className="game-current-summary" aria-label="本轮任务摘要" data-voice={voiceControls ? voiceState?.status : undefined}>
        <span className={`game-mode-corner-badge ${isBrawl ? 'is-brawl' : 'is-classic'}`} aria-label="玩法模式">
          {voiceControls ? <><span aria-hidden="true">{modeIcon}</span>{modeName}</> : isBrawl ? '仙魔乱斗' : '经典推理'}
        </span>
        <strong>第 {g.mission} 难 · {sizeLabel} 人<span className="round-expedition">出征</span>
          {failuresRequiredFor(g.players.length, g.mission, isBrawl, g.rulesetVersion) >= 2 && <span className="current-two-fails"> · 需2败</span>}
        </strong>
        <span className="round-score" aria-label={`护经 ${successes} 比 ${failures} 群妖`}><span>护经 </span><b>{successes}:{failures}</b><span> 群妖</span></span>
        {voiceControls}
      </div>

      {/* 2. Hybrid Scheme A: Scheme 3 Ink Ribbon + Scheme 6 Captain & Team Formation Spotlight Banner */}
      <div className={`arena-phase-slot ${blueFailWarning&&g.phase==='mission'?'has-warning':''}`}>
      {ended && g.result ? (
        (() => {
          const myRevealedRole = g.revealedRoles?.[userId] ?? self?.role;
          const myLoyalGuardian = revealedLoyalGuardians[userId] ?? self?.loyalGuardian;
          const myBrawlRoleId = g.revealedBrawlRoles?.[userId] ?? g.brawl?.playerStates?.[userId]?.roleId;
          const myBrawlRole = myBrawlRoleId ? BRAWL_ROLE_REGISTRY[myBrawlRoleId] : undefined;
          const myRoleShortName = myBrawlRole?.name ?? (myRevealedRole
            ? getRoleGalleryItem(myRevealedRole, myLoyalGuardian, revealedFemaleDemons[userId] ?? self?.femaleDemon).name : '');
          const myTeam = myBrawlRole?.camp ?? (myRevealedRole ? roleTeam(myRevealedRole) : self?.team);
          const winnerTeam = g.result.winner;
          const isPersonalWin = winnerTeam && myTeam ? winnerTeam === myTeam : null;
          const targetRoleName = assassination?.targetRoleName;
          const fullReason = `${reasons[g.result.reason]}${assassination
            ? `，刺杀目标为 ${name(assassination.targetId)}${targetRoleName ? `（${targetRoleName}）` : ''}` : ''}。`;
          return (
            <section
              className={[
                'ended-hero-banner',
                isPersonalWin === true
                  ? 'outcome-victory'
                  : isPersonalWin === false
                    ? 'outcome-defeat'
                    : 'outcome-draw',
                winnerTeam === 'blue'
                  ? 'winner-blue'
                  : winnerTeam === 'red'
                    ? 'winner-red'
                    : '',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-live="polite"
            >
              <div className="ended-hero-top">
                <div className="ended-outcome-emblem" aria-hidden="true">
                  {isPersonalWin === true ? '🏆' : isPersonalWin === false ? '💔' : '⚖️'}
                </div>
                <div className="ended-outcome-titles">
                  <div className="ended-outcome-kicker">
                    {isPersonalWin === true
                      ? 'VICTORY · 你的阵营获胜'
                      : isPersonalWin === false
                        ? 'DEFEAT · 你的阵营落败'
                        : 'MATCH ABORTED · 本局中断'}
                  </div>
                  <h2 className="ended-outcome-headline">
                    {isPersonalWin === true
                      ? '本局胜利！'
                      : isPersonalWin === false
                        ? '本局失败'
                        : '本局不计胜负'}
                  </h2>
                </div>
                {myRevealedRole && (
                  <div className={`ended-my-role-pill team-${myTeam}`}>
                    <span>我的{myTeam === 'blue' ? '蓝方' : '红方'}底牌</span>
                    <strong title={myBrawlRole?.fullName ?? formatRoleName(myRevealedRole, myLoyalGuardian, revealedFemaleDemons[userId] ?? self?.femaleDemon)}>
                      {myRoleShortName}
                    </strong>
                  </div>
                )}
              </div>

              <div className="ended-verdict-strip">
                <span
                  className={`ended-winner-tag ${
                    winnerTeam === 'blue'
                      ? 'tag-blue'
                      : winnerTeam === 'red'
                        ? 'tag-red'
                        : 'tag-neutral'
                  }`}
                >
                  {winnerTeam
                    ? winnerTeam === 'blue'
                      ? '🛡️ 蓝方获胜'
                      : '🗡️ 红方获胜'
                    : '⚖️ 未分胜负'}
                </span>
                {assassination ? (
                  <p className="ended-verdict-reason assassination-verdict">
                    <span>{assassination.actor}</span>{' '}
                    <b>{assassination.verb}</b>{' '}
                    <span data-team={assassination.targetTeam}>{assassination.target}</span>
                  </p>
                ) : <p className="ended-verdict-reason">{reasons[g.result.reason]}。</p>}
                {assassination && <button type="button" className="ended-result-details-trigger"
                  aria-label="查看结局详情" onClick={()=>setResultDetails(fullReason)}>详情 ›</button>}
              </div>

            </section>
          );
        })()
      ) : g.phase === 'assassination' ? (
        <section className="assassination-compact-banner" aria-live="polite">
          <strong className="assassination-actor">
            🗡️ 红孩儿：{assassinPlayer ? `${assassinPlayer.seat}号 ${assassinPlayer.nickname}` : '身份同步中'}
          </strong>
          <span>{g.assassinationMode === 'early' ? '提前刺杀' : '终局刺杀'} · {self?.role === 'assassin'
            ? '点击玩家选择目标，再确认刺杀孙悟空'
            : '正在选择孙悟空目标，请等待刺杀结果'}</span>
        </section>
      ) : (
        (() => {
          const captainPlayer = g.players.find(p => p.id === g.captainId);
          const activeTeamIds =
            effectivePhase === 'proposing'
              ? selected
              : ['discussion', 'team_vote', 'mission'].includes(effectivePhase) && round
                ? round.team
                : [];

          const statusText =
            effectivePhase === 'proposing'
              ? '正在点将'
              : effectivePhase === 'discussion'
                ? '真假论道'
                : effectivePhase === 'team_vote'
                  ? `表决中 (${g.progress.teamVotes}/${g.players.length})`
                  : effectivePhase === 'mission'
                    ? `出征中 (${g.progress.missionVotes}/${activeTeamIds.length})`
                    : phaseNames[effectivePhase];

          return (
            <div className="scheme3-middle-zone">
              <h2 className="sr-only" aria-live="polite">
                {phaseNames[effectivePhase]}
              </h2>
              {/* Slim Game Status Bar (Lightweight Ink-and-Gold Ribbon) */}
              <div className="slim-game-status-bar" role="status">
                <span className="slim-status-ornament left" aria-hidden="true">
                  <CloudFlourish side="left" />
                </span>
                <div className="slim-status-content">
                  {effectivePhase === 'proposing' ? (
                    <p className="slim-status-text">
                      <span className="slim-status-captain">
                        👑 队长【{captainPlayer ? `${captainPlayer.seat}号 ${captainPlayer.nickname}` : ''}】
                      </span>
                      <span className="slim-status-divider">·</span>
                      <span className="slim-status-phase">
                        {isTeamCountValid ? (
                          <strong className="text-gold">已选齐 {selected.length} 人 · 待提交预选</strong>
                        ) : (
                          <>正在点将（已选 <strong>{selected.length}</strong>/{sizeLabel} 人）</>
                        )}
                      </span>
                    </p>
                  ) : effectivePhase === 'discussion' ? (
                    <p className="slim-status-text">
                      <span className="slim-status-captain">
                        🗣️ 论道中【{captainPlayer ? `${captainPlayer.seat}号 ${captainPlayer.nickname}` : ''}】
                      </span>
                      <span className="slim-status-divider">·</span>
                      <span className="slim-status-phase">阵容 {activeTeamIds.length}/{sizeLabel} 人</span>
                    </p>
                  ) : effectivePhase === 'team_vote' ? (
                    <p className="slim-status-text">
                      <span className="slim-status-captain">⚖️ 出征表决</span>
                      <span className="slim-status-divider">·</span>
                      <span className="slim-status-phase">
                        已投 <strong>{g.progress.teamVotes}</strong>/{g.players.length} 人
                      </span>
                    </p>
                  ) : effectivePhase === 'mission' ? (
                    <p className="slim-status-text">
                      <span className="slim-status-captain">⚔️ 取经出征中</span>
                      <span className="slim-status-divider">·</span>
                      <span className="slim-status-phase">
                        已出牌 <strong>{g.progress.missionVotes}</strong>/{activeTeamIds.length} 人
                      </span>
                    </p>
                  ) : (
                    <p className="slim-status-text">
                      候任领队 <strong>{captainPlayer?.nickname ?? ''}</strong> · {phaseNames[effectivePhase]}
                    </p>
                  )}
                </div>
                <span className="slim-status-ornament right" aria-hidden="true">
                  <CloudFlourish side="right" />
                </span>
              </div>
            </div>
          );
        })()
      )}

      {g.bananaFanNotice && (
        <div className="table-banana-fan-banner" role="alert">
          <span>🌪️ {g.bananaFanNotice}</span>
        </div>
      )}
      {blueFailWarning && g.phase==='mission' && <div className="mission-blue-warning" role="alert">蓝方只能出成功牌，不可出失败牌</div>}
      </div>

      {/* 3. The same public seating plan remains mounted through every stage. */}
      {(() => {
        const renderSeat = (p: Player, flank: 'left' | 'right', style?: React.CSSProperties) => {
          const member = room.members.find(m => m.id === p.id);
          const isCaptain = !ended && g.phase !== 'assassination' && p.id === g.captainId;
          const isProposed =
            !ended &&
            (effectivePhase === 'proposing'
              ? selected.includes(p.id)
              : ['discussion', 'team_vote', 'guanyin_window', 'mission'].includes(effectivePhase) && Boolean(round?.team.includes(p.id)));
          const isTargeted =
            g.phase === 'assassination' && target === p.id;
          const isActionSelect =
            (['proposing', 'discussion'].includes(effectivePhase) && captain && canEditSeat(p.id)) ||
            (g.phase === 'assassination' && self?.role === 'assassin' && p.id !== userId);
          const resultHost = ended && room.id !== 'practice-room' && room.hostId === p.id;
          const canTapSeat =
            !disabled &&
            (isActionSelect || (room.id !== 'practice-room' && Boolean(member) && !(['proposing', 'discussion'].includes(effectivePhase) && captain) && !(g.phase === 'assassination' && self?.role === 'assassin')));
          const revealedRole = ended && g.revealedRoles ? g.revealedRoles[p.id] : undefined;
          const revealedBrawlRoleId = ended ? (g.revealedBrawlRoles?.[p.id] ?? g.brawl?.playerStates?.[p.id]?.roleId) : undefined;
          const revealedBrawlRole = revealedBrawlRoleId ? BRAWL_ROLE_REGISTRY[revealedBrawlRoleId] : undefined;
          const revealedRoleName = revealedBrawlRole
            ? revealedBrawlRole.name
            : revealedRole
              ? formatRoleName(revealedRole, revealedLoyalGuardians[p.id], revealedFemaleDemons[p.id])
              : undefined;
          const revealedRoleShortName = revealedBrawlRole?.name ?? (revealedRole
            ? getRoleGalleryItem(revealedRole, revealedLoyalGuardians[p.id], revealedFemaleDemons[p.id]).name : undefined);
          const revealedTeam = revealedBrawlRole ? revealedBrawlRole.camp : (revealedRole ? roleTeam(revealedRole) : undefined);
          const isWinnerSeat =
            ended && Boolean(g.result?.winner && revealedTeam && g.result.winner === revealedTeam);
          const isDapengExcluded =
            g.phase === 'assassination' &&
            self?.role === 'assassin' &&
            (g.selfBrawl?.dapengExcludedPlayerId === p.id ||
              g.selfBrawl?.shituoExcludedPlayerId === p.id);

          const pRtcUid = uuidToRtcUid(p.id);
          const isSpeaking = Boolean(speakingUids?.has(pRtcUid));

          return (
            <div
              key={p.id}
              role={canTapSeat ? 'button' : undefined}
              tabIndex={canTapSeat ? 0 : undefined}
              aria-label={`${p.seat}号 ${p.nickname}${resultHost ? '，房主' : ''}${isCaptain ? '，队长' : ''}${isProposed ? '，已入阵' : ''}${isTargeted ? '，已锁定' : ''}`}
              aria-pressed={canTapSeat ? isProposed || isTargeted : undefined}
              onClick={() => canTapSeat && handleSeatTap(p.id)}
              onKeyDown={e => {
                if (canTapSeat && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  handleSeatTap(p.id);
                }
              }}
              style={style}
              data-player-id={p.id}
              className={[
                'table-seat-card',
                'flank-seat-card',
                flank === 'left' ? 'flank-seat-left' : 'flank-seat-right',
                p.id === userId ? 'is-me' : '',
                isCaptain ? 'is-captain' : '',
                isCaptain && stamp?.captainId === p.id ? 'vote-handover' : '',
                isProposed ? 'is-on-team' : '',
                isTargeted ? 'is-targeted' : '',
                canTapSeat ? 'is-interactive' : '',
                ended ? 'is-ended-card' : '',
                revealedTeam ? `is-revealed-${revealedTeam}` : '',
                isWinnerSeat ? 'is-winner-seat' : '',
                isDapengExcluded ? 'is-dapeng-excluded' : '',
                !ended && member?.online === false ? 'is-offline' : '',
                isSpeaking ? 'seat-is-speaking' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {/* Floating Chat Bubble */}
              {chatBubbles?.[p.id] && (
                <div className="seat-chat-bubble-anchor">
                  <div className="seat-chat-bubble">{chatBubbles[p.id].text}</div>
                </div>
              )}
              {/* 1. Avatar Container */}
              <div className={`flank-avatar-wrap ${isSpeaking ? 'is-speaking' : ''}`}>
                {isSpeaking && (
                  <span className="seat-speaking-ring" aria-hidden="true" />
                )}
                {(isProposed || isCaptain || (self?.role === 'percival' && jinguAllyId === p.id)) && (
                  <span
                    className={`seat-aura-ring ${isProposed ? 'aura-cyan' : 'aura-gold'}`}
                    aria-hidden="true"
                  />
                )}
                <div className={`seat-card-avatar ${isSpeaking ? 'speaking-avatar' : ''}`}>
                  {revealedBrawlRole ? (
                    <img
                      src={assetUrl(`/art/roles/${revealedBrawlRole.artPrefix}-160.webp?v=brawl-art-v3`)}
                      alt={revealedBrawlRole.name}
                      className="brawl-revealed-seat-img"
                      width={160}
                      height={160}
                    />
                  ) : revealedRole ? (
                    <RolePortrait role={revealedRole} loyalGuardian={revealedLoyalGuardians[p.id]} femaleDemon={revealedFemaleDemons[p.id]} size="mini" />
                  ) : (
                    <PlayerAvatar
                      avatar={member?.avatar}
                      avatarUrl={member?.avatarUrl}
                      wechatAvatarUrl={member?.wechatAvatarUrl}
                      fallbackKind="cards"
                    />
                  )}
                </div>
                <span
                  className={`seat-online-dot ${member?.online === false ? 'is-offline' : 'is-online'}`}
                  title={member?.online === false ? '离线' : '在线'}
                />
                {resultHost && <span className="result-host-badge">房主</span>}
                <SeatCornerBadges items={arenaBadges.get(p.id)!.map((badge,index)=>({...badge,key:String(index)}))} avatarSize={fittedArena?.avatarSize??44}/>
                {assassination?.targetId === p.id && <AssassinationSword/>}
                <SeatMicBadge
                  playerId={p.id}
                  userId={userId}
                  voiceChatEnabled={room.settings.voiceChatEnabled}
                  voiceState={voiceState}
                  onToggleMute={p.id === userId ? onToggleMute : undefined}
                />
              </div>

              {/* 2. Horizontal Capsule Nameplate */}
              <div className="flank-nameplate" {...(room.hostId===userId && room.id!=='practice-room' && p.id!==userId && !ended ? {
                title:'查看仙友名片与控麦',role:'button',tabIndex:0,style:{pointerEvents:'auto' as const,cursor:'pointer'},
                onClick:(event:React.MouseEvent)=>{event.stopPropagation();setSeatDetailsId(p.id);},
                onKeyDown:(event:React.KeyboardEvent)=>{
                  if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();setSeatDetailsId(p.id);}
                },
              }:{})}>
                <span className="flank-seat-num">{p.seat}号</span>
                <span className="flank-name-sep">·</span>
                <span className="flank-nickname" title={name(p.id)}>
                  {p.nickname}
                </span>
                {p.id === userId && <span className="flank-me-pill">我</span>}
              </div>
              <SeatMetadataStrip key={`${g.id}:${p.id}`} label={`${p.seat}号身份与状态`}
                items={[
                  ...(ended&&revealedRoleName?[{key:'role',className:`ended-seat-role-pill team-${revealedTeam??'blue'}`,text:revealedRoleShortName??revealedRoleName,title:revealedRoleName}]:[]),
                  ...arenaBadges.get(p.id)!.map((badge,index)=>({...badge,key:`${badge.className}-${index}`,className:`seat-badge ${badge.className}`})),
                ]} onDetails={()=>setSeatDetailsId(p.id)}/>

              {/* Hidden interactive prompt for screen-readers & test assertions */}
              <div className="seat-card-bottom sr-only">
                {isProposed && <span className="seat-chip chip-team">已入阵</span>}
                {canTapSeat && (
                  <span className="seat-chip chip-hint">
                    {effectivePhase === 'proposing'
                      ? (isProposed ? '移出阵容' : '点击上车')
                      : effectivePhase === 'discussion'
                        ? (isProposed ? '移出阵容' : '点击入阵')
                        : g.phase === 'assassination'
                          ? '🎯 刺杀'
                          : ''}
                  </span>
                )}
                {revealedRoleName ? (
                  <span className={`revealed-role allegiance-${revealedTeam ?? 'blue'}`}>
                    {revealedTeam === 'blue' ? '🛡️ ' : '🗡️ '}
                    {revealedRoleName}
                  </span>
                ) : isTargeted ? (
                  <span className="seat-chip chip-target">
                    🗡️ 目标
                  </span>
                ) : null}
              </div>
            </div>
          );
        };

        return (
          <div
            className={`table-seats-grid ${
              g.players.length > 10 ? 'grid-12' : g.players.length > 8 ? 'grid-10' : 'grid-8'
            } altar-dual-flank-arena scheme-a-stage ${
              ended ? 'is-ended-grid' : g.phase === 'assassination' ? 'is-assassin-picker-grid' : ''
            }`}
            data-player-count={g.players.length}
            data-orbit-layout={arenaScene?'perspective':'pending'}
            data-orbit-orientation={arenaScene?'tilted':'landscape'}
            aria-label="对局座位表"
            ref={arenaRef}
            style={arenaStyle}
          >
            <div className="scheme-a-main-arena circular-ring-arena">
              {/* A tilts only the B painting; every player card stays horizontal. */}
              <div className="pantao-celestial-table-bg" aria-hidden="true"
                data-table-entity={arenaScene?.table.entityPolygon?JSON.stringify({polygon:arenaScene.table.entityPolygon,orbitWidth:arenaScene.orbit.width,entityWidthRatio:arenaScene.table.entityWidthRatio}):undefined}>
                <picture className="pantao-celestial-table-picture">
                  <source srcSet={assetUrl(tableArtwork.webp)} type="image/webp" />
                  <img
                    src={assetUrl(tableArtwork.png)}
                    alt=""
                    className="pantao-celestial-table-img"
                    loading="eager"
                    decoding="async"
                  />
                </picture>
              </div>

              {stamp && arenaScene && <TeamVoteStamp key={stamp.key} stamp={stamp} scene={arenaScene} width={arenaWidth} />}
              {arenaPlayers.map((p, idx) => {
                const position = seats?.[idx];
                return renderSeat(p, position?.flank??'left', position?{
                  left: `${position.left}%`,
                  top: `${position.top}%`,
                  '--arena-card-height':arenaScene?`${arenaScene.cardHeights[idx]}px`:undefined,
                } as React.CSSProperties:undefined);
              })}
            </div>
          </div>
        );
      })()}

      {ended && <div className="ended-result-actions-bar" aria-label="再开一局与复盘">
        {room.hostId === userId ? <button disabled={disabled} className="btn-replay-restart"
          onClick={() => send({type:'returnToLobby',payload:{}})}>返回等待，再开一局</button>
          : <p className="ended-waiting-host-pill">等待房主返回等待区</p>}
        {onOpenReplay && <button type="button" className="btn-replay-history secondary"
          onClick={() => onOpenReplay(g.id)}>查看完整复盘</button>}
        <div className="dock-utility-row ended-utility-links">
          {self && <button type="button" className="secondary tool-pill dock-utility-btn treasure-trigger-btn" disabled={!connected || (!isBrawl && !treasureEntry.canOpen)} onClick={() => isBrawl ? setIdentityOpen(true) : openTreasure()}>法宝</button>}
          <button type="button" className="secondary tool-pill dock-utility-btn history-trigger-btn" data-sound="page" onClick={() => setHistoryOpen(v => !v)}>取经录</button>
          {onOpenGuide && <button type="button" className="secondary tool-pill dock-utility-btn guide-trigger-btn" onClick={onOpenGuide}>识妖谱</button>}
        </div>
      </div>}

      {/* 4. Bottom Dynamic Action Dock */}
      {!ended && <div className="table-action-dock">
        {effectivePhase === 'proposing' &&
          (captain ? (
            <form
              className="dock-panel dock-propose-form"
              onSubmit={e => {
                e.preventDefault();
                send({
                  type: 'proposeTeam',
                  payload: {
                    playerIds: selected,
                    direction,
                    ...(isBrawl && militaryWager && canStakeWager ? { militaryWager: true } : {}),
                  },
                });
              }}
            >
              <fieldset disabled={disabled} className="dock-propose-fieldset">
                <legend className="dock-rule-hint">
                  —◇ {isForcedLaunchTurn ? '🔥 流局满 2 次 · 本轮强制发车（跳过表决）' : '点击头像选人 · 预选阵容后进入论道'} ◇—
                </legend>
                {isBrawl && canStakeWager && (
                  <label className={`wager-toggle-row ${militaryWager ? 'is-checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={militaryWager}
                      onChange={e => setMilitaryWager(e.target.checked)}
                    />
                    <span>
                      📜 <strong>立军令状</strong>（须亲征：成功获天眼查验，翻车下难禁上车）
                      {militaryWager && !selected.includes(userId) && (
                        <em className="wager-self-warn"> · 请先选中自己</em>
                      )}
                    </span>
                  </label>
                )}
                <div className="team-picker sr-only">
                  {g.players.map(p => (
                    <label className="choice" key={p.id}>
                      <input
                        type="checkbox"
                        checked={selected.includes(p.id)}
                        disabled={!canEditSeat(p.id) || !selected.includes(p.id) && selected.length >= size}
                        onChange={e =>
                          setSelected(ids =>
                            e.target.checked ? [...ids, p.id] : ids.filter(id => id !== p.id)
                          )
                        }
                      />
                      {name(p.id)}
                    </label>
                  ))}
                </div>
                <div className="dock-inline-controls">
                  <button
                    type="button"
                    className="btn-direction-toggle core-action core-action-secondary"
                    data-sound="tap"
                    aria-label={`发言方向：${direction === 'clockwise' ? '顺时针' : '逆时针'}，点击切换`}
                    onClick={() => setDirection(direction === 'clockwise' ? 'counterclockwise' : 'clockwise')}
                  >
                    {direction === 'clockwise' ? '顺时针发言' : '逆时针发言'}
                  </button>
                  <button
                    type="submit"
                    data-sound="confirm"
                    disabled={disabled || !isTeamCountValid || (isBrawl && militaryWager && !selected.includes(userId))}
                    className="btn-primary-cta btn-dragon-cta core-action core-action-primary"
                  >
                    <span className="btn-cloud-flourish left" aria-hidden="true"><CloudFlourish side="left" /></span>
                    <span className="btn-cta-text">
                      {isTeamCountValid
                        ? `${isBrawl && militaryWager ? '📜 立状预选' : '预选阵容'} (${selected.length}/${sizeLabel})`
                        : `待选队员 (${selected.length}/${sizeLabel})`}
                    </span>
                    <span className="btn-cloud-flourish right" aria-hidden="true"><CloudFlourish side="right" /></span>
                  </button>
                </div>
              </fieldset>
            </form>
          ) : (
            <div className="dock-panel dock-panel-waiting">
              <div className="dock-waiting-hero">
                <span className="dock-waiting-icon" aria-hidden="true">⏳</span>
                <div className="dock-waiting-body">
                  <strong className="dock-waiting-title">候任静观 · 正在点将</strong>
                  <p className="dock-waiting-desc">
                    等待领队 <strong>{captainPlayer?.nickname}</strong> 钦点同行人，方案实时同步
                  </p>
                </div>
              </div>
            </div>
          ))}

        {g.phase === 'discussion' && (
          <div className="dock-panel">
            {g.discussion?.mode === 'ordered' ? (
              (() => {
                const isSpeaker = g.discussion.speakerId === userId;
                const speakerPlayer = g.players.find(p => p.id === g.discussion?.speakerId);
                const stepLabel = g.discussion.step === 'captain_intro' ? '领队陈述' : g.discussion.step === 'member_speech' ? '仙友依次论道' : '领队总结';
                return (
                  <>
                    <p className="dock-rule-hint">
                      —◇ 麦序论道 · {stepLabel} ◇—
                    </p>
                    <p className="dock-compact-text">
                      {speechEnd?<>{speakerPlayer?.seat}号 {speakerPlayer?.nickname} · 剩余 {seconds} 秒</>:'发言已结束，等待领队补选阵容'}
                    </p>
                    {isSpeaker ? <div className="ptt-ordered-bar" style={{display:'flex',gap:8,justifyContent:'center',alignItems:'center'}}>
                      {onHoldTalk && speechEnd>0 && <button type="button" disabled={!canTalk}
                        className={`ptt-jade-c-btn ${voiceState && !voiceState.muted && voiceState.status === 'connected' ? 'is-talking' : ''}`}
                        style={{touchAction:'none',userSelect:'none',flex:'1.55 1 0%'}}
                        onContextMenu={e=>e.preventDefault()}
                        onPointerDown={e=>{
                          if(!canTalk||!e.isPrimary||e.button!==0)return;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          held.current=true;onHoldTalk(true);
                        }}
                        onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onBlur={release}
                        onKeyDown={e=>{if(canTalk&&!e.repeat&&(e.key===' '||e.key==='Enter')){e.preventDefault();held.current=true;onHoldTalk(true);}}}
                        onKeyUp={e=>{if(e.key===' '||e.key==='Enter')release();}}>
                        <span className="ptt-waves left" aria-hidden="true"><i/><i/><i/></span>
                        <span className="ptt-mic-label">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="9" y="2" width="6" height="11" rx="3" fill="currentColor"/>
                            <path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="8" y1="22" x2="16" y2="22"/>
                          </svg>
                          {micMode==='listen'?'已限制发言':voiceState?.status!=='connected'?'请先加入语音':voiceState.deafened?'请恢复收听':voiceState.muted?'按住发言':'松开闭麦'}
                        </span>
                        <span className="ptt-waves right" aria-hidden="true"><i/><i/><i/></span>
                      </button>}
                      {g.discussion.step === 'captain_summary' ? (
                        <button
                          disabled={disabled || !isTeamCountValid}
                          className="btn-primary-cta btn-dragon-cta core-action core-action-primary ptt-pass-pill"
                          style={{flex:'1 1 0%'}}
                          onClick={() => send({ type: 'startTeamVote', payload: {} })}
                        >
                          <span className="btn-cloud-flourish left" aria-hidden="true"><CloudFlourish side="left" /></span>
                          <span className="btn-cta-text">锁定并开启投票</span>
                          <span className="btn-cloud-flourish right" aria-hidden="true"><CloudFlourish side="right" /></span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="secondary tool-pill core-action ptt-pass-pill"
                          style={{flex:'1 1 0%'}}
                          disabled={disabled}
                          data-sound="tap"
                          onClick={() => send({ type: 'passSpeakerTurn', payload: {} })}
                        >
                          提前过麦
                        </button>
                      )}
                    </div> : (
                      <div className="dock-waiting-hero">
                        <span className="dock-waiting-icon" aria-hidden="true">🎙️</span>
                        <div className="dock-waiting-body">
                          <strong className="dock-waiting-title">{speechEnd?speakerPlayer?.seat+'号 '+speakerPlayer?.nickname+' 正在发言':'等待锁定阵容'}</strong>
                          <p className="dock-waiting-desc">当前为麦序独占发言，其他仙友请静听。发言完毕或提前交接后自动流转。</p>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()
            ) : (
              <>
                {captain && (
                  <p className="dock-rule-hint">
                    —◇ {isForcedLaunchTurn
                        ? '🔥 流局已满 2 次 · 本轮跳过表决，论道完毕后强制发车'
                        : '众仙论道中 · 领队仍可点击头像微调阵容 · 全员陈述完毕后开启投票'} ◇—
                  </p>
                )}
                <p className="dock-compact-text" aria-label={`发言顺序：${names(speakingOrder())}`}>
                  {round?.militaryWager ? '📜 领队已立军令状亲征 · ' : ''}论道发言顺序：{speakingOrder().map(id => g.players.find(p => p.id === id)?.seat).join(' ➔ ')}
                </p>
                {captain && (
                  <button
                    type="button"
                    className="secondary tool-pill core-action"
                    disabled={disabled || !round}
                    data-sound="tap"
                    onClick={() => send({ type: 'updateTeamDraft', payload: { playerIds: selected, direction: (round?.direction ?? direction) === 'clockwise' ? 'counterclockwise' : 'clockwise' } })}
                  >
                    {(round?.direction ?? direction) === 'clockwise' ? '顺时针发言' : '逆时针发言'}
                  </button>
                )}
                {captain ? (
                  <button
                    disabled={disabled || !isTeamCountValid || discussionCooldown}
                    className="btn-primary-cta btn-dragon-cta core-action core-action-primary"
                    onClick={() => send({ type: 'startTeamVote', payload: {} })}
                  >
                    <span className="btn-cloud-flourish left" aria-hidden="true"><CloudFlourish side="left" /></span>
                    <span className="btn-cta-text">
                      {discussionCooldown
                        ? '进入论道发言中…'
                        : isTeamCountValid
                        ? (isForcedLaunchTurn ? '🔥 强制发车 · 直接出征' : '已确认阵容 · 开启投票')
                        : `待补全人选（${selected.length}/${sizeLabel}）`}
                    </span>
                    <span className="btn-cloud-flourish right" aria-hidden="true"><CloudFlourish side="right" /></span>
                  </button>
                ) : (
                  <div className="dock-waiting-hero">
                    <span className="dock-waiting-icon" aria-hidden="true">🗣️</span>
                    <div className="dock-waiting-body">
                      <strong className="dock-waiting-title">领队已完成预选 · 请按论道顺序发言</strong>
                      <p className="dock-waiting-desc">
                        领队 <strong>{captainPlayer?.nickname}</strong> 已完成本轮阵容预选。请众仙按发言顺序依次陈述，发言完毕后由领队开启投票
                      </p>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {g.phase === 'team_vote' && (
          <div className="dock-panel">
            <button className="btn-primary-cta btn-dragon-cta core-action core-action-primary" onClick={() => setVoteDismissed(false)}>
              <span className="btn-cloud-flourish left" aria-hidden="true"><CloudFlourish side="left" /></span>
              <span className="btn-cta-text">🗳️ 打开组队表决 · {g.progress.teamVotes}/{g.players.length} 已投</span>
              <span className="btn-cloud-flourish right" aria-hidden="true"><CloudFlourish side="right" /></span>
            </button>
          </div>
        )}

        {g.phase === 'guanyin_window' && (
          <div className="dock-panel guanyin-dock-panel">
            {self?.role === 'guinevere' ? (
              <div className="dock-guanyin-active">
                <button
                  type="button"
                  className="btn-primary-cta btn-dragon-cta core-action core-action-primary"
                  onClick={() => setGuanyinWindowDismissed(false)}
                >
                  <span className="btn-cloud-flourish left" aria-hidden="true"><CloudFlourish side="left" /></span>
                  <span className="btn-cta-text">🪞 打开照妖镜决断面板</span>
                  <span className="btn-cloud-flourish right" aria-hidden="true"><CloudFlourish side="right" /></span>
                </button>
              </div>
            ) : (
              <div className="dock-waiting-hero">
                <span className="dock-waiting-icon" aria-hidden="true">🪞</span>
                <div className="dock-waiting-body">
                  <strong className="dock-waiting-title">【佛光宝镜】观音菩萨正在审视出征车队…</strong>
                  <p className="dock-waiting-desc">
                    车队表决已通过，观音正在做出决断，即将开启本难出征试炼
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {g.phase === 'mission' && (
          <div className="dock-panel mission-vote-dock">
            <p className="dock-rule-hint" role="status">
              —◇ {g.failuresRequired === 2 ? '需至少 2 张失败牌，任务方告失败' : '只要出现 1 张失败牌，任务即失败'} ◇—
            </p>
            {!round!.team.includes(userId) ? (
              <p className="dock-waiting-desc">你未入本难出征队伍，请静候众仙取经结果。</p>
            ) : self?.missionVoted ? (
              <div className="mission-submitted-card" role="status">
                <span className="submitted-icon" aria-hidden="true">✓</span>
                <strong className="submitted-title">任务牌已暗中投出 · 静候全员结果</strong>
                <p className="submitted-desc">你已完成本轮出牌，全员出牌完毕后将揭晓任务吉凶。</p>
              </div>
            ) : (
              <>
                {missionBallot}
              </>
            )}
          </div>
        )}

        {g.phase === 'assassination' && self?.role === 'assassin' && (
          <div className="dock-panel assassin-confirm-dock">
            <form
              onSubmit={e => {
                e.preventDefault();
                if (target) send({ type: 'assassinate', payload: { targetId: target } });
              }}
            >
              <fieldset disabled={disabled}>
                <label htmlFor="assassin-target" className="sr-only">
                  刺杀目标（确认后立即结算）
                </label>
                <div className="dock-inline-controls">
                  <select
                    id="assassin-target"
                    value={target}
                    onChange={e => setTarget(e.target.value)}
                  >
                    <option value="">请点击上方玩家卡片或下拉选择目标</option>
                    {g.players
                      .filter(p => p.id !== userId && p.id !== g.selfBrawl?.dapengExcludedPlayerId && p.id !== g.selfBrawl?.shituoExcludedPlayerId && !(self?.evilIds ?? []).includes(p.id))
                      .map(p => (
                        <option key={p.id} value={p.id}>
                          {name(p.id)}
                        </option>
                      ))}
                  </select>
                  <button className="assassin-execute-btn" disabled={!target}>
                    🔥 三昧真火 · 确认刺杀{target ? `：${name(target)}` : ''}
                  </button>
                </div>
              </fieldset>
            </form>
          </div>
        )}

        {isBrawl && g.selfBrawl && (
          <BrawlPanel
            selfBrawl={g.selfBrawl}
            players={g.players}
            userId={userId}
            privacyMode={true}
            onOpenIdentity={() => setIdentityOpen(true)}
            onUseSkill={(skillId, targetId) => send({ type: 'brawlCommand', payload: { action: 'useSkill', skillId, targetPlayerId: targetId } })}
          />
        )}

        {!isBrawl && privateUnread && !privateNoticeVisible && connected && guanyinNotice.pageVisible && (
          <p className="treasure-unread-notice" role="status">有一条私密消息，点击「法宝」查看。</p>
        )}
        <div className="dock-utility-row has-treasure-entry">
          {!ended && self && (
            <button
              type="button"
              className={`secondary tool-pill dock-utility-btn identity-trigger-btn ${
                Boolean(
                  g.selfBrawl && (
                    g.selfBrawl.canWagerInspect ||
                    g.selfBrawl.wagerInspectResult ||
                    g.selfBrawl.shituoExcludedPlayerId ||
                    (g.selfBrawl.skillAvailable && !g.selfBrawl.skillUsed && g.selfBrawl.skill.actionType !== 'passive') ||
                    (g.selfBrawl.skillUsed && (
                      g.selfBrawl.jinjiaoNotice ||
                      g.selfBrawl.yutuNotice ||
                      g.selfBrawl.baiyanDuchaStatus ||
                      g.selfBrawl.guanyinGanluResult ||
                      g.selfBrawl.baiguLijianStatus ||
                      g.selfBrawl.tieshanSecret ||
                      g.selfBrawl.huangmeiNotice ||
                      g.selfBrawl.putiDianhuaNotice ||
                      g.selfBrawl.zhaoyaoResult !== undefined ||
                      g.selfBrawl.dapengExcludedPlayerId ||
                      g.selfBrawl.generalFeedback
                    ))
                  )
                ) ? 'has-action-glow' : ''
              }`}
              disabled={!connected}
              aria-expanded={identityVisible}
              aria-label="私下查看我的身份"
              onClick={() => setIdentityOpen(v => !v)}
            >
              {identityVisible ? '收起' : '真身'}
              {Boolean(
                g.selfBrawl && (
                  g.selfBrawl.canWagerInspect ||
                  g.selfBrawl.wagerInspectResult ||
                  g.selfBrawl.shituoExcludedPlayerId ||
                  (g.selfBrawl.skillAvailable && !g.selfBrawl.skillUsed && g.selfBrawl.skill.actionType !== 'passive')
                )
              ) && <span className="dock-pill-dot" aria-label="有可用技能或查验" />}
            </button>
          )}
          {self && (
            <button
              type="button"
              className="secondary tool-pill dock-utility-btn treasure-trigger-btn"
              disabled={!connected || (!isBrawl && !treasureEntry.canOpen)}
              aria-label="法宝"
              aria-expanded={isBrawl ? identityVisible : treasureOpen || privateNoticeVisible}
              onClick={() => isBrawl ? setIdentityOpen(true) : openTreasure()}
            >
              法宝
              {privateResultPending && <span className="dock-pill-dot" aria-label="有未读法宝消息" />}
            </button>
          )}
          <button
            type="button"
            className="secondary tool-pill dock-utility-btn history-trigger-btn"
            data-sound="page"
            onClick={() => setHistoryOpen(v => !v)}
          >
            取经录
          </button>
          {onOpenGuide && (
            <button type="button" className="secondary tool-pill dock-utility-btn guide-trigger-btn" onClick={onOpenGuide}>
              识妖谱
            </button>
          )}
          {!ended && (
            <button
              type="button"
              className="secondary tool-pill dock-utility-btn abort-trigger-btn"
              disabled={disabled}
              aria-label={room.hostId === userId ? '结束游戏' : '申请中止游戏'}
              onClick={() => setAbortConfirm(true)}
            >
              {room.hostId === userId ? '结束' : '中止'}
            </button>
          )}
        </div>

        <DragonPlinthDecor side="left" />
        <DragonPlinthDecor side="right" />
      </div>}

      {ended && resultDetails && <Modal label="结局详情" onClose={()=>setResultDetails(undefined)}>
        <section className="seat-details-sheet ended-result-details">
          <header><h2>结局详情</h2><button type="button" onClick={()=>setResultDetails(undefined)}>关闭</button></header>
          <p>{resultDetails}</p>
        </section>
      </Modal>}

      {seatDetailsId && (() => {
        const player=g.players.find(p=>p.id===seatDetailsId);
        if(!player)return null;
        const member=room.members.find(m=>m.id===player.id);
        const state=ended ? g.brawl?.playerStates?.[player.id] : undefined;
        const role=g.revealedBrawlRoles?.[player.id] ?? state?.roleId;
        const revealed=g.revealedRoles?.[player.id];
        const isOnlineRoom=room.id!=='practice-room';
        return <PlayerCardModal
          label={isOnlineRoom ? '仙友名片' : '玩家身份与状态'}
          member={{
            id: player.id,
            seat: player.seat,
            nickname: player.nickname,
            online: member?.online ?? true,
            ready: member?.ready,
            playerCode: member?.playerCode,
          }}
          selfId={userId}
          isHost={room.hostId===player.id}
          inGame={true}
          canKick={false}
          onTransferHost={ended && !disabled && canTransferHost(room, userId, player.id) ? () => {
            setSeatDetailsId(undefined);
            send({ type: 'transferHost', payload: { userId: player.id } });
          } : undefined}
          isMuted={Boolean(g.mutedPlayerIds?.includes(player.id))}
          canToggleMute={isOnlineRoom && room.settings.voiceChatEnabled && !ended && room.hostId === userId && player.id !== userId}
          onToggleMute={() => {
            const muted = !g.mutedPlayerIds?.includes(player.id);
            send({ type: 'togglePlayerMute', payload: { targetUserId: player.id, muted } });
          }}
          allowFriendActions={isOnlineRoom}
          onClose={()=>setSeatDetailsId(undefined)}
          extraContent={
            <>
              {ended && <p className="player-card-role">{role?BRAWL_ROLE_REGISTRY[role]?.name:revealed?getRoleGalleryItem(revealed,revealedLoyalGuardians[player.id],revealedFemaleDemons[player.id]).name:''}</p>}
              {ended && brawlReplaySkills(role,state?.bonusRoleId).map(line=><p key={line} className="player-card-skill">{line}</p>)}
              {(arenaBadges.get(player.id)?.length??0)>0 && (
                <div className="seat-details-badges">
                  {arenaBadges.get(player.id)?.map((badge,i)=><p key={i} title={badge.title}>{badge.text}{badge.title && badge.title!==badge.text?` · ${badge.title}`:''}</p>)}
                </div>
              )}
            </>
          }
        />;
      })()}

      {/* 八十一难 · 本难奇劫法则说明 + 公法不公人天机播报 */}
      {isBrawl && !ended && (activeOrdeal || livePublicEvents.length > 0 || g.brawl?.ordeals?.shituoRevealedDemonName) && (
        <div className="brawl-live-hud-stack">
          {activeOrdeal && (
            <div className="brawl-ordeal-banner" role="status" aria-label={`第${g.mission}难奇劫：${activeOrdeal.name}`}>
              <div className="brawl-ordeal-main">
                <span className="brawl-ordeal-tag">{activeOrdeal.icon} 第 {g.mission} 难奇劫 · {activeOrdeal.name}</span>
                <span className="brawl-ordeal-desc">{activeOrdeal.description}</span>
              </div>
              {isCelestialSwappedRound && g.brawl?.ordeals?.lastSwap && (
                <div className="brawl-swap-alert">
                  🌀 天意篡改已生效：移出 <strong>{g.brawl.ordeals.lastSwap.removedSeat}号 {g.brawl.ordeals.lastSwap.removedNickname}</strong>，随机换入 <strong>{g.brawl.ordeals.lastSwap.addedSeat}号 {g.brawl.ordeals.lastSwap.addedNickname}</strong>（阵容已锁定，请论道表决）
                </div>
              )}
              {g.brawl?.ordeals?.shituoRevealedDemonName && (
                <div className="brawl-shituo-reveal">
                  🦁 狮驼死战仙家重赏：本局潜伏妖魔含 <strong>【{g.brawl.ordeals.shituoRevealedDemonName}】</strong>
                </div>
              )}
            </div>
          )}
          {livePublicEvents.length > 0 && (
            <div className="brawl-live-events-strip">
              <button
                type="button"
                className="brawl-live-events-toggle"
                onClick={() => setLiveEventsOpen(v => !v)}
              >
                ⚡ 战局实况（{livePublicEvents.length} 条）{liveEventsOpen ? '▲ 收起' : '▼ 展开'}
              </button>
              {liveEventsOpen && (
                <div className="brawl-live-events-list">
                  {[...livePublicEvents].reverse().map(ev => (
                    <div key={ev.id} className="brawl-live-event-row">
                      <strong>[{ev.roleName}]</strong> {ev.summary}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <section className="avalon-quest-board game-mission-overview" data-sound="page" aria-label="五难进度与任务记录">
        <div className="mission-overview-heading">
          <h2>五难进度</h2>
          <span>点击任务查看记录</span>
          {onOpenChat && (
            <button
              type="button"
              className="secondary tool-pill mission-chat-trigger"
              onClick={onOpenChat}
              title="法坛传音"
            >
              💬 传音
              {hasUnreadChat && <span className="chat-unread-dot" />}
            </button>
          )}
        </div>
        {/* Top Row: 5 Large Circular Quest Medallions (Clickable to inspect that mission's team & vote history) */}
        <div className="game-score quest-circles-row" aria-label="任务进度（点击对应任务查看组队与投票记录）">
          {g.missionSizes.map((count, i) => {
            const missionNum = i + 1;
            const missionProposals = g.rounds.filter(r => r.mission === missionNum);
            const result = missionProposals.find(r => r.result)?.result;
            const isCurrent = !ended && g.phase !== 'assassination' && missionNum === g.mission;
            const twoFailsRequired = failuresRequiredFor(g.players.length, missionNum, isBrawl, g.rulesetVersion) >= 2;
            return (
              <QuestMedallion
                key={missionNum}
                mission={missionNum}
                count={missionProposals.find(r => r.result)?.team.length ?? count}
                current={isCurrent}
                passed={result?.passed}
                twoFailsRequired={twoFailsRequired}
                onInspect={() => {
                  const settled = missionProposals.find(r => r.result);
                  if (settled) {
                    setMissionReportRound(settled);
                  } else {
                    setInspectMission(missionNum);
                  }
                }}
              />
            );
          })}
        </div>

        {/* Bottom Row of Quest Board: Compact Imperial Summary Track matching Scheme A-2 */}
        <div className="quest-vote-track-zone" aria-label={`护经进度：${successes}胜${failures}负，流局${g.rejectionCount}/${isBrawl ? BRAWL_MAX_REJECTIONS_BEFORE_FORCE : 5}，${g.players.length}人局，仙${blueCount} 妖${redCount}`}>
          <span className="quest-summary-item">⚔ 护经 <strong>{successes}:{failures}</strong> 群妖</span>
          <span className="quest-summary-divider">◇</span>
          <span className={stamp?.captainId ? 'quest-summary-item vote-count-flash' : 'quest-summary-item'}>♨ 流局 <strong>{g.rejectionCount}/{isBrawl ? BRAWL_MAX_REJECTIONS_BEFORE_FORCE : 5}</strong>{isBrawl && ' · 两流必发'}</span>
          <span className="quest-summary-divider">◇</span>
          <span className="quest-summary-item">👥 <strong>{g.players.length}</strong>人局</span>
          <span className="quest-summary-divider">◇</span>
          <span className="quest-summary-item camp-ratio-summary" title={`本局共${g.players.length}人：取经仙班${blueCount}人，作乱妖魔${redCount}人`}>
            <span className="camp-pill-blue">仙<strong>{blueCount}</strong></span>
            <span className="camp-pill-red">妖<strong>{redCount}</strong></span>
          </span>
        </div>
      </section>

      {isBrawl && replayActions && replayActions.length > 0 && (
        <div style={{ margin: '14px 0 6px' }}>
          <BrawlReplayTimeline actions={replayActions} />
        </div>
      )}

      {g.phase === 'team_vote' && !voteDismissed && !privateNoticeVisible && <TeamVoteDialog game={g} players={publicPlayers} anonymous={room.settings.anonymousTeamVote} userId={userId} serverTime={room.serverTime} disabled={disabled} send={send} onClose={() => setVoteDismissed(true)} />}
      {g.phase === 'guanyin_window' && !guanyinWindowDismissed && (
        <GuanyinWindowDialog
          game={g}
          players={publicPlayers}
          userId={userId}
          serverTime={room.serverTime}
          disabled={disabled}
          send={sendTreasure}
          onTick={() => onSound?.('tick')}
          onClose={() => setGuanyinWindowDismissed(true)}
        />
      )}
      {!ended && abortConfirm && (
        <Modal label={room.hostId === userId ? '结束游戏' : '申请中止游戏'} scene="sword" onClose={() => setAbortConfirm(false)}>
          <div className="table-modal-sheet">
            <div className="table-modal-head"><strong>{room.hostId === userId ? '结束游戏' : '申请中止游戏'}</strong><button type="button" className="secondary tool-pill" onClick={() => setAbortConfirm(false)}>返回对局</button></div>
            <p>结束后关闭本房间，所有玩家返回大厅；本局不计胜负。</p>
            {room.hostId === userId ? <>
              {g.abortPoll && <p role="status">{name(g.abortPoll.requestedBy)} 申请中止，请房主处理。</p>}
              <div className="action-pair">
                <button className="secondary" disabled={disabled} onClick={() => { if (g.abortPoll) send({type:'voteAbort',payload:{approve:false}}); setAbortConfirm(false); }}>继续游戏</button>
                <button disabled={disabled} onClick={() => send(g.abortPoll ? {type:'voteAbort',payload:{approve:true}} : {type:'endGame',payload:{}})}>{g.abortPoll ? '同意结束' : '结束游戏并关闭房间'}</button>
              </div>
            </> : g.abortPoll ? <p role="status">已提出中止申请，等待房主决定。</p> : <button disabled={disabled} onClick={() => send({type:'requestAbort',payload:{}})}>向房主申请中止</button>}
          </div>
        </Modal>
      )}

      {/* Private Identity Modal Overlay */}
      {!ended && self && identityVisible && !privateNoticeVisible && (
        <Modal label="我的私密身份详情" scene="mirror" onClose={() => setIdentityOpen(false)}>
          <div className="table-modal-sheet identity-content">
            <div className="table-modal-head">
              <strong>真身法相底牌</strong>
              <button type="button" className="secondary tool-pill return-table-head-btn" onClick={() => setIdentityOpen(false)}>
                返回对局
              </button>
            </div>
            <div className="identity-body">
              <IdentityDetails
                self={self}
                players={publicPlayers}
                game={g}
                disabled={disabled}
                send={sendTreasure}
                userId={userId}
                treasuresEnabled={!isBrawl && room.settings.treasuresEnabled}
                onUseBrawlSkill={(skillId, targetId) => send({ type: 'brawlCommand', payload: { action: 'useSkill', skillId, targetPlayerId: targetId } })}
              />
            <PrivateExtensions
              game={g}
              disabled={disabled}
              name={name}
              send={action => {
                setIdentityOpen(false);
                send(action);
              }}
            />
            </div>
            <footer className="identity-footer">
              <p title="身份仅你可见，切换页面或断线时会自动收起">出牌权限：{self.team === 'blue' ? '仅能护经（成功）' : '可护经（成功）/ 作祟（失败）'} · 离页自动收起</p>
              <button type="button" className="return-table-btn" onClick={() => setIdentityOpen(false)}>
                返回对局页面
              </button>
            </footer>
          </div>
        </Modal>
      )}

      {/* Settled Mission Report Modal (Auto-pops up upon mission completion or tapping completed mission circle) */}
      {missionReportRound && missionReportRound.result && !privateResultPending && (
        <MissionReportDialog
          round={missionReportRound}
          players={publicPlayers}
          anonymous={room.settings.anonymousTeamVote && !ended}
          userId={userId}
          isBrawl={isBrawl}
          rulesetVersion={g.rulesetVersion}
          onClose={() => setMissionReportRound(null)}
        />
      )}

      {!isBrawl && self && treasureOpen && treasureEntry.canOpen && connected && guanyinNotice.pageVisible && !privateResultPending && (
        <TreasureModal
          open
          onClose={() => setTreasureOpen(false)}
          self={self}
          players={publicPlayers}
          game={g}
          userId={userId}
          disabled={disabled || ended}
          send={sendTreasure}
          treasuresEnabled={room.settings.treasuresEnabled}
        />
      )}
      {!isBrawl && guanyinNotice.visible && guanyinResult && !abortConfirm && (
        <GuanyinResultDialog result={guanyinResult} players={publicPlayers} onClose={guanyinNotice.acknowledge} />
      )}
      {bellNotice.visible && bellMessage && !abortConfirm && (
        <HeartBellDialog message={bellMessage} onClose={bellNotice.acknowledge} />
      )}

      {/* Percival Jingu Seal Active Notification Modal */}
      {isJinguAlertOpen && jinguAllyId && (
        <Modal
          label="金箍显圣 · 护法归位"
          scene="dawn"
          onClose={() => setDismissedJinguAllyId(jinguAllyId)}
        >
          <div className="table-modal-sheet jingu-alert-sheet" onClick={e => e.stopPropagation()}>
            <div className="table-modal-head">
              <div className="jingu-alert-icon-ring" aria-hidden="true">
                <span className="jingu-halo-sparkle">✨</span>
                <span className="jingu-halo-icon">📿</span>
                <span className="jingu-halo-sparkle">✨</span>
              </div>
              <strong className="jingu-alert-title">金箍显圣 · 护法归位</strong>
              <p className="jingu-alert-subtitle">阿弥陀佛！绝境之中，真同修舍身自证</p>
            </div>
            <div className="jingu-alert-body">
              {(() => {
                const ally = g.players.find(p => p.id === jinguAllyId);
                const allyMember = room.members.find(m => m.id === jinguAllyId);
                return (
                  <>
                    <div className="jingu-ally-card">
                      <div className="jingu-ally-avatar-wrap">
                        <PlayerAvatar
                          avatar={allyMember?.avatar}
                          avatarUrl={allyMember?.avatarUrl}
                          wechatAvatarUrl={allyMember?.wechatAvatarUrl}
                          fallbackKind="cards"
                        />
                      </div>
                      <div className="jingu-ally-info">
                        <span className="jingu-seat-pill">{ally?.seat} 号位</span>
                        <strong className="jingu-ally-name">{ally?.nickname}</strong>
                        <span className="jingu-role-tag">🌟 取经护法同修（纯正蓝方）</span>
                      </div>
                    </div>
                    <div className="jingu-alert-text">
                      <p>
                        仙友 <strong>{name(jinguAllyId)}</strong> 已在暗中捏动紧箍佛印向你自证！
                      </p>
                      <p className="jingu-alert-highlight">
                        唐三藏圣僧慧眼洞开：此仙友确系<strong>百分之百纯正取经护法同修</strong>，绝非妖魔潜伏！
                      </p>
                      <p className="jingu-alert-tip">
                        💡 提示：该仙友头上已标注【📿 护法】金印，请全力倚重其发言与投票，护送车队通关。
                      </p>
                    </div>
                  </>
                );
              })()}
            </div>
            <footer className="table-modal-foot">
              <button
                type="button"
                className="action-btn is-gold-primary jingu-confirm-btn"
                onClick={() => setDismissedJinguAllyId(jinguAllyId)}
              >
                阿弥陀佛，贫僧知晓了
              </button>
            </footer>
          </div>
        </Modal>
      )}

      {/* Per-Mission Detail Modal (Triggered when tapping any of the 5 Mission Circles) */}
      {inspectMission !== null && (
        <Modal label={`任务 ${inspectMission} 组队与投票详情`} scene={ended ? 'dawn' : 'sword'} onClose={() => setInspectMission(null)}>
          <div className="table-modal-sheet battle-sheet chronicle-surface chronicle-sheet" onClick={e => e.stopPropagation()}>
            <div className="table-modal-head">
              <strong className="chronicle-mission-heading">
                {WUYUE_MISSIONS[inspectMission - 1]?.title ?? `任务 ${inspectMission}`}<small>{missionSizeLabel(g, inspectMission)}人出征
                {failuresRequiredFor(g.players.length, inspectMission, isBrawl, g.rulesetVersion) === 2
                  ? ' · 2 张失败牌才失败'
                  : ' · 1 张失败牌即失败'}</small>
              </strong>
              <button type="button" className="secondary tool-pill" onClick={() => setInspectMission(null)}>
                返回法坛
              </button>
            </div>

            {/* Quick switcher between Mission 1..5 inside the modal */}
            <div className="mission-modal-tabs" data-sound="page">
              {g.missionSizes.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  className="mission-segment"
                  aria-label={`第${idx+1}难 ${WUYUE_MISSIONS[idx]?.title ?? ''}`}
                  aria-pressed={inspectMission === idx + 1}
                  onClick={() => setInspectMission(idx + 1)}
                >
                  {WUYUE_MISSIONS[idx]?.title ?? `第${idx + 1}难`}
                </button>
              ))}
            </div>

            <div className="chronicle-scroll-body">{missionRounds.length === 0 ? (
              <p className="muted" style={{ marginTop: 12 }}>
                {WUYUE_MISSIONS[inspectMission - 1]?.title ?? `任务 ${inspectMission}`} 尚未产生组队提案记录。
              </p>
            ) : (
              <BattleHistory rounds={missionRounds} players={publicPlayers} anonymous={ended ? false : room.settings.anonymousTeamVote} replay={ended} userId={userId} brawlActions={replayActions} />
            )}</div>
          </div>
        </Modal>
      )}

      {/* Full Battle Log / Rounds History Modal */}
      {historyOpen && (
        <Modal label="战况与提案记录" scene={ended ? 'dawn' : 'sword'} onClose={() => setHistoryOpen(false)}>
          <div className="table-modal-sheet battle-sheet chronicle-surface chronicle-sheet" onClick={e => e.stopPropagation()}>
            <div className="table-modal-head">
              <strong>取经录 <small>{g.rounds.length} 次提案</small></strong>
              <button type="button" className="secondary tool-pill" onClick={() => setHistoryOpen(false)}>
                返回法坛
              </button>
            </div>
            <div className="chronicle-scroll-body">{g.rounds.length === 0 ? (
              <p className="muted">尚无已完成的组队提案。</p>
            ) : (
              <BattleHistory compact rounds={g.rounds} players={publicPlayers} anonymous={ended ? false : room.settings.anonymousTeamVote} replay={ended} userId={userId} brawlActions={replayActions} />
            )}
            <ExtensionHistory game={g} name={name} />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
