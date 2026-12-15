// Local Vite only. All API/socket traffic is mocked; no accounts or rooms are created.
// Pass an explicit repository-external outputDir for screenshots.
async (page, { outputDir }) => {
  if (!outputDir || !outputDir.startsWith('/') || outputDir.startsWith('/Users/xjun/Gitrepo/Avalon/')) throw Error('An external outputDir is required');
  const context = await page.context().browser().newContext({ reducedMotion: 'reduce' });
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const results = [];
  let current;
  try {
    for (const [width, height] of [[320, 568], [393, 844], [1280, 800]]) {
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
        globalThis.openChatReview = () => root.render(createElement(ChatDrawer, { roomId: 'local-chat-room', messages: [], onClose: () => root.render(null) }));
      });
      const expected = await p.evaluate(async () => (await import('/@id/@avalon/contracts')).ROOM_CHAT_PHRASES);
      for (let i = 0; i < 8; i++) {
        await p.evaluate(() => globalThis.openChatReview());
        const chips = p.locator('.chat-tactical-chip'); await chips.first().waitFor();
        check(JSON.stringify(await chips.allTextContents()) === JSON.stringify(expected), 'Web phrase order differs');
        if (i === 0) {
          await p.evaluate(() => document.fonts.ready);
          await p.screenshot({ path: `${outputDir}/web-${width}-first.png` });
          await chips.last().scrollIntoViewIfNeeded();
          await p.screenshot({ path: `${outputDir}/web-${width}-last.png` });
        }
        if (expected[i] === '稳啦！！') {
          await chips.nth(i).scrollIntoViewIfNeeded();
          await p.screenshot({ path: `${outputDir}/web-${width}-new-phrase.png` });
        }
        await chips.nth(i).click();
        await p.locator('.chat-drawer-sheet').waitFor({ state: 'hidden' });
        check(sent.length === i + 1 && sent[i].text === expected[i], 'Web shortcut did not send once and unchanged');
      }
      check(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), 'Page overflows horizontally');
      check(errors.length === 0, errors.join('; '));

      // Draw the real production WeChat Canvas chat components with packaged fonts.
      await p.evaluate(async ({ width, height }) => {
        const root = '/@fs/Users/xjun/Gitrepo/Avalon/';
        const [{ PlayerPanel }, { renderScreen }, { setWebFonts }, { layoutWebScreen }] = await Promise.all([
          import(root + 'apps/minigame/src/screens/player-panel.ts'), import(root + 'apps/minigame/src/ui/widgets.ts'),
          import(root + 'apps/minigame/src/ui/web-render.ts'), import(root + 'apps/minigame/src/ui/web-layout.ts'),
        ]);
        const faces = {};
        for (const name of ['sans', 'display', 'sans500', 'sans600', 'sans700']) {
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
        const draw = offset => { model.horizontalScroll = offset; renderScreen(model, canvas, viewport); return layoutWebScreen(model, viewport).nodes.filter(n => n.id.startsWith('quick:')); };
        const chips = draw(0);
        globalThis.chatReviewCanvas = { draw, first: chips, model };
      }, { width, height });
      const canvas = await p.evaluate(() => {
        const { first } = globalThis.chatReviewCanvas;
        return { count: first.length, rows: new Set(first.map(n => n.y)).size, first: first[0].text, last: first.at(-1).text,
          longest: Math.max(...first.map(n => n.width)), clipWidth: first[0].clipRight - first[0].clipLeft };
      });
      check(canvas.count === expected.length && canvas.rows === 1 && canvas.first === expected[0] && canvas.last === expected.at(-1), 'WeChat phrase order or row layout differs');
      check(canvas.longest <= canvas.clipWidth, 'A new phrase cannot fit when scrolled into view');
      await p.screenshot({ path: `${outputDir}/canvas-${width}-first.png` });
      const newPhraseVisible = await p.evaluate(() => {
        const review = globalThis.chatReviewCanvas, target = review.first.find(n => n.text === '稳啦！！');
        if (!target) return false;
        const node = review.draw(target.x - target.clipLeft).find(n => n.id === target.id);
        return node.x >= node.clipLeft && node.x + node.width <= node.clipRight;
      });
      check(newPhraseVisible, 'The new phrase is clipped');
      await p.screenshot({ path: `${outputDir}/canvas-${width}-new-phrase.png` });
      const lastVisible = await p.evaluate(() => {
        const chips = globalThis.chatReviewCanvas.draw(1e6), last = chips.at(-1);
        return last.x >= last.clipLeft && last.x + last.width <= last.clipRight + .1;
      });
      check(lastVisible, 'The final legacy phrase cannot be reached');
      await p.screenshot({ path: `${outputDir}/canvas-${width}-last.png` });
      results.push({ width, height, webSends: sent.length, canvas, legacyLastReachable: lastVisible, api: 'mock only', realPhone: 'pending' });
      await p.close();
    }
    return results;
  } catch (error) {
    if (current && !current.isClosed()) await current.screenshot({ path: `${outputDir}/failure.png` });
    throw error;
  } finally { await context.close(); }
}
