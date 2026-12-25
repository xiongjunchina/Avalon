import type { Settings } from '@avalon/contracts';

export function settingsText(s: Settings, _rulesetVersion?: string) {
  const voiceTag = s.voiceChatEnabled ? (s.discussionMode === 'ordered' ? '🎙️ 麦序语音房' : '🎙️ 语音房') : '🏛️ 常规房';
  if (s.brawlModeEnabled) {
    const brawlTags = `⚔️ 仙魔大乱斗${s.brawlOrdealsEnabled ? '·八十一难' : ''}`;
    return `${s.playerCount} 人 · ${voiceTag} · ${brawlTags} · ${s.anonymousTeamVote ? '匿名' : '实名'}表决 · ${s.captainMode === 'seat_order' ? '座位队长' : '随机队长'} · 两流必发${s.earlyAssassinationEnabled ? ' · 提前刺杀' : ''}${s.autoRevealRoleEnabled ? ' · 自动亮牌' : ''}`;
  }
  return `${s.playerCount} 人 · ${voiceTag} · ${s.anonymousTeamVote ? '匿名' : '实名'}表决 · ${s.captainMode === 'seat_order' ? '座位队长' : '随机队长'} · ${s.rejectionScope === 'game' ? '全局' : '任务'}流局${s.earlyAssassinationEnabled ? ' · 提前刺杀' : ''}${s.autoRevealRoleEnabled ? ' · 自动亮牌' : ''}${s.treasuresEnabled ? ' · 专属法宝' : ''}`;
}
