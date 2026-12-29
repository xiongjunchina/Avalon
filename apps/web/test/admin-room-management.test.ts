import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultSettings, type DedicatedRoom } from '@avalon/contracts';
import { adminRoomPhaseLabel, closeDedicatedRoomSession, reclaimDedicatedRoom, reclaimPlayerCode } from '../src/admin-room-state';
import { DedicatedRoomCard } from '../src/SpecialAdmin';
import { GameDialog } from '../src/game-dialog';
import { describe } from '../src/api';

const dedicated: DedicatedRoom = {
  id: 'dedicated-config-id', code: '999999', name: '固定测试专属房',
  managerId: 'manager-id', managerName: '测试房主', managerCode: '123456',
  settings: { ...defaultSettings, playerCount: 12 }, hasPassword: true,
  activeRoomId: 'actual-session-room-id', activePhase: 'finished',
};

test('dedicated room card distinguishes waiting, playing and completed sessions with a close action', () => {
  for (const phase of ['waiting', 'playing', 'finished'] as const) {
    const html = renderToStaticMarkup(createElement(DedicatedRoomCard, {
      room: { ...dedicated, activePhase: phase }, busy: false, onEdit() {}, onEnd() {}, onReclaim() {},
    }));
    assert.ok(html.includes(adminRoomPhaseLabel(phase)), phase);
    assert.match(html, /<button[^>]*disabled=""[^>]*>修改配置与密码<\/button>/);
    assert.match(html, /<button[^>]*class="admin-action-btn danger"[^>]*>结束本次房间<\/button>/);
    assert.doesNotMatch(html, /已开桌|回收专属房/);
    if (phase === 'finished') assert.match(html, /房主可返回等待区续局/);
  }
  assert.equal(adminRoomPhaseLabel('finished'), '已结束 · 待续局');
  assert.equal(adminRoomPhaseLabel(undefined), '状态待刷新');
});

test('idle dedicated rooms can be edited and have no current-session close button', () => {
  const html = renderToStaticMarkup(createElement(DedicatedRoomCard, {
    room: { ...dedicated, activeRoomId: undefined, activePhase: undefined }, busy: false, onEdit() {}, onEnd() {}, onReclaim() {},
  }));
  assert.match(html, /待开桌/);
  assert.match(html, /回收专属房/);
  assert.doesNotMatch(html, /disabled=|结束本次房间/);
});

test('reclaim confirms the holder and sends only the displayed grant or idle room',async()=>{
  const calls:unknown[]=[];
  const request=async(path:string,body:object)=>{calls.push([path,body]);return {newCode:'568341'};};
  const idle={...dedicated,activeRoomId:undefined,activePhase:undefined};
  const grant={code:'888888',state:'assigned' as const,userId:'owner',assignmentId:'grant',note:'',nickname:'仙友甲'};
  await reclaimDedicatedRoom(dedicated,request,async()=>true);
  await reclaimDedicatedRoom(idle,request,async()=>false);
  await reclaimPlayerCode(grant,request,async()=>false);
  await reclaimPlayerCode({...grant,assignmentId:null},request,async()=>true);
  assert.deepEqual(calls,[]);
  await reclaimDedicatedRoom(idle,request,async text=>/999999.*测试房主.*历史战绩/.test(text));
  const result=await reclaimPlayerCode(grant,request,async text=>/仙友甲.*888888.*普通仙友码/.test(text));
  assert.match(result!,/568341/);
  assert.deepEqual(calls,[
    ['/dedicated-rooms/dedicated-config-id/reclaim',{code:idle.code,managerId:idle.managerId}],
    ['/player-codes/888888/reclaim',{userId:'owner',assignmentId:'grant',state:'assigned'}],
  ]);
});

test('confirmed closing targets only the active room and explicitly preserves the dedicated configuration', async () => {
  const requests: Array<{path:string;body:object}> = [];
  let prompt = '';
  assert.equal(await closeDedicatedRoomSession(dedicated, async (path, body) => { requests.push({path,body}); }, text => { prompt=text;return true; }), true);
  assert.deepEqual(requests, [{path:'/rooms/actual-session-room-id/kill',body:{}}]);
  assert.match(prompt, /999999/);
  assert.match(prompt, /专属房号、配置、密码与历史对局均保留/);
  assert.match(prompt, /本局已结束，此操作仅释放本次房间占用/);
  assert.equal(dedicated.id, 'dedicated-config-id');
  let playingPrompt = '';
  await closeDedicatedRoomSession({ ...dedicated, activePhase: 'playing' }, async () => {}, text => { playingPrompt = text; return false; });
  assert.match(playingPrompt, /当前对局仍在进行，继续将中止本局/);
});

test('cancellation or a room without a live session performs no management request', async () => {
  let requests = 0, confirmations = 0;
  const request = async () => { requests++; };
  assert.equal(await closeDedicatedRoomSession(dedicated, request, () => { confirmations++;return false; }), false);
  assert.equal(await closeDedicatedRoomSession({ ...dedicated, activeRoomId: undefined }, request, () => { confirmations++;return true; }), false);
  assert.equal(requests, 0);
  assert.equal(confirmations, 1);
});

test('failed close stays a failure and completed-game entry explains the two recovery paths', async () => {
  await assert.rejects(closeDedicatedRoomSession(dedicated, async () => { throw new Error('NETWORK_FAILED'); }, () => true), /NETWORK_FAILED/);
  const message = describe(new Error('GAME_FINISHED'));
  assert.match(message, /本局已结束/);
  assert.match(message, /房主返回等待区/);
  assert.match(message, /管理员结束本次房间后重新开桌/);
  assert.doesNotMatch(message, /本局已开始/);
});

test('game prompts escape untrusted names and a pending cancel cannot close a room',async()=>{
  const html=renderToStaticMarkup(createElement(GameDialog,{request:{kind:'input',message:'<玩家>',initial:'30'},finish:()=>{}}));
  assert.match(html,/&lt;玩家&gt;/);assert.match(html,/value="30"/);assert.match(html,/取消/);
  let writes=0;
  const closed=await closeDedicatedRoomSession(dedicated,async()=>writes++,async()=>false);
  assert.equal(closed,false);assert.equal(writes,0);
});
