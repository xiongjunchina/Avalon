// Run against Vite using browser_run_code_unsafe. HTTP/WS are isolated fixtures.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/waiting-profile") : "/tmp/avalon-artifacts/web/waiting-profile-" + Date.now();
  const context = await page.context().browser().newContext();
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const results = [];
  try {
    for (const width of [320, 393, 1280]) for (const brawlModeEnabled of [false, true]) {
      const p = await context.newPage();
      await p.setViewportSize({ width, height: 844 });
      let user = { id: 'p1', nickname: '资料测试', avatar: 'leaf', avatarUrl: '/art/avatars/wx-1.webp?v=v2', playerCode: '123456' };
      const settings = { playerCount: 12, captainMode: 'seat_order', anonymousTeamVote: true,
        rejectionScope: 'game', earlyAssassinationEnabled: false, guardianPerksEnabled: false,
        voiceChatEnabled: true, autoRevealRoleEnabled: false, treasuresEnabled: true,
        rolePreferenceEnabled: false, brawlModeEnabled };
      let room = { id: 'waiting-profile', code: '123456', hostId: brawlModeEnabled ? 'p2' : 'p1',
        phase: 'waiting', version: 1, acceptingNewMembers: true, settings,
        members: Array.from({ length: 12 }, (_, i) => ({ id: `p${i + 1}`, seat: i + 1,
          nickname: i ? `仙友${i + 1}` : user.nickname, avatar: 'leaf', avatarUrl: user.avatarUrl,
          online: true, ready: i === 0 })) };
      const patches = [], commands = [], errors = [];
      let socket;
      p.on('pageerror', error => errors.push(error.message));
      await p.route('**/api/**', async route => {
        const req = route.request(), path = new URL(req.url()).pathname;
        if (path === '/api/me' && req.method() === 'PATCH') {
          const input = req.postDataJSON(); patches.push(input); user = { ...user, ...input };
          room = { ...room, version: room.version + 1,
            members: room.members.map(m => m.id === user.id ? { ...m, nickname: user.nickname, avatarUrl: user.avatarUrl } : m) };
          socket.send(JSON.stringify({ type: 'snapshot', room }));
          return route.fulfill({ json: { user } });
        }
        return route.fulfill({ json: path === '/api/me' ? { user, roomId: room.id }
          : path.includes('/rooms/') ? { room, invite: '' }
          : { friends: [], messages: [], rooms: [], freeAccessMode: true,
            announcement: { enabled: false, text: '' } } });
      });
      await p.routeWebSocket('**/api/rooms/*/socket', ws => {
        socket = ws;
        ws.onMessage(raw => { const c = JSON.parse(String(raw)); if (c.type === 'sync') ws.send(JSON.stringify({ type: 'snapshot', room })); else commands.push(c); });
        ws.send(JSON.stringify({ type: 'snapshot', room }));
      });
      await p.goto('http://127.0.0.1:5173/');
      await p.locator('.waiting-play-priority .table-seat-card').first().waitFor();
      const edit = p.getByRole('button', { name: '修改我的昵称与头像', exact: true });
      await edit.waitFor({ timeout: 3000 });
      check(await edit.count() === 1, 'Only the current player may edit their profile');
      check(await p.locator('.table-seat-card.is-me').getByRole('button', { name: '修改我的昵称与头像' }).count() === 1,
        'Edit control is not adjacent to the current player avatar');
      await edit.click();
      const dialog = p.getByRole('dialog', { name: '修改昵称与头像', exact: true });
      await dialog.waitFor();
      await dialog.getByLabel('昵称', { exact: true }).fill('等候区新昵称');
      await dialog.getByRole('tab', { name: /萌趣仙童/ }).click();
      await dialog.locator('.profile-avatar-option').filter({ hasText: '啃竹小灵熊' }).click();
      await dialog.getByRole('button', { name: '保存资料', exact: true }).click();
      await dialog.getByText('资料已保存', { exact: false }).waitFor();
      check(patches.length === 1 && patches[0].nickname === '等候区新昵称' && /\/wx-28\.webp(?:\?|$)/.test(patches[0].avatarUrl),
        'Profile save did not submit the selected preset and nickname');
      await dialog.getByRole('button', { name: '关闭', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      const self = p.locator('.table-seat-card.is-me');
      check((await self.locator('.seat-card-name').innerText()).includes('等候区新昵称'), 'Waiting seat did not consume updated snapshot');
      check(/\/wx-28\.webp(?:\?|$)/.test(await self.locator('.player-avatar-img').getAttribute('src')), 'Waiting avatar did not update');
      check((await self.innerText()).includes('已准备'), 'Saving a profile reset readiness');
      check(commands.length === 0, 'Profile edit sent a readiness or game command');
      await p.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode().catch(() => {}))); });
      const geometry = await edit.evaluate(el => {
        const r = el.getBoundingClientRect(), avatar = el.closest('.seat-card-avatar-wrap').getBoundingClientRect();
        const mic = el.parentElement.querySelector('.seat-mic-badge')?.getBoundingClientRect();
        return { x: r.x, right: r.right, width: r.width, height: r.height, avatarWidth: avatar.width,
          micOverlap: mic ? Math.max(0, Math.min(r.right, mic.right) - Math.max(r.left, mic.left)) * Math.max(0, Math.min(r.bottom, mic.bottom) - Math.max(r.top, mic.top)) : 0,
          overflow: document.documentElement.scrollWidth > innerWidth };
      });
      check(!geometry.overflow && geometry.x >= 0 && geometry.right <= width, `Edit control overflows: ${JSON.stringify(geometry)}`);
      check(geometry.width === geometry.height && geometry.width >= 28 && geometry.micOverlap === 0, `Edit button collides with microphone: ${JSON.stringify(geometry)}`);
      check(errors.length === 0, errors.join('\n'));
      await p.screenshot({ path: `${artifactOut}/waiting-${brawlModeEnabled ? 'brawl' : 'classic'}-${width}.png`, fullPage: true });
      results.push({ width, brawlModeEnabled, patches: patches.length, commands: commands.length, geometry, errors });
      await p.close();
    }
    return results;
  } finally { await context.close(); }
}
