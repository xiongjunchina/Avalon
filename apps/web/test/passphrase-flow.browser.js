// Run via browser_run_code_unsafe with the local Vite resource service on 5174.
// Every API response is synthetic in a fresh browser context; no database is used.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/passphrase-flow") : "/tmp/avalon-artifacts/web/passphrase-flow-" + Date.now();
  const check=(value,message)=>{if(!value)throw Error(message);};
  const base='http://127.0.0.1:5174';
  const out=artifactOut;
  const user={id:'00000000-0000-4000-8000-000000000001',nickname:'示例玩家',playerCode:'123456',avatar:'leaf',hasPassphrase:false,mustChangePassphrase:false};
  const score={completed:0,wins:0,losses:0,aborted:0,winRate:null};
  const stats={...score,byTeam:{blue:score,red:score},byRole:Object.fromEntries(['merlin','percival','guinevere','loyal','morgana','assassin','mordred','oberon','minion'].map(r=>[r,score]))};
  const report=[];
  for(const width of [393,1280])for(const scenario of ['own','forced','admin']){
    const context=await page.context().browser().newContext({viewport:{width,height:844}});
    const p=await context.newPage();const errors=[],unexpected=[],requests=[];
    let current={...user,mustChangePassphrase:scenario==='forced'},saves=0;
    const captures=[];
    const capture=async options=>{
      await p.evaluate(()=>document.fonts.ready);
      const copy=await p.locator('.passphrase-policy-hint,.account-passphrase-form .error,.admin-passphrase-reset .error').evaluateAll(els=>els.map(el=>({text:el.textContent,fontSize:getComputedStyle(el).fontSize,lineHeight:getComputedStyle(el).lineHeight,weight:getComputedStyle(el).fontWeight})));
      for(const item of copy){check(!item.text.includes('64'),'upper limit shown');check(item.fontSize==='12px'&&item.lineHeight==='18px'&&item.weight==='400','policy typography too large');}
      captures.push({path:options.path,copy});await p.screenshot(options);
    };
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(({user,scenario})=>{
      localStorage.clear();sessionStorage.clear();
      localStorage.setItem('avalon_known_accounts',JSON.stringify([{id:user.id,nickname:user.nickname,playerCode:user.playerCode,lastSeen:1}]));
      localStorage.setItem('avalon_account_recovery_keys',JSON.stringify({[user.id]:'old-synthetic-long-recovery-key-not-for-rendering'}));
      if(scenario==='admin')sessionStorage.setItem('avalon_admin_key','synthetic-admin-fixture');
    },{user,scenario});
    await p.route('**/api/**',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;requests.push(path);
      let data,status=200;
      if(path==='/api/me')data={user:current,roomId:current.mustChangePassphrase?'must-not-resume-this-room':null};
      else if(path==='/api/system/announcement')data={freeAccessMode:true,announcement:{text:'',enabled:false}};
      else if(path==='/api/friends')data={friends:[]};
      else if(path==='/api/me/stats')data=stats;
      else if(path==='/api/me/games')data={games:[],nextCursor:null};
      else if(path==='/api/me/passphrase'){
        const body=req.postDataJSON();check(body.expectedUserId===user.id,'wrong identity in self save');
        check(body.passphrase===(scenario==='forced'&&saves===0?'Temp!River28':'Moon!Garden28'),'submitted passphrase changed');
        if(scenario==='forced'&&saves++===0){status=400;data={error:'PASSPHRASE_REUSE'};}
        else{current={...current,hasPassphrase:true,mustChangePassphrase:false};data={user:current};}
      }else if(path==='/api/admin/overview')data={totalUsers:1,todayNewUsers:0,activeRoomsCount:0,totalGames:0,todayGames:0,freeAccessMode:true,onlineConnections:0};
      else if(path==='/api/admin/settings')data={freeAccessMode:true,adRewardHours:24,announcement:{text:'',enabled:false}};
      else if(path==='/api/admin/users')data={users:[{...user,isBanned:false,isVip:false,vipUntil:null,gamesCount:3,friendsCount:0,createdAt:'2026-12-01T00:00:00Z'}],total:1};
      else if(path==='/api/admin/users/'+user.id+'/passphrase'){
        const body=req.postDataJSON();check(body.expectedPlayerCode===user.playerCode,'wrong target player code');
        if(saves++===0){check(body.temporaryPassphrase==='password1','unexpected weak test value');status=400;data={error:'PASSPHRASE_WEAK'};}
        else{check(body.temporaryPassphrase==='Temp!River28','unexpected temporary value');data={ok:true,userId:user.id,playerCode:user.playerCode,mustChangePassphrase:true};}
      }else{unexpected.push(path);status=404;data={error:'UNEXPECTED_FIXTURE_REQUEST'};}
      await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    });
    try{
      await p.goto(base+(scenario==='admin'?'/?admin=1':''));
      if(scenario==='own'){
        await p.getByRole('button',{name:'个人中心',exact:true}).click();
        await p.locator('.account-recovery summary').click();
        await p.getByLabel('设置私密口令',{exact:true}).fill('42715839');
        await p.getByLabel('再次输入口令',{exact:true}).fill('42715839');
        await p.getByRole('button',{name:'保存私密口令',exact:true}).click();
        await p.getByRole('alert').filter({hasText:'须含字母和数字，可使用符号'}).waitFor();
        check(requests.filter(path=>path==='/api/me/passphrase').length===0,'digits-only draft was sent to server');
        await capture({path:out+'/web-own-error-'+width+'.png'});
        await p.getByLabel('设置私密口令',{exact:true}).fill('Moon!Garden28');
        await p.getByLabel('再次输入口令',{exact:true}).fill('Moon!Garden29');
        await p.getByRole('button',{name:'保存私密口令',exact:true}).click();
        await p.getByRole('alert').filter({hasText:'两次输入的口令不一致'}).waitFor();
        check(requests.filter(path=>path==='/api/me/passphrase').length===0,'mismatch was sent to server');
        await p.getByLabel('再次输入口令',{exact:true}).fill('Moon!Garden28');
        await p.getByRole('button',{name:'保存私密口令',exact:true}).click();
        await p.getByRole('status').filter({hasText:'私密口令已保存'}).waitFor();
        await p.locator('.account-recovery').evaluate(el=>el.scrollIntoView({block:'start'}));
      }else if(scenario==='forced'){
        await p.getByRole('heading',{name:'先设置自己的私密口令'}).waitFor();
        check(await p.getByRole('button',{name:'加入房间',exact:true}).count()===0,'forced screen exposed room entry');
        check(!requests.some(path=>path.startsWith('/api/rooms/')||path==='/api/friends'),'pending user fetched private/game data');
        await p.getByLabel('新的私密口令',{exact:true}).fill('Temp!River28');
        await p.getByLabel('再次输入口令',{exact:true}).fill('Temp!River28');
        await p.getByRole('button',{name:'保存私密口令并继续',exact:true}).click();
        await p.getByRole('alert').filter({hasText:'新口令不能与当前有效口令相同'}).waitFor();
        await capture({path:out+'/web-forced-error-'+width+'.png'});
        await p.getByLabel('新的私密口令',{exact:true}).fill('Moon!Garden28');
        await p.getByLabel('再次输入口令',{exact:true}).fill('Moon!Garden28');
      }else{
        await p.getByRole('button',{name:/仙友用户/}).click();
        await p.getByRole('button',{name:'重置口令',exact:true}).filter({visible:true}).first().click();
        await p.getByRole('dialog',{name:'重置玩家口令'}).waitFor();
        await p.getByLabel('临时口令',{exact:true}).fill('password1');
        await p.getByLabel('再次输入临时口令',{exact:true}).fill('password1');
        await p.getByRole('button',{name:'确认重置临时口令'}).click();
        await p.getByRole('alert').filter({hasText:'口令≥8位'}).waitFor();
        await capture({path:out+'/web-admin-reset-error-'+width+'.png'});
        await p.getByLabel('临时口令',{exact:true}).fill('Temp!River28');
        await p.getByLabel('再次输入临时口令',{exact:true}).fill('Temp!River28');
      }
      await p.evaluate(()=>document.fonts.ready);
      await capture({path:out+'/web-'+scenario+'-'+width+'.png'});
      const before=await p.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,fonts:document.fonts.status,failedImages:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.getAttribute('src')),inputTypes:[...document.querySelectorAll('input[id*=passphrase]')].map(i=>i.type)}));
      if(scenario==='forced'){
        await p.getByRole('button',{name:'保存私密口令并继续'}).click();
        await p.getByRole('button',{name:'个人中心',exact:true}).waitFor();
        check(await p.getByRole('heading',{name:'先设置自己的私密口令'}).count()===0,'pending gate did not clear');
      }else if(scenario==='admin'){
        await p.getByRole('button',{name:'确认重置临时口令'}).click();
        await p.getByRole('status').filter({hasText:'临时口令已设置'}).waitFor();
        check(await p.locator('.admin-passphrase-reset input').count()===0,'temporary input retained after success');
        await capture({path:out+'/web-admin-reset-success-'+width+'.png'});
      }
      const privateStored=await p.evaluate(()=>Object.values(localStorage).some(v=>/Moon!Garden28|Temp!River28/.test(v)));
      check(!privateStored,'private passphrase persisted');check(!before.overflow,'horizontal overflow');check(errors.length===0,'page errors');check(unexpected.length===0,'unexpected API paths');
      if(scenario!=='admin')check(await p.evaluate(()=>!localStorage.getItem('avalon_account_recovery_keys')?.includes('old-synthetic')),'old recovery key retained');
      report.push({width,scenario,captures,...before,errors,unexpected,privateStored,requests,completed:true});
    }finally{await context.close();}
  }
  return report;
}
