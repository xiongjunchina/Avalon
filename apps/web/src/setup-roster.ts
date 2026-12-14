import { preferenceModeInfo } from '../../../packages/contracts/src/preference-mode.js';
import type {Role,Settings} from '@avalon/contracts';
import {BRAWL_PLAYER_CONFIG,BRAWL_ROLE_REGISTRY,ROLE_CONFIG,teamOf} from '@avalon/game-core';
import {defaultRoleArtPrefix,FEMALE_DEMONS,roleNames} from './roles';

/** Public setup metadata only: never takes players, preferences or a dealt game. */
export interface SetupRosterItem {
  key:string;name:string;count:number;artPrefix?:string;role?:Role;brawlRoleId?:string;pending?:boolean;
}
export interface SetupRosterGroup {camp:'blue'|'red';total:number;items:SetupRosterItem[]}
export interface SetupRosterModel {blue:SetupRosterGroup;red:SetupRosterGroup;note:string;bonusNote?:string}

export function buildSetupRoster(settings:Pick<Settings,'playerCount'|'brawlModeEnabled'|'rolePreferenceEnabled'|'preferenceMode'>):SetupRosterModel {
  if(settings.brawlModeEnabled){
    const config=BRAWL_PLAYER_CONFIG[settings.playerCount];
    if(!config)throw Error('INVALID_PLAYER_COUNT');
    const ninePlus=settings.playerCount>=9;
    const group=(camp:'blue'|'red',ids:string[],total:number,pending:number):SetupRosterGroup=>({camp,total,items:[
      ...ids.map(id=>{const def=BRAWL_ROLE_REGISTRY[id];return {key:id,name:def.name,count:1,artPrefix:def.artPrefix,brawlRoleId:id};}),
      ...(pending>0?[{key:camp+'-pending',name:'待分配',count:pending,pending:true}]:[]),
    ]});
    return {
      blue:group('blue',['sun_wukong','tang_seng',...(ninePlus?['guanyin_pusa']:[])],config.blueTotal,config.blueDrawCount),
      red:group('red',['hong_haier','liuer_mihou',...(ninePlus?['huangmei_laoguai']:[])],config.redTotal,config.redDrawCount),
      note:settings.rolePreferenceEnabled?preferenceModeInfo(settings.preferenceMode).label+' · '+preferenceModeInfo(settings.preferenceMode).detail:'固定核心必出，其他角色在开局时随机分配。',
      ...(ninePlus?{}:{bonusNote:'4名固定核心各附1个随机副法宝。'}),
    };
  }
  const roles=ROLE_CONFIG[settings.playerCount];
  if(!roles)throw Error('INVALID_PLAYER_COUNT');
  const group=(camp:'blue'|'red'):SetupRosterGroup=>{
    const selected=roles.filter(role=>teamOf(role)===camp),counts=new Map<Role,number>();
    for(const role of selected)counts.set(role,(counts.get(role)??0)+1);
    return {camp,total:selected.length,items:[...counts].map(([role,count])=>({key:role,name:roleNames[role],count,role,
      artPrefix:role==='minion'?FEMALE_DEMONS.yutu.artPrefix:defaultRoleArtPrefix(role)}))};
  };
  return {blue:group('blue'),red:group('red'),note:'角色按人数配置，实际玩家身份在开局时分配。'};
}
