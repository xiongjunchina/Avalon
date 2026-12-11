// Real entry/setup components, static Vite resources, fresh contexts, synthetic APIs only.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/setup-c") : "/tmp/avalon-artifacts/web/setup-c-" + Date.now();
  const check=(value,message)=>{if(!value)throw Error(message);};
  const folder=artifactOut,reports=[];
  const runId='setup-c-web-'+Date.now();
  const user={id:'00000000-0000-4000-8000-000000000061',nickname:'布局示例',playerCode:'246813',avatar:'leaf',hasPassphrase:true};
  const roomId='00000000-0000-4000-8000-000000000062';
  const settings={playerCount:11,captainMode:'random_order',anonymousTeamVote:false,rejectionScope:'game',earlyAssassinationEnabled:true,guardianPerksEnabled:false,voiceChatEnabled:false,autoRevealRoleEnabled:false,treasuresEnabled:false,rolePreferenceEnabled:false,brawlModeEnabled:false,brawlOrdealsEnabled:false,brawlPhantomVisionEnabled:false};
  for(const width of [393,320,1280]){
    const context=await page.context().browser().newContext({viewport:{width,height:width===320?568:844}}),p=await context.newPage();p.setDefaultTimeout(7000);
    const errors=[],unexpected=[],created=[];p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{localStorage.clear();sessionStorage.clear();});
    await p.route('**/api/**',async r=>{
      const req=r.request(),path=new URL(req.url()).pathname;let data,status=200;
      if(path==='/api/me')data={user,roomId:null};
      else if(path==='/api/system/announcement')data={freeAccessMode:true,announcement:{enabled:false,text:''}};
      else if(path==='/api/friends')data={friends:[]};
      else if(path==='/api/me/dedicated-rooms')data={rooms:[{id:roomId,code:'753159',name:'同桌聚会',managerId:user.id,settings,hasPassword:true,activeRoomId:null}]};
      else if(path==='/api/rooms'&&req.method()==='POST'){created.push(req.postDataJSON());status=503;data={error:'NETWORK'};}
      else{unexpected.push(path);status=404;data={error:'UNEXPECTED_FIXTURE_REQUEST'};}
      await r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    });
    const capture=async(name)=>{
      await p.evaluate(()=>document.fonts.ready);
      await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode().catch(()=>{}))));
      const measure=await p.locator('.setup-c').evaluate(el=>{
        const box=el.getBoundingClientRect();
        const visible=[...el.querySelectorAll('*')].filter(x=>x.getClientRects().length&&!x.closest('dialog'));
        return {height:box.height,documentHeight:document.documentElement.scrollHeight,viewportWidth:innerWidth,viewportHeight:innerHeight,documentWidth:document.documentElement.scrollWidth,fonts:document.fonts.status,
          outside:visible.filter(x=>{const r=x.getBoundingClientRect();return r.left<-.5||r.right>innerWidth+.5;}).map(x=>({tag:x.tagName,text:x.textContent?.slice(0,60)})),
          badImages:[...el.querySelectorAll('img')].filter(i=>i.getClientRects().length&&i.complete&&!i.naturalWidth).map(i=>i.getAttribute('src')),
          buttons:[...el.querySelectorAll('.setup-c-actions button')].map(x=>({text:x.textContent,height:x.getBoundingClientRect().height,font:getComputedStyle(x).fontSize})),
          labels:[...el.querySelectorAll('.setup-c-role-item strong')].filter(x=>x.getClientRects().length).map(x=>({text:x.textContent,width:x.getBoundingClientRect().width,font:getComputedStyle(x).fontSize,outsideItem:x.getBoundingClientRect().right>x.parentElement.getBoundingClientRect().right+.5||x.getBoundingClientRect().left<x.parentElement.getBoundingClientRect().left-.5})),
        };
      });
      check(measure.documentWidth<=width,'document overflow '+name);check(measure.outside.length===0,'outside '+name+JSON.stringify(measure.outside));check(measure.badImages.length===0,'bad images');
      check(measure.buttons.every(x=>x.height===48),'core button height');check(measure.labels.every(x=>!x.outsideItem),'role name outside card');
      const screenshot=folder+'/'+name+'-'+width+'.png';await p.screenshot({path:screenshot,fullPage:true});reports.push({name,width,...measure,screenshot});
    };
    try{
      await p.goto('http://127.0.0.1:5176/');await p.getByRole('button',{name:'开常规房',exact:true}).click();
      await p.getByRole('radio',{name:'11',exact:true}).click();
      for(const mode of ['classic','brawl']){
        if(mode==='brawl')await p.getByRole('radio',{name:'仙魔大乱斗',exact:true}).click();
        await p.getByRole('tab',{name:'规则设置',exact:true}).click();
        check(await p.getByRole('switch').count()===(mode==='classic'?4:6),'wrong current-mode switches');
        check(!await p.getByText('更多设置与角色配置',{exact:true}).count(),'old expander retained');
        await capture(mode+'11-rules');
        await p.getByRole('tab',{name:/阵容配置/}).click();
        check(await p.getByRole('switch').count()===0,'rules still exposed on roster');
        if(mode==='classic')check((await p.locator('.setup-c-roster').innerText()).includes('取经护法 ×3'),'classic category count');
        else{
          const text=await p.locator('.setup-c-roster').innerText();check(text.includes('待分配 ×3')&&text.includes('待分配 ×2'),'wrong brawl capacities');check(!text.includes('取经护法'),'brawl uses classic identities');
        }
        await capture(mode+'11-roster');
        if(width===393){
          await p.getByRole('button',{name:'孙悟空，查看技能',exact:true}).click();
          await p.getByRole('dialog',{name:'孙悟空技能说明'}).waitFor();
          if(mode==='brawl')check((await p.getByRole('dialog').innerText()).includes('火眼金睛'),'wrong brawl skill detail');
          await p.getByRole('button',{name:'关闭',exact:true}).click();
          check(await p.getByRole('tab',{name:/阵容配置/}).getAttribute('aria-selected')==='true','role detail lost roster tab');
        }
      }
      if(width===393){
        await p.getByRole('radio',{name:'经典模式',exact:true}).click();await p.getByRole('tab',{name:'规则设置',exact:true}).click();
        await p.getByRole('button',{name:'更改 ›',exact:true}).click();
        await p.getByLabel('开桌方式',{exact:true}).selectOption(roomId);
        await p.getByRole('radio',{name:'设置新密码',exact:true}).check();await p.getByLabel('新密码（4–8位字符）',{exact:true}).fill('abc');
        await p.getByRole('button',{name:'关闭',exact:true}).click();
        check(await p.locator('.setup-c-create').isDisabled(),'incomplete password permits create');
        await p.getByRole('tab',{name:/阵容配置/}).click();check(await p.locator('.setup-c-create').isDisabled(),'roster bypasses password guard');
        await p.getByRole('button',{name:/^查看角色图鉴与规则/}).click();
        await p.getByRole('button',{name:/返回/}).first().click();
        check(await p.getByRole('tab',{name:/阵容配置/}).getAttribute('aria-selected')==='true','full guide lost roster tab');
        check(await p.locator('.setup-c-create').isDisabled(),'guide return bypasses incomplete password');
        await p.getByRole('tab',{name:'规则设置',exact:true}).click();
        check((await p.locator('.setup-c-access').innerText()).includes('同桌聚会'),'dedicated summary lost after guide');
        await p.getByRole('button',{name:'更改 ›',exact:true}).click();check(await p.getByLabel('开桌方式',{exact:true}).inputValue()===roomId,'dedicated selection lost');
        check(await p.getByLabel('新密码（4–8位字符）',{exact:true}).inputValue()==='abc','password draft lost');
        await p.getByLabel('新密码（4–8位字符）',{exact:true}).fill('R7pass42');await p.evaluate(()=>document.fonts.ready);
        await p.screenshot({path:folder+'/access-modal-393.png'});await p.getByRole('button',{name:'完成',exact:true}).click();
        await p.getByLabel('队长分配',{exact:true}).selectOption('seat_order');await p.getByRole('switch',{name:'提前刺杀',exact:true}).uncheck();
        await p.getByRole('tab',{name:/阵容配置/}).click();await p.getByRole('button',{name:/^查看角色图鉴与规则/}).click();await p.getByRole('button',{name:/返回/}).first().click();
        check(await p.getByRole('tab',{name:/阵容配置/}).getAttribute('aria-selected')==='true','guide return tab changed');
        const response=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/rooms');await p.locator('.setup-c-create').click();await response;
        check(created.length===1,'unexpected create count');const body=created[0];
        check(body.dedicatedRoomId===roomId&&body.password==='R7pass42','create payload differs from access UI');
        check(body.settings.captainMode==='seat_order'&&body.settings.earlyAssassinationEnabled===false&&body.settings.playerCount===11,'guide return lost rule choices');
        reports.push({scenario:'draft-and-guide-continuity',incompleteBlocked:true,createdCount:created.length,expectedDedicatedId:roomId,passwordPreserved:true,settingsPreserved:true});
      }
      check(!errors.length,'page errors '+errors.join(','));check(!unexpected.length,'unexpected '+unexpected.join(','));reports.push({width,errors,unexpected});
    }catch(error){throw Error('width '+width+': '+error.message+'\n'+JSON.stringify({errors,unexpected,body:await p.locator('body').innerText()}));}
    finally{await context.close();}
  }
  return {runId,actualDatabaseResourcesCreated:[],reports};
}
