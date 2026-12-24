import { brawlActionLabel } from '../../../web/src/brawl-replay-labels.js';
import { missionSizeLabel } from '../../../web/src/game-presentation.js';
import type { BrawlCommandPayload, BrawlReplayAction, GameView } from '@avalon/contracts';
import { BRAWL_MAX_REJECTIONS_BEFORE_FORCE, BRAWL_ORDEAL_REGISTRY, canCaptainStakeWager, getActiveOrdealId, missionTeamRules, teamSizeRange } from '@avalon/game-core';
import { BRAWL_PHASE_NAMES } from '../../../web/src/brawl-roles.js';
import type { GameUiState } from './game.js';

export interface BrawlItem {
  id: string;
  text: string;
  button?: boolean;
  disabled?: boolean;
  selected?: boolean;
}

const ended = (game:GameView) => game.phase === 'finished' || game.phase === 'aborted';
export function gameTeamSize(game:GameView):number {
  return teamSizeRange(game).max;
}
export function teamDraftLocked(game: GameView): boolean {
  return missionTeamRules(game).locked;
}
export function canSelectGamePlayer(game:GameView,userId:string,targetId:string):boolean {
  const { eligible, locked, requiredId } = missionTeamRules(game);
  return game.captainId === userId && ['role_reveal','proposing','discussion'].includes(game.phase)
    && !locked && eligible(targetId) && !(targetId === requiredId && game.rounds.at(-1)?.team.includes(targetId));
}
export function filterTeamSelection(game:GameView,ids:readonly string[]):string[] {
  return ids.filter(missionTeamRules(game).eligible);
}
export function canStake(game:GameView,userId:string):boolean {
  return game.phase==='proposing' && canSelectGamePlayer(game,userId,userId)
    && canCaptainStakeWager({brawlEnabled:!!game.brawl?.enabled,mission:game.mission,ordeals:game.brawl?.ordeals,wager:game.brawl?.wager});
}
export function voteSuppressed(game:GameView,userId:string|undefined):boolean {
  return !!userId && (game.brawl?.imprisonedTargetId===userId || game.brawl?.yishanTargetId===userId);
}

export function brawlTimelineText(a:BrawlReplayAction,actualRoleId?:string,bonusRoleId?:string):string {
  const {roleName,skillName}=brawlActionLabel(a,actualRoleId,bonusRoleId);
  const when=a.phase==='assassination'?'终局刺杀':a.roundNumber===0?'开局天机':'第'+a.mission+'难 · 第'+a.roundNumber+'次提案';
  const target=a.targetNickname?' → '+(a.targetSeat?a.targetSeat+'号 ':'')+a.targetNickname:'';
  return when+' · '+(BRAWL_PHASE_NAMES[a.phase]??a.phase)+'\n'+(a.actorSeat>0?a.actorSeat+'号 ':'天机 · ')+a.actorNickname+' · '+roleName+' · '+skillName+target+'\n'+({success:'成功',blocked:'受阻',miss:'未命中',info:'情报'}[a.outcome])+' · '+a.detail;
}

export function brawlPublicRows(game:GameView,userId:string,ui:GameUiState):BrawlItem[] {
  const b=game.brawl;
  if(!b?.enabled)return [];
  if(ended(game)){
    const sorted=[...(b.replayTimeline??[])].sort((a,c)=>a.roundNumber-c.roundNumber||a.mission-c.mission);
    return sorted.map(a=>({id:'brawl-public:timeline:'+a.id,text:brawlTimelineText(a,game.revealedBrawlRoles?.[a.actorId],b.playerStates?.[a.actorId]?.bonusRoleId)}));
  }
  const rows:BrawlItem[]=[];
  const add=(id:string,text:string)=>rows.push({id:'brawl-public:'+id,text});
  const name=(id:string)=>{const p=game.players.find(p=>p.id===id);return p?p.seat+'号 '+p.nickname:'未知席位';};
  if(game.selfBrawl?.skillControl?.canCast||game.selfBrawl?.canWagerInspect){
    rows.push({id:'brawl-private-prompt',text:'✨ 你有可用的乱斗法宝或查验，点击查看'});
  }
  if(game.rejectionCount>=BRAWL_MAX_REJECTIONS_BEFORE_FORCE)add('force','两流必发 · 本次组队后直接出征');
  const ordealId=getActiveOrdealId(b.ordeals,game.mission);
  if(ordealId){const o=BRAWL_ORDEAL_REGISTRY[ordealId]; add('ordeal',o.name+' · '+o.description);}
  const swap=b.ordeals?.lastSwap;
  if(swap && swap.mission===game.mission)add('swap','第'+swap.roundNumber+'次提案天意换人 · '+name(swap.removedId)+' 转由 '+name(swap.addedId)+' 出征');
  if(b.ordeals?.shituoRevealedDemonName)add('bounty','狮驼死战揭示在场妖魔 · '+b.ordeals.shituoRevealedDemonName);
  if(b.extraSeatLimit)add('seats','龙马负重 · 可额外选'+b.extraSeatLimit+'人，本难'+missionSizeLabel(game)+'人出征');
  for(const [id,target,label] of [
    ['prison',b.imprisonedTargetId,'五行山禁入、禁投'],['spider',b.zhizhuBannedTargetId,'盘丝禁入'],
    ['lion',b.qingshiTuntianTargetId,'大口吞天禁入'],['quicksand',b.ordeals?.quicksandBannedPlayerId,'流沙禁入'],
    ['wagerBan',b.wager?.bannedMission===game.mission?b.wager.bannedPlayerId:undefined,'军令状受罚禁入'],
    ['abstain',b.yishanTargetId,'移山压顶强制弃权'],
  ] as const)if(target)add(id,label+' · '+name(target));
  for(const id of new Set([...(b.doubleVoteUserIds??[]),...(b.doubleVoteUserId?[b.doubleVoteUserId]:[])]))add('doubleVote:'+id,'表决票权加倍 · '+name(id));
  if(b.wager?.activeCaptainId)add('wager','军令状已立 · '+name(b.wager.activeCaptainId));
  if(b.wager?.redeemedCount)add('redeemed','军令状已兑现');
  const liveEvents=b.events.filter(e=>e.visibility==='anonymous_broadcast'&&e.summary.trim()).slice(-4);
  for(const ev of liveEvents)add('event:'+ev.id,'实况 · '+ev.summary);
  if(canStake(game,userId) && ui.stakeWager && !ui.selectedIds?.includes(userId))add('wagerCaptain','已选立军令状，请将队长加入出征队伍，或取消立状。');
  if(canStake(game,userId))rows.push({id:'brawl:wager:toggle',text:ui.stakeWager?'✓ 已选立军令状 · 队长须出征':'立军令状 · 队长须出征'});
  add('treasure-status','法宝与回执 · 点击「法宝」私下查看');
  return rows;
}

export function privateBrawlOpen(game:GameView,ui:Partial<GameUiState>):boolean {
  return !!game.self && !!game.selfBrawl && !!ui.privateRoleVisible && (ui.overlay==='identity'||ui.overlay==='treasures');
}
export function validSkillTarget(game:GameView,id:string|undefined):boolean {
  const c=game.selfBrawl?.skillControl;
  return !!id && !!c?.visible && c.canCast && c.requiresTarget && !!c.targetOptions?.some(o=>o.playerId===id&&!o.disabled);
}
export function validWagerTarget(game:GameView,userId:string,id:string|undefined):boolean {
  return !ended(game) && !!game.selfBrawl?.canWagerInspect && !!id && id!==userId && game.players.some(p=>p.id===id);
}
export function brawlCommand(game:GameView,userId:string,id:string,ui:Partial<GameUiState>):BrawlCommandPayload|undefined {
  if(!privateBrawlOpen(game,ui)||ended(game))return;
  const b=game.selfBrawl!, c=b.skillControl;
  if(id==='brawl:wagerInspect' && validWagerTarget(game,userId,ui.brawlWagerTargetId))return {action:'wagerInspect',targetPlayerId:ui.brawlWagerTargetId!};
  if(id!=='brawl:useSkill'||!c?.visible||!c.canCast || b.skillUsed)return;
  if(!c.requiresTarget)return {action:'useSkill',skillId:b.skill.skillId};
  if(validSkillTarget(game,ui.brawlSkillTargetId))return {action:'useSkill',skillId:b.skill.skillId,targetPlayerId:ui.brawlSkillTargetId};
}

export function brawlPrivateItems(game:GameView,userId:string,ui:GameUiState):BrawlItem[] {
  if(!privateBrawlOpen(game,ui))return [];
  const b=game.selfBrawl!, self=game.self!, rows:BrawlItem[]=[];
  const add=(id:string,text:string)=>rows.push({id:'brawl-info:'+id,text});
  const name=(id:string)=>{const p=game.players.find(p=>p.id===id);return p?p.seat+'号 '+p.nickname:'未知席位';};
  add('role',b.roleName+' · '+b.roleTitle+' · '+(b.camp==='blue'?'仙佛阵营':'妖魔阵营'));
  if(b.wishRank)add('wish','命中第'+b.wishRank+'心愿');
  if(b.isAwakened)add('awakened','本局已觉醒');
  if(self.merlinCandidates.length)add('candidates','真假大圣（顺序不代表身份） · '+self.merlinCandidates.map(name).join('、'));
  if(self.guinevereCandidates?.length)add('guanyin','真假天机候选 · '+self.guinevereCandidates.map(name).join('、'));
  if(self.evilIds.length)add('known',(b.camp==='blue'?'火眼金睛所见妖气':'相认的群妖同伙')+' · '+self.evilIds.map(name).join('、'));
  if(b.phantomVisionActive)add('phantom','画皮惑眼已生效 · 所见妖气中混入了一位蓝方仙友');
  if(b.peekedRoles?.length)add('peek','盲盒天机 · '+b.peekedRoles.map(r=>r.roleName).join('、'));
  add('skill',(b.bonusRoleName?'副法宝（'+b.bonusRoleName+'）':'本命法宝')+' · '+b.skill.skillName+'\n'+(BRAWL_PHASE_NAMES[b.skill.triggerPhase]??b.skill.triggerPhase)+' · '+b.skill.description);
  const c=b.skillControl;
  if(c?.visible){
    if(c.blockedReason)add('blocked',c.blockedReason);
    if(c.requiresTarget)for(const o of c.targetOptions??[])rows.push({id:'brawlTarget:skill:'+o.playerId,text:o.seat+'号 '+o.nickname+(o.tag?' · '+o.tag:''),button:true,disabled:o.disabled||!c.canCast,selected:ui.brawlSkillTargetId===o.playerId&&!o.disabled});
    rows.push({id:'brawl:useSkill',text:'施展'+b.skill.skillName,button:true,disabled:!brawlCommand(game,userId,'brawl:useSkill',ui)});
  }else if(b.skillUsed)add('used','本局法宝已施展');
  if(b.canWagerInspect&&!ended(game)){
    add('inspect','军令状已兑现 · 选择一位其他仙友查验阵营');
    for(const p of game.players.filter(p=>p.id!==userId))rows.push({id:'brawlTarget:wager:'+p.id,text:name(p.id),button:true,selected:ui.brawlWagerTargetId===p.id});
    rows.push({id:'brawl:wagerInspect',text:'确认军令状查验',button:true,disabled:!validWagerTarget(game,userId,ui.brawlWagerTargetId)});
  }
  if(b.zhaoyaoResult!==undefined)add('mirror',b.zhaoyaoDetail??('照妖宝镜 · '+(b.zhaoyaoResult?'队中有妖魔':'队中无妖魔')));
  if(b.dapengExcludedPlayerId)add('dapeng','大鹏云程万里排除非大圣席位 · '+name(b.dapengExcludedPlayerId));
  if(b.shituoExcludedPlayerId)add('shituo','狮驼死战排除非大圣席位 · '+name(b.shituoExcludedPlayerId));
  if(b.wagerInspectResult){const r=b.wagerInspectResult;add('wager','军令状查验 · '+r.targetSeat+'号 '+r.targetNickname+' 显现为'+(r.team==='blue'?'仙佛阵营':'妖魔阵营'));}
  if(b.guanyinGanluResult){const r=b.guanyinGanluResult;add('ganlu','净瓶甘露 · '+r.targetSeat+'号 '+r.targetNickname+' 投出'+(r.success?'成功牌':'失败牌'));}
  for(const key of ['putiDianhuaNotice','guanyinNotice','tieshanSecret','huangfengSecret','huangmeiNotice','baiguLijianStatus','baiyanDuchaStatus','jinjiaoNotice','yutuNotice','generalFeedback'] as const)if(b[key])add(key,b[key]!);
  if(game.phase==='role_reveal'&&!self.confirmed)rows.push({id:'confirmRole',text:'已看清身份',button:true});
  if(self.canDecideEarly&&!ended(game)){
    rows.push({id:'earlyAttempt',text:'启用提前刺杀',button:true});
    if(game.phase==='early_window')rows.push({id:'earlySkip',text:'继续对局',button:true});
  }
  return rows;
}
