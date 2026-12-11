// Real GamePanel and assets; mocked API/socket only, no accounts or games persisted.
async (page, artifacts) => {
  const out = await artifacts.directory('arena-selection-status'), reports = [];
  const scenario=new URL(page.url()).searchParams.get('scenario'),practiceOnly=['practice','terminal-practice'].includes(scenario),criticalOnly=scenario==='critical';
  const widthOnly=Number(new URL(page.url()).searchParams.get('width')||0);
  for (const viewport of practiceOnly?[]:criticalOnly?[{width:320,height:568},{width:393,height:650,count:12},{width:626,height:721,count:11,dpr:2}]:[{width:320,height:568},{width:393,height:650},{width:393,height:650,count:12},{width:1280,height:800}]) {
    if(widthOnly&&viewport.width!==widthOnly)continue;
    const context = await page.context().browser().newContext({viewport:{width:viewport.width,height:viewport.height},deviceScaleFactor:viewport.dpr??1}), p = await context.newPage();
    const errors = [], sockets = [], commands = []; let fixture;
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/api/**', r => {
      const path = new URL(r.request().url()).pathname;
      return r.fulfill({status:path==='/api/me'&&!fixture?401:200,json:path==='/api/me'?(fixture?{user:fixture.user,roomId:fixture.room.id}:{error:'UNAUTHENTICATED'}):path.includes('/rooms/')?{room:fixture.room,invite:''}:{friends:[],presets:[],messages:[],rooms:[],freeAccessMode:true,announcement:{enabled:false,text:''}}});
    });
    await p.routeWebSocket('**/api/rooms/*/socket*', ws => {
      sockets.push(ws); const snapshot = () => ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));
      ws.onMessage(raw => { const c=JSON.parse(String(raw)); if(c.type==='sync')snapshot();else commands.push(c); }); snapshot();
    });
    try {
      await p.goto('http://127.0.0.1:5176/');
      fixture = await p.evaluate(async (count) => {
        const {createGame,projectGame}=await import('/@id/@avalon/game-core'), {defaultSettings}=await import('/@id/@avalon/contracts'), {PRACTICE_AVATARS}=await import('/src/avatar-catalog.ts');
        const players=Array.from({length:count},(_,i)=>({id:'status-'+(i+1),seat:i+1,nickname:i?'仙友'+(i+1)+'号':'老熊',avatarUrl:PRACTICE_AVATARS[i].src}));
        const settings={...defaultSettings,playerCount:count,brawlModeEnabled:true,anonymousTeamVote:false,autoRevealRoleEnabled:false};
        const state=createGame('status-preview',players,settings,a=>a,{randomBelow:()=>0n});
        state.phase='proposing';state.confirmed=players.map(x=>x.id);state.captainIndex=2;
        state.draftTeam={playerIds:players.slice(0,2).map(x=>x.id),direction:'clockwise'};
        state.brawl.ordeals={enabled:true,deck:['selfless_captain'],currentOrdealId:'selfless_captain'};
        const user={...players[0],playerCode:'246813',hasPassphrase:true}, proposing=projectGame(state,user.id);
        // Also cover a selected captain: its gold captain ring must not erase selection.
        state.brawl.ordeals=undefined;
        state.phase='discussion';state.rounds=[{number:1,mission:1,captainId:players[2].id,team:players.slice(0,4).map(x=>x.id),direction:'clockwise'}];
        const discussion=projectGame(state,user.id);
        state.phase='finished';state.result={winner:'red',reason:'merlin_found',targetId:players[2].id};
        state.brawlRoles[players[2].id]='qingmao_shizi';state.brawl.playerStates[players[2].id].roleId='qingmao_shizi';
        const critical_multi=structuredClone(proposing);critical_multi.humanBagBannedPlayerId=players[2].id;critical_multi.brawl.imprisonedTargetId=players[2].id;
        const critical_discussion=structuredClone(proposing);critical_discussion.phase='discussion';critical_discussion.rounds=[{number:1,mission:1,captainId:players[2].id,team:players.slice(0,2).map(p=>p.id),direction:'clockwise'}];
        return {user,proposing,critical_multi,critical_discussion,discussion,finished:projectGame(state,user.id),room:{id:'status-room',viewerId:user.id,code:'123456',hostId:user.id,version:1,phase:'playing',settings,acceptingNewMembers:false,members:players.map(x=>({...x,ready:true,online:true})),game:proposing}};
      },viewport.count??10);
      await p.reload(); let initial;
      for (const phase of criticalOnly?['proposing','critical_multi','critical_discussion','discussion']:['proposing','discussion','finished']) {
        fixture.room.game=fixture[phase];fixture.room.phase=phase==='finished'?'finished':'playing';fixture.room.version++;
        for(const ws of sockets)ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));
        await p.locator('.game-play-priority[data-phase="'+fixture[phase].phase+'"]').waitFor();
        if(phase==='critical_multi')await p.locator('[data-player-id="status-3"] .arena-seat-meta').filter({hasText:'避嫌 +2'}).waitFor();
        await p.evaluate(()=>document.fonts.ready);
        await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode().catch(()=>{}))));
        await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const sample=await p.locator('[data-orbit-layout]').evaluate(arena=>{
          const a=arena.getBoundingClientRect(),style=getComputedStyle(arena),game=arena.closest('.game-play-priority');
          const cards=[...arena.querySelectorAll('[data-player-id]')];
          const signature={height:a.height,width:style.getPropertyValue('--table-art-width'),rotation:style.getPropertyValue('--table-art-rotation'),cards:cards.map(c=>[...c.querySelectorAll('.flank-avatar-wrap,.flank-nameplate')].map(e=>{const r=e.getBoundingClientRect();return [r.x-a.x,r.y-a.y,r.width,r.height];}))};
          const selected=cards.filter(c=>c.classList.contains('is-on-team')).map(c=>{const e=c.querySelector('.seat-card-avatar'),s=getComputedStyle(e);return {id:c.dataset.playerId,color:s.borderColor,shadow:s.boxShadow};});
          const meta=arena.querySelector('[data-player-id="status-3"] .arena-seat-meta'),m=meta.getBoundingClientRect();
          const partial=[...meta.querySelectorAll('.seat-badge,.ended-seat-role-pill')].map(e=>{const r=e.getBoundingClientRect(),visible=Math.max(0,Math.min(m.right,r.right)-Math.max(m.left,r.left));return {text:e.textContent,width:r.width,visible};}).filter(x=>x.visible>.5&&x.visible<x.width-.5);
          return {signature,selected,partial,visibleStatus:meta.textContent,internallyClipped:[...meta.querySelectorAll('.seat-badge')].some(e=>e.scrollWidth>e.clientWidth),menuBottom:game.querySelector('.dock-utility-row')?.getBoundingClientRect().bottom,wellHeight:m.height};
        });
        const failures=[];
        if(!criticalOnly&&phase!=='finished'&&(!sample.selected.length||sample.selected.some(x=>x.color!=='rgb(109, 40, 217)'||!x.shadow.includes('rgb(254, 252, 245)'))))failures.push('Selected avatar ring lacks deep violet / ivory separator');
        if(sample.partial.length)failures.push('Partial status label: '+JSON.stringify(sample.partial));
        if(sample.internallyClipped)failures.push('Status label is internally clipped');
        if(criticalOnly&&phase!=='discussion'&&!sample.visibleStatus.includes('避嫌'))failures.push('Avoidance is hidden behind an ordinary status');
        if(sample.wellHeight!==18)failures.push('Status well changed height');
        if(initial&&JSON.stringify(initial)!==JSON.stringify(sample.signature))failures.push('Phase moved table/avatar/name geometry');
        initial??=sample.signature;
        if(sample.menuBottom>viewport.height)failures.push('Five menus below first viewport');
        const meta=p.locator('[data-player-id="status-3"] .arena-seat-meta'), rail=meta.locator('.arena-meta-rail');
        if(await rail.count()) {
          if(await rail.evaluate(e=>e.scrollLeft!==0))failures.push('Status content change did not reset to first page');
          await meta.focus(); await meta.press('End');
          const last=await rail.evaluate(e=>{
            const r=e.getBoundingClientRect(),label=e.lastElementChild.firstElementChild,b=label.getBoundingClientRect();
            return {offset:e.scrollLeft,max:e.scrollWidth-e.clientWidth,complete:b.left>=r.left-.5&&b.right<=r.right+.5&&b.top>=r.top-.5&&b.bottom<=r.bottom+.5};
          });
          if(last.offset!==last.max||!last.complete)failures.push('Last status page clipped or unreachable: '+JSON.stringify(last));
          await meta.press('Home');
          if(await rail.evaluate(e=>e.scrollLeft!==0))failures.push('Home did not restore first page');
        }
        await p.screenshot({path:out+'/'+viewport.width+'-'+(viewport.count??10)+'p-'+phase+'.png'});
        if(await rail.count()){await meta.focus();await meta.press('End');}
        await meta.click(); const dialog=p.getByRole('dialog',{name:'玩家身份与状态'});
        if(!await dialog.locator('header').evaluate(e=>{const h=e.querySelector('h2').getBoundingClientRect(),b=e.querySelector('button').getBoundingClientRect();return h.right<=b.left&&h.width>64;}))failures.push('Status detail heading is squeezed by its close button');
        for(const word of phase==='proposing'||phase==='critical_discussion'?['队长','避嫌']:phase==='critical_multi'?['队长','避嫌','镇压','禁选']:phase==='finished'?['青毛狮子怪','被刺']:['队长','已选'])if(!(await dialog.innerText()).includes(word))failures.push('Missing public status '+word);
        await dialog.getByRole('button',{name:'关闭',exact:true}).click();
        if(commands.length)failures.push('Status details sent gameplay command');
        reports.push({viewport,phase,...sample,failures,errors});
      }
    } catch(error) { reports.push({viewport,error:String(error),errors}); }
    finally { await context.close(); }
  }
  // Exercise the real local practice flow as well as the deterministic public-state fixtures.
  if(criticalOnly)return {passed:reports.every(x=>!x.error&&!x.errors.length&&!x.failures.length),resourcesCreated:[],reports};
  const context=await page.context().browser().newContext({viewport:{width:393,height:650}}), p=await context.newPage(), writes=[];
  try {
    await p.route('**/api/**',r=>{
      if(r.request().method()!=='GET')writes.push(r.request().url());
      const path=new URL(r.request().url()).pathname;
      return r.fulfill({json:path==='/api/me'?{user:{id:'practice-local',nickname:'老熊',playerCode:'246813',hasPassphrase:true},roomId:null}:{friends:[],presets:[],messages:[],rooms:[],freeAccessMode:true,announcement:{enabled:false,text:''}}});
    });
    await p.goto('http://127.0.0.1:5176/');
    await p.getByRole('button',{name:'开常规房',exact:true}).click();
    await p.getByRole('radio',{name:'仙魔大乱斗',exact:true}).click();
    await p.getByRole('radio',{name:'10',exact:true}).click();
    await p.getByRole('switch',{name:'八十一难奇劫',exact:true}).uncheck();
    await p.getByRole('switch',{name:'倒计时后亮明真身',exact:true}).uncheck();
    await p.getByRole('button',{name:'单人试玩',exact:true}).click();
    await p.locator('.game-play-priority').waitFor();
    const close=p.getByRole('button',{name:'关闭弹窗返回法坛'});if(await close.isVisible())await close.click();
    for(let i=0;i<6;i++) {
      if(await p.locator('.game-play-priority[data-phase="discussion"]').count())break;
      await p.getByRole('button',{name:'⚡ 电脑代操下一步',exact:true}).click();
    }
    await p.locator('.game-play-priority[data-phase="discussion"]').waitFor();
    if(scenario==='terminal-practice'){
      const geometry=()=>p.locator('[data-orbit-layout]').evaluate(a=>{const r=a.getBoundingClientRect();return {top:r.top+scrollY,height:r.height,players:[...a.querySelectorAll('.flank-avatar-wrap,.flank-nameplate')].map(e=>{const b=e.getBoundingClientRect();return[b.x-r.x,b.y-r.y,b.width,b.height];})};});
      const before=await geometry();
      for(let i=0;i<60&&!await p.locator('.game-play-priority[data-phase="finished"]').count();i++){
        await p.keyboard.press('Escape');await p.getByRole('button',{name:'⚡ 电脑代操下一步',exact:true}).click();
      }
      await p.locator('.game-play-priority[data-phase="finished"]').waitFor();
      const failures=[];
      if(JSON.stringify(before)!==JSON.stringify(await geometry()))failures.push('Actual practice moved table or players at the end');
      const banner=await p.locator('.arena-phase-slot').evaluate(e=>({height:e.clientHeight,content:e.scrollHeight,text:e.innerText}));
      if(banner.content>banner.height)failures.push('Actual practice result overflowed fixed slot');
      if(writes.length)failures.push('Practice issued server write');
      await p.screenshot({path:out+'/actual-web-practice-result-393.png'});
      reports.push({actualPractice:true,phase:'finished',banner,writes,failures,errors:[]});
      return {passed:reports.every(x=>!x.error&&!x.errors.length&&!x.failures.length),resourcesCreated:[],reports};
    }
    await p.waitForFunction(()=>[...document.querySelectorAll('.is-on-team .seat-card-avatar')].length>0&&[...document.querySelectorAll('.is-on-team .seat-card-avatar')].every(e=>getComputedStyle(e).borderColor==='rgb(109, 40, 217)'));
    const selected=await p.locator('.is-on-team .seat-card-avatar').evaluateAll(es=>es.map(e=>getComputedStyle(e).borderColor));
    const failures=[];
    if(!selected.length||selected.some(c=>c!=='rgb(109, 40, 217)'))failures.push('Actual practice selected ring mismatch');
    if(writes.length)failures.push('Practice issued server write');
    await p.screenshot({path:out+'/actual-web-practice-393.png'});
    reports.push({actualPractice:true,phase:'discussion',selected,writes,failures,errors:[]});
  } catch(error) {reports.push({actualPractice:true,error:String(error),errors:[]});}
  finally {await context.close();}
  return {passed:reports.every(x=>!x.error&&!x.errors.length&&!x.failures.length),resourcesCreated:[],reports};
}
