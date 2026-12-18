import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { defaultBrawlSettings, defaultSettings, type Command, type RoomView, type Settings } from '@avalon/contracts';
import { createGame, projectGame, transition, type GameState } from '@avalon/game-core';
import type { ScreenModel } from '../src/ui/widgets.js';
import type { HitRegion } from '../src/ui/layout.js';

test('touch navigation preserves the game mode and sends versioned public draft and private brawl actions', async t => {
  const widgetsPath = fileURLToPath(new URL('../src/ui/widgets.ts', import.meta.url));
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../src/main.ts', import.meta.url))],
    bundle: true, write: false, platform: 'neutral', format: 'cjs', target: 'es2020',
    define: { __MINIGAME_API_BASE_URL__: '"https://example.test"', __APP_BASE_PATH__: '"/"', __MINIGAME_VOICE_ENABLED__: 'true', __MINIGAME_PERF_HUD__: 'false' },
    plugins: [{
      name: 'record-rendered-canvas',
      setup(plugin) {
        plugin.onResolve({ filter: /^\.\/ui\/widgets\.js$/ }, () => ({ path: 'canvas', namespace: 'test' }));
        plugin.onLoad({ filter: /.*/, namespace: 'test' }, () => ({
          resolveDir: fileURLToPath(new URL('..', import.meta.url)),
          contents: `export * from ${JSON.stringify(widgetsPath)};
            import { renderScreen as render } from ${JSON.stringify(widgetsPath)};
            export function renderScreen(...args) {
              const hits = render(...args);
              globalThis.recordCanvas(args[0], hits);
              return hits;
            }`,
        }));
      },
    }],
  });
  const me = { id: '11111111-1111-4111-8111-111111111111', nickname: '行者', playerCode: '123456', hasPassphrase: true };
  const host = { id: '22222222-2222-4222-8222-222222222222', nickname: '洞主' };
  const storage = new Map<string, unknown>([['avalon_minigame_session','token']]);
  const created: Settings[] = [];
  const commands: Command[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  t.after(() => { for (const timer of timers) clearTimeout(timer); });
  let frame!: ScreenModel;
  let hits: HitRegion[] = [];
  let touchStart!: (event: object) => void;
  let touchEnd!: (event: object) => void;
  let keyboardConfirm!: (event: object) => void;
  let socketMessage!: (event: object) => void;
  let room: RoomView;
  let liveGame: GameState | undefined;
  const waitingRoom = (settings: Settings, hostId: string): RoomView => ({
    id: '33333333-3333-4333-8333-333333333333', code: '123456', hostId, viewerId:me.id, version: 1,
    phase: 'waiting', settings, members: [{ ...me, seat: 1, ready: false, online: true }], acceptingNewMembers: true,
  });
  const ctx = new Proxy<Record<string, unknown>>({}, { get(target, key) {
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
    if (key === 'measureText') return (value: string) => ({ width: [...value].length * 12 });
    return target[String(key)] ?? (() => {});
  } });
  const wx = {
    createCanvas: () => ({ getContext: () => ctx }),
    createImage: () => ({ width: 200, height: 200 }),
    getSystemInfoSync: () => ({ screenWidth: 390, screenHeight: 844, pixelRatio: 2, safeArea: { top: 44, bottom: 810 } }),
    getStorageSync: (key: string) => storage.get(key),
    setStorageSync: (key: string, value: unknown) => storage.set(key, value),
    removeStorageSync: (key: string) => storage.delete(key),
    login: (options: { success(data: object): void }) => options.success({ code: 'test-login' }),
    request(options: { url: string; data: { settings: Settings }; success(data: object): void }) {
      const path = new URL(options.url).pathname;
      let data: object = {};
      if (path === '/api/sessions/refresh') data = { user: me };
      else if (path === '/api/me') data = { user: me, roomId: null };
      else if (path === '/api/system/announcement') data = { announcement: { enabled: false, text: '' }, freeAccessMode: true };
      else if (path === '/api/minigame/socket-ticket') data = { ticket: 'ticket' };
      else if (path === '/api/rooms/join') data = { room: room = waitingRoom({ ...defaultBrawlSettings, brawlOrdealsEnabled: false }, host.id) };
      else if (path === '/api/rooms') {
        created.push(options.data.settings);
        data = { room: room = waitingRoom(options.data.settings, me.id) };
      } else if (path.startsWith('/api/rooms/')) data = { room };
      options.success({ statusCode: 200, data });
    },
    connectSocket: () => ({
      send(options: { data: string }) {
        const command = JSON.parse(options.data) as Command;
        commands.push(command);
        queueMicrotask(() => {
          if (liveGame) {
            assert.equal(command.expectedVersion, room.version);
            liveGame = transition(liveGame, me.id, command, room.members.map(member => member.id));
            room = { ...room, version: room.version + 1, game: projectGame(liveGame, me.id) };
          }
          socketMessage({ data: JSON.stringify({ type: 'commandResult', commandId: command.commandId, ok: true }) });
          if (liveGame) socketMessage({ data: JSON.stringify({ type: 'snapshot', room }) });
        });
      },
      close() {}, onOpen(callback: () => void) { callback(); },
      onMessage(callback: (event: object) => void) { socketMessage = callback; },
      onClose() {}, onError() {},
    }),
    showKeyboard() {}, hideKeyboard() {}, onKeyboardConfirm(callback: (event: object) => void) { keyboardConfirm = callback; },
    offKeyboardConfirm() {}, onKeyboardInput() {}, offKeyboardInput() {}, onKeyboardComplete() {}, offKeyboardComplete() {},
    onShow() {}, onHide() {}, onShareAppMessage() {},
    onTouchStart(callback: (event: object) => void) { touchStart = callback; },
    onTouchEnd(callback: (event: object) => void) { touchEnd = callback; },
  };
  runInNewContext(outputFiles[0]!.text, {
    wx, console, clearTimeout,
    setTimeout: (callback: () => void, ms: number) => {
      const timer = setTimeout(callback, ms);
      timers.add(timer);
      return timer;
    },
    recordCanvas(model: ScreenModel, regions: HitRegion[]) { frame = model; hits = regions; },
  });

  const settle = () => new Promise<void>(resolve => setImmediate(resolve));
  const visibleHit = (id: string) => hits.find(hit => hit.id === id &&
    hit.y + hit.height > (hit.clipTop ?? 44) && hit.y < (hit.clipBottom ?? 810));
  async function tap(id: string, scrollTo = false,scrollDirection:'down'|'up'='down') {
    for (let attempt = 0; scrollTo && !visibleHit(id) && attempt < 8; attempt++) {
      touchStart({ touches: [{ clientX: 365, clientY: scrollDirection==='up'?240:740 }] });
      touchEnd({ changedTouches: [{ clientX: 365, clientY: scrollDirection==='up'?740:240 }] });
      await settle();
    }
    const hit = visibleHit(id);
    assert.ok(hit, 'visible control missing: ' + id+' in '+frame.title+' '+hits.map(n=>n.id).join(','));
    const x = hit.x + hit.width / 2;
    const y = (Math.max(hit.clipTop ?? 44, hit.y) + Math.min(hit.clipBottom ?? 810, hit.y + hit.height)) / 2;
    touchStart({ touches: [{ clientX: x, clientY: y }] });
    touchEnd({ changedTouches: [{ clientX: x, clientY: y }] });
    await settle();
  }

  await settle();
  await tap('gameMode:brawl');
  await tap('practice');
  assert.equal(frame.web?.room?.settings.brawlModeEnabled, true);
  assert.equal(frame.web?.room?.game?.brawl?.enabled, true);
  for (let step = 0; frame.web?.room?.phase !== 'finished' && step < 60; step++) {
    if (visibleHit('overlayClose')) await tap('overlayClose');
    await tap('bot');
  }
  assert.equal(frame.web?.room?.phase, 'finished');
  const previousGame = frame.web?.room?.game?.id;
  await tap('rematch', true);
  assert.notEqual(frame.web?.room?.game?.id, previousGame);
  assert.equal(frame.web?.room?.settings.brawlModeEnabled, true);
  await tap('exitPractice');

  await tap('create');
  assert.equal(frame.web?.document?.settings?.brawlModeEnabled, true);
  assert.equal(frame.web?.document?.setupTab,'rules');
  assert.ok(!visibleHit('setupDetailsToggle'),'frequent setup controls do not require a disclosure');
  await tap('brawlOrdealsEnabled', true);
  await tap('brawlPhantomVisionEnabled', true);
  await tap('rolePreferenceEnabled',true);
  await tap('preferenceMode',true);
  await tap('settingChoice:value:deduction');
  await tap('createRoom', true,'up');
  assert.equal(created.length, 1);
  assert.equal(created[0]?.brawlModeEnabled, true);
  assert.equal(created[0]?.brawlOrdealsEnabled, false);
  assert.equal(created[0]?.brawlPhantomVisionEnabled, true);
  assert.equal(created[0]?.rejectionScope, 'mission');
  assert.equal(created[0]?.preferenceMode,'deduction');
  await tap('rolePreferences',true);
  await tap('wish:role:sun_wukong',true);
  await tap('wish:save');
  assert.equal(commands.at(-1)?.type,'setRolePreferences');
  assert.deepEqual(commands.at(-1)?.payload,{preferences:['sun_wukong']});
  await tap('leave');

  await tap('gameMode:classic');
  await tap('join');
  await tap('input:join');
  keyboardConfirm({ value: '123456' });
  await settle();
  await tap('joinSubmit');
  assert.equal(frame.web?.room?.settings.brawlModeEnabled, true, 'joined game uses the host settings');
  assert.equal(frame.web?.room?.settings.brawlOrdealsEnabled, false);
  await tap('practice');
  assert.equal(frame.web?.room?.game?.brawl?.enabled, true);
  assert.equal(frame.web?.room?.game?.brawl?.ordeals, undefined);
  await tap('exitPractice');

  const players = [me, host, ...Array.from({ length: 4 }, (_, index) => ({ id: 'bot-' + index, nickname: '仙友' + index }))]
    .map((player, index) => ({ ...player, seat: index + 1 }));
  liveGame = createGame('joined-brawl', players, room!.settings, values => values);
  liveGame.phase = 'proposing';
  liveGame.captainOrder = players.map(player => player.id);
  liveGame.captainIndex = 0;
  liveGame.brawl!.playerStates![me.id]!.bonusRoleId = 'zhizhu_jing';
  liveGame.brawl!.extraSeatLimit = 1;
  liveGame.brawl!.wager!.pendingInspectorId = me.id;
  room = { ...room!, version: 2, phase: 'playing', members: players.map(player => ({ ...player, ready: true, online: true })), game: projectGame(liveGame, me.id) };
  socketMessage({ data: JSON.stringify({ type: 'snapshot', room }) });
  await settle();
  const draftPlayers = players.slice(0, 3).map(player => player.id);
  for (const playerId of draftPlayers) await tap('player:' + playerId);
  assert.deepEqual(commands.at(-1)?.payload, { playerIds: draftPlayers, direction: 'clockwise' });
  assert.equal(commands.at(-1)?.type, 'updateTeamDraft');

  await tap('role', true);
  assert.equal(frame.web?.document?.kind, 'identity');
  assert.equal(frame.web?.underlay?.web?.room?.game?.selfBrawl, undefined);
  const skillTarget = players[2]!.id;
  const wagerTarget = players[3]!.id;
  await tap('brawlTarget:skill:' + skillTarget, true);
  assert.equal(commands.at(-1)?.type, 'updateTeamDraft');
  const previousVersion = room.version;
  await tap('brawl:useSkill', true);
  assert.equal(commands.at(-1)?.type, 'brawlCommand');
  assert.equal(commands.at(-1)?.expectedVersion, previousVersion);
  assert.deepEqual(commands.at(-1)?.payload, { action: 'useSkill', skillId: 'pansi_jiejian', targetPlayerId: skillTarget });
  await tap('brawlTarget:wager:' + wagerTarget, true);
  await tap('brawl:wagerInspect', true);
  assert.deepEqual(commands.at(-1)?.payload, { action: 'wagerInspect', targetPlayerId: wagerTarget });
  assert.ok(room.game?.selfBrawl?.wagerInspectResult);
});
