import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOM_CHAT_PHRASES } from '@avalon/contracts';
import { parityFixture } from '../scripts/parity-fixture.js';
import { entryScreen } from '../src/screens/entry.js';
import { lobbyScreen } from '../src/screens/lobby.js';
import { publicPlayerCardScreen } from '../src/ui/orbit-metadata.js';
import { gameScreen, gameAction } from '../src/screens/game.js';
import { TimedNotice } from '../src/screens/timed-notice.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { renderWebScreen, setWebFonts } from '../src/ui/web-render.js';
import { setDocumentTextMeasurer } from '../src/ui/web-document-layout.js';
import { hitTest } from '../src/ui/layout.js';
import type { SafeViewport } from '../src/ui/layout.js';

const phone393: SafeViewport = {
  width: 393, height: 844, top: 44, bottom: 34,
  menuButton: { left: 293, right: 381, top: 48, bottom: 80, width: 88, height: 32 },
};

test('393px home keeps account, friends, sound and switch on one row beside the capsule buffer', () => {
  const user = { id: 'u1', nickname: '老熊', playerCode: '123456', avatar: 'leaf' as const };
  const model = { ...entryScreen(user), web: { page: 'home' as const, user, friendRequests: 1 } };
  const { nodes } = layoutWebScreen(model, phone393);
  const account = nodes.find(n => n.id === 'account')!;
  const friends = nodes.find(n => n.id === 'friends')!;
  const sound = nodes.find(n => n.id === 'sound')!;
  const sw = nodes.find(n => n.id === 'switch')!;
  assert.equal(new Set([account.y, friends.y, sound.y, sw.y]).size, 1);
  assert.ok(sw.x + sw.width <= phone393.menuButton!.left - 8 - 48 + 1);
});

test('room and game move chat to the mission heading row and enlarge the remaining three toolbar buttons', () => {
  const { room, user } = parityFixture('game', 11);
  for (const model of [lobbyScreen({ ...room, game: undefined, phase: 'waiting' }, user), gameScreen(room, user, { privateRoleVisible: false, ballotVisible: false })]) {
    const { nodes } = layoutWebScreen(model, phone393);
    const toolbar = nodes.filter(n => n.fixed && n.badge === 'table-toolbar');
    assert.ok(!toolbar.some(n => n.id === 'chat'));
    for (const id of ['friends', 'more', 'guide']) {
      const btn = toolbar.find(n => n.id === id)!;
      assert.equal(btn.width, 48);
      assert.equal(btn.fontSize, 13);
    }
    const chat = nodes.find(n => n.id === 'chat')!;
    const heading = nodes.find(n => n.id === (room.game && model.web!.room?.game ? 'mission-overview-heading' : 'waiting-missions-heading'))!;
    assert.equal(chat.y, heading.y);
    assert.ok(chat.width >= 74 && chat.height >= 28);
  }
});

test('in-room alerts render with close affordance, own top tap priority and auto-dismiss on timer', () => {
  let value = '', redraws = 0;
  let scheduled: (() => void) | undefined;
  const timed = new TimedNotice(() => value, v => { value = v; }, () => { redraws++; }, fn => { scheduled = fn; return 1; }, () => { scheduled = undefined; }, 4000);
  timed.show('阿明：准备开局了吗');
  assert.equal(value, '阿明：准备开局了吗');
  assert.ok(scheduled);
  timed.clear();
  assert.equal(scheduled, undefined);
  timed.show('系统提示', 4000);
  (scheduled as (() => void) | undefined)?.();
  assert.equal(value, '');
  assert.ok(redraws >= 3);

  const { room, user } = parityFixture('game', 11);
  const model = { ...gameScreen(room, user, { privateRoleVisible: false, ballotVisible: false }) };
  model.rows = [{ id: 'notice', text: '阿明：这把你像狼' }, ...model.rows];
  const layout = layoutWebScreen(model, phone393);
  const alert = layout.nodes.find(n => n.id === 'notice')!;
  assert.equal(alert.skin, 'home-alert');
  const ctx = new Proxy({}, { get: (_, key) => key === 'measureText' ? (s: string) => ({ width: s.length * 7 }) : key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {} });
  const hits = renderWebScreen(model, { getContext: () => ctx } as unknown as HTMLCanvasElement, phone393, undefined, layout);
  assert.equal(hitTest(hits, alert.x + alert.width - 10, alert.y + alert.height / 2)?.id, 'notice');
});

test('Canvas renders in scheme B1 families (Noto Sans SC, Ma Shan Zheng, monospace codes, system sans nicknames)', () => {
  setWebFonts({ sans: 'Noto Sans SC', calligraphy: 'Ma Shan Zheng', display: 'ZCOOL XiaoWei', homeInterface: 'Home Interface' });
  const drawnFonts: string[] = [];
  let font = '';
  const ctx = new Proxy({}, { set: (_, key, v) => { if (key === 'font') font = String(v); return true; }, get: (_, key) => key === 'measureText' ? (s: string) => ({ width: s.length * 7 }) : key === 'createLinearGradient' || key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => { if (key === 'fillText') drawnFonts.push(font); } });
  const { room, user } = parityFixture('game', 11);
  renderWebScreen(gameScreen(room, user, { privateRoleVisible: false, ballotVisible: false }), { getContext: () => ctx } as unknown as HTMLCanvasElement, phone393);
  setDocumentTextMeasurer(undefined);
  assert.ok(drawnFonts.length > 0);
  assert.ok(!drawnFonts.some(f => /ZCOOL XiaoWei|Home Interface|Segoe UI/i.test(f)), drawnFonts.join('\n'));
  assert.ok(drawnFonts.some(f => /monospace/i.test(f)), 'room code should use monospace under scheme B1');
});

test('compact chronicle modal keeps ten decrypted 12-player rounds concise and hides named chat presets', () => {
  assert.equal(ROOM_CHAT_PHRASES.length, 19);
  assert.ok(!ROOM_CHAT_PHRASES.some(p => /Dennis|熊叔|陈欣/.test(p)));
  const { room, user } = parityFixture('battle-public', 12);
  const template = room.game!.rounds[0]!;
  room.game!.phase = 'finished';
  room.game!.rounds = Array.from({ length: 10 }, (_, i) => ({
    ...template, number: i + 1, mission: Math.min(5, Math.floor(i / 2) + 1),
    result: i % 2 === 1 ? { passed: true, successes: 3, failures: 0, cards: Object.fromEntries(template.team.map(id => [id, true])) } : undefined,
  }));
  const layout = layoutWebScreen(gameScreen(room, user, { privateRoleVisible: false, ballotVisible: false, overlay: 'history' }), phone393);
  const frames = layout.nodes.filter(n => n.id.startsWith('round-vote-frame:'));
  assert.equal(frames.length, 10);
  const avgHeight = frames.reduce((s, n) => s + n.height, 0) / frames.length;
  assert.ok(avgHeight < 260, `expected compact round height < 260px, got ${avgHeight.toFixed(1)}px`);
  assert.equal(layout.nodes.find(n => n.id === 'round-navigation')?.fixed, true);
});

test('host mute and waiting-seat shortcuts hit the action, not the underlying card or table',()=>{
  const {room,user}=parityFixture('game',6);
  const member=room.members[1]!;
  const table=gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false});
  const waiting=lobbyScreen({...room,phase:'waiting',game:undefined},user);
  const ctx=new Proxy({} as any,{get:(_,key)=>key==='measureText'?(s:string)=>({width:s.length*7}):
    key==='createLinearGradient'||key==='createRadialGradient'?()=>({addColorStop(){}}):()=>{}});
  for(const width of [360,393,412]){
    const viewport={...phone393,width};
    const seats=renderWebScreen(table,{getContext:()=>ctx} as unknown as HTMLCanvasElement,viewport);
    const other=seats.find(node=>node.id==='player:'+member.id)!;
    const avatar=layoutWebScreen(table,viewport).nodes.find(node=>node.id===other.id)!.avatarSize!;
    assert.equal(hitTest(seats,other.x+other.width/2,other.y+avatar/2)?.id,other.id);
    assert.equal(hitTest(seats,other.x+other.width/2,other.y+avatar+10)?.id,'metadata:'+other.id);
    for(const muted of [false,true]){
      const card=publicPlayerCardScreen({member,selfId:user.id,isHost:false,canKick:false,inGame:true,canToggleMute:true,isMuted:muted},table);
      for(const [model,id] of [[card,'playerMute:toggle:'+member.id],[waiting,'memberKick:'+member.id],[waiting,'editMyProfile']] as const){
        const hits=renderWebScreen(model,{getContext:()=>ctx} as unknown as HTMLCanvasElement,viewport);
        const button=hits.find(h=>h.id===id);
        assert.ok(button,width+' '+id);
        assert.equal(hitTest(hits,button.x+button.width/2,button.y+button.height/2)?.id,id);
      }
      room.game.mutedPlayerIds=muted?[member.id]:[];
      const command=gameAction(room,user,'togglePlayerMute:'+member.id,{privateRoleVisible:false,ballotVisible:false});
      assert.equal(command?.type,'togglePlayerMute');
      assert.deepEqual(command?.payload,{targetUserId:member.id,muted:!muted});
    }
  }
  setDocumentTextMeasurer(undefined);
});

test('invite avatar reaches the Canvas draw call on the home screen and in a room',()=>{
  const {room,user}=parityFixture('game');
  const img={width:80,height:80},art={get:(k:string)=>k==='my-guest.png'?img:undefined};
  for(const model of [entryScreen(user),gameScreen(room,user,{privateRoleVisible:false,ballotVisible:false})]){
    let drawn=0;
    const ctx=new Proxy({} as any,{get:(_,k)=>k==='measureText'?(s:string)=>({width:s.length*7}):
      k==='createLinearGradient'||k==='createRadialGradient'?()=>({addColorStop(){}}):k==='drawImage'?(image:unknown)=>{if(image===img)drawn++;}:()=>{}});
    model.web??={page:'home',user};
    model.web.inviteAvatar='my-guest.png';
    model.rows.unshift({id:'invitation',text:'仙友邀请你入房'});
    renderWebScreen(model,{getContext:()=>ctx} as unknown as HTMLCanvasElement,phone393,art as never);
    assert.ok(drawn>0,model.web.page);
  }
  setDocumentTextMeasurer(undefined);
});
