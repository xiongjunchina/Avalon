import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roleDescriptions } from '../../../packages/contracts/src/role-descriptions.js';
import { parityFixture, parityPlayerData } from '../scripts/parity-fixture.js';
import { PlayerPanel } from '../src/screens/player-panel.js';
import { gameScreen } from '../src/screens/game.js';
import { lobbyScreen, needsReadyReminder, READY_REMINDER_DELAY_MS, readyReminder } from '../src/screens/lobby.js';
import { publicPlayerCardScreen } from '../src/ui/orbit-metadata.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { renderWebScreen } from '../src/ui/web-render.js';
import type { SafeViewport } from '../src/ui/layout.js';

const phone393: SafeViewport = {
  width: 393, height: 844, top: 44, bottom: 34,
  menuButton: { left: 293, right: 381, top: 48, bottom: 80, width: 88, height: 32 },
};

test('Guanyin copy is simplified for beginners without saying 两位仙友 or repeating task-card rules', () => {
  assert.doesNotMatch(roleDescriptions.guinevere.ability, /两位仙友/);
  assert.match(roleDescriptions.guinevere.ability, /一好一坏|一蓝一红/);
  assert.match(roleDescriptions.guinevere.ability, /黄眉老怪/);
  for (const [role, desc] of Object.entries(roleDescriptions)) {
    assert.doesNotMatch(desc.ability, /任务只能出成功|任务可出成功或失败/, `${role} should not repeat basic task-card rules`);
  }
});

test('friends modal keeps a fixed height and pinned tabs across invite, friends, and add tabs', () => {
  const heights: number[] = [];
  const tabYs: number[] = [];
  for (const friendTab of ['invite', 'friends', 'add'] as const) {
    const layout = layoutWebScreen({
      title: '仙友录',
      rows: [],
      web: {
        page: 'sheet',
        document: {
          kind: 'friends',
          modal: true,
          friendTab,
          roomCode: '441993',
          roomMemberIds: [],
          canInvite: true,
          user: { id: 'u1', nickname: '老X', playerCode: '276727', avatar: 'leaf' },
          friends: [],
        } as never,
      },
    }, phone393);
    const frame = layout.nodes.find(n => n.id === 'dialog-frame')!;
    const tab = layout.nodes.find(n => n.id === 'friendTab:invite')!;
    assert.ok(frame && tab);
    heights.push(frame.height);
    tabYs.push(tab.y);
    assert.equal(tab.fixed, true);
  }
  assert.equal(new Set(heights).size, 1, `expected uniform dialog height across tabs, got ${heights.join(',')}`);
  assert.equal(new Set(tabYs).size, 1, `expected pinned tab Y across tabs, got ${tabYs.join(',')}`);
  const inviteLayout = layoutWebScreen({
    title: '仙友录', rows: [],
    web: { page: 'sheet', document: { kind: 'friends', modal: true, friendTab: 'invite', roomCode: '441993', roomMemberIds: [], canInvite: true, user: { id: 'u1', nickname: '老X', playerCode: '276727', avatar: 'leaf' }, friends: [] } as never },
  }, phone393);
  assert.equal(inviteLayout.nodes.find(n => n.id === 'copyRoomLink')?.text, '复制邀请链接');
  const friendsLayout = layoutWebScreen({
    title: '仙友录', rows: [],
    web: { page: 'sheet', document: { kind: 'friends', modal: true, friendTab: 'friends', roomCode: '441993', roomMemberIds: [], canInvite: true, user: { id: 'u1', nickname: '老X', playerCode: '276727', avatar: 'leaf' }, friends: [] } as never },
  }, phone393);
  assert.equal(friendsLayout.nodes.filter(n => n.text.includes('还没有仙友')).length, 1, 'empty friends list must not duplicate empty hint');
});

test('score-card paints win-rate percentage without truncating bold digits', () => {
  const painted: string[] = [];
  const ctx = new Proxy({}, {
    set: () => true,
    get: (_, key) => key === 'measureText'
      ? (s: string) => ({ width: s.length * 14 })
      : key === 'createLinearGradient' || key === 'createRadialGradient'
        ? () => ({ addColorStop() {} })
        : (...args: unknown[]) => { if (key === 'fillText') painted.push(String(args[0])); },
  });
  renderWebScreen({ title: '', rows: [], web: { page: 'sheet' } }, { getContext: () => ctx } as unknown as HTMLCanvasElement, phone393, undefined, {
    nodes: [{ id: 'camp:blue', kind: 'panel', skin: 'score-card', text: '蓝方阵营', detail: '71%|6胜 2负|8局完成', team: 'blue', x: 16, y: 100, width: 176, height: 180 }],
    maxScroll: 0, contentTop: 44, contentBottom: 810,
  });
  assert.ok(painted.includes('71%'), `expected 71% without truncation, got ${painted.join(',')}`);
  assert.ok(!painted.some(t => t.includes('…')));
});

test('waiting room exposes self profile edit badge and self card button; ready reminder covers non-full rooms at 3s', () => {
  const { room, user } = parityFixture('waiting', 9);
  const waitingRoom = { ...room, game: undefined, phase: 'waiting' as const, members: room.members.map((m, i) => ({ ...m, ready: i !== 0 })) };
  const layout = layoutWebScreen(lobbyScreen(waitingRoom, user, '已连接'), phone393);
  const editBadge = layout.nodes.find(n => n.id === 'editMyProfile');
  assert.ok(editBadge && editBadge.skin === 'waiting-edit-badge');
  const selfCard = publicPlayerCardScreen({ member: waitingRoom.members[0]!, selfId: user.id, isHost: true, canKick: false, inGame: false }, lobbyScreen(waitingRoom, user));
  const otherCard = publicPlayerCardScreen({ member: waitingRoom.members[1]!, selfId: user.id, isHost: false, canKick: true, inGame: false }, lobbyScreen(waitingRoom, user));
  assert.ok(selfCard.rows.some(r => r.id === 'editMyProfile'));
  assert.ok(!otherCard.rows.some(r => r.id === 'editMyProfile'));

  assert.equal(READY_REMINDER_DELAY_MS, 3000);
  const partialRoom = { ...waitingRoom, members: [{ ...waitingRoom.members[0]!, ready: false }] };
  assert.equal(readyReminder(partialRoom, user.id), false);
  assert.equal(needsReadyReminder(partialRoom, user.id), true);
  assert.equal(needsReadyReminder({ ...partialRoom, members: [{ ...partialRoom.members[0]!, ready: true }] }, user.id), false);
});

test('compact classic replay uses 2-column identity chips and no-avatar round cards', async () => {
  const { user } = parityFixture('game', 9);
  const data = parityPlayerData();
  const baseRound = data.replay.rounds[0]!;
  data.replay.rounds = [1, 2, 3].map(n => ({ ...baseRound, number: n, mission: n }));
  const panel = new PlayerPanel({ replay: async () => data.replay } as any, user);
  await panel.openReplay(data.replay.id, 'page:history');
  const layout = layoutWebScreen(panel.model(), phone393);
  const identities = layout.nodes.filter(n => n.id.startsWith('replay-player:'));
  assert.equal(identities.length, data.replay.players.length);
  assert.ok(identities.every(n => n.skin === 'replay-identity-compact'));
  assert.equal(new Set(identities.map(n => n.x)).size, 2);
  assert.ok(layout.nodes.some(n => n.id === 'replay-legend'));
  assert.ok(!layout.nodes.some(n => n.id.startsWith('round-team:') || n.id.startsWith('round-captain-token:')));
  const frames = layout.nodes.filter(n => n.id.startsWith('round-vote-frame:'));
  assert.equal(frames.length, 3);
  const avgH = frames.reduce((s, n) => s + n.height, 0) / frames.length;
  assert.ok(avgH < 240, `expected compact replay round < 240px, got ${avgH.toFixed(1)}px`);
});

test('account password rule sits cleanly below buttons in red, and critical setup toggles are red', async () => {
  const { user } = parityFixture('game');
  const d = parityPlayerData();
  const panel = new PlayerPanel({ statistics: async () => d.stats } as any, user);
  await panel.open('account');
  const account = layoutWebScreen(panel.model(), phone393).nodes;
  const help = account.find(n => n.id === 'account-help')!;
  const passphraseBtn = account.find(n => n.id === 'setPassphrase')!;
  const recovery = account.find(n => n.id === 'account-recovery-help')!;
  const tabFrame = account.find(n => n.id === 'account-tab-frame')!;
  assert.equal(help.tone, 'red');
  assert.equal(recovery.tone, 'red');
  assert.ok(recovery.y >= passphraseBtn.y + passphraseBtn.height + 8, 'recovery rule must not crowd buttons');
  assert.ok(recovery.y + recovery.height + 8 <= tabFrame.y, 'recovery rule must not overlap tabs');
  for (const width of [320, 393, 430, 1280]) {
    const nodes = layoutWebScreen(panel.model(), { ...phone393, width }).nodes;
    const contact = nodes.find(n => n.id === 'copyAdminQQ')!;
    assert.equal(contact.kind, 'button');
    assert.equal(contact.skin, 'account-contact');
    assert.equal(contact.detail, 'QQ 378266375');
    assert.equal(contact.height, 44);
    assert.ok(contact.width >= contact.text.length * contact.fontSize! + 12 * (contact.fontSize! + 1) * .65 + 28);
    assert.ok(contact.y + contact.height <= nodes.find(n => n.id === 'account-tab-frame')!.y);
  }
});

test('game score bar uses score-bar skin and paints blue/red camp ratios separately', () => {
  const { room, user } = parityFixture('game', 11);
  const model = gameScreen(room, user, { privateRoleVisible: false, ballotVisible: false });
  const layout = layoutWebScreen(model, phone393);
  const score = layout.nodes.find(n => n.id === 'score')!;
  assert.equal(score.skin, 'score-bar');
  assert.match(score.text, /仙6 妖5/);
  const colors: { text: string; fillStyle: string }[] = [];
  const state = { fillStyle: '', font: '' };
  const ctx = new Proxy(state, {
    set(target, key, value) { (target as Record<string | symbol, unknown>)[key] = value; return true; },
    get(target, key) {
      if (key in target) return (target as Record<string | symbol, unknown>)[key];
      if (key === 'measureText') return (s: string) => ({ width: s.length * 7 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (key === 'fillText') return (text: string) => { colors.push({ text, fillStyle: String(target.fillStyle) }); };
      return () => {};
    },
  });
  renderWebScreen(model, { getContext: () => ctx } as unknown as HTMLCanvasElement, phone393, undefined, layout);
  const xian = colors.find(c => c.text === '仙6');
  const yao = colors.find(c => c.text === '妖5');
  assert.ok(xian && yao);
  assert.notEqual(xian.fillStyle, yao.fillStyle);
});
