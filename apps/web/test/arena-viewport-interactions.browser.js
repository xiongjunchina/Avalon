// Real GamePanel, CSS and projected states; all API/socket traffic stays synthetic.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/arena-viewport-interactions") : "/tmp/avalon-artifacts/web/arena-viewport-interactions-" + Date.now();
  const tag='interaction',out=artifactOut,reports=[];
  for(const viewport of [{width:393,height:650,count:12},{width:320,height:568,count:12}]){
    const context=await page.context().browser().newContext({viewport}),p=await context.newPage(),errors=[],sockets=[],commands=[];let fixture;
    p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/**',r=>{const path=new URL(r.request().url()).pathname;return r.fulfill({status:path==='/api/me'&&!fixture?401:200,json:path==='/api/me'?(fixture?{user:fixture.user,roomId:fixture.room.id}:{error:'UNAUTHENTICATED'}):path.includes('/rooms/')?{room:fixture.room,invite:''}:{friends:[],presets:[],messages:[],rooms:[],freeAccessMode:true,announcement:{enabled:false,text:''}}});});
    await p.routeWebSocket('**/api/rooms/*/socket*',ws=>{sockets.push(ws);const snapshot=()=>ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));ws.onMessage(raw=>{const cmd=JSON.parse(String(raw));if(cmd.type==='sync')snapshot();else{commands.push(cmd);ws.send(JSON.stringify({type:'commandResult',commandId:cmd.commandId,ok:true}));}});snapshot();});
    try{
      await p.goto('http://127.0.0.1:5176/');
      fixture=await p.evaluate(async(count)=>{
        const {createGame,projectGame}=await import('/@id/@avalon/game-core'),{defaultSettings}=await import('/@id/@avalon/contracts'),{PRACTICE_AVATARS}=await import('/src/avatar-catalog.ts');
        const players=Array.from({length:count},(_,i)=>({id:'arena-'+(i+1),seat:i+1,nickname:i===0?'老熊':i===8?'十六字昵称甲乙丙丁戊己庚辛壬癸':'仙友'+(i+1)+'号',avatarUrl:PRACTICE_AVATARS[i].src})),settings={...defaultSettings,playerCount:count,anonymousTeamVote:false,autoRevealRoleEnabled:false};
        const state=createGame('arena-density',players,settings,a=>a,{randomBelow:()=>0n});state.phase='mission';state.confirmed=players.map(p=>p.id);state.mission=3;state.captainId=players[5].id;
        state.rounds=[{number:1,mission:3,captainId:state.captainId,team:players.slice(0,5).map(p=>p.id),direction:'clockwise',vote:{approvals:count,rejections:0,passed:true,ballots:Object.fromEntries(players.map(p=>[p.id,true]))}}];
        const user={...players[0],playerCode:'246813',hasPassphrase:true},mission=projectGame(state,user.id);state.phase='finished';state.result={winner:'red',reason:'three_failures'};
        const finished=projectGame(state,user.id),pending={...structuredClone(mission),phase:'team_vote',teamVote:{votedIds:[],ballots:{}}};pending.self.teamVoted=false;const proposing={...structuredClone(mission),phase:'proposing',draftTeam:{playerIds:[],direction:'clockwise'}},assassination={...structuredClone(mission),phase:'assassination',assassinId:players[8].id};const brawlState=createGame('arena-brawl',players,{...settings,brawlModeEnabled:true},a=>a,{randomBelow:()=>0n});brawlState.phase='finished';brawlState.result={winner:'red',reason:'three_failures'};[[0,'li_tianwang'],[1,'qingmao_shizi'],[6,'jinchi_dapeng']].forEach(([i,roleId])=>{brawlState.brawlRoles[players[i].id]=roleId;brawlState.brawl.playerStates[players[i].id].roleId=roleId;});return{user,mission,pending,proposing,assassination,finished,brawlFinished:projectGame(brawlState,user.id),room:{id:'arena-density-room',viewerId:user.id,code:'123456',hostId:user.id,version:1,phase:'playing',settings,acceptingNewMembers:false,members:players.map(p=>({...p,ready:true,online:true})),game:proposing}};
      },viewport.count);await p.reload();
      for(const phase of ['team_vote','mission','assassination','finished','brawl_finished']){
        if(phase!=='proposing'){fixture.room.game=phase==='team_vote'?fixture.pending:phase==='mission'?fixture.mission:phase==='assassination'?fixture.assassination:phase==='brawl_finished'?fixture.brawlFinished:fixture.finished;fixture.room.phase=['finished','brawl_finished'].includes(phase)?'finished':'playing';fixture.room.settings={...fixture.room.settings,brawlModeEnabled:phase==='brawl_finished'};fixture.room.version++;for(const ws of sockets)ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));}
        await p.locator('.game-play-priority[data-phase="'+(phase==='brawl_finished'?'finished':phase)+'"]').waitFor();if(phase==='brawl_finished')await p.locator('.ended-seat-role-pill[title="青毛狮子怪"]').first().waitFor();if(phase==='team_vote')await p.getByRole('button',{name:'关闭弹窗返回法坛'}).click();await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode().catch(()=>{}))));
        await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const sample=await p.locator('[data-orbit-layout]').evaluate(arena=>{
          const a=arena.getBoundingClientRect(),style=getComputedStyle(arena),game=arena.closest('.game-play-priority'),footer=game.querySelector(game.dataset.phase==='finished'?'.ended-result-actions-bar':'.dock-utility-row');
          const cards=[...arena.querySelectorAll('[data-player-id]')].map(card=>({id:card.dataset.playerId,parts:[...card.querySelectorAll('.flank-avatar-wrap,.flank-nameplate,.ended-seat-role-pill,.arena-status-badges .seat-badge')].map(el=>{const raw=el.getBoundingClientRect(),clip=el.closest('.arena-seat-meta')?.getBoundingClientRect(),r=clip?{left:Math.max(raw.left,clip.left),top:Math.max(raw.top,clip.top),width:Math.max(0,Math.min(raw.right,clip.right)-Math.max(raw.left,clip.left)),height:Math.max(0,Math.min(raw.bottom,clip.bottom)-Math.max(raw.top,clip.top))}:raw;return{kind:el.className,text:el.textContent,x:r.left-a.left,y:r.top-a.top,width:r.width,height:r.height,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};})}));
          const collisions=[];for(let i=0;i<cards.length;i++)for(let j=i+1;j<cards.length;j++)for(const x of cards[i].parts)for(const y of cards[j].parts)if(Math.min(x.x+x.width,y.x+y.width)-Math.max(x.x,y.x)>.5&&Math.min(x.y+x.height,y.y+y.height)-Math.max(x.y,y.y)>.5)collisions.push([cards[i].id,x.kind,cards[j].id,y.kind]);
          const menu=game.querySelector('.dock-utility-row')?.getBoundingClientRect(),actor=game.querySelector('.assassination-actor')?.getBoundingClientRect(),slot=game.querySelector('.arena-phase-slot')?.getBoundingClientRect();return{menusBottom:menu?.bottom,menuCount:game.querySelectorAll('.dock-utility-row>button').length,actorText:game.querySelector('.assassination-actor')?.textContent,actorVisible:actor?actor.top>=slot.top&&actor.bottom<=slot.bottom:null,layout:arena.dataset.orbitLayout,width:arena.clientWidth,height:a.height,viewportHeight:visualViewport?.height??innerHeight,arenaTop:a.top+scrollY,reservedBelow:footer?footer.getBoundingClientRect().bottom-a.bottom:0,rotation:style.getPropertyValue('--table-art-rotation'),tableWidth:style.getPropertyValue('--table-art-width'),cards,collisions};
        });
        if(phase==='team_vote'){
          await p.locator('[data-player-id="arena-1"] .arena-seat-meta').click();
          const dialog=p.getByRole('dialog',{name:'玩家身份与状态'});
          for(const word of ['队长','已选','待落印'])if(!(await dialog.innerText()).includes(word))throw Error('Missing complete metadata '+word);
          await dialog.getByRole('button',{name:'关闭',exact:true}).click();
          if(commands.length)throw Error('Status details accidentally sent gameplay command');
        }
        if(phase==='mission'){
          if(viewport.height<600)await p.getByRole('button',{name:'选择任务牌',exact:true}).click();
          await p.getByRole('button',{name:'任务失败',exact:true}).click();
          if(!await p.getByRole('alert').filter({hasText:'蓝方只能出成功牌'}).isVisible())throw Error('Blue fail warning missing');
          if(!await p.getByRole('button',{name:'确认提交任务牌'}).isDisabled())throw Error('Blue fail became submit-able');
          if(viewport.height>=600){const warning=await p.locator('.arena-phase-slot .mission-blue-warning').boundingBox();const slot=await p.locator('.arena-phase-slot').boundingBox();if(warning.y+warning.height>slot.y+slot.height)throw Error('Warning clipped in phase slot');}
          await p.screenshot({path:out+'/'+tag+'-mission-warning-'+viewport.width+'.png'});
          await p.getByRole('button',{name:'任务成功',exact:true}).click();await p.getByRole('button',{name:'确认提交任务牌'}).click();
          if(commands.filter(c=>c.type==='missionVote'&&c.payload.success===true).length!==1)throw Error('Task vote did not send exactly once');
        }
        if(['finished','brawl_finished'].includes(phase)){
          const fit=await p.locator('.arena-phase-slot').evaluate(slot=>{const a=slot.getBoundingClientRect(),v=slot.querySelector('.ended-verdict-strip').getBoundingClientRect();return v.top>=a.top&&v.bottom<=a.bottom;});
          if(!fit)throw Error('Terminal verdict clipped');
        }
        await p.screenshot({path:out+'/'+tag+'-'+phase+'-'+viewport.count+'p-'+viewport.width+'.png',fullPage:false});const signature={top:sample.arenaTop,height:sample.height,tableWidth:sample.tableWidth,rotation:sample.rotation,players:sample.cards.map(c=>({id:c.id,parts:c.parts.filter(r=>r.kind.includes('flank-avatar-wrap')||r.kind==='flank-nameplate').map(r=>({x:r.x,y:r.y,width:r.width,height:r.height}))}))};const prior=reports.find(r=>r.viewport.width===viewport.width&&r.viewport.count===viewport.count&&r.signature);reports.push({viewport,phase,...sample,signature});if(prior&&JSON.stringify(prior.signature)!==JSON.stringify(signature))throw Error('Stage changed table/avatar/name coordinates');if(!['finished','brawl_finished'].includes(phase)&&(sample.menuCount!==5||sample.menusBottom>viewport.height))throw Error('Five menus not completely visible: '+JSON.stringify([sample.menuCount,sample.menusBottom,viewport.height]));if(sample.actorVisible===false)throw Error('Assassin actor clipped');if(sample.collisions.length)throw Error(phase+' has '+sample.collisions.length+' visible overlaps');const clipped=sample.cards.flatMap(c=>c.parts).filter(r=>(r.kind.includes('ended-seat-role-pill')||r.kind.includes('seat-badge'))&&r.scrollWidth>r.clientWidth+.5);if(clipped.length)throw Error('Role/badge clipped: '+JSON.stringify(clipped));if(viewport.width===360&&sample.layout!=='perspective')throw Error('360px phone lost measured A');
      }
      await p.setViewportSize({width:viewport.width,height:viewport.height+180});await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const resized=await p.locator('[data-orbit-layout]').evaluate(el=>({height:el.getBoundingClientRect().height,top:el.getBoundingClientRect().top+scrollY,table:getComputedStyle(el).getPropertyValue('--table-art-width')}));const first=reports.find(r=>r.viewport.width===viewport.width&&r.viewport.count===viewport.count&&r.signature);if(resized.height!==first.height||resized.top!==first.arenaTop||resized.table!==first.tableWidth)throw Error('Same-width height resize changed layout: '+JSON.stringify(resized));reports.push({viewport,errors,sameWidthHeightResize:resized});
    }catch(error){await p.screenshot({path:out+'/diagnostic-'+viewport.count+'p-'+viewport.width+'.png',fullPage:true});reports.push({viewport,error:String(error),errors,body:(await p.locator('body').innerText()).slice(0,1500)});}
    finally{await context.close();}
  }
  return{tag,passed:reports.every(r=>!r.error&&!r.errors?.length),actualDatabaseResourcesCreated:[],reports:reports.map(({cards,signature,body,...r})=>r)};
}
