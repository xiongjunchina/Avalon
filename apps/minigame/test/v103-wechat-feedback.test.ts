import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InviteInbox } from '../src/screens/invites.js';
import { gameScreen } from '../src/screens/game.js';
import { lobbyScreen } from '../src/screens/lobby.js';
import { publicPlayerCardScreen } from '../src/ui/orbit-metadata.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { renderWebScreen } from '../src/ui/web-render.js';
import { hitTest } from '../src/ui/layout.js';
import type { SafeViewport } from '../src/ui/layout.js';
import { parityFixture } from '../scripts/parity-fixture.js';

const phone393: SafeViewport = {
  width: 393, height: 844, top: 44, bottom: 34,
  menuButton: { left: 293, right: 381, top: 48, bottom: 80, width: 88, height: 32 },
};

function makeRecordingCtx() {
  const texts: { text: string; fillStyle: string }[] = [];
  const fills: string[] = [];
  const state = { fillStyle: '', font: '' };
  const ctx = new Proxy(state, {
    set(target, key, value) {
      (target as Record<string | symbol, unknown>)[key] = value;
      return true;
    },
    get(target, key) {
      if (key in target) return (target as Record<string | symbol, unknown>)[key];
      if (key === 'measureText') return (s: string) => ({ width: s.length * 7 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') {
        return () => {
          const colors: string[] = [];
          return {
            addColorStop(_: number, c: string) { colors.push(c); },
            toString() { return colors.join(','); },
          };
        };
      }
      if (key === 'fill') return () => { fills.push(String(target.fillStyle)); };
      if (key === 'fillText') return (t: string) => { texts.push({ text: t, fillStyle: String(target.fillStyle) }); };
      return () => {};
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, fills };
}

test('invitation banner exposes top-priority dismiss hitbox and supports auto-hide without losing home invite', () => {
  const inbox = new InviteInbox();
  assert.equal(inbox.receive('401943', '阿明'), true);
  assert.equal(inbox.bannerVisible, true);
  inbox.dismissBanner();
  assert.equal(inbox.bannerVisible, false);
  assert.equal(inbox.code, '401943');
  assert.equal(inbox.receive('888999', '小红'), true);
  assert.equal(inbox.bannerVisible, true);

  const { room, user } = parityFixture('game', 10);
  const model = lobbyScreen({ ...room, game: undefined, phase: 'waiting' }, user);
  model.rows.unshift({ id: 'invitation', text: inbox.label()! });
  const layout = layoutWebScreen(model, phone393);
  const invite = layout.nodes.find(n => n.id === 'invitation')!;
  const close = layout.nodes.find(n => n.id === 'dismiss:invitation')!;
  assert.ok(invite && close);
  const { ctx } = makeRecordingCtx();
  const hits = renderWebScreen(model, { getContext: () => ctx } as unknown as HTMLCanvasElement, phone393, undefined, layout);
  assert.equal(hitTest(hits, close.x + close.width / 2, close.y + close.height / 2)?.id, 'dismiss:invitation');
  assert.equal(hitTest(hits, invite.x + 20, invite.y + invite.height / 2)?.id, 'invitation');
  assert.equal(inbox.take(), '888999');
  assert.equal(inbox.bannerVisible, false);
});

test('dealing 5-second countdown paints text AFTER sheet-frame backdrop instead of blank white screen', () => {
  const { room, user } = parityFixture('game', 6);
  room.game!.phase = 'dealing';
  room.game!.dealEndsAt = '2026-12-24T00:00:05.000Z';
  const model = gameScreen(room, user, { privateRoleVisible: false, ballotVisible: false }, Date.parse('2026-12-24T00:00:01.000Z'));
  const drawOrder: string[] = [];
  const styles = new Map<string, { fillStyle: string; font: string }>();
  const state = { fillStyle: '', font: '' };
  const ctx = new Proxy(state, {
    set(target, key, value) { (target as Record<string | symbol, unknown>)[key] = value; return true; },
    get(target, key) {
      if (key in target) return (target as Record<string | symbol, unknown>)[key];
      if (key === 'measureText') return (s: string) => ({ width: s.length * 7 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (key === 'fill') return () => { drawOrder.push('fill'); };
      if (key === 'fillText') return (t: string) => { drawOrder.push('text:' + t); styles.set(t, { fillStyle: state.fillStyle, font: state.font }); };
      return () => {};
    },
  });
  renderWebScreen(model, { getContext: () => ctx } as unknown as HTMLCanvasElement, phone393);
  const firstCountdownIdx = drawOrder.lastIndexOf('text:4');
  const lastPanelFillIdx = drawOrder.lastIndexOf('fill');
  assert.ok(firstCountdownIdx > 0, 'countdown digit must render');
  for (const label of ['经典模式', '6 人局', '正在发牌', '蓝方', '红方', '取经护法 ×2', '发牌后点击「', '真身', '」私下查看身份']) {
    assert.ok(styles.has(label), label);
  }
  assert.equal(styles.get('真身')!.fillStyle, '#b51e21');
  assert.match(styles.get('真身')!.font, /^700 /);
  assert.match(styles.get('发牌后点击「')!.font, /^400 /);
  assert.equal(styles.get('」私下查看身份')!.fillStyle, '#6e5032');
  assert.doesNotMatch(drawOrder.join(''), /第.*轮/);
  assert.ok(lastPanelFillIdx < firstCountdownIdx, 'sheet-frame backdrop must paint before countdown text, never after');

  room.settings.autoRevealRoleEnabled = true;
  const expired = gameScreen(room, user, { privateRoleVisible: true, ballotVisible: false }, Date.parse(room.game!.dealEndsAt));
  assert.doesNotMatch(JSON.stringify(expired), /第.*轮|evilIds|selfBrawl|players|nickname/);
  styles.clear();
  const hits = renderWebScreen(expired, { getContext: () => ctx } as unknown as HTMLCanvasElement, phone393);
  assert.deepEqual(hits, []);
  assert.ok(styles.has('同步身份') && styles.has('发牌后自动亮牌，请避开旁人视线'));
  assert.ok(!styles.has('真身'));
});

test('waiting room seats are tappable and player card exposes playerCode, copy, add-friend, and host kick', () => {
  const { room, user } = parityFixture('game', 6);
  const members = room.members.map((m, i) => ({ ...m, playerCode: String(100001 + i) }));
  const waiting = { ...room, game: undefined, phase: 'waiting' as const, members };
  const layout = layoutWebScreen(lobbyScreen(waiting, user), phone393);
  const seats = layout.nodes.filter(n => n.id.startsWith('member:'));
  assert.equal(seats.length, 6);
  assert.ok(seats.every(s => !s.disabled));

  const target = members.find(m => m.id !== user.id)!;
  const card = publicPlayerCardScreen({
    member: target, selfId: user.id, isHost: false, canKick: true, inGame: false,
  }, lobbyScreen(waiting, user));
  assert.ok(card.rows.some(r => r.id === 'summary:playerCode' && r.text === `仙友 ID：#${target.playerCode}`));
  assert.ok(card.rows.some(r => r.id === `memberCode:copy:${target.playerCode}`));
  assert.ok(card.rows.some(r => r.id === `memberFriend:add:${target.id}`));
  assert.ok(card.rows.some(r => r.id === `memberKick:${target.id}`));
  const cardLayout = layoutWebScreen(card, phone393);
  assert.ok(cardLayout.nodes.some(n => n.id === `memberFriend:add:${target.id}` && n.kind === 'button' && n.primary));
  assert.ok(cardLayout.nodes.some(n => n.id === `memberCode:copy:${target.playerCode}` && n.kind === 'button'));

  const accepted = publicPlayerCardScreen({
    member: target, selfId: user.id, isHost: false, canKick: false, inGame: true,
    friend: { id: target.id, nickname: target.nickname, playerCode: target.playerCode!, status: 'accepted', isSender: true, online: true },
  }, lobbyScreen(waiting, user));
  assert.ok(!accepted.rows.some(r => r.id.startsWith('memberFriend:')));
  assert.ok(accepted.rows.some(r => r.id === 'guide:friendState' && r.text.includes('已经是仙友')));
});

test('waiting room voice buttons and toolbar sound button use high-contrast non-ivory palettes', () => {
  const { room, user } = parityFixture('game', 6);
  const waiting = lobbyScreen({ ...room, game: undefined, phase: 'waiting' }, user);
  waiting.web!.voice = { joined: false, connecting: false, muted: true, deafened: true, members: 0, speakers: 0 };
  waiting.web!.soundPreferences = { music: true, effects: true };
  const layout = layoutWebScreen(waiting, phone393);
  const joinBtn = layout.nodes.find(n => n.id === 'voice:join')!;
  assert.equal(joinBtn.tone, 'green');
  assert.equal(joinBtn.primary, true);

  const { ctx, fills } = makeRecordingCtx();
  renderWebScreen(waiting, { getContext: () => ctx } as unknown as HTMLCanvasElement, phone393, undefined, layout);
  assert.ok(fills.some(f => f.includes('#0f766e')), 'expected high-contrast teal/emerald fill for sound/join voice');

  const joined = lobbyScreen({ ...room, game: undefined, phase: 'waiting' }, user);
  joined.web!.voice = { joined: true, connecting: false, muted: true, deafened: true, members: 2, speakers: 1 };
  const joinedLayout = layoutWebScreen(joined, phone393);
  assert.equal(joinedLayout.nodes.find(n => n.id === 'voice:microphone')?.tone, 'green');
  assert.equal(joinedLayout.nodes.find(n => n.id === 'voice:speaker')?.tone, 'blue');
  assert.equal(joinedLayout.nodes.find(n => n.id === 'voice:leave')?.tone, 'red');
});
