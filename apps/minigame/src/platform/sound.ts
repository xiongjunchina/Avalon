import {applicationUrl} from '../net/urls.js';
import { AudioEventTracker, effectFile, parseSoundPreferences, SOUND_STORAGE_KEY, type EffectCue, type MusicScene, type SoundPreferences } from '../../../web/src/audio-events.js';
import { BACKGROUND_MUSIC, musicFor, musicSceneFor, type MusicTracks } from '../../../web/src/audio-catalog.js';
import type { GameView } from '@avalon/contracts';
import type { WechatPlatform } from './wechat.js';

export class MiniGameSound {
  readonly tracker = new AudioEventTracker();
  preferences: SoundPreferences;
  private active = false;
  private scene: MusicScene = 'lobby';
  private voice=false;
  voiceActive(value:boolean){
    if(value===this.voice)return;this.voice=value;
    if(value){this.music?.pause();this.clearEffects();}
    else if(this.active&&this.visible&&this.preferences.music){if(this.music)this.music.play();else this.activate();}
  }
  private visible = true;
  private music?: ReturnType<NonNullable<WechatPlatform['runtime']['createInnerAudioContext']>>;
  private readonly mediaOrigin: string;
  private effects: ReturnType<NonNullable<WechatPlatform['runtime']['createInnerAudioContext']>>[] = [];
  constructor(private readonly platform: WechatPlatform, origin: string, private readonly report: (text: string) => void,
    private readonly tracks: MusicTracks | null = BACKGROUND_MUSIC) {
    // Audio paths are absolute public assets. The legacy /avalon API prefix
    // redirects media with 308; native audio should use the final URL directly.
    this.mediaOrigin = origin.match(/^https?:\/\/[^/]+/i)?.[0] ?? origin;
    const raw = platform.get(SOUND_STORAGE_KEY);
    this.preferences = parseSoundPreferences(typeof raw === 'string' ? raw : null);
  }
  configure(key: keyof SoundPreferences, enabled: boolean) {
    const turningOn = enabled && !this.preferences[key];
    this.preferences = { ...this.preferences, [key]: enabled };
    this.platform.set(SOUND_STORAGE_KEY, JSON.stringify(this.preferences));
    if (!this.preferences.music) this.stopMusic();
    if (!this.preferences.effects) this.clearEffects();
    this.activate();
    if (key === 'effects' && turningOn) this.effect('confirm');
  }
  private stopMusic() {
    const old = this.music;
    this.music = undefined;
    old?.stop();
    old?.destroy();
  }
  private musicLevel() {
    return this.scene === 'lobby' ? .26 : this.scene === 'tension' ? .15 : .20;
  }
  private setScene(scene: MusicScene) {
    if (this.scene === scene) return;
    const previous = musicFor(this.scene, this.tracks);
    this.scene = scene;
    if (previous === musicFor(scene, this.tracks)) {
      if (this.music) this.music.volume = this.musicLevel();
      return;
    }
    this.stopMusic();
    if (this.active) this.activate();
  }
  activate() {
    this.active = true;
    const track = musicFor(this.scene, this.tracks);
    if (!track || this.voice || !this.visible || !this.preferences.music || this.music || !this.platform.runtime.createInnerAudioContext) return;
    const music = this.platform.runtime.createInnerAudioContext(); this.music = music;
    music.onError?.(error => {
      if (this.music !== music) return;
      console.warn('[audio] music-load-failed', {src:music.src,errCode:error?.errCode,errMsg:error?.errMsg});
      music.destroy(); this.music = undefined;
      this.report('音乐暂时无法加载，可在声音设置中重试。');
    });
    music.loop = true;
    music.volume = this.musicLevel();
    music.src = applicationUrl(this.mediaOrigin, track.file);
    music.play();
  }
  effect(cue: EffectCue) {
    if (this.voice || !this.active || !this.visible || !this.preferences.effects || !this.platform.runtime.createInnerAudioContext) return;
    while (this.effects.length >= 3) { const oldest = this.effects.shift(); oldest?.stop(); oldest?.destroy(); }
    const audio = this.platform.runtime.createInnerAudioContext();
    audio.src = applicationUrl(this.mediaOrigin,effectFile(cue)); audio.volume = .55;
    const cleanup = () => { this.effects = this.effects.filter(item => item !== audio); audio.destroy(); };
    audio.onEnded?.(cleanup); audio.onError?.(cleanup); this.effects.push(audio); audio.play();
  }
  update(game: GameView | undefined, live: boolean, musicGame = game) {
    this.setScene(musicSceneFor(musicGame));
    for (const cue of this.tracker.update(game ?? null, this.visible && live, game?.result ? game.self?.team : undefined)) this.effect(cue);
  }
  foreground(value: boolean) {
    this.visible = value; this.tracker.reset();
    if (!value) { this.music?.pause(); this.clearEffects(); }
    else if (!this.voice && this.active && this.preferences.music) { if (this.music) this.music.play(); else this.activate(); }
  }
  private clearEffects() { for (const audio of this.effects) { audio.stop(); audio.destroy(); } this.effects = []; }
}
