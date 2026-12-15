// Local Vite only. All API/socket traffic is mocked; no accounts or rooms are created.
// Pass an explicit repository-external outputDir for screenshots.
async (page, { outputDir }) => {
  if (!outputDir || !outputDir.startsWith('/') || outputDir.startsWith('/Users/xjun/Gitrepo/Avalon/')) throw Error('An external outputDir is required');
  const context = await page.context().browser().newContext({ reducedMotion: 'reduce' });
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const results = [];
  let current;
  try {
    for (const [width, height] of [[320, 568], [393, 650], [393, 844], [430, 932], [1280, 800]]) {
      const p = await context.newPage();
      current = p;
      await p.setViewportSize({ width, height });
      const errors = [], sent = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.route('**/api/**', route => {
        const req = route.request();
        if (req.method() !== 'GET') {
          check(new URL(req.url()).pathname === '/api/rooms/local-chat-room/chat', 'Unexpected mutation');
          sent.push(req.postDataJSON()); return route.fulfill({ json: { ok: true } });
        }
        return route.fulfill({ status: 401, json: { error: 'UNAUTHENTICATED' } });
      });
      await p.goto('http://127.0.0.1:5173/');
      await p.evaluate(async () => {
        const [react, client, { ChatDrawer }] = await Promise.all([
          import('/@id/react'), import('/@id/react-dom/client'), import('/src/ChatDrawer.tsx'),
        ]);
        const createElement = react.createElement ?? react.default.createElement;
        const createRoot = client.createRoot ?? client.default.createRoot;
        const host = document.createElement('div'); document.body.appendChild(host); const root = createRoot(host);
        globalThis.openChatReview = (messages = []) => root.render(createElement(ChatDrawer, { roomId: 'local-chat-room', messages, onClose: () => root.render(null) }));
      });
      const expected = await p.evaluate(async () => (await import('/@id/@avalon/contracts')).ROOM_CHAT_PHRASES);
      const friendsCount = expected.indexOf('我是取经好人');
      check(friendsCount > 0, 'Friends phrases are missing');
      for (let i = 0; i < friendsCount; i++) {
        await p.evaluate(() => globalThis.openChatReview());
        const chips = p.locator('.chat-tactical-chip'); await chips.first().waitFor();
        check(JSON.stringify(await chips.allTextContents()) === JSON.stringify(expected), 'Web phrase order differs');
        if (i === 0) {
          const geometry = await chips.evaluateAll(nodes => {
            const grid = nodes[0].parentElement, bounds = grid.getBoundingClientRect();
            return { rows: new Set(nodes.map(n => Math.round(n.getBoundingClientRect().top))).size,
              fits: nodes.every(n => { const r = n.getBoundingClientRect(); return r.left >= bounds.left && r.right <= bounds.right + 1 && n.scrollWidth <= n.clientWidth; }),
              noHorizontalScroll: grid.scrollWidth <= grid.clientWidth };
          });
          check(geometry.rows > 1 && geometry.fits && geometry.noHorizontalScroll, 'Web phrases must wrap without clipping');
          check(!expected.some(text => /[;；]/.test(text)), 'List separators remain in phrase content');
          check(await p.locator('.chat-drawer-content').evaluate(n => n.scrollTop === 0), 'Opening skipped the first phrase');
          await p.evaluate(() => document.fonts.ready);
          await p.screenshot({ path: `${outputDir}/web-${width}x${height}-first.png` });
          await chips.last().scrollIntoViewIfNeeded();
          const fixed = await p.locator('.chat-drawer-sheet').evaluate(sheet => {
            const close = sheet.querySelector('.chat-drawer-close-btn').getBoundingClientRect();
            const input = sheet.querySelector('.chat-drawer-input-bar').getBoundingClientRect();
            return close.top >= 0 && input.bottom <= innerHeight && close.bottom < input.top;
          });
          check(fixed, 'Header or composer is obscured after scrolling');
          await p.screenshot({ path: `${outputDir}/web-${width}x${height}-last.png` });
        }
        if (expected[i] === '稳啦！！') {
          await chips.nth(i).scrollIntoViewIfNeeded();
          await p.screenshot({ path: `${outputDir}/web-${width}x${height}-new-phrase.png` });
        }
        if (i === friendsCount - 1) {
          await chips.nth(i).scrollIntoViewIfNeeded();
          await p.screenshot({ path: `${outputDir}/web-${width}x${height}-friends.png` });
        }
        await chips.nth(i).click();
        await p.locator('.chat-drawer-sheet').waitFor({ state: 'hidden' });
        check(sent.length === i + 1 && sent[i].text === expected[i], 'Web shortcut did not send once and unchanged');
      }
      check(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), 'Page overflows horizontally');
      check(errors.length === 0, errors.join('; '));

      // Existing long chat history must not skip the first shortcut on open.
      await p.evaluate(() => globalThis.openChatReview(Array.from({ length: 30 }, (_, i) => ({
        messageId: 'local-message-' + i, fromUserId: 'local-user', nickname: '行者', seat: 1,
        text: '这是用于检查聊天记录上下滚动与输入栏位置的长消息。'.repeat(3), timestamp: '2026-12-15T00:00:00Z',
      }))));
      await p.locator('.chat-tactical-chip').first().waitFor();
      check(await p.locator('.chat-drawer-content').evaluate(n => n.scrollTop === 0), 'Existing history skipped the first shortcut');
      const lastMessage = p.locator('.chat-stream-item').last();
      await lastMessage.scrollIntoViewIfNeeded();
      check(await lastMessage.evaluate(n => { const r = n.getBoundingClientRect(), parent = n.closest('.chat-drawer-content').getBoundingClientRect(); return r.top >= parent.top && r.bottom <= parent.bottom + 1; }), 'The latest history message is unreachable');
      check(await lastMessage.locator('.chat-stream-seat').evaluate(n => n.getBoundingClientRect().height < 20), 'Seat label wraps vertically');
      await p.screenshot({ path: `${outputDir}/web-${width}x${height}-history.png` });
      await p.locator('.chat-drawer-close-btn').click();
      await p.locator('.chat-drawer-sheet').waitFor({ state: 'hidden' });

      // Draw the real production WeChat Canvas chat components with packaged fonts.
      await p.evaluate(async ({ width, height }) => {
        const root = '/@fs/Users/xjun/Gitrepo/Avalon/';
        const [{ PlayerPanel }, { renderScreen }, { setWebFonts }, { layoutWebScreen }, { hitTest }] = await Promise.all([
          import(root + 'apps/minigame/src/screens/player-panel.ts'), import(root + 'apps/minigame/src/ui/widgets.ts'),
          import(root + 'apps/minigame/src/ui/web-render.ts'), import(root + 'apps/minigame/src/ui/web-layout.ts'),
          import(root + 'apps/minigame/src/ui/layout.ts'),
        ]);
        const faces = {};
        for (const name of ['sans', 'display', 'sans700']) {
          const folder = ['display', 'sans'].includes(name) ? 'fonts' : 'web-fonts';
          const family = 'ChatReview-' + name;
          document.fonts.add(await new FontFace(family, `url(${root}apps/minigame/assets/${folder}/${name}.ttf)`).load()); faces[name] = family;
        }
        setWebFonts(faces);
        const panel = new PlayerPanel({}, { id: 'local-user', nickname: '行者' });
        await panel.open('roomchat', { roomId: 'local-fixture' });
        const model = panel.model(), viewport = { width, height, top: 88, bottom: 34 };
        const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
        canvas.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#eee'; document.body.appendChild(canvas);
        let hits = [];
        const draw = offset => { model.scroll = offset; hits = renderScreen(model, canvas, viewport); return layoutWebScreen(model, viewport).nodes.filter(n => n.id.startsWith('quick:')); };
        const reachable = target => {
          const layout = layoutWebScreen(model, viewport), offset = Math.min(layout.maxScroll, Math.max(0, target.y - layout.contentTop));
          const node = draw(offset).find(n => n.id === target.id);
          return node.y >= node.clipTop && node.y + node.height <= node.clipBottom + .1 &&
            hitTest(hits, node.x + node.width / 2, node.y + node.height / 2)?.id === node.id;
        };
        const chips = draw(0);
        globalThis.chatReviewCanvas = { draw, reachable, first: chips, model };
      }, { width, height });
      const canvas = await p.evaluate(() => {
        const { first } = globalThis.chatReviewCanvas;
        return { count: first.length, rows: new Set(first.map(n => n.y)).size, first: first[0].text, last: first.at(-1).text,
          longest: Math.max(...first.map(n => n.width)), clipWidth: first[0].clipRight - first[0].clipLeft,
          fits: first.every(n => n.x >= n.clipLeft && n.x + n.width <= n.clipRight + .1 && n.scrollMaxX === undefined) };
      });
      check(canvas.count === expected.length && canvas.rows > 1 && canvas.first === expected[0] && canvas.last === expected.at(-1), 'WeChat phrase order or row layout differs');
      check(canvas.fits && canvas.longest <= canvas.clipWidth, 'Canvas phrases must wrap without horizontal scrolling');
      await p.screenshot({ path: `${outputDir}/canvas-${width}x${height}-first.png` });
      const newPhraseVisible = await p.evaluate(() => {
        const review = globalThis.chatReviewCanvas, target = review.first.find(n => n.text === '稳啦！！');
        if (!target) return false;
        return review.reachable(target);
      });
      check(newPhraseVisible, 'The new phrase is clipped');
      await p.screenshot({ path: `${outputDir}/canvas-${width}x${height}-new-phrase.png` });
      const lastVisible = await p.evaluate(() => {
        const review = globalThis.chatReviewCanvas;
        review.draw(0);
        return review.first.every(node => review.reachable(node));
      });
      check(lastVisible, 'The final legacy phrase cannot be reached');
      await p.screenshot({ path: `${outputDir}/canvas-${width}x${height}-last.png` });
      check(errors.length === 0, errors.join('; '));
      results.push({ width, height, webSends: sent.length, canvas, legacyLastReachable: lastVisible, api: 'mock only', realPhone: 'pending' });
      await p.close();
    }
    return results;
  } catch (error) {
    if (current && !current.isClosed()) await current.screenshot({ path: `${outputDir}/failure.png` });
    throw error;
  } finally { await context.close(); }
}
