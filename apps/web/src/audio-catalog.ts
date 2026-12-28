import type { SoundPreferences } from './audio-events';

export interface BackgroundMusic { file: string; title: string }

// Only published tracks belong here. Keep the saved preference when no track is available.
export const BACKGROUND_MUSIC: BackgroundMusic | null = null;

function soundOptions(music: BackgroundMusic | null) {
  return [
    ...(music ? [{ key: 'music' as const, label: '背景音乐', detail: music.title }] : []),
    { key: 'effects' as const, label: '操作音效', detail: '法器反馈 · 降妖法鼓 · 金箍惊鸣 · 胜负终章' },
  ];
}
export const SOUND_OPTIONS = soundOptions(BACKGROUND_MUSIC);

export function soundEnabled(preferences?: SoundPreferences, track = BACKGROUND_MUSIC) {
  return !!(preferences?.effects || (track && preferences?.music));
}
