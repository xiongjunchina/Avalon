import type { Settings } from './index.js';

export const preferenceModeOptions = [
  ['friends', '好友欢乐局'],
  ['deduction', '认真推理局'],
] as const;

export function preferenceModeInfo(mode: Settings['preferenceMode']) {
  return mode === 'deduction'
    ? { label: preferenceModeOptions[1][1], detail: '先随机分阵营，保留连色保护。志愿仅在同阵营内匹配，不影响阵营。' }
    : { label: preferenceModeOptions[0][1], detail: '志愿会影响分到蓝方或红方的概率，再按顺序匹配角色。' };
}
