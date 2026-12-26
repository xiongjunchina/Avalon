import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultSettings, type RoomView } from '@avalon/contracts';
import { createGame, projectGame, transition } from '@avalon/game-core';
import { GamePanel } from '../src/GamePanel';
import { VoiceControls } from '../src/VoiceControls';
import type { VoiceState } from '../src/agora-voice';

const noop = () => {};
const voice: VoiceState = { status: 'connected', muted: false, deafened: false,
  speakingUids: new Set(), onlineUids: new Set(), micOpenUids: new Set(), uid: 1 };
const wakeLock = { supported: true, enabled: false, active: false, pending: false, notice: '', toggle: noop };
const controls = (state: VoiceState, wake = wakeLock, inGame = false) => createElement(VoiceControls, {
  inGame,
  voiceState: state, onJoin: noop, onLeave: noop, onToggleMute: noop, onToggleDeafen: noop, onReconnect: noop, wakeLock: wake,
});
const render = (state: VoiceState, wake = wakeLock) => renderToStaticMarkup(controls(state, wake));

test('the only in-game voice entry is in the mission summary, before the seats and action dock', () => {
  const members = Array.from({ length: 10 }, (_, i) => ({
    id: `p${i}`, seat: i + 1, nickname: `仙友${i + 1}`, online: true, ready: true,
  }));
  const settings = { ...defaultSettings, playerCount: members.length, brawlModeEnabled: true, voiceChatEnabled: true };
  const game = createGame('voice-row', members, settings, a => a);
  game.mission = 4;
  const room: RoomView = {
    id: 'room', code: 'TEST', hostId: 'p0', version: 1, phase: 'playing', settings,
    acceptingNewMembers: false, members, game: projectGame(game, 'p0'),
  };
  const panel = (state?: VoiceState) => renderToStaticMarkup(createElement(GamePanel, {
    room, userId: 'p0', disabled: false, connected: true, send: noop, voiceState: state,
    voiceControls: state && controls(state, wakeLock, true),
  }));
  assert.doesNotMatch(panel(), /data-voice=|开启语音|实时语音控制/);
  for (const status of ['disconnected', 'connecting', 'connected', 'error'] as const) {
    const html = panel({ ...voice, status });
    const summary = html.slice(html.indexOf('game-current-summary'), html.indexOf('arena-phase-slot'));
    assert.match(summary, /需2败/);
    assert.equal((html.match(/aria-label="(?:开启语音|实时语音控制)"/g) ?? []).length, 1);
    assert.match(summary, /aria-label="(?:开启语音|实时语音控制)"/);
    assert.ok(html.indexOf('arena-phase-slot') < html.indexOf('aria-label="对局座位表"'));
  }
});

test('compact voice actions preserve mute safeguards, recovery, wake lock and exit', () => {
  const compact = (state: VoiceState) => renderToStaticMarkup(controls(state, wakeLock, true));
  assert.match(compact({ ...voice, status: 'connecting' }), /取消语音连接/);
  assert.match(compact({ ...voice, status: 'error' }), /重试/);
  const live = compact({ ...voice, recoveryNeeded: true });
  for (const label of ['静音麦克风', '静音房间声音', '点击恢复语音', '保持亮屏', '退出语音']) {
    assert.ok(live.includes(`aria-label="${label}"`), label);
  }
  const recovering = compact({ ...voice, recovering: true, muted: true, deafened: true });
  assert.match(recovering, /恢复中/);
  assert.match(recovering, /<button[^>]*disabled=""[^>]*aria-label="开启麦克风"/);
  assert.match(recovering, /<button[^>]*disabled=""[^>]*aria-label="取消静音全房"/);
  assert.match(recovering, /<button(?![^>]*disabled)[^>]*aria-label="退出语音"/);
});

test('voice controls expose the optional screen preference only during a voice session and always retain an exit', () => {
  const disconnected = render({ ...voice, status: 'disconnected' });
  assert.match(disconnected, /开启语音/); assert.doesNotMatch(disconnected, /保持亮屏/);
  for (const status of ['connected', 'connecting', 'error'] as const) {
    const html = render({ ...voice, status });
    assert.match(html, /voice-options-row/); assert.match(html, /aria-pressed="false"/); assert.match(html, /保持亮屏/);
    assert.match(html, /leave-voice-btn/);
  }
});

test('recovery needs an explicit action and uses a yellow status instead of claiming a healthy call', () => {
  const html = render({ ...voice, recoveryNeeded: true, recoveryMessage: '请恢复麦克风' });
  assert.match(html, /voice-status-dot connecting/); assert.match(html, /点击恢复语音/);
  assert.doesNotMatch(html, /voice-status-dot connected/);
  const recovering = render({ ...voice, recoveryNeeded: true, recovering: true });
  assert.match(recovering, /恢复中…/); assert.doesNotMatch(recovering, /voice-recovery-action/);
  assert.match(recovering, /leave-voice-btn/);
});

test('wake-lock denial and browser limitations remain inline without claiming the preference is on', () => {
  const html = render(voice, { ...wakeLock, supported: false, notice: '当前浏览器不支持保持亮屏' });
  assert.match(html, /disabled=""/); assert.match(html, /当前浏览器不支持保持亮屏/); assert.match(html, /aria-pressed="false"/);
});

test('recovering players can still mute themselves or silence the room while opening audio stays blocked', () => {
  const button = (html: string, className: string) => {
    const tag = html.match(new RegExp(`<button\\b(?=[^>]*class="[^"]*\\b${className}\\b)[^>]*>`));
    assert.ok(tag, className); return tag[0];
  };
  const live = render({ ...voice, recovering: true });
  assert.doesNotMatch(button(live, 'mic-btn'), /disabled/);
  assert.doesNotMatch(button(live, 'deafen-btn'), /disabled/);
  assert.doesNotMatch(button(live, 'leave-voice-btn'), /disabled/);
  const silent = render({ ...voice, recovering: true, muted: true, deafened: true });
  assert.match(button(silent, 'mic-btn'), /disabled/);
  assert.match(button(silent, 'deafen-btn'), /disabled/);
  assert.doesNotMatch(button(silent, 'leave-voice-btn'), /disabled/);
});

test('speaker sees push-to-talk until the deadline and listeners cannot open the mic or start a vote',()=>{
  const members=Array.from({length:6},(_,i)=>({id:'p'+i,seat:i+1,nickname:'仙友'+i,online:true,ready:true}));
  const settings={...defaultSettings,playerCount:6,captainMode:'seat_order' as const,voiceChatEnabled:true,discussionMode:'ordered' as const};
  const fresh=createGame('ordered',members,settings,a=>a);fresh.phase='proposing';
  const game=transition(fresh,'p0',{type:'proposeTeam',payload:{playerIds:['p0','p1'],direction:'clockwise'}},[]);
  function panel(userId:string){
    const room:RoomView={id:'r',code:'123456',hostId:'p0',phase:'playing',version:1,settings,members,
      acceptingNewMembers:false,game:projectGame(game,userId)};
    return renderToStaticMarkup(createElement(GamePanel,{room,userId,disabled:false,connected:true,send:noop,
      voiceState:{...voice,muted:true},micMode:userId==='p0'?'hold':'listen',onHoldTalk:noop}));
  }
  assert.match(panel('p0'),/按住发言/);
  assert.doesNotMatch(panel('p0'),/锁定并开启投票/);
  assert.doesNotMatch(panel('p1'),/按住发言|锁定并开启投票/);
  game.discussionState!.speakerEndsAt=new Date(1000).toISOString();
  const expired=panel('p0');
  assert.doesNotMatch(expired,/<button(?![^>]*disabled)[^>]*>按住发言/);
});
