// Local static Vite only. Fresh contexts and synthetic API responses; no game service/database.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/new-player-passphrase") : "/tmp/avalon-artifacts/web/new-player-passphrase-" + Date.now();
  const check=(value,message)=>{if(!value)throw Error(message);};
  const base='http://127.0.0.1:5174',out=artifactOut;
  const user={id:'00000000-0000-4000-8000-000000000101',nickname:'新仙友',playerCode:'284639',avatar:'leaf',hasPassphrase:false,mustChangePassphrase:false};
  const reports=[];
  for(const [scenario,width] of [['save',393],['save',1280],['skip-invite',393],['restore',393],['retry',393],['external',393]]){
    const context=await page.context().browser().newContext({viewport:{width,height:844}}),p=await context.newPage();p.setDefaultTimeout(7000);
    const errors=[],unexpected=[],requests=[];let current=null,creates=0,saves=0,joins=0,failMe=scenario==='retry',releaseSave;
    let savePending;
    if(scenario==='external')savePending=new Promise(resolve=>{releaseSave=resolve;});
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{localStorage.clear();sessionStorage.clear();});
    await p.route('**/api/**',async route=>{
      const request=route.request(),path=new URL(request.url()).pathname;requests.push(path);let status=200,data;
      if(path==='/api/me'){
        if(current&&failMe){failMe=false;status=503;data={error:'NETWORK'};}
        else if(current)data={user:current,roomId:null};
        else {status=401;data={error:'UNAUTHENTICATED'};}
      }else if(path==='/api/system/announcement')data={freeAccessMode:true,announcement:{text:'',enabled:false}};
      else if(path==='/api/sessions/guest'){
        const body=request.postDataJSON();check(body.forceNew===true,'guest not explicitly new');
        if(scenario==='skip-invite')check(body.roomKey==='synthetic-room-invite','registration lost invite');
        creates++;current={...user};data={user:current,newlyCreated:true};
      }else if(path==='/api/sessions/switch'){
        const body=request.postDataJSON();check(body.playerCode===user.playerCode&&body.passphrase==='River!Stone28','restore input changed');
        current={...user};data={user:current};
      }else if(path==='/api/me/passphrase'){
        const body=request.postDataJSON();check(body.expectedUserId===user.id,'save wrong identity');
        check(body.passphrase==='River!Stone28','symbol passphrase changed');saves++;
        if(savePending)await savePending;
        data={user:{...user,hasPassphrase:true}};
      }else if(path==='/api/rooms/join'){
        check(request.postDataJSON().key==='synthetic-room-invite','continuation lost invite');joins++;status=403;data={error:'ROOM_PASSWORD_REQUIRED'};
      }else if(path==='/api/friends')data={friends:[]};
      else if(path==='/api/me/dedicated-rooms')data={rooms:[]};
      else{unexpected.push(path);status=404;data={error:'UNEXPECTED_FIXTURE_REQUEST'};}
      await route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    });
    try{
      await p.goto(base+(scenario==='skip-invite'?'/?invite=synthetic-room-invite':''));
      if(scenario==='skip-invite')await p.getByRole('button',{name:'加入邀请房间',exact:true}).click();
      else await p.getByRole('button',{name:'开常规房',exact:true}).click();
      if(scenario==='restore'){
        await p.getByRole('button',{name:'恢复账号',exact:true}).click();
        await p.getByLabel('我的玩家 ID（不是房间号）').fill(user.playerCode);
        await p.getByLabel('账号口令',{exact:true}).fill('River!Stone28');
        await p.locator('.entry-submit-btn').click();
        await p.locator('[data-view="setup"]').waitFor();
        check(await p.getByRole('dialog',{name:'为新 ID 设置口令'}).count()===0,'existing user was prompted as new');
        check(creates===0&&saves===0,'restoring account registered or changed credentials');
      }else{
        await p.getByLabel('玩家昵称（大家怎么称呼你）').fill(user.nickname);
        await p.locator('.entry-submit-btn').click();
        if(scenario==='retry'){
          await p.getByRole('alert').filter({hasText:'连接失败'}).waitFor();
          await p.locator('.entry-submit-btn').click();
        }
        const prompt=p.getByRole('dialog',{name:'为新 ID 设置口令'});
        await prompt.waitFor({timeout:5000});
        check((await prompt.innerText()).includes(user.playerCode),'new ID not shown');
        check((await prompt.innerText()).includes('其他设备')&&(await prompt.innerText()).includes('找回'),'purpose missing');
        check(creates===1,'registration duplicated');
        const skip=p.getByRole('button',{name:/稍后设置/});
        if(scenario==='save'||scenario==='external'){
          if(scenario==='save'){await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:out+'/new-player-reminder-'+width+'.png'});}
          await p.getByRole('button',{name:'现在设置',exact:true}).click();
          await p.getByLabel('设置私密口令',{exact:true}).fill('River!Stone28');
          await p.getByLabel('再次输入口令',{exact:true}).fill('River!Stone28');
          if(scenario==='save'){
            await p.evaluate(()=>document.fonts.ready);
            const metrics=await p.locator('.new-player-passphrase').evaluate(el=>({overflow:document.documentElement.scrollWidth>innerWidth,policySize:getComputedStyle(el.querySelector('.passphrase-policy-hint')).fontSize,dialog:el.getBoundingClientRect().toJSON()}));
            check(!metrics.overflow&&metrics.policySize==='12px','new reminder overflow or large policy text');
            const screenshot=out+'/new-player-'+width+'.png';await p.screenshot({path:screenshot});
            reports.push({scenario,width,screenshot,metrics});
          }
          if(scenario==='save'&&width===393)await p.locator('.account-passphrase-form').evaluate(form=>{form.requestSubmit();form.requestSubmit();});
          else await p.getByRole('button',{name:'保存私密口令',exact:true}).click();
          if(scenario==='external'){
            await p.waitForFunction(()=>document.querySelector('.account-passphrase-form')?.getAttribute('aria-busy')==='true');
            check(await skip.isDisabled(),'skip remained enabled while saving');
            await p.keyboard.press('Escape');check(await prompt.isVisible(),'escape continued while saving');
            current={...user,id:'00000000-0000-4000-8000-000000000102',playerCode:'736248'};
            await p.evaluate(()=>window.dispatchEvent(new CustomEvent('avalon:account-session-changed',{detail:'synthetic-external-account-change'})));
            await p.getByRole('alert').filter({hasText:'本次进入已取消'}).waitFor();
            const response=p.waitForResponse('**/api/me/passphrase');releaseSave();await response;
            await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            await p.waitForFunction(()=>!document.querySelector('.new-player-passphrase'));
            check(await p.locator('[data-view="setup"]').count()===0,'stale save resumed old identity');
          }else{
            await p.locator('[data-view="setup"]').waitFor();
            check(saves===1,'passphrase saved multiple times');
          }
        }else{
          await skip.click();
          if(scenario==='skip-invite'){
            await p.getByLabel('房间密码',{exact:true}).waitFor();
            check(joins===1,'invitation joined multiple times');
          }else await p.locator('[data-view="setup"]').waitFor();
          check(saves===0,'skipping changed credentials');
        }
      }
      check(!await p.evaluate(()=>Object.values(localStorage).some(v=>v.includes('River!Stone28'))),'private passphrase persisted');
      check(errors.length===0,'page errors: '+errors.join(','));check(unexpected.length===0,'unexpected requests: '+unexpected.join(','));
      reports.push({scenario,width,creates,saves,joins,errors,unexpected,requests,completed:true});
    }catch(error){throw Error(scenario+': '+error.message+'\n'+JSON.stringify({errors,unexpected,requests,body:await p.locator('body').innerText()}));}
    finally{releaseSave?.();await context.close();}
  }
  return reports;
}
