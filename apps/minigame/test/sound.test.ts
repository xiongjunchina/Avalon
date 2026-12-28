import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MiniGameSound } from '../src/platform/sound.js';
import { BACKGROUND_MUSIC } from '../../web/src/audio-catalog.js';
import type { GameView } from '@avalon/contracts';
const fixture = { file: '/audio/test-theme.mp3', title: 'Test fixture' };
const track = { lobby: fixture, table: fixture };

test('no published music means no background requests, including with a saved opt-in', () => {
  const played: string[] = [];
  const platform = { get: () => '{"music":true,"effects":true}', set() {}, runtime: {
    createInnerAudioContext: () => ({ src: '', play() { played.push(this.src); }, stop() {}, destroy() {} })
  } } as any;
  const sound = new MiniGameSound(platform, 'https://game.example/avalon', assert.fail, null);
  sound.activate();
  sound.foreground(false); sound.foreground(true);
  sound.voiceActive(true); sound.effect('tap'); sound.voiceActive(false);
  assert.deepEqual(played, []);
  sound.effect('tap');
  assert.deepEqual(played, ['https://game.example/audio/v3/tap.mp3']);
  sound.configure('effects', false);
  sound.effect('tap');
  assert.equal(played.length, 1);
  assert.equal(sound.preferences.music, true);
});

test('configured test music starts on entry with shared web assets and pauses on background', () => {
  const played: string[] = [], paused: string[] = [];
  const platform = { get() {}, set() {}, runtime: { createInnerAudioContext: () => ({ src: '', play() { played.push(this.src); }, pause() { paused.push(this.src); }, stop() {}, destroy() {} }) } } as any;
  const sound = new MiniGameSound(platform, 'https://game.example/avalon', () => {}, track);
  assert.deepEqual(sound.preferences, { music: true, effects: true });
  sound.activate();
  assert.equal(played.length, 1);
  assert.equal(played[0], 'https://game.example' + fixture.file);
  sound.effect('tap'); assert.equal(played.length, 2);
  sound.foreground(false); assert.equal(paused.length, 1);
  sound.effect('tap'); assert.equal(played.length, 2);
  sound.foreground(true); assert.equal(played.length, 3);
});

test('saved music and effect choices remain independent across new entries', () => {
  let saved: string | undefined; const played: string[] = [];
  const platform = { get() { return saved; }, set(_key: string, value: string) { saved = value; }, runtime: { createInnerAudioContext: () => ({ src: '', play() { played.push(this.src); }, pause() {}, stop() {}, destroy() {} }) } } as any;
  const first = new MiniGameSound(platform, 'https://game.example/avalon', () => {}, track);
  first.activate();
  assert.equal(saved, undefined);
  first.configure('music', false);
  const second = new MiniGameSound(platform, 'https://game.example/avalon', () => {}, track);
  second.activate(); assert.equal(played.length, 1);
  second.effect('tap'); assert.equal(played.length, 2);
  second.configure('effects', false);
  const muted = new MiniGameSound(platform, 'https://game.example/avalon', () => {}, track);
  muted.activate(); muted.effect('tap'); muted.foreground(false); muted.foreground(true);
  assert.equal(played.length, 2);
  assert.deepEqual(muted.preferences, { music: false, effects: false });
});

test('failed startup music records the native error and can retry on the next interaction', t => {
  let plays = 0, destroyed = 0; let fail: ((error:{errCode:number;errMsg:string}) => void) | undefined;
  const warnings=t.mock.method(console,'warn',()=>{});
  const sound = new MiniGameSound({ get() {}, set() {}, runtime: { createInnerAudioContext: () => ({ src: '', play() { plays++; }, pause() {}, stop() {}, destroy() { destroyed++; }, onError(callback: typeof fail) { fail = callback; } }) } } as any, 'https://game.example/avalon', () => {}, track);
  sound.activate();
  assert.equal(plays, 1);
  fail!({errCode:10002,errMsg:'network error'}); assert.equal(destroyed, 1);
  assert.deepEqual(warnings.mock.calls[0]!.arguments,['[audio] music-load-failed',{src:'https://game.example' + fixture.file,errCode:10002,errMsg:'network error'}]);
  sound.activate(); assert.equal(plays, 2);
});

test('voice takes audio priority and background music resumes only after voice ends',()=>{
 let plays=0,pauses=0;const sound=new MiniGameSound({get(){},set(){},runtime:{createInnerAudioContext:()=>({src:'',play(){plays++;},pause(){pauses++;},stop(){},destroy(){}})}} as any,'https://game.example/avalon',()=>{},track);
 sound.configure('music',true);assert.equal(plays,1);sound.voiceActive(true);assert.equal(pauses,1);sound.activate();sound.effect('tap');sound.foreground(true);assert.equal(plays,1);
 sound.voiceActive(false);assert.equal(plays,2);
});

test('music changes once at deal, stays in the guide and respects voice, mute, results and re-entry',()=>{
  const played:string[]=[], stopped:string[]=[], destroyed:string[]=[];
  const platform={get:()=>'{"music":true,"effects":false}',set(){},runtime:{
    createInnerAudioContext:()=>({src:'',loop:false,play(){assert.ok(this.loop);played.push(this.src);},pause(){},
      stop(){stopped.push(this.src);},destroy(){destroyed.push(this.src);}}),
  }} as any;
  const sound=new MiniGameSound(platform,'https://game.example/avalon',assert.fail);
  const lobby='https://game.example'+BACKGROUND_MUSIC.lobby.file, table='https://game.example'+BACKGROUND_MUSIC.table.file;
  const game=(phase:GameView['phase'])=>({phase,id:'local',rounds:[]} as unknown as GameView);
  sound.activate();sound.update(undefined,false);sound.activate();
  assert.deepEqual(played,[lobby]);
  sound.update(game('dealing'),true);
  sound.update(game('proposing'),true);
  sound.update(undefined,false,game('discussion'));
  sound.update(game('assassination'),true);
  assert.deepEqual(played,[lobby,table]);
  assert.deepEqual(destroyed,[lobby]);
  sound.update(game('finished'),true);
  assert.deepEqual(stopped,[lobby,table]);
  sound.update(undefined,false);
  sound.voiceActive(true);sound.update(game('dealing'),true);
  assert.deepEqual(played,[lobby,table,lobby]);
  sound.foreground(false);sound.voiceActive(false);
  assert.equal(played.length,3);
  sound.foreground(true);
  assert.equal(played.at(-1),table);
  sound.configure('music',false);sound.update(undefined,false);sound.activate();
  assert.equal(played.length,4);
  assert.deepEqual(destroyed,stopped);
  sound.configure('music',true);
  assert.equal(played.at(-1),lobby);
});
