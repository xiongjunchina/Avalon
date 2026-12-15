// Focused result-banner check: real GamePanel/fonts/artwork; API and sockets mocked.
async (page, artifacts) => {
  const out=await artifacts.directory('terminal-summary'),reports=[];
  const detailOnly=new URL(page.url()).searchParams.get('scenario')==='detail';
  const femaleOnly=new URL(page.url()).searchParams.get('scenario')==='female';
  const campOnly=new URL(page.url()).searchParams.get('scenario')==='camp';
  const viewports=campOnly
    ? [{width:320,height:568,count:11},{width:393,height:844,count:12},{width:628,height:760,count:11,deviceScaleFactor:2},{width:1280,height:800,count:11}]
    : [{width:320,height:568},{width:393,height:650,count:12},{width:637,height:664,deviceScaleFactor:2},{width:768,height:800},{width:1280,height:800}];
  for(const v of viewports.filter(v=>(!detailOnly||[320,393,637].includes(v.width))&&(!femaleOnly||v.width===393))){
    const context=await page.context().browser().newContext({viewport:{width:v.width,height:v.height},deviceScaleFactor:v.deviceScaleFactor??1}),p=await context.newPage(),errors=[],sockets=[],commands=[];let fixture;
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/**',r=>{const path=new URL(r.request().url()).pathname;return r.fulfill({status:path==='/api/me'&&!fixture?401:200,json:path==='/api/me'?(fixture?{user:fixture.user,roomId:fixture.room.id}:{error:'UNAUTHENTICATED'}):path.includes('/rooms/')?{room:fixture.room,invite:''}:{rooms:[],friends:[],presets:[],messages:[],freeAccessMode:true,announcement:{enabled:false,text:''}}});});
    await p.routeWebSocket('**/api/rooms/*/socket*',ws=>{sockets.push(ws);const sync=()=>ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));ws.onMessage(raw=>{const c=JSON.parse(String(raw));if(c.type==='sync')sync();else commands.push(c);});sync();});
    try{
      await p.goto('http://127.0.0.1:5176/');
      fixture=await p.evaluate(async count=>{
        const {createGame,projectGame}=await import('/@id/@avalon/game-core'),{defaultSettings}=await import('/@id/@avalon/contracts'),{PRACTICE_AVATARS}=await import('/src/avatar-catalog.ts');
        const players=Array.from({length:count},(_,i)=>({id:'terminal-'+(i+1),seat:i+1,nickname:i===0?'老熊':i===2?'很长的玩家昵称Alpha123':'仙友'+(i+1)+'号',avatarUrl:PRACTICE_AVATARS[i].src}));
        const settings={...defaultSettings,playerCount:count,brawlModeEnabled:true,autoRevealRoleEnabled:false,rolePreferenceEnabled:count===11};
        const rolePreferences=count===11?{[players[0].id]:['tang_seng'],[players[4].id]:['sun_wukong']}:undefined;
        const state=createGame('terminal-preview',players,settings,a=>a,{randomBelow:()=>0n,rolePreferences},()=>0.45);state.phase='proposing';state.confirmed=players.map(x=>x.id);state.captainIndex=2;
        const user={...players[0],playerCode:'246813',hasPassphrase:true},proposing=projectGame(state,user.id),cases={};
        const miss=players.find(p=>state.brawlRoles[p.id]==='tang_seng').id;
        const hit=players.find(p=>state.brawlRoles[p.id]==='sun_wukong').id;
        const scenarios=[['three_failures','red'],['merlin_survived','blue',miss],['unanimous_abort',null]];
        if(count===11){
          if(state.brawlRoles[user.id]!=='tang_seng'||state.brawlRoles[players[4].id]!=='sun_wukong')throw Error('Incorrect Tang Sanzang / Wukong fixture');
          scenarios.push(['early_merlin_found','red',players[4].id]);
        }
        if(count===10)scenarios.push(['early_merlin_survived','blue',players[2].id],['five_rejections','red'],['early_merlin_found','red',hit],['merlin_found','red',hit],['host_ended',null],['offline_timeout',null]);
        for(const [key,winner,target] of scenarios){
          state.phase=winner?'finished':'aborted';state.result={winner,reason:key,...(target?{targetId:target}:{})};cases[key]=projectGame(state,user.id);
        }
        const classic=createGame('classic-terminal-preview',players,{...settings,brawlModeEnabled:false},a=>a,{randomBelow:()=>0n});
        classic.phase='finished';classic.result={winner:'red',reason:'three_failures'};cases.classic_failure=projectGame(classic,user.id);
        if(count===12){const demon=players.find(p=>classic.roles[p.id]==='minion');if(!demon)throw Error('Female demon fixture has no minion');classic.result={winner:'blue',reason:'merlin_survived',targetId:demon.id};cases.classic_female_target=projectGame(classic,user.id);}
        return {user,cases,room:{id:'terminal-room',viewerId:user.id,code:'123456',hostId:user.id,version:1,phase:'playing',settings,acceptingNewMembers:false,members:players.map(x=>({...x,ready:true,online:true})),game:proposing}};
      },v.count??10);
      await p.reload();await p.locator('.game-play-priority[data-phase="proposing"]').waitFor();
      await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode().catch(()=>{}))));
      const geometry=()=>p.locator('[data-orbit-layout]').evaluate(a=>{const r=a.getBoundingClientRect(),s=getComputedStyle(a);return{top:r.top+scrollY,height:r.height,width:s.getPropertyValue('--table-art-width'),rotation:s.getPropertyValue('--table-art-rotation'),players:[...a.querySelectorAll('.flank-avatar-wrap,.flank-nameplate')].map(e=>{const b=e.getBoundingClientRect();return[b.x-r.x,b.y-r.y,b.width,b.height];})};});
      const settleSeats=()=>p.locator('[data-orbit-layout]').evaluate(async arena=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        await Promise.allSettled(arena.getAnimations({subtree:true})
          .filter(a=>a instanceof CSSTransition).map(a=>a.finished));
      });
      await settleSeats();
      const before=await geometry(),beforeGameId=fixture.room.game.id;
      for(const [reason,game] of Object.entries(fixture.cases).filter(([reason])=>(!detailOnly||reason==='merlin_survived')&&(!femaleOnly||reason==='classic_female_target'))){
        if(campOnly&&!game.result.targetId)continue;
        fixture.room.game=game;fixture.room.phase=game.phase;fixture.room.version++;for(const ws of sockets)ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));
        await p.locator('.game-play-priority[data-phase="'+game.phase+'"]').waitFor();await settleSeats();
        const sample=await p.locator('.arena-phase-slot').evaluate(slot=>{
          const s=slot.getBoundingClientRect(),hero=slot.querySelector('.ended-hero-banner'),h=hero.getBoundingClientRect();
          const texts=[...hero.querySelectorAll('.ended-outcome-headline,.ended-my-role-pill span,.ended-my-role-pill strong,.ended-winner-tag,.ended-verdict-reason,.ended-result-details-trigger')].map(e=>{
            const range=document.createRange();range.selectNodeContents(e);const rects=[...range.getClientRects()].filter(r=>r.width&&r.height);
            const font=getComputedStyle(e),ctx=document.createElement('canvas').getContext('2d');ctx.font=font.fontWeight+' '+font.fontSize+' '+font.fontFamily;
            const ink=ctx.measureText(e.textContent),ascent=ink.fontBoundingBoxAscent;
            let left=Math.max(s.left,h.left),right=Math.min(s.right,h.right),top=Math.max(s.top,h.top),bottom=Math.min(s.bottom,h.bottom);
            for(let parent=e;parent&&parent!==hero;parent=parent.parentElement){const style=getComputedStyle(parent),b=parent.getBoundingClientRect();if(/hidden|clip|auto|scroll/.test(style.overflowX)){left=Math.max(left,b.left);right=Math.min(right,b.right);}if(/hidden|clip|auto|scroll/.test(style.overflowY)){top=Math.max(top,b.top);bottom=Math.min(bottom,b.bottom);}}
            return {text:e.textContent,rects:rects.map(r=>({left:r.left,right:r.right,top:r.top+ascent-ink.actualBoundingBoxAscent,bottom:r.top+ascent+ink.actualBoundingBoxDescent})),clipped:rects.some(r=>r.top+ascent-ink.actualBoundingBoxAscent<top-.5||r.top+ascent+ink.actualBoundingBoxDescent>bottom+.5||r.left<left-.5||r.right>right+.5)};
          });
          return {height:s.height,heroGap:getComputedStyle(hero).gap,topDisplay:getComputedStyle(hero.querySelector('.ended-hero-top')).display,texts,scrollHeight:slot.scrollHeight,clientHeight:slot.clientHeight};
        });
        const failures=[];if(sample.texts.some(t=>t.clipped))failures.push('Visible result text is clipped');
        const after=await geometry();
        if(game.id===beforeGameId&&JSON.stringify(before)!==JSON.stringify(after)){
          sample.geometry={before,after};
          failures.push('Result changed table/avatar/name geometry');
        }
        await p.screenshot({path:out+'/'+v.width+'-'+reason+'.png'});
        if(v.width===637&&reason==='three_failures')await p.locator('.arena-phase-slot').screenshot({path:out+'/637-result-banner.png'});
        const swords=await p.locator('.assassination-sword').count();
        if(swords!==(game.result.targetId?1:0))failures.push('Wrong number of swords');
        if(game.result.targetId){
          const actor=game.players.find(x=>game.revealedRoles[x.id]==='assassin');
          const target=game.players.find(x=>x.id===game.result.targetId);
          const label=await p.locator('[data-player-id="'+target.id+'"] .ended-seat-role-pill').textContent();
          const expected=actor.seat+'号红孩儿 '+(game.result.reason.endsWith('_found')?'命中':'误刺')+' '+target.seat+'号'+label;
          if(await p.locator('.assassination-verdict').textContent()!==expected)failures.push('Expected visible verdict '+expected);
          const colors=await p.locator('[data-player-id="'+game.result.targetId+'"]').evaluate(seat=>{
            const mark=seat.querySelector('.assassination-sword'),rect=mark?.getBoundingClientRect();
            const anchor=seat.querySelector('.flank-avatar-wrap').getBoundingClientRect();
            const swordOK=rect&&Math.abs(rect.x-anchor.x+1)<.1&&Math.abs(rect.y-anchor.y+2)<.1
              &&Math.abs(rect.width-anchor.width*.43)<.1&&Math.abs(rect.height-anchor.height*.43)<.1
              &&getComputedStyle(mark).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(mark).boxShadow==='none';
            const avatar=getComputedStyle(seat.querySelector('.seat-card-avatar'));
            const name=getComputedStyle(seat.querySelector('.flank-nameplate'));
            const camp=seat.classList.contains('is-revealed-blue')?'blue':seat.classList.contains('is-revealed-red')?'red':null;
            const peer=[...document.querySelectorAll('.is-ended-card.is-revealed-'+camp)].find(s=>s!==seat);
            return {camp,swordOK,avatar:avatar.borderTopColor,name:name.borderTopColor,glow:avatar.boxShadow,
              peerGlow:getComputedStyle(peer.querySelector('.seat-card-avatar')).boxShadow,
              targetDetail:seat.querySelector('.arena-seat-meta').getAttribute('aria-label')};
          });
          sample.targetColors=colors;
          if(!colors.swordOK)failures.push('Expected transparent upper-left sword on target only');
          if(colors.avatar!==colors.name||colors.glow!==colors.peerGlow)failures.push('Assassination overrode revealed camp styling');
          if(v.count===11&&colors.camp!=='blue')failures.push('Tang Sanzang and Wukong must stay blue');
          if(reason==='classic_female_target'&&colors.camp!=='red')failures.push('Red target must stay red');
          if(!colors.targetDetail.includes('被刺'))failures.push('Lost assassination detail');
          const trigger=p.locator('.ended-result-details-trigger');
          if(!await trigger.count())failures.push('Long assassination explanation has no explicit detail entry');
          else {const role=await p.locator('[data-player-id="'+game.result.targetId+'"] .ended-seat-role-pill').getAttribute('title'),target=game.players.find(x=>x.id===game.result.targetId);await trigger.click();const dialog=p.getByRole('dialog',{name:'结局详情'}),text=await dialog.innerText();if(!text.includes(target.nickname))failures.push('Detail lost complete target nickname');if(role&&!text.includes(role))failures.push('Detail target role differs from the revealed player role: '+role);if(!await dialog.locator('h2').evaluate(e=>e.scrollWidth<=e.clientWidth&&e.getBoundingClientRect().height<30))failures.push('Detail heading wrapped or clipped');if(v.width===393&&reason==='merlin_survived')await dialog.screenshot({path:out+'/393-complete-result-detail.png'});await dialog.getByRole('button',{name:'关闭',exact:true}).click();}
        }
        if(commands.length)failures.push('Result explanation sent gameplay command');
        reports.push({viewport:v,reason,...sample,failures,errors});
      }
    }catch(error){reports.push({viewport:v,error:String(error),errors});}
    finally{await context.close();}
  }
  return {passed:reports.every(r=>!r.error&&!r.errors.length&&!r.failures.length),resourcesCreated:[],reports};
}
