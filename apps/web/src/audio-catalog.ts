import type { MusicScene, PublicAudioGame, SoundPreferences } from './audio-events';

export interface BackgroundMusic { file: string; title: string }
export type MusicTracks = Record<'lobby'|'table', BackgroundMusic>;

export const BACKGROUND_MUSIC: MusicTracks = {
  lobby: { file: '/audio/music/yeyu-tingju.mp3', title: '夜雨听局' },
  table: { file: '/audio/music/xianyao-douzhen.mp3', title: '仙妖斗阵' },
};

// Music follows the game, including when a player opens the guide. Only effects
// depend on whether the live table is visible and connected.
export function musicSceneFor(game?: Pick<PublicAudioGame, 'phase'|'result'> | null): MusicScene {
  if (!game) return 'lobby';
  if (game.result || game.phase === 'finished' || game.phase === 'aborted') return null;
  return game.phase === 'assassination' ? 'tension' : 'table';
}

export function musicFor(scene: MusicScene, tracks: MusicTracks | null) {
  return scene && tracks ? tracks[scene === 'lobby' ? 'lobby' : 'table'] : null;
}

function soundOptions(music: MusicTracks | null) {
  return [
    ...(music ? [{ key: 'music' as const, label: '背景音乐', detail: '大厅《'+music.lobby.title+'》 · 对局《'+music.table.title+'》' }] : []),
    { key: 'effects' as const, label: '操作音效', detail: '法器反馈 · 降妖法鼓 · 金箍惊鸣 · 胜负终章' },
  ];
}
export const SOUND_OPTIONS = soundOptions(BACKGROUND_MUSIC);

export function soundEnabled(preferences?: SoundPreferences, tracks: MusicTracks | null = BACKGROUND_MUSIC) {
  return !!(preferences?.effects || (tracks && preferences?.music));
}
