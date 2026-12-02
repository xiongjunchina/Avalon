import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MiniGameSound } from '../src/platform/sound.js';
test('audio starts on entry with shared web assets and pauses on background', () => {
  const played: string[] = [], paused: string[] = [];
  const platform = { get() {}, set() {}, runtime: { createInnerAudioContext: () => ({ src: '', play() { played.push(this.src); }, pause() { paused.push(this.src); }, stop() {}, destroy() {} }) } } as any;
  const sound = new MiniGameSound(platform, 'https://game.example/avalon', () => {});
  assert.deepEqual(sound.preferences, { music: true, effects: true });
  sound.activate();
  assert.equal(played.length, 1);
  assert.ok(played[0]?.startsWith('https://game.example/avalon/audio/v2/yungong-xunyin'));
  sound.effect('tap'); assert.equal(played.length, 2);
  sound.foreground(false); assert.equal(paused.length, 1);
  sound.effect('tap'); assert.equal(played.length, 2);
  sound.foreground(true); assert.equal(played.length, 3);
});

test('saved music and effect choices remain independent across new entries', () => {
  let saved: string | undefined; const played: string[] = [];
  const platform = { get() { return saved; }, set(_key: string, value: string) { saved = value; }, runtime: { createInnerAudioContext: () => ({ src: '', play() { played.push(this.src); }, pause() {}, stop() {}, destroy() {} }) } } as any;
  const first = new MiniGameSound(platform, 'https://game.example/avalon', () => {});
  first.activate();
  assert.equal(saved, undefined);
  first.configure('music', false);
  const second = new MiniGameSound(platform, 'https://game.example/avalon', () => {});
  second.activate(); assert.equal(played.length, 1);
  second.effect('tap'); assert.equal(played.length, 2);
  second.configure('effects', false);
  const muted = new MiniGameSound(platform, 'https://game.example/avalon', () => {});
  muted.activate(); muted.effect('tap'); muted.foreground(false); muted.foreground(true);
  assert.equal(played.length, 2);
  assert.deepEqual(muted.preferences, { music: false, effects: false });
});

test('failed startup music can retry on the next interaction', () => {
  let plays = 0, destroyed = 0; let fail: (() => void) | undefined;
  const sound = new MiniGameSound({ get() {}, set() {}, runtime: { createInnerAudioContext: () => ({ src: '', play() { plays++; }, pause() {}, stop() {}, destroy() { destroyed++; }, onError(callback: () => void) { fail = callback; } }) } } as any, 'https://game.example/avalon', () => {});
  sound.activate();
  assert.equal(plays, 1);
  fail!(); assert.equal(destroyed, 1);
  sound.activate(); assert.equal(plays, 2);
});

test('voice takes audio priority and background music resumes only after voice ends',()=>{
 let plays=0,pauses=0;const sound=new MiniGameSound({get(){},set(){},runtime:{createInnerAudioContext:()=>({src:'',play(){plays++;},pause(){pauses++;},stop(){},destroy(){}})}} as any,'https://game.example/avalon',()=>{});
 sound.configure('music',true);assert.equal(plays,1);sound.voiceActive(true);assert.equal(pauses,1);sound.activate();sound.effect('tap');sound.foreground(true);assert.equal(plays,1);
 sound.voiceActive(false);assert.equal(plays,2);
});
