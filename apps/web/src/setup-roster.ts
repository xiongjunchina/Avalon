import { preferenceModeInfo } from '../../../packages/contracts/src/preference-mode.js';
import { classicNineMinionNote } from '../../../packages/contracts/src/role-descriptions.js';
import type {Role,Settings} from '@avalon/contracts';
import {BRAWL_PLAYER_CONFIG,BRAWL_ROLE_REGISTRY,ROLE_CONFIG,classicRolesFor,failuresRequiredFor,isBrawlRoleEligible,missionSizesFor,teamOf} from '@avalon/game-core';
import {defaultRoleArtPrefix,FEMALE_DEMONS,roleNames} from './roles';

/** Public setup metadata only: never takes players, preferences or a dealt game. */
export interface SetupRosterItem {
  key:string;name:string;count:number;artPrefix?:string;role?:Role;brawlRoleId?:string;pending?:boolean;
}
export interface SetupRosterGroup {camp:'blue'|'red';total:number;items:SetupRosterItem[]}
export interface SetupRosterModel {blue:SetupRosterGroup;red:SetupRosterGroup;note:string}

const additionalCores = {blue:'guanyin_pusa',red:'huangmei_laoguai'};
const additionalCoresFrom = 9;

/** Public guide badges shared by the web and WeChat role cards. */
export function rolePresenceLabel(mode:'classic'|'brawl',roleId:string):string {
  if(mode==='classic'){
    if(roleId!=='guinevere'&&roleId!=='mordred')return '';
    const first=Object.entries(ROLE_CONFIG).find(([,roles])=>roles.includes(roleId));
    return first ? first[0]+'人起必出' : '';
  }
  if(BRAWL_ROLE_REGISTRY[roleId]?.isCore)return '全人数必出';
  if(roleId==='erlang_shen')return '7人起可抽';
  return Object.values(additionalCores).includes(roleId) ? additionalCoresFrom+'人起必出' : '';
}

export function brawlOrdealNote(playerCount:number):string {
  return playerCount<=6
    ? '前四难各抽1张奇劫，不重复。第五难无奇劫。不抽狮驼死战，弱水流沙不首发。'
    : '每难各抽1张奇劫，不重复。弱水流沙不首发。';
}

/** Both guide clients use the deal and mission tables for a new room. */
export function guidePlayerConfig(mode:'classic'|'brawl', count:number) {
  const brawl = mode === 'brawl';
  const cfg = brawl ? BRAWL_PLAYER_CONFIG[count] : undefined;
  if (brawl ? !cfg : !ROLE_CONFIG[count]) throw Error('INVALID_PLAYER_COUNT');
  const roles = brawl ? [] : ROLE_CONFIG[count];
  const blueRoles = roles.filter(r => teamOf(r) === 'blue');
  const redRoles = roles.filter(r => teamOf(r) === 'red');
  const missions = missionSizesFor(count, brawl).map((size, i) => ({
    num: i + 1, size, needTwo: failuresRequiredFor(count, i + 1, brawl) === 2,
  }));
  const twoFailMissions = missions.filter(m => m.needTwo).map(m => m.num);
  return {
    blue: cfg?.blueTotal ?? blueRoles.length,
    red: cfg?.redTotal ?? redRoles.length,
    blueRoles, redRoles, missions,
    twoFailHint: twoFailMissions.length ? `第${twoFailMissions.join('、')}难需2败` : '五难均1败即失败',
  };
}

export function buildSetupRoster(settings:Pick<Settings,'playerCount'|'brawlModeEnabled'|'rolePreferenceEnabled'|'preferenceMode'>,rulesetVersion?:string):SetupRosterModel {
  if(settings.brawlModeEnabled){
    const config=BRAWL_PLAYER_CONFIG[settings.playerCount];
    if(!config)throw Error('INVALID_PLAYER_COUNT');
    const ninePlus=settings.playerCount>=additionalCoresFrom;
    const group=(camp:'blue'|'red',ids:string[],total:number,pending:number):SetupRosterGroup=>({camp,total,items:[
      ...ids.map(id=>{const def=BRAWL_ROLE_REGISTRY[id];return {key:id,name:def.name,count:1,artPrefix:def.artPrefix,brawlRoleId:id};}),
      ...(pending>0?[{key:camp+'-pending',name:'待分配',count:pending,pending:true}]:[]),
    ]});
    const note=settings.rolePreferenceEnabled?preferenceModeInfo(settings.preferenceMode).label+' · '+preferenceModeInfo(settings.preferenceMode).detail:'固定核心必出，其他角色在开局时随机分配。';
    return {
      blue:group('blue',['sun_wukong','tang_seng',...(ninePlus?[additionalCores.blue]:[])],config.blueTotal,config.blueDrawCount),
      red:group('red',['hong_haier','liuer_mihou',...(ninePlus?[additionalCores.red]:[])],config.redTotal,config.redDrawCount),
      note:isBrawlRoleEligible('erlang_shen',settings.playerCount) ? note : note+'5–6人局不抽二郎神。',
    };
  }
  const roles=classicRolesFor(settings.playerCount,rulesetVersion);
  if(!roles.length)throw Error('INVALID_PLAYER_COUNT');
  const group=(camp:'blue'|'red'):SetupRosterGroup=>{
    const selected=roles.filter(role=>teamOf(role)===camp),counts=new Map<Role,number>();
    for(const role of selected)counts.set(role,(counts.get(role)??0)+1);
    return {camp,total:selected.length,items:[...counts].map(([role,count])=>({key:role,name:roleNames[role],count,role,
      artPrefix:role==='minion'?FEMALE_DEMONS.yutu.artPrefix:defaultRoleArtPrefix(role)}))};
  };
  const note='角色按人数配置，实际玩家身份在开局时分配。';
  return {blue:group('blue'),red:group('red'),note:settings.playerCount===9?note+classicNineMinionNote:note};
}
