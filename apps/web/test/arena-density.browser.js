// Real GamePanel, CSS and projected states; all API/socket traffic stays synthetic.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/arena-density") : "/tmp/avalon-artifacts/web/arena-density-" + Date.now();
  const tag='after',out=artifactOut,reports=[];
  for(const viewport of [{width:360,height:650},{width:393,height:650},{width:345,height:650},{width:337,height:650},{width:320,height:568},{width:1280,height:800}]){
    const context=await page.context().browser().newContext({viewport}),p=await context.newPage(),errors=[],sockets=[];let fixture;
    p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/**',r=>{const path=new URL(r.request().url()).pathname;return r.fulfill({status:path==='/api/me'&&!fixture?401:200,json:path==='/api/me'?(fixture?{user:fixture.user,roomId:fixture.room.id}:{error:'UNAUTHENTICATED'}):path.includes('/rooms/')?{room:fixture.room,invite:''}:{friends:[],presets:[],messages:[],rooms:[],freeAccessMode:true,announcement:{enabled:false,text:''}}});});
    await p.routeWebSocket('**/api/rooms/*/socket*',ws=>{sockets.push(ws);const snapshot=()=>ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));ws.onMessage(raw=>{if(JSON.parse(String(raw)).type==='sync')snapshot();});snapshot();});
    try{
      await p.goto('http://127.0.0.1:5176/');
      fixture=await p.evaluate(async()=>{
        const {createGame,projectGame}=await import('/@id/@avalon/game-core'),{defaultSettings}=await import('/@id/@avalon/contracts'),{PRACTICE_AVATARS}=await import('/src/avatar-catalog.ts');
        const players=Array.from({length:12},(_,i)=>({id:'arena-'+(i+1),seat:i+1,nickname:i===0?'老熊':'仙友'+(i+1)+'号',avatarUrl:PRACTICE_AVATARS[i].src})),settings={...defaultSettings,playerCount:12,anonymousTeamVote:false,autoRevealRoleEnabled:false};
        const state=createGame('arena-density',players,settings,a=>a,{randomBelow:()=>0n});state.phase='mission';state.confirmed=players.map(p=>p.id);state.mission=3;state.captainId=players[5].id;
        state.rounds=[{number:1,mission:3,captainId:state.captainId,team:players.slice(0,5).map(p=>p.id),direction:'clockwise',vote:{approvals:12,rejections:0,passed:true,ballots:Object.fromEntries(players.map(p=>[p.id,true]))}}];
        const user={...players[0],playerCode:'246813',hasPassphrase:true},mission=projectGame(state,user.id);state.phase='finished';state.result={winner:'red',reason:'three_failures'};
        const finished=projectGame(state,user.id),pending={...structuredClone(mission),phase:'team_vote',teamVote:{votedIds:[],ballots:{}}};pending.self.teamVoted=false;const brawlState=createGame('arena-brawl',players,{...settings,brawlModeEnabled:true},a=>a,{randomBelow:()=>0n});brawlState.phase='finished';brawlState.result={winner:'red',reason:'three_failures'};[[0,'li_tianwang'],[1,'qingmao_shizi'],[6,'jinchi_dapeng']].forEach(([i,roleId])=>{brawlState.brawlRoles[players[i].id]=roleId;brawlState.brawl.playerStates[players[i].id].roleId=roleId;});return{user,mission,pending,finished,brawlFinished:projectGame(brawlState,user.id),room:{id:'arena-density-room',viewerId:user.id,code:'123456',hostId:user.id,version:1,phase:'playing',settings,acceptingNewMembers:false,members:players.map(p=>({...p,ready:true,online:true})),game:mission}};
      });await p.reload();
      for(const phase of viewport.width===360?['mission','team_vote','finished','brawl_finished']:['mission','finished']){
        if(phase!=='mission'){fixture.room.game=phase==='team_vote'?fixture.pending:phase==='brawl_finished'?fixture.brawlFinished:fixture.finished;fixture.room.phase=phase==='team_vote'?'playing':'finished';fixture.room.settings={...fixture.room.settings,brawlModeEnabled:phase==='brawl_finished'};fixture.room.version++;for(const ws of sockets)ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));}
        await p.locator('.game-play-priority[data-phase="'+(phase==='brawl_finished'?'finished':phase)+'"]').waitFor();if(phase==='brawl_finished')await p.locator('.ended-seat-role-pill[title="青毛狮子怪"]').first().waitFor();if(phase==='team_vote')await p.getByRole('button',{name:'关闭弹窗返回法坛'}).click();await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode().catch(()=>{}))));
        await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const sample=await p.locator('[data-orbit-layout]').evaluate(arena=>{
          const a=arena.getBoundingClientRect(),style=getComputedStyle(arena),game=arena.closest('.game-play-priority'),footer=game.querySelector(game.dataset.phase==='finished'?'.ended-result-actions-bar':'.dock-utility-row');
          const cards=[...arena.querySelectorAll('[data-player-id]')].map(card=>({id:card.dataset.playerId,parts:[...card.querySelectorAll('.flank-avatar-wrap,.flank-nameplate,.ended-seat-role-pill,.arena-status-badges .seat-badge')].map(el=>{const r=el.getBoundingClientRect();return{kind:el.className,text:el.textContent,x:r.left-a.left,y:r.top-a.top,width:r.width,height:r.height,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};})}));
          const collisions=[];for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++)for(const x of cards[i].parts)for(const y of cards[j].parts)if(Math.min(x.x+x.width,y.x+y.width)-Math.max(x.x,y.x)>.5&&Math.min(x.y+x.height,y.y+y.height)-Math.max(x.y,y.y)>.5)collisions.push([cards[i].id,x.kind,cards[j].id,y.kind]);
          return{layout:arena.dataset.orbitLayout,width:arena.clientWidth,height:a.height,viewportHeight:visualViewport?.height??innerHeight,arenaTop:a.top+scrollY,reservedBelow:footer?footer.getBoundingClientRect().bottom-a.bottom:0,rotation:style.getPropertyValue('--table-art-rotation'),tableWidth:style.getPropertyValue('--table-art-width'),cards,collisions};
        });
        await p.screenshot({path:out+'/'+tag+'-'+phase+'-'+viewport.width+'.png',fullPage:true});reports.push({viewport,phase,...sample});if(sample.collisions.length)throw Error(phase+' has '+sample.collisions.length+' visible overlaps');const clipped=sample.cards.flatMap(c=>c.parts).filter(r=>(r.kind.includes('ended-seat-role-pill')||r.kind.includes('seat-badge'))&&r.scrollWidth>r.clientWidth+.5);if(clipped.length)throw Error('Role/badge clipped: '+JSON.stringify(clipped));if(viewport.width===360&&sample.layout!=='perspective')throw Error('360px phone lost measured A');
      }
      reports.push({viewport,errors});
    }catch(error){await p.screenshot({path:out+'/diagnostic-'+viewport.width+'.png',fullPage:true});reports.push({viewport,error:String(error),errors,body:(await p.locator('body').innerText()).slice(0,1500)});}
    finally{await context.close();}
  }
  return{tag,passed:reports.every(r=>!r.error&&!r.errors?.length),actualDatabaseResourcesCreated:[],reports};
}
