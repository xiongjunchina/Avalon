// Run with browser_run_code_unsafe against the current Vite app. All API/socket
// traffic is mocked in an isolated context; no real room or account is changed.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/arena-first-frame") : "/tmp/avalon-artifacts/web/arena-first-frame-" + Date.now();
  const evidence = artifactOut;
  const results = [];
  for (const viewport of [{ width: 393, height: 844 }, { width: 1280, height: 800 }]) {
    const context = await page.context().browser().newContext({ viewport });
    try {
      const p = await context.newPage();
      const errors = [];
      p.on('pageerror', error => errors.push(error.message));
      let fixture;
      const sockets = [];
      await p.route('**/api/**', route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/me') return route.fulfill({ status: fixture ? 200 : 401, json: fixture ? { user: fixture.user, roomId: fixture.room.id } : { error: 'UNAUTHENTICATED' } });
        return route.fulfill({ json: path.includes('/rooms/') ? { room: fixture.room, invite: '' }
          : { friends: [], presets: [], messages: [], rooms: [], freeAccessMode: true, announcement: { enabled: false, text: '' } } });
      });
      await p.routeWebSocket('**/api/rooms/*/socket', ws => {
        sockets.push(ws);
        const snapshot = () => ws.send(JSON.stringify({ type: 'snapshot', room: fixture.room }));
        ws.onMessage(raw => { if (JSON.parse(String(raw)).type === 'sync') snapshot(); });
        snapshot();
      });
      await p.addInitScript(() => {
        window.__arenaCommits = [];
        new MutationObserver(() => {
          const arena = document.querySelector('[data-orbit-layout]');
          if (!arena) return;
          const avatar = arena.querySelector('.flank-avatar-wrap');
          const sample = { layout: arena.dataset.orbitLayout, orientation: arena.dataset.orbitOrientation,
            players: arena.querySelectorAll('[data-player-id]').length,
            height: arena.getBoundingClientRect().height, avatar: avatar?.getBoundingClientRect().width,
            rotation: getComputedStyle(arena).getPropertyValue('--table-art-rotation').trim() };
          if (JSON.stringify(sample) !== JSON.stringify(window.__arenaCommits.at(-1))) window.__arenaCommits.push(sample);
        }).observe(document, { childList: true, subtree: true, attributes: true });
      });
      await p.goto('http://127.0.0.1:5173/');
      fixture = await p.evaluate(async () => {
        const { createGame, projectGame } = await import('/@id/@avalon/game-core');
        const { defaultSettings } = await import('/@id/@avalon/contracts');
        const { PRACTICE_AVATARS } = await import('/src/avatar-catalog.ts');
        const players = Array.from({ length: 12 }, (_, i) => ({ id: `first-frame-${i + 1}`, seat: i + 1, nickname: `仙友${i + 1}`, avatarUrl: PRACTICE_AVATARS[i].src }));
        const settings = { ...defaultSettings, playerCount: 12, autoRevealRoleEnabled: false, voiceChatEnabled: false };
        const state = createGame('arena-first-frame', players, settings, a => a, { randomBelow: () => 0n });
        state.phase = 'proposing'; state.confirmed = players.map(p => p.id);
        const user = players[0];
        return { user, room: { id: 'arena-first-frame-room', code: '123456', version: 1, phase: 'playing', hostId: players[1].id,
          settings, acceptingNewMembers: false, members: players.map(p => ({ ...p, ready: true, online: true })), game: projectGame(state, user.id) } };
      });
      await p.reload();
      await p.locator('[data-orbit-layout="perspective"]').waitFor();
      await p.evaluate(() => document.fonts.ready);
      const sample = await p.evaluate(() => ({ commits: window.__arenaCommits, phase: document.querySelector('.game-play-priority')?.dataset.phase }));
      await p.screenshot({ path: `${evidence}/arena-first-frame-${viewport.width}.png`, fullPage: true });
      // Repeat the real dealing -> proposing transition, where the arena did
      // not exist at all while the countdown was mounted.
      fixture.room.game.phase = 'dealing'; fixture.room.game.dealEndsAt = Date.now() + 10000;
      fixture.room.version++;
      for (const ws of sockets) ws.send(JSON.stringify({ type: 'snapshot', room: fixture.room }));
      await p.locator('[data-orbit-layout]').waitFor({ state: 'detached' });
      await p.evaluate(() => { window.__arenaCommits = []; });
      fixture.room.game.phase = 'proposing'; fixture.room.version++;
      for (const ws of sockets) ws.send(JSON.stringify({ type: 'snapshot', room: fixture.room }));
      await p.locator('[data-orbit-layout="perspective"]').waitFor();
      const afterDeal = await p.evaluate(() => window.__arenaCommits);
      const result = { viewport, coldMount: sample.commits, afterDeal, errors };
      results.push(result);
    } finally { await context.close(); }
  }
  for (const result of results) {
    for (const [name, samples] of [['cold mount', result.coldMount], ['after dealing', result.afterDeal]]) {
      if (!samples.length || samples.some(sample => sample.layout !== 'perspective' || sample.orientation !== 'tilted' || sample.players !== 12 || sample.rotation !== '-10deg'))
        throw new Error(`${result.viewport.width} ${name} exposes an unmeasured legacy arena: ${JSON.stringify(samples)}`);
    }
    if (result.errors.length) throw new Error(JSON.stringify(result.errors));
  }
  return results;
}
