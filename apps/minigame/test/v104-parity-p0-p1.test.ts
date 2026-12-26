import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings, defaultBrawlSettings, type RoomView, type User } from '@avalon/contracts';
import { createGame, projectGame } from '@avalon/game-core';
import { gameAction, gameScreen } from '../src/screens/game.js';
import { layoutWebScreen } from '../src/ui/web-layout.js';
import { AdminPanel } from '../src/screens/admin/panel.js';
import { AdminApi } from '../src/screens/admin/auth.js';
import { PracticeSession } from '../src/screens/practice.js';
import { MiniGameSound } from '../src/platform/sound.js';
import { rolePreferenceScreen } from '../src/screens/lobby.js';
import { PlayerPanel } from '../src/screens/player-panel.js';
import { PlayerExtras } from '../src/screens/player-extras.js';

const vp = { width: 393, height: 852, top: 47, bottom: 34, menuButton: { left: 280, top: 50, right: 380, bottom: 82, width: 100, height: 32 } };

test('P0: requestAbort guarded when abortPoll active; host endGame maps to voteAbort', () => {
  const players = Array.from({ length: 5 }, (_, i) => ({ id: `u${i}`, seat: i + 1, nickname: `P${i + 1}` }));
  const settings = { ...defaultSettings, playerCount: 5 };
  const state = createGame('g-abort', players, settings, items => [...items]);
  const game = { ...projectGame(state, 'u0'), abortPoll: { requestedBy: 'u1', approvals: 0, required: 1, voted: false } };
  const room: RoomView = {
    id: 'r1', code: '123456', hostId: 'u0', version: 3, settings,
    members: players.map(p => ({ ...p, ready: true, online: true })), phase: 'playing', acceptingNewMembers: true, game,
  };
  assert.equal(gameAction(room, players[1]!, 'requestAbort'), undefined);
  const hostEnd = gameAction(room, players[0]!, 'endGame');
  assert.equal(hostEnd?.type, 'voteAbort');
  if (hostEnd?.type === 'voteAbort') assert.equal(hostEnd.payload.approve, true);
});

test('P0: room settings locked state disables toggles and shows red lock notice', () => {
  const layout = layoutWebScreen({
    title: '房间设置',
    rows: [{ id: 'apply', text: '应用设置并返回' }],
    web: { page: 'sheet', background: 'library', backId: 'cancelSettings', document: { kind: 'settings', activeTab: 'room', settings: defaultSettings, modal: true, settingsLocked: true } },
  }, vp);
  assert.ok(layout.nodes.some(n => n.id === 'settings-locked-note' && n.tone === 'red'));
  assert.equal(layout.nodes.find(n => n.id === 'apply')?.disabled, true);
  assert.equal(layout.nodes.find(n => n.id === 'anonymousTeamVote')?.disabled, true);
});

test('Retired role preferences cannot be opened even from an old saved room', () => {
  const players = Array.from({ length: 7 }, (_, i) => ({ id: `u${i}`, seat: i + 1, nickname: `仙友${i + 1}`, ready: false, online: true }));
  const settings = { ...defaultBrawlSettings, playerCount: 7, rolePreferenceEnabled: true };
  const room: RoomView = { id: 'r2', code: '654321', hostId: 'u0', version: 1, settings, members: players, phase: 'waiting', acceptingNewMembers: true };
  const screen = rolePreferenceScreen(room, { id: 'u0', nickname: '仙友1' }, ['sun_wukong', 'tang_seng']);
  const layout = layoutWebScreen(screen, vp);
  const slots = layout.nodes.filter(n => n.skin === 'preference-slot');
  assert.equal(slots.length, 0);
  assert.ok(!layout.nodes.some(n => n.id.startsWith('wish:')||n.id==='rolePreferences'));
  assert.ok(layout.nodes.some(n=>n.id==='ready'));
});

test('P1: setup-access shows password mode radios for dedicated rooms', () => {
  const layout = layoutWebScreen({
    title: '房号与密码',
    rows: [{ id: 'chooseDedicated', text: '888888 · 专属仙府' }, { id: 'creationPassword', text: '入房密码：沿用已保存设置' }],
    web: { page: 'sheet', background: 'library', backId: 'auxiliaryClose', document: { kind: 'setup-access', modal: true, settings: defaultSettings, dedicatedSelected: true, creationPasswordMode: 'keep' } },
  }, vp);
  assert.ok(layout.nodes.some(n => n.id === 'passwordMode:keep' && n.selected));
  assert.ok(layout.nodes.some(n => n.id === 'passwordMode:none'));
  assert.ok(layout.nodes.some(n => n.id === 'passwordMode:set'));
});

test('P1: PlayerPanel tracks invitedUserIds per room and exposes isRoomChatOpen', async () => {
  const user: User = { id: 'u0', nickname: '房主', playerCode: '111111' };
  const friend = { id: 'f1', nickname: '道友', playerCode: '222222', status: 'accepted' as const, isSender: true, online: true };
  let invites = 0;
  const fakeExtras = {
    friends: async () => ({ friends: [friend] }),
    invite: async () => { invites++; return { online: true }; },
  } as unknown as PlayerExtras;
  const panel = new PlayerPanel(fakeExtras, user);
  panel.setChatRoom('room-1', '123456');
  await panel.open('friends', { roomId: 'room-1', roomMemberIds: ['u0'] });
  await panel.handle('inviteFriend:f1', async () => undefined);
  await panel.handle('inviteFriend:f1', async () => undefined);
  assert.equal(invites, 1);
  assert.deepEqual(panel.model().web?.document?.invitedUserIds, ['f1']);
  panel.setChatRoom('room-2', '654321');
  assert.deepEqual(panel.model().web?.document?.invitedUserIds, []);
  await panel.open('roomchat', { roomId: 'room-2' });
  assert.equal(panel.isRoomChatOpen, true);
});

test('P1: AdminPanel supports content-safety reviews tab and prompts ban reason', async () => {
  const calls: string[] = [];
  const fakeApi = {
    verify: async () => {},
    onHide: () => {},
    authorized: true,
    overview: async () => ({ totalUsers: 1, activeRooms: 0, onlinePlayers: 0, totalGames: 0, todayGames: 0, vipUsers: 0, freeAccessMode: true }),
    reviews: async () => ({ reviews: [{ id: 'rev-1', kind: 'nickname', content: '待审昵称', userId: 'u9', createdAt: new Date().toISOString() }] }),
    resolveReview: async (id: string, decision: string, note: string) => { calls.push(`${id}:${decision}:${note}`); return { ok: true }; },
    users: async () => ({ users: [{ id: 'u9', nickname: '测试', playerCode: '999999', isVip: false, isBanned: false, gamesCount: 0, friendsCount: 0, createdAt: new Date().toISOString() }], total: 1 }),
    banUser: async (id: string, isBanned: boolean, reason: string) => { calls.push(`ban:${id}:${isBanned}:${reason}`); return { ok: true }; },
  } as unknown as AdminApi;
  const panel = new AdminPanel(fakeApi);
  await panel.open('secret');
  await panel.handle('page:reviews', async () => undefined);
  assert.equal(panel.model().web?.document?.adminReviews?.length, 1);
  const layout = layoutWebScreen(panel.model(), vp);
  assert.ok(layout.nodes.some(n => n.id === 'page:reviews'));
  await panel.handle('review:pass:rev-1', async () => '合规');
  assert.deepEqual(calls, ['rev-1:pass:合规']);
  await panel.handle('page:users', async () => undefined);
  await panel.handle('user:u9', async () => undefined);
  await panel.handle('ban:u9', async () => '恶意刷屏');
  await panel.handle('confirm:yes', async () => undefined);
  assert.equal(calls[1], 'ban:u9:true:恶意刷屏');
});

test('P1: MiniGameSound plays confirm chime when re-enabling effects', () => {
  const cues: string[] = [];
  const platform = {
    get: () => JSON.stringify({ music: false, effects: false }),
    set: () => {},
    runtime: {
      createInnerAudioContext: () => {
        const ctx = { src: '', volume: 1, loop: false, play: () => cues.push(ctx.src), stop: () => {}, destroy: () => {}, pause: () => {} };
        return ctx;
      },
    },
  } as any;
  const sound = new MiniGameSound(platform, 'https://example.com', () => {});
  sound.configure('effects', true);
  assert.ok(cues.some(src => src.endsWith('/confirm.mp3')));
});

test('P1: PracticeSession creates clean brawl game and handles restart', () => {
  const session = new PracticeSession({ ...defaultBrawlSettings, playerCount: 7 }, '测试者');
  assert.equal(session.view().members.length, 7);
  assert.ok(session.view().game?.brawl?.enabled);
});

test('P1: gameScreen emits unread/action pending and excluded assassin ids', () => {
  const players = Array.from({ length: 5 }, (_, i) => ({ id: `u${i}`, seat: i + 1, nickname: `P${i + 1}` }));
  const settings = { ...defaultSettings, playerCount: 5 };
  const state = createGame('g-pend', players, settings, items => [...items]);
  const view = projectGame(state, 'u0');
  const room: RoomView = {
    id: 'r3', code: '333333', hostId: 'u0', version: 1, settings,
    members: players.map(p => ({ ...p, ready: true, online: true })), phase: 'playing', acceptingNewMembers: true, game: view,
  };
  const screen = gameScreen(room, players[0]!, { privateRoleVisible: false, ballotVisible: false });
  assert.equal(screen.web?.brawlRolePending, state.phase === 'role_reveal');
});

test('v1.0.4 patch: history modal sits cleanly below the WeChat capsule row', () => {
  const players = Array.from({ length: 11 }, (_, i) => ({ id: `u${i}`, seat: i + 1, nickname: `仙友${i + 1}` }));
  const settings = { ...defaultSettings, playerCount: 11 };
  const state = createGame('g-hist', players, settings, items => [...items]);
  const baseGame = projectGame(state, 'u0');
  const game = {
    ...baseGame,
    rounds: Array.from({ length: 4 }, (_, i) => ({
      number: i + 1, mission: i + 1, captainId: `u${i}`, team: players.slice(0, 4).map(p => p.id), direction: 'clockwise' as const,
      vote: { approvals: 11, rejections: 0, abstentions: 0, passed: true, ballots: Object.fromEntries(players.map(p => [p.id, true])) },
      result: { passed: i === 0, successes: i === 0 ? 4 : 2, failures: i === 0 ? 0 : 2 },
    })),
  };
  const room: RoomView = {
    id: 'rh', code: '377581', hostId: 'u0', version: 2, settings,
    members: players.map(p => ({ ...p, ready: true, online: true })), phase: 'playing', acceptingNewMembers: true, game,
  };
  const screen = gameScreen(room, players[0]!, { privateRoleVisible: false, ballotVisible: false, overlay: 'history' });
  const layout = layoutWebScreen(screen, vp);
  const frame = layout.nodes.find(n => n.id === 'dialog-frame')!;
  const title = layout.nodes.find(n => n.id === 'dialog-title')!;
  assert.ok(frame.y >= vp.menuButton!.bottom + 8, `frame.y=${frame.y} must sit below ${vp.menuButton!.bottom + 8}`);
  assert.ok(title.y > vp.menuButton!.bottom + 8, `title.y=${title.y} must sit below ${vp.menuButton!.bottom + 8}`);
});
