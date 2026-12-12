// Current React/CSS/assets only. All API and socket traffic is intercepted; no persisted resources.
async (page, artifacts) => {
  const out=await artifacts.directory('controls-only'),reports=[],submittedOnly=new URL(page.url()).searchParams.get('scenario')==='submitted',missionCaptureOnly=new URL(page.url()).searchParams.get('scenario')==='mission-capture',missionPhoneOnly=['mission-phone','mission-capture'].includes(new URL(page.url()).searchParams.get('scenario')),missionRowOnly=['mission-row','mission-phone','mission-capture'].includes(new URL(page.url()).searchParams.get('scenario')),firstScreenOnly=new URL(page.url()).searchParams.get('scenario')==='firstscreen',selectedOnly=['selected','blue-selected'].includes(new URL(page.url()).searchParams.get('scenario'));
  for(const viewport of missionPhoneOnly?[{width:360,height:640,count:12},{width:360,height:650,count:12},{width:393,height:650,count:12},{width:393,height:700,count:12}]:missionRowOnly?[{width:393,height:650,count:12},{width:393,height:700,count:12},{width:1280,height:800,count:10}]:firstScreenOnly?[{width:320,height:568,count:12},{width:393,height:650,count:12},{width:393,height:844,count:12}]:submittedOnly||selectedOnly?[{width:393,height:650,count:12}]:[{width:393,height:650,count:12},{width:320,height:568,count:12},{width:1280,height:800,count:10}]){
    const context=await page.context().browser().newContext({viewport}),p=await context.newPage(),sockets=[],commands=[],errors=[];let fixture;
    p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/**',r=>{const path=new URL(r.request().url()).pathname;return r.fulfill({status:path==='/api/me'&&!fixture?401:200,json:path==='/api/me'?(fixture?{user:fixture.user,roomId:fixture.room.id}:{error:'UNAUTHENTICATED'}):path.includes('/rooms/')?{room:fixture.room,invite:''}:{friends:[],presets:[],messages:[],rooms:[],freeAccessMode:true,announcement:{enabled:false,text:''}}});});
    await p.routeWebSocket('**/api/rooms/*/socket*',ws=>{sockets.push(ws);ws.onMessage(raw=>{const c=JSON.parse(String(raw));if(c.type==='sync')ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));else{commands.push(c);ws.send(JSON.stringify({type:'commandResult',commandId:c.commandId,ok:true}));}});ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));});
    try{
      await p.goto('http://127.0.0.1:5176/');
      fixture=await p.evaluate(async count=>{
        const {createGame,projectGame}=await import('/@id/@avalon/game-core'),{defaultSettings}=await import('/@id/@avalon/contracts'),{PRACTICE_AVATARS}=await import('/src/avatar-catalog.ts');
        const players=Array.from({length:count},(_,i)=>({id:'badge-'+(i+1),seat:i+1,nickname:i?'仙友'+(i+1)+'号':'老熊',avatarUrl:PRACTICE_AVATARS[i].src}));
        const settings={...defaultSettings,playerCount:count,brawlModeEnabled:true,anonymousTeamVote:false,autoRevealRoleEnabled:false,captainMode:'seat_order'};
        const state=createGame('badge-ui',players,settings,a=>a,{randomBelow:()=>0n});state.phase='proposing';state.confirmed=players.map(p=>p.id);state.captainIndex=state.captainOrder.indexOf('badge-6');
        state.draftTeam={playerIds:['badge-1','badge-7'],direction:'clockwise'};
        state.brawl.ordeals={enabled:true,deck:['selfless_captain'],currentOrdealId:'selfless_captain'};state.brawl.yishanTargetId='badge-6';state.brawl.doubleVoteUserIds=['badge-6','badge-5'];state.humanBagBannedPlayerId='badge-5';
        const user={...players[0],playerCode:'246813',hasPassphrase:true},proposing=projectGame(state,user.id);
        state.brawl.ordeals=undefined;state.brawl.yishanTargetId=undefined;state.phase='team_vote';state.teamVotes={'badge-6':true,'badge-7':false};state.rounds=[{number:1,mission:1,captainId:'badge-6',team:['badge-1','badge-6','badge-7'],direction:'clockwise'}];
        const vote=projectGame(state,user.id);state.settings.anonymousTeamVote=true;const anonymous=projectGame(state,user.id);state.settings.anonymousTeamVote=false;state.phase='mission';const red=projectGame(state,user.id);red.self.team='red';red.self.missionVoted=false;
        const submittedPublic=structuredClone(red);submittedPublic.self.missionVoted=true;const submittedAnonymous=structuredClone(submittedPublic);const blue=structuredClone(red);blue.self.team='blue';blue.brawl=undefined;blue.selfBrawl=undefined;
        state.phase='finished';state.result={winner:'blue',reason:'merlin_survived'};const finished=projectGame(state,user.id);
        return{user,proposing,vote,anonymous,red,blue,finished,'submitted-public':submittedPublic,'submitted-anonymous':submittedAnonymous,room:{id:'badge-room',viewerId:user.id,code:'123456',hostId:user.id,version:1,phase:'playing',settings,acceptingNewMembers:false,members:players.map(p=>({...p,online:true,ready:true})),game:proposing}};
      },viewport.count);
      await p.reload();let signature;
      for(const stage of missionCaptureOnly?['red','submitted-public']:missionRowOnly?['blue','red','submitted-public','submitted-anonymous']:firstScreenOnly?['proposing','blue','red','finished']:submittedOnly?['submitted-public','submitted-anonymous']:selectedOnly?(new URL(page.url()).searchParams.get('scenario')==='blue-selected'?['blue']:['red']):['proposing','vote','anonymous','blue','red','finished']){
        fixture.room.game=fixture[stage];fixture.room.settings={...fixture.room.settings,brawlModeEnabled:stage!=='blue',anonymousTeamVote:stage==='anonymous'||stage==='submitted-anonymous'};fixture.room.phase=stage==='finished'?'finished':'playing';fixture.room.version++;
        for(const ws of sockets)ws.send(JSON.stringify({type:'snapshot',room:fixture.room}));
        await p.locator('.game-play-priority[data-phase="'+fixture[stage].phase+'"]').waitFor();
        const close=p.getByRole('button',{name:'关闭弹窗返回法坛'});if(await close.isVisible())await close.click();
        await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode().catch(()=>{}))));await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        await p.evaluate(()=>scrollTo(0,0));
        const sample=await p.locator('[data-orbit-layout]').evaluate(arena=>{
          const a=arena.getBoundingClientRect(),root=arena.closest('.game-play-priority'),rect=e=>{const r=e.getBoundingClientRect();return{x:r.x-a.x,y:r.y-a.y,width:r.width,height:r.height}},corners=[...arena.querySelectorAll('[data-seat-corner]')].map(e=>{const r=e.getBoundingClientRect(),v=e.closest('.flank-avatar-wrap').getBoundingClientRect();return{kind:e.dataset.seatCorner,player:e.closest('[data-player-id]').dataset.playerId,x:r.x-v.x,y:r.y-v.y,size:r.width,avatarSize:v.width,text:e.getAttribute('aria-label'),className:e.className}});
          const footers=[...arena.querySelectorAll('.arena-seat-meta')].map(e=>({player:e.closest('[data-player-id]').dataset.playerId,labels:[...e.querySelectorAll('[data-seat-status]')].map(t=>({text:t.textContent,width:t.getBoundingClientRect().width,font:getComputedStyle(t).fontSize})),width:e.clientWidth,content:e.firstElementChild.scrollWidth,hasScroll:e.scrollWidth>e.clientWidth||e.firstElementChild.scrollWidth>e.clientWidth}));
          const collisions=[];for(const badge of arena.querySelectorAll('[data-seat-corner]'))for(const target of arena.querySelectorAll('.flank-nameplate,.flank-seat-num,.flank-me-pill')){const b=badge.getBoundingClientRect(),t=target.getBoundingClientRect();if(Math.min(b.right,t.right)-Math.max(b.left,t.left)>.5&&Math.min(b.bottom,t.bottom)-Math.max(b.top,t.top)>.5)collisions.push([badge.closest('[data-player-id]').dataset.playerId,target.textContent]);}
          const missionButtons=[...root.querySelectorAll('.mission-vote-form .mission-card,.mission-vote-form .mission-submit-btn')].map(e=>{const r=e.getBoundingClientRect();return{text:e.textContent.trim(),top:r.top,bottom:r.bottom,height:r.height,font:getComputedStyle(e).fontSize,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth}}),submitted=root.querySelector('.mission-submitted-card')?.getBoundingClientRect();const firstScreen=[...arena.querySelectorAll('.flank-avatar-wrap,.flank-nameplate,.arena-seat-meta'),...root.querySelectorAll('.table-action-dock .core-action,.dock-utility-row>button,.ended-result-actions-bar>button')].map(e=>{const r=e.getBoundingClientRect();return{text:e.textContent,className:e.className,left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}});const style=getComputedStyle(arena);return{arenaAbsoluteTop:a.top+scrollY,missionButtons,submittedHeight:submitted?.height,firstScreen,scrollY,signature:{height:a.height,width:style.getPropertyValue('--table-art-width'),rotation:style.getPropertyValue('--table-art-rotation'),players:[...arena.querySelectorAll('.flank-avatar-wrap,.flank-nameplate')].map(rect)},corners,footers,collisions,menuBottom:root.querySelector('.dock-utility-row')?.getBoundingClientRect().bottom,menuCount:root.querySelectorAll('.dock-utility-row>button').length};
        });
        const failures=[];
        if(missionRowOnly){const expectedMissionHeight=viewport.width<=600?44:48;if(sample.missionButtons.length&&sample.missionButtons.some((b,i,all)=>b.height!==expectedMissionHeight||b.font!=='14px'||Math.abs(b.top-all[0].top)>.5||b.scrollWidth>b.clientWidth))failures.push('Mission choices and submit are not one readable approved-height row: '+JSON.stringify(sample.missionButtons));if(stage.startsWith('submitted-')&&sample.submittedHeight!==expectedMissionHeight)failures.push('Submitted status does not match the approved compact height: '+sample.submittedHeight);}
        if(firstScreenOnly||missionRowOnly){for(const item of sample.firstScreen)if(item.left<-.5||item.top<-.5||item.right>viewport.width+.5||item.bottom>viewport.height+.5)failures.push('Core item outside unscrolled first viewport: '+JSON.stringify(item));if(sample.scrollY!==0)failures.push('Firstscreen check began scrolled');}
        for(const c of sample.corners){if(c.y!==-2||c.size!==17||c.x!==(c.kind==='captain'?0:c.avatarSize-16))failures.push('Original B position changed: '+JSON.stringify(c));}
        if(sample.collisions.length)failures.push('Badge overlaps a seat label: '+JSON.stringify(sample.collisions));
        if(sample.footers.some(f=>f.hasScroll))failures.push('Status footer overflowed: '+JSON.stringify(sample.footers.filter(f=>f.hasScroll)));
        if(signature&&JSON.stringify(signature)!==JSON.stringify(sample.signature))failures.push('Phase moved fixed table/avatar/name');signature??=sample.signature;
        if(stage==='proposing'){const captain=sample.footers.find(f=>f.player==='badge-6');if(JSON.stringify(captain.labels.map(t=>t.text))!==JSON.stringify(['避嫌','禁投']))failures.push('Restrictions not simultaneously visible');}
        if(stage==='anonymous'&&sample.corners.some(c=>c.kind==='vote'&&!c.className.includes('neutral')))failures.push('Anonymous vote leaked type');
        if(stage.startsWith('submitted-')&&!sample.corners.some(c=>c.player==='badge-1'&&c.className.includes('neutral')&&c.text.includes('任务牌已提交')))failures.push('Own submitted mission missing neutral corner');
        if(['blue','red'].includes(stage)){
          if(await p.getByRole('button',{name:'选择任务牌',exact:true}).count())failures.push('Task still requires opening a sheet');
          const submit=p.getByRole('button',{name:'确认提交任务牌'}),fail=p.getByRole('button',{name:'任务失败',exact:true});
          await fail.click();
          if(stage==='blue'){
            if(!await p.getByRole('alert').filter({hasText:'蓝方只能出成功牌'}).isVisible())failures.push('Blue warning absent');
            if(!await submit.isDisabled())failures.push('Blue failure may submit');
            await p.getByRole('button',{name:'任务成功',exact:true}).click();
          }
          const selectedCard=stage==='blue'?p.getByRole('button',{name:'任务成功',exact:true}):fail;
          await selectedCard.evaluate(e=>Promise.all(e.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
          const contrast=await selectedCard.evaluate(e=>{const rgb=s=>(s.match(/[0-9.]+/g)||[]).slice(0,3).map(Number),lum=c=>{const a=c.map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4});return .2126*a[0]+.7152*a[1]+.0722*a[2]},bg=lum(rgb(getComputedStyle(e).backgroundColor)),fg=lum(rgb(getComputedStyle(e.querySelector('.mission-card-title')).color));return(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)});
          if(contrast<4.5)failures.push('Selected task text contrast below4.5: '+contrast);
          await p.screenshot({path:out+'/'+viewport.width+'x'+viewport.height+'-'+stage+'-selected.png'});const before=commands.length;await submit.click();const c=commands.slice(before).find(c=>c.type==='missionVote');if(!c||c.payload.success!==(stage==='blue'))failures.push('Inline task command incorrect');
        }
        if(stage!=='finished'&&(sample.menuCount!==5||sample.menuBottom>viewport.height+.5))failures.push('Five menus not in first viewport: '+sample.menuBottom);
        await p.screenshot({path:out+'/'+viewport.width+'x'+viewport.height+'-'+stage+'.png'});
        reports.push({viewport,stage,...sample,failures,errors:[...errors]});
      }
    }catch(error){await p.screenshot({path:out+'/'+viewport.width+'x'+viewport.height+'-error.png',fullPage:true});reports.push({viewport,error:String(error),errors});}
    finally{await context.close();}
  }
  return{passed:reports.every(r=>!r.error&&!r.failures?.length&&!r.errors?.length),resourcesCreated:[],reports};
}
