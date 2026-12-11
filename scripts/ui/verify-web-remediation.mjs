async (page, artifacts = {}) => {
  // Open the builder's /@fs preview URL, or use run-browser-check.mjs for AVALON_ARTIFACTS_DIR.
  const previewUrl = new URL(page.url().startsWith('http:') ? page.url() : 'http://127.0.0.1:6099/');
  const previewDir = artifacts.previewDirectory || (previewUrl.pathname.startsWith('/@fs/') ? decodeURIComponent(previewUrl.pathname.slice(4)).replace(/\/[^/]*$/, '') : '/tmp/avalon-artifacts/previews/ui-remediation');
  const artifactOut = artifacts.directory ? await artifacts.directory('ui/verify-web-remediation') : '/tmp/avalon-artifacts/ui/verify-web-remediation-' + Date.now();
  // Browser MCP input: this file is a function expression, not a Node program.
  // Set the supplied page URL query to ?batch=core|short|secondary-mobile|secondary-desktop|all.
  const origin = 'http://127.0.0.1:6099';
  const output = artifactOut;
  const initialUrl = new URL(page.url().startsWith(origin) ? page.url() : origin);
  const batch = initialUrl.searchParams.get('batch') || 'core';
  const onlyScenes = initialUrl.searchParams.get('scenes')?.split(',');
  const onlyWidths = initialUrl.searchParams.get('widths')?.split(',').map(Number);
  await page.goto(origin + '/@fs' + previewDir + '/fixtures.json', { waitUntil: 'domcontentloaded' });
  const fixtures = await page.evaluate(async previewDir => {
    const response = await fetch('/@fs' + previewDir + '/fixtures.json');
    if (!response.ok) throw Error('Local fixture HTTP ' + response.status);
    return response.json();
  }, previewDir);
  let current;
  const errors = [];
  const onError = error => errors.push(String(error.message || error));
  page.on('pageerror', onError);
  page.setDefaultTimeout(4500);
  page.setDefaultNavigationTimeout(12000);
  await page.addInitScript(() => {
    if (location.origin !== 'http://127.0.0.1:6099') return;
    localStorage.setItem('lunjian.sound.v1', JSON.stringify({ music: false, effects: false }));
  });
  const apiRoute = async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) { await route.abort(); return; }
    const c = current;
    if (!c) { await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"QA_CASE_NOT_SET"}' }); return; }
    const { user, room, playerData } = c.fixture;
    let body = {};
    if (url.pathname === '/api/system/announcement') body = { announcement: { enabled: false, text: '' }, freeAccessMode: true };
    else if (url.pathname === '/api/me') body = { user, roomId: c.activeRoom ? room.id : null };
    else if (url.pathname === '/api/me/dedicated-rooms') body = { rooms: [] };
    else if (url.pathname === '/api/friends') body = { friends: playerData.friends };
    else if (url.pathname === '/api/me/stats') body = playerData.stats;
    else if (url.pathname === '/api/me/games') body = { games: [{ ...playerData.summary, id: playerData.replay.id }], nextCursor: null };
    else if (url.pathname === '/api/me/presets') body = { presets: playerData.presets || [] };
    else if (/\/games\/[^/]+\/replay$/.test(url.pathname)) body = playerData.replay;
    else if (/\/friends\/[^/]+\/chat$/.test(url.pathname)) body = { messages: [{ id: 'qa-message-1', senderId: playerData.friends[0].id, receiverId: user.id, message: '测试仙友私札：请查看这一条长消息能否正常换行。', isSelf: false, createdAt: '2026-12-01T00:00:00Z' }] };
    else if (url.pathname.startsWith('/api/rooms/')) body = { room };
    else if (url.pathname.includes('refresh')) body = { user };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  };
  await page.unroute('**/api/**');
  await page.route('**/api/**', apiRoute);
  await page.routeWebSocket('**/api/rooms/**/socket', socket => {
    if (!socket.url().startsWith('ws://127.0.0.1:6099/')) { socket.close(); return; }
    const sendSnapshot = () => socket.send(JSON.stringify({ type: 'snapshot', room: current.fixture.room }));
    sendSnapshot();
    socket.onMessage(message => {
      try {
        const data = JSON.parse(String(message));
        if (data.type === 'sync') sendSnapshot();
        if (data.type === 'ping') socket.send(JSON.stringify({ type: 'pong' }));
      }
      catch { /* Nothing beyond synthetic room transport is required. */ }
    });
  });
  const coreSizes = [[320, 568], [393, 844], [1280, 800]];
  const coreScenes = ['waiting', 'game', 'mission', 'result'];
  const secondaryScenes = ['home', 'setup', 'setup-expanded', 'mode-switch', 'vote', 'warning', 'identity', 'treasures', 'friends', 'direct', 'profile', 'replay', 'guide', 'roles', 'sound', 'report'];
  const cases = [];
  for (const mode of ['classic', 'brawl']) {
    if (batch === 'composition') for (const [width,height] of [[320,568],[393,650],[393,844],[430,932],[1280,800],[1440,900]]) for (const scene of ['game','mission','result']) cases.push({mode,scene,width,height});
    if (['core', 'all'].includes(batch)) for (const [width, height] of coreSizes) for (const scene of coreScenes) cases.push({ mode, scene, width, height });
    if (['short', 'all'].includes(batch)) for (const scene of coreScenes) cases.push({ mode, scene, width: 393, height: 650 });
    if (['secondary-mobile', 'all'].includes(batch)) for (const scene of secondaryScenes) cases.push({ mode, scene, width: 393, height: 844 });
    if (['secondary-desktop', 'all'].includes(batch)) for (const scene of secondaryScenes) cases.push({ mode, scene, width: 1280, height: 800 });
  }
  if (!cases.length) throw Error('Unknown batch: ' + batch);
  const results = [];
  try {
    for (const test of cases.filter(test => (!onlyScenes || onlyScenes.includes(test.scene)) && (!onlyWidths || onlyWidths.includes(test.width)))) {
      const { mode, scene, width, height } = test;
      const key = mode + ':' + (scene === 'mode-switch' ? 'home' : scene === 'setup-expanded' ? 'setup' : scene);
      current = { fixture: fixtures[key], activeRoom: ['waiting', 'game', 'vote', 'mission', 'warning', 'result', 'identity', 'treasures', 'report'].includes(scene) };
      const result = { case: `${mode}/${scene}/${width}x${height}`, visualReview: 'pending', screenshot: `${output}/web-${mode}-${scene}-${width}x${height}.png` };
      const errorStart = errors.length;
      try {
        if (!current.fixture) throw Error('Missing local fixture ' + key);
        await page.setViewportSize({ width, height });
        await page.goto(`${origin}/?mode=${mode}&qa=ui-remediation&batch=${batch}`, { waitUntil: 'domcontentloaded' });
        await page.locator(current.activeRoom ? '.room-table-screen' : '.mp-home-screen').waitFor({ state: 'visible' });
        await page.locator('.skeleton').waitFor({ state: 'detached' });
        if (current.activeRoom) await page.locator('.conn-inline-dot.is-online').waitFor({ state: 'visible' });
        if (scene === 'setup' || scene === 'setup-expanded') {
          await page.getByRole('button', { name: '开常规房', exact: true }).click();
          if (scene === 'setup-expanded') await page.locator('.setup-more-options > summary').click();
        }
        if (scene === 'mode-switch') {
          const target = mode === 'classic' ? 'brawl' : 'classic';
          await page.locator(target === 'brawl' ? '.lobby-game-mode-pill.is-brawl' : '.lobby-game-mode-pill:not(.is-brawl)').click();
          await page.locator(`main[data-game-mode="${target}"]`).waitFor({ state: 'visible' });
          result.switchedTo = target;
          result.homeModeAfterSwitch = await page.locator('main').getAttribute('data-game-mode');
          await page.getByRole('button', { name: '开常规房', exact: true }).click();
          result.setupInheritedMode = await page.locator('.mp-setup-game-mode-row [aria-checked="true"]').innerText();
        }
        if (scene === 'vote') await page.locator('.vote-option').first().waitFor({ state: 'visible' });
        if (scene === 'warning') {
          await page.locator('.mission-card.card-fail').click();
          await page.locator('.mission-blue-warning').waitFor({ state: 'visible' });
        }
        if (scene === 'identity' || scene === 'treasures') {
          await page.getByRole('button', { name: '私下查看我的身份', exact: true }).click();
          await page.locator('.identity-body').waitFor({ state: 'visible' });
          if (scene === 'treasures') {
            if (mode === 'brawl') result.treasureState = 'brawl-skill-in-identity';
            else {
              const entry = page.locator('.identity-treasure-entry-btn');
              if (await entry.isEnabled()) {
                await entry.click();
                await page.locator('.treasure-sheet-title').waitFor({ state: 'visible' });
                result.treasureState = 'classic-treasure-open';
              } else result.treasureState = 'classic-treasure-locked-for-real-fixture-role';
            }
          }
        }
        if (scene === 'friends' || scene === 'direct') {
          await page.locator('.friends-pill-btn').click();
          await page.getByRole('button', { name: /我的仙友/ }).click();
          await page.locator('.friend-card').first().waitFor({ state: 'visible' });
          if (scene === 'direct') {
            await page.getByRole('button', { name: /密札/ }).first().click();
            await page.locator('.direct-chat-sheet').waitFor({ state: 'visible' });
          }
        }
        if (scene === 'profile' || scene === 'replay') {
          await page.getByRole('button', { name: '个人中心', exact: true }).click();
          await page.locator('.account-flow').waitFor({ state: 'visible' });
          if (scene === 'profile') {
            await page.getByRole('button', { name: '修改昵称与头像', exact: true }).click();
            await page.locator('.profile-editor').waitFor({ state: 'visible' });
          } else {
            await page.getByRole('button', { name: '历史对局', exact: true }).click();
            await page.locator('.history-replay-button').first().click();
            await page.locator('.history-roster li').last().waitFor({ state: 'visible' });
          }
        }
        if (scene === 'guide' || scene === 'roles') {
          await page.getByRole('button', { name: '玩法与角色', exact: true }).click();
          await page.locator('.guide-flow').waitFor({ state: 'visible' });
          if (scene === 'roles') await page.getByRole('button', { name: '角色介绍', exact: true }).click();
          result.guideMode = await page.locator('.guide-mode-tab[aria-checked="true"]').innerText();
        }
        if (scene === 'sound') {
          await page.getByRole('button', { name: '声音设置', exact: true }).click();
          await page.locator('.sound-dialog').waitFor({ state: 'visible' });
        }
        if (scene === 'report') {
          const acknowledgement=page.getByRole('button',{name:/知道了.*继续取经/});
          if(await acknowledgement.isVisible()) await acknowledgement.click();
          await page.locator('.quest-medallion-wrap').nth(3).click();
          await page.locator('.mission-report-sheet').waitFor({ state: 'visible' });
        }
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.race([Promise.all([...document.images].map(img => img.decode().catch(() => {}))), new Promise(resolve => setTimeout(resolve, 3000))]);
          window.scrollTo(0, 0);
          document.getAnimations().forEach(animation => { try { if (animation.constructor.name === 'CSSTransition') animation.finish(); else animation.pause(); } catch {} });
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        });
        await page.mouse.move(0, 0);
        Object.assign(result, await page.evaluate(() => {
          const round = n => Math.round(n * 10) / 10;
          const rect = el => { const r = el.getBoundingClientRect(); return { x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height), right: round(r.right), bottom: round(r.bottom) }; };
          const visible = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return !el.closest('.sr-only,[hidden]') && r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0'; };
          const inViewport = el => { const r = el.getBoundingClientRect(); return r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5; };
          const text = el => (el.textContent || '').trim().replace(/\s+/g, ' ');
          const all = selector => [...document.querySelectorAll(selector)].filter(visible);
          const nameplates = all('.flank-nameplate,.seat-card-name').map(el => {
            const nickname = el.querySelector('.flank-nickname') || el;
            return { text: text(nickname), ...rect(el), nicknameWidth: round(nickname.getBoundingClientRect().width), nicknameWiderThan40: nickname.getBoundingClientRect().width > 40, firstScreen: inViewport(el), clipped: nickname.scrollWidth > nickname.clientWidth + 1 };
          });
          const seats = all('.table-seats-grid .table-seat-card');
          const elements = seats.flatMap((seat, index) => [...seat.querySelectorAll('.flank-nameplate,.seat-card-name,.seat-card-avatar,.ended-seat-role-pill')].filter(visible).map(el => ({ index, type: el.matches('.seat-card-avatar') ? 'avatar' : el.matches('.ended-seat-role-pill') ? 'role' : 'name', el, r: el.getBoundingClientRect() })));
          const overlaps = [];
          for (let i = 0; i < elements.length; i++) for (let j = i + 1; j < elements.length; j++) {
            const a = elements[i], b = elements[j];
            if (a.index === b.index) continue;
            const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            if (w > 1 && h > 1) overlaps.push(`${a.index + 1}:${a.type}/${b.index + 1}:${b.type} ${round(w)}x${round(h)}`);
          }
          const menu = all('.dock-utility-row .dock-utility-btn').map(el => ({ text: text(el), ...rect(el), firstScreen: inViewport(el), background: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color }));
          const ended = Boolean(document.querySelector('.is-ended-grid'));
          const arena=document.querySelector('.table-seats-grid.altar-dual-flank-arena'),table=document.querySelector('.pantao-celestial-table-bg'),tableImage=document.querySelector('.pantao-celestial-table-img');
          const orbit=arena?{...rect(arena),orientation:arena.dataset.orbitOrientation,layout:arena.dataset.orbitLayout,screenFraction:arena.getBoundingClientRect().height/innerHeight,table:table&&rect(table),tableImage:tableImage&&rect(tableImage),rotation:tableImage&&getComputedStyle(tableImage).transform}:null;
          const tablePlayerOverlaps=tableImage?seats.filter(el=>{const a=el.getBoundingClientRect(),b=tableImage.getBoundingClientRect();return Math.min(a.right,b.right)-Math.max(a.left,b.left)>.5&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.5;}).map(el=>text(el.querySelector('.flank-seat-num'))):[];
          const tableEntity=table?.dataset.tableEntity?JSON.parse(table.dataset.tableEntity):undefined;
          const entityPolygon=tableEntity?.polygon?.map(p=>({x:p.x+arena.getBoundingClientRect().left,y:p.y+arena.getBoundingClientRect().top}));
          const entityIntersects=(polygon,r)=>{
            const corners=[{x:r.left,y:r.top},{x:r.right,y:r.top},{x:r.right,y:r.bottom},{x:r.left,y:r.bottom}];
            return [{x:1,y:0},{x:0,y:1},...polygon.map((p,i)=>({x:polygon[(i+1)%polygon.length].y-p.y,y:p.x-polygon[(i+1)%polygon.length].x}))].every(axis=>{const a=polygon.map(p=>p.x*axis.x+p.y*axis.y),b=corners.map(p=>p.x*axis.x+p.y*axis.y);return Math.max(...a)>Math.min(...b)+1e-7&&Math.max(...b)>Math.min(...a)+1e-7;});
          };
          const opaqueTablePlayerOverlaps=entityPolygon?seats.filter(el=>entityIntersects(entityPolygon,el.getBoundingClientRect())).map(el=>text(el.querySelector('.flank-seat-num'))):[];
          const clockwiseSeats=arena?seats.map(el=>{const a=el.getBoundingClientRect(),b=arena.getBoundingClientRect();return{seat:Number(text(el.querySelector('.flank-seat-num')).replace(/\D/g,'')),angle:(Math.atan2(a.top+a.height/2-b.top-b.height/2,a.left+a.width/2-b.left-b.width/2)+Math.PI/2+Math.PI*2)%(Math.PI*2)};}).sort((a,b)=>a.angle-b.angle).map(p=>p.seat):[];
          const endedRematchActions = all('.ended-rematch-actions button,.ended-result-actions-bar button').map(el => ({ text: text(el), ...rect(el), firstScreen: inViewport(el), disabled: el.disabled }));
          const shortProblems = [];
          const intentionalTruncation = [];
          for (const el of all('button,h1,h2,h3,h4,label,summary,strong,small,.flank-nickname,.seat-card-name,.seat-chip,.seat-badge,.ended-seat-role-pill,.friend-name,.mode-pill-badge,.stat-label,.stat-value,.guide-role-faction-pill,.guide-role-title-pill')) {
            const value = text(el); if (!value || value.length > 28) continue;
            const r = el.getBoundingClientRect(), s = getComputedStyle(el), font = parseFloat(s.fontSize);
            const leaf = !el.children.length;
            const lineHeight = parseFloat(s.lineHeight) || font * 1.2;
            const isVertical = /vertical/.test(s.writingMode) || (leaf && value.replace(/\s/g, '').length >= 2 && r.width < font * 1.7 && r.height > lineHeight * 1.6);
            const clipped = el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2;
            const outsideViewport = r.left < -1 || r.right > innerWidth + 1;
            let title = '', titled = el;
            while (titled) {
              const candidate = titled.getAttribute('title')?.trim().replace(/\s+/g, ' ') || '';
              if (candidate.includes(value)) { title = candidate; break; }
              titled = titled.parentElement;
            }
            // A clipped nickname remains reviewable through its complete tooltip.
            // Visible overflow (including a role pill that paints beyond its box) is never exempted.
            const intentional = clipped && /^(hidden|clip)$/.test(s.overflowX) && s.textOverflow === 'ellipsis' && title.includes(value) && !isVertical && !outsideViewport;
            if (intentional) intentionalTruncation.push({ text: value, title, selector: el.className, ...rect(el) });
            else if (isVertical || clipped || outsideViewport) shortProblems.push({ text: value, selector: el.className, ...rect(el), vertical: isVertical, overflow: clipped, overflowX: s.overflowX });
          }
          const waitingGrid = document.querySelector('.waiting-table-body .table-seats-grid');
          const waitingGridMetrics = waitingGrid ? (() => {
            const style = getComputedStyle(waitingGrid);
            const rowCounts = new Map();
            for (const seat of [...waitingGrid.querySelectorAll('.table-seat-card')].filter(visible)) {
              const y = Math.round(seat.getBoundingClientRect().top);
              rowCounts.set(y, (rowCounts.get(y) || 0) + 1);
            }
            return { columns: style.gridTemplateColumns === 'none' ? 0 : style.gridTemplateColumns.trim().split(/\s+/).length, computedColumns: style.gridTemplateColumns, occupiedRows: rowCounts.size, rowSeatCounts: [...rowCounts.values()] };
          })() : null;
          const textLineCount = nodes => {
            const rows = [];
            for (const node of nodes) {
              const range = document.createRange(); range.selectNodeContents(node);
              for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0 && !rows.some(row => Math.abs(row - r.top) <= Math.max(2, r.height * 0.4))) rows.push(r.top);
            }
            return rows.length;
          };
          const waitingSummaries = all('.waiting-settings-summary,.waiting-mission-summary-bar,.waiting-summary-phrase').map(el => {
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
            while (walker.nextNode()) if (walker.currentNode.textContent.trim()) nodes.push(walker.currentNode);
            const directNodes = nodes.filter(node => node.parentElement === el);
            const phraseNodes = directNodes.length ? directNodes : nodes;
            const lines = textLineCount(nodes), phraseLines = textLineCount(phraseNodes);
            return { text: text(el), ...rect(el), lines, singleLine: lines <= 1, phrase: phraseNodes.map(node => node.textContent.trim()).join(' '), phraseLines, phraseSingleLine: phraseLines <= 1, overflow: el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2 };
          });
          const avatars = all('.waiting-table-body .seat-card-avatar').map(el => {
            const r = el.getBoundingClientRect(), s = getComputedStyle(el);
            const clippingParents = []; let parent = el.parentElement;
            while (parent && !parent.matches('.room-table-screen')) {
              const c = getComputedStyle(parent), p = parent.getBoundingClientRect();
              if (/(hidden|clip)/.test(c.overflowX + c.overflowY) && (r.left < p.left - 1 || r.right > p.right + 1 || r.top < p.top - 1 || r.bottom > p.bottom + 1)) clippingParents.push(parent.className);
              parent = parent.parentElement;
            }
            return { ...rect(el), firstScreen: inViewport(el), circle: Math.abs(r.width - r.height) <= 1 && parseFloat(s.borderTopLeftRadius) >= r.width / 2 - 1, clippingParents };
          });
          return {
            orbit,tablePlayerOverlaps,opaqueTablePlayerOverlaps,entityWidthRatio:tableEntity?.entityWidthRatio,clockwiseSeats,
            documentWidth: document.documentElement.scrollWidth,
            viewportWidth: innerWidth,
            playerCount: seats.length,
            playersInFirstScreen: seats.filter(inViewport).length,
            nameplates: { count: nameplates.length, widths: nameplates.map(item => item.w), nicknameWidths: nameplates.map(item => item.nicknameWidth), minimumNicknameWidth: nameplates.length ? Math.min(...nameplates.map(item => item.nicknameWidth)) : null, allNicknamesWiderThan40: nameplates.length ? nameplates.every(item => item.nicknameWiderThan40) : null, firstScreen: nameplates.filter(item => item.firstScreen).length, clipped: nameplates.filter(item => item.clipped).map(item => item.text) },
            overlaps,
            menu,
            menuFirstScreen: ended ? endedRematchActions.length > 0 && endedRematchActions.every(item => item.firstScreen) : menu.length > 0 && menu.every(item => item.firstScreen),
            menuFirstScreenScope: ended ? 'ended-rematch-actions' : 'five-primary-menus',
            auxiliaryMenuFirstScreen: ended ? menu.length > 0 && menu.every(item => item.firstScreen) : null,
            endedRematchActions,
            waitingGrid: waitingGridMetrics,
            waitingSummaries,
            waitingButtons: all('.waiting-dock-controls button').map(el => ({ text: text(el), ...rect(el), firstScreen: inViewport(el), disabled: el.disabled })),
            waitingAvatars: { count: avatars.length, firstScreen: avatars.filter(item => item.firstScreen).length, circular: avatars.filter(item => item.circle).length, sizes: avatars.map(item => `${item.w}x${item.h}`), clippingProblems: avatars.flatMap((item, index) => item.clippingParents.map(parent => `${index + 1}:${parent}`)) },
            resultRoles: { count: all('.ended-seat-role-pill').length, firstScreen: all('.ended-seat-role-pill').filter(inViewport).length, names: all('.ended-seat-role-pill').map(text), viewportProblems: all('.ended-seat-role-pill').filter(el => !inViewport(el)).map(el => ({ text: text(el), ...rect(el) })) },
            replayRoster: { count: all('.history-roster li').length, firstScreen: all('.history-roster li').filter(inViewport).length },
            missionActions: all('.mission-cards-pair,.mission-blue-warning,.mission-submit-btn').map(el => ({ class: el.className, ...rect(el), firstScreen: inViewport(el) })),
            friendNames: all('.friend-name').map(el => ({ text: text(el), width: round(el.getBoundingClientRect().width), firstScreen: inViewport(el) })),
            shortTextProblems: shortProblems.slice(0, 30),
            intentionalTruncation: intentionalTruncation.slice(0, 30),
            badImages: [...document.images].filter(img => visible(img) && inViewport(img) && (!img.complete || img.naturalWidth === 0)).map(img => ({ src: img.currentSrc || img.src, alt: img.alt })).slice(0, 12),
            fonts: [...new Set([...document.fonts].filter(font => font.status === 'loaded').map(font => font.family))]
          };
        }));
        await page.screenshot({ path: result.screenshot, fullPage: false, timeout: 10000 });
        if (scene === 'guide' || scene === 'roles' || scene === 'replay') {
          result.readingScroll = await page.evaluate(() => {
            const element = [...document.querySelectorAll('.replay-body,.guide-flow,.app-shell')].find(el => el.scrollHeight > el.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(el).overflowY));
            if (element) { const before = element.scrollTop; element.scrollTop = element.scrollHeight; return { target: element.className, before, after: Math.round(element.scrollTop), scrollHeight: element.scrollHeight, clientHeight: element.clientHeight }; }
            const before = scrollY; window.scrollTo(0, document.documentElement.scrollHeight); return { target: 'document', before, after: Math.round(scrollY), scrollHeight: document.documentElement.scrollHeight, clientHeight: innerHeight };
          });
          result.readingScreenshot = result.screenshot.replace('.png', '-scrolled.png');
          await page.screenshot({ path: result.readingScreenshot, fullPage: false, timeout: 10000 });
        }
      } catch (error) {
        result.error = String(error.message || error).split('\n')[0];
        try { await page.screenshot({ path: result.screenshot, fullPage: false, timeout: 5000 }); } catch {}
      }
      result.pageErrors = errors.slice(errorStart, errorStart + 8);
      results.push(result);
    }
  } finally { page.off('pageerror', onError); }
  return results;
}
