import { buildLabel } from '../../../packages/contracts/src/build-version.js';
import type { WxRuntime } from './platform/wechat.js';

export function miniGameVersion(runtime: Pick<WxRuntime, 'getAccountInfoSync'>) {
  try {
    const env = runtime.getAccountInfoSync?.().miniProgram?.envVersion;
    if (env === 'trial') return buildLabel + ' · 体验版';
    if (env === 'develop') return buildLabel + ' · 开发版';
  } catch { /* The packaged version is still available in older runtimes. */ }
  return buildLabel;
}

declare const __MINIGAME_VOICE_ENABLED__: boolean;
export const MINI_GAME_VOICE_ENABLED = typeof __MINIGAME_VOICE_ENABLED__ !== 'undefined' && __MINIGAME_VOICE_ENABLED__;
