import { classicNineMinionNote } from '../../../../packages/contracts/src/role-descriptions.js';
import { preferenceModeInfo, preferenceModeOptions } from '../../../../packages/contracts/src/preference-mode.js';
import { defaultAnonymousTeamVote, type Settings } from '@avalon/contracts';
import type { ScreenModel } from '../ui/widgets.js';
import { gameModeOptions, normalizedModeSettings, selectGameMode } from './modes.js';

export function settingsScreen(input: Settings): ScreenModel {
  const settings = normalizedModeSettings(input);
  const brawl = settings.brawlModeEnabled;
  return { title: '房间玩法', subtitle: '点击逐项切换，返回后应用', web: { page: 'setup', settings, document: { kind: 'settings', settings } }, rows: [
    ...gameModeOptions,
    { id: 'playerCount', text: `人数：${settings.playerCount}（点击增加）` },
    ...(settings.voiceChatEnabled ? [{ id: 'discussionMode', text: `论道交流：${settings.discussionMode === 'ordered' ? '麦序论道' : '自由讨论'}` }] : []),
    { id: 'captainMode', text: `队长：${settings.captainMode === 'seat_order' ? '座位循环' : '随机顺序'}` },
    ...(brawl ? [
      { id: 'brawlOrdealsEnabled', text: `八十一难奇劫：${settings.brawlOrdealsEnabled ? '开' : '关'}` },
    ] : [{ id: 'rejectionScope', text: `流局：${settings.rejectionScope === 'game' ? '全局累计' : '每轮累计'}` }]),
    { id: 'anonymousTeamVote', text: `匿名投票：${settings.anonymousTeamVote ? '开' : '关'}` },
    ...(!brawl ? [{ id: 'ladyEnabled', text: `照妖宝镜：${settings.ladyEnabled ? '开' : '关'}` }] : []),
    { id: 'earlyAssassinationEnabled', text: `提前刺杀：${settings.earlyAssassinationEnabled ? '开' : '关'}` },
    { id: 'voiceChatEnabled', text: `房间类型：${settings.voiceChatEnabled ? '语音房' : '线下房'}` },
    { id: 'autoRevealRoleEnabled', text: `自动亮身份：${settings.autoRevealRoleEnabled ? '开' : '关'}` },
    ...(!brawl ? [{ id: 'treasuresEnabled', text: `8–12人法宝：${settings.treasuresEnabled ? '开' : '关'}（仅8人以上生效）` }] : []),
    ...(!brawl && settings.treasuresEnabled && settings.playerCount >= 8 ? [{ id: 'treasureRule', text: '新局法宝：8–12人双方按角色保留专属法宝。'+(settings.playerCount===9?classicNineMinionNote:'') }] : []),
    { id: 'apply', text: '应用设置并返回' },
  ] };
}

export function toggleSetting(settings: Settings, key: keyof Settings): Settings {
  if (key === 'brawlModeEnabled') return selectGameMode(settings, !settings.brawlModeEnabled);
  if (key === 'preferenceMode') return settings.brawlModeEnabled && settings.rolePreferenceEnabled
    ? { ...settings, preferenceMode: settings.preferenceMode === 'deduction' ? 'friends' : 'deduction' } : settings;
  if (key === 'brawlOrdealsEnabled')
    return settings.brawlModeEnabled ? { ...settings, [key]: !settings[key] } : settings;
  if (settings.brawlModeEnabled && ['rejectionScope', 'ladyEnabled', 'treasuresEnabled'].includes(key)) return settings;
  if (key === 'playerCount') {
    const playerCount = settings.playerCount === 12 ? 5 : settings.playerCount + 1;
    return { ...settings, playerCount, anonymousTeamVote: defaultAnonymousTeamVote(playerCount) };
  }
  if (key === 'captainMode') return { ...settings, captainMode: settings.captainMode === 'seat_order' ? 'random_order' : 'seat_order' };
  if (key === 'voiceChatEnabled') return {...settings,voiceChatEnabled:!settings.voiceChatEnabled,discussionMode:'free'};
  if (key === 'discussionMode' && settings.voiceChatEnabled) return { ...settings, discussionMode: settings.discussionMode === 'ordered' ? 'free' : 'ordered' };
  if (key === 'rejectionScope') return { ...settings, rejectionScope: settings.rejectionScope === 'game' ? 'mission' : 'game' };
  if (key === 'anonymousTeamVote' || key === 'ladyEnabled' || key === 'earlyAssassinationEnabled' || key === 'autoRevealRoleEnabled' || key === 'treasuresEnabled')
    return { ...settings, [key]: !settings[key] };
  return settings;
}

export const settingOptions = {
 preferenceMode:preferenceModeOptions,
 captainMode:[['seat_order','按座位循环'],['random_order','开局打乱一次，整局循环']],
 discussionMode:[['free','全员自由讨论'],['ordered','麦序论道（按队长方向依次发言）']],
 rejectionScope:[['game','全局累计，5 次判负'],['mission','单次任务累计，5 次判负']],
 voiceChatEnabled:[['false','线下房'],['true','语音房（同端互通）']],
} as const;
export type SettingChoiceKey=keyof typeof settingOptions;
export class SettingsChoice {
 current?:{id:string;key:SettingChoiceKey;value:string};
 open(id:string,settings:Settings){const key=id.split(':').at(-1) as SettingChoiceKey;if(!(key in settingOptions))return false;this.current={id,key,value:String(settings[key]??(key==='preferenceMode'?'friends':''))};return true;}
 choose(value:string){const current=this.current;this.current=undefined;if(!current||!settingOptions[current.key].some(o=>o[0]===value)||value===current.value)return;return current.id;}
 close(){this.current=undefined;}
}
