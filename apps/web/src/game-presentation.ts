import type { GameView } from '@avalon/contracts';
import { teamSizeRange } from '@avalon/game-core';

/** Display the permitted range during selection, and the actual party size once committed. */
export function missionSizeLabel(game: GameView, mission = game.mission): string {
  const settled = game.rounds.find(round => round.mission === mission && round.result);
  if (settled) return String(settled.team.length);
  if (mission !== game.mission) return String(game.missionSizes[mission - 1]);
  const round = game.rounds.at(-1);
  if (round?.mission === mission && ['team_vote', 'guanyin_window', 'mission'].includes(game.phase)) return String(round.team.length);
  const { min, max } = teamSizeRange(game);
  return min === max ? String(min) : min + '–' + max;
}

export const reasons: Record<string, string> = {
  three_failures: '三次取经任务失败',
  five_rejections: '累计五次组队未通过',
  merlin_found: '红孩儿刺中了孙悟空',
  merlin_survived: '孙悟空躲过了刺杀',
  early_merlin_found: '提前刺杀命中孙悟空',
  early_merlin_survived: '提前刺杀未命中孙悟空',
  unanimous_abort: '在线成员一致同意中断',
  host_ended: '房主结束游戏',
  offline_timeout: '全员离线超过 24 小时',
};
