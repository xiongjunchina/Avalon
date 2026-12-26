import { normalizeRoomSettings, normalizeBrawlSettings, type Settings } from '@avalon/contracts';

export const gameModeOptions = [
  { id: 'gameMode:classic', text: '经典推理' },
  { id: 'gameMode:brawl', text: '仙魔大乱斗' },
] as const;

export function normalizedModeSettings(settings: Settings): Settings {
  return settings.brawlModeEnabled ? normalizeBrawlSettings(settings) : normalizeRoomSettings(settings);
}

export function selectGameMode(settings: Settings, brawlModeEnabled: boolean): Settings {
  if (settings.brawlModeEnabled === brawlModeEnabled) return { ...settings, rolePreferenceEnabled: false, brawlPhantomVisionEnabled: false };
  return { ...settings, brawlModeEnabled, brawlOrdealsEnabled: brawlModeEnabled, rolePreferenceEnabled: false, brawlPhantomVisionEnabled: false };
}
