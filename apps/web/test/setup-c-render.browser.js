// Focused final rendering after CSS feedback; synthetic API responses only.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/setup-c-render") : "/tmp/avalon-artifacts/web/setup-c-render-" + Date.now();
  const folder=artifactOut,check=(ok,message)=>{if(!ok)throw Error(message);},reports=[];
  const fixtureSettings={playerCount:11,captainMode:'random_order',anonymousTeamVote:false,rejectionScope:'game',earlyAssassinationEnabled:true,guardianPerksEnabled:false,voiceChatEnabled:false,autoRevealRoleEnabled:false,treasuresEnabled:false,rolePreferenceEnabled:false,brawlModeEnabled:false,brawlOrdealsEnabled:false,brawlPhantomVisionEnabled:false};
  for(const width of [393,320,1280]){
    const context=await page.context().browser().newContext({viewport:{width,height:width===320?568:844}}),p=await context.newPage();p.setDefaultTimeout(7000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/**',r=>{const path=new URL(r.request().url()).pathname;let data;
      if(path==='/api/me')data={user:{id:'00000000-0000-4000-8000-000000000061',nickname:'布局示例',playerCode:'246813',avatar:'leaf',hasPassphrase:true},roomId:null};
      else if(path==='/api/system/announcement')data={freeAccessMode:true,announcement:{enabled:false,text:''}};
      else if(path==='/api/friends')data={friends:[]};
      else if(path==='/api/me/dedicated-rooms')data={rooms:[{id:'00000000-0000-4000-8000-000000000062',code:'753159',name:'同桌聚会',managerId:'00000000-0000-4000-8000-000000000061',settings:fixtureSettings,hasPassword:true,activeRoomId:null}]};
      else throw Error('unexpected '+path);
      return r.fulfill({contentType:'application/json',body:JSON.stringify(data)});
    });
    const capture=async name=>{
      await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode())));
      const metrics=await p.locator('.setup-c').evaluate(el=>({height:el.getBoundingClientRect().height,documentWidth:document.documentElement.scrollWidth,width:innerWidth,fonts:document.fonts.status,
        nav:[...el.querySelectorAll('.setup-c-nav button')].map(b=>({text:b.getAttribute('aria-label')??b.textContent,rect:b.getBoundingClientRect().toJSON()})),
        note:[...el.querySelectorAll('.setup-c-roster-notes,.setup-c-voice-note')].filter(e=>e.getClientRects().length).map(e=>({text:e.textContent,color:getComputedStyle(e).color,background:getComputedStyle(e).backgroundColor})),
        outside:[...el.querySelectorAll('*')].filter(e=>e.getClientRects().length&&!e.closest('dialog')).filter(e=>{const r=e.getBoundingClientRect();return r.left<-.5||r.right>innerWidth+.5;}).map(e=>e.textContent?.slice(0,50)),
      }));
      check(metrics.outside.length===0,'outside '+name);check(metrics.nav.every(b=>b.rect.left>=0&&b.rect.right<=width),'nav clipping '+name);
      const sorted=[...metrics.nav].sort((a,b)=>a.rect.left-b.rect.left);check(sorted.slice(1).every((b,i)=>b.rect.left>=sorted[i].rect.right),'nav button overlap');
      const screenshot=folder+'/'+name+'-'+width+'.png';await p.screenshot({path:screenshot,fullPage:true});reports.push({width,name,...metrics,screenshot});
    };
    try{
      await p.goto('http://127.0.0.1:5176/');await p.getByRole('button',{name:'开常规房',exact:true}).click();await p.getByRole('radio',{name:'11',exact:true}).click();
      for(const mode of ['classic','brawl']){
        if(mode==='brawl')await p.getByRole('radio',{name:'仙魔大乱斗',exact:true}).click();
        await p.getByRole('tab',{name:/阵容配置/}).click();await capture(mode+'11-roster');
        if(width===320){await p.getByRole('tab',{name:'规则设置',exact:true}).click();await capture(mode+'11-rules');}
      }
      if(width===393){
        for(const mode of ['classic','brawl'])for(const count of [5,9,12]){
          await p.getByRole('radio',{name:mode==='classic'?'经典模式':'仙魔大乱斗',exact:true}).click();await p.getByRole('radio',{name:String(count),exact:true}).click();await p.getByRole('tab',{name:/阵容配置/}).click();
          const selected=await p.getByRole('radio',{name:String(count),exact:true}).evaluate(b=>({selected:b.getAttribute('aria-checked'),color:getComputedStyle(b).color,background:getComputedStyle(b).backgroundImage}));
          check(selected.selected==='true'&&selected.background.includes('linear-gradient'),'selected number lost contrast');
          const text=await p.locator('.setup-c-roster').innerText();
          if(mode==='classic'&&count===9){
            await p.getByRole('button',{name:'女妖精，查看技能'}).click();
            const detail=p.getByRole('dialog',{name:'女妖精技能说明'}),description=await detail.innerText();
            check(description.includes('没有专属法宝')&&!description.includes('同心铃'),'9p minion incorrectly offered a bell');
            await detail.getByRole('button',{name:'关闭'}).click();
          }
          if(mode==='brawl'&&count===5){check(!text.includes('副法宝')&&text.includes('不抽二郎神'),'wrong five-player role rules');check(await p.locator('.is-red .is-pending').count()===0,'5p red has extra pending place');}
          if(mode==='brawl'&&count===12)check(text.includes('待分配 ×4')&&text.includes('待分配 ×2'),'12p allocation wrong');
          await capture(mode+count+'-roster');reports.push({scenario:'count-boundary',mode,count,selected});
        }
      }
      if(width!==1280){
        await p.getByRole('tab',{name:'规则设置',exact:true}).click();await p.getByRole('button',{name:'更改 ›',exact:true}).click();await p.getByLabel('开桌方式',{exact:true}).selectOption('00000000-0000-4000-8000-000000000062');
        await p.getByRole('radio',{name:'设置新密码',exact:true}).check();await p.getByLabel('新密码（4–8位字符）',{exact:true}).fill('R7pass42');await p.evaluate(()=>document.fonts.ready);
        const button=await p.locator('.setup-c-access-done').evaluate(b=>({width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height,parent:b.parentElement.getBoundingClientRect().width,rect:b.getBoundingClientRect().toJSON()}));
        check(button.height===48&&button.width>button.parent*.75,'completion button not full width');check(button.rect.right<=width,'completion button clipped');
        await p.screenshot({path:folder+'/access-modal-'+width+'.png'});reports.push({width,scenario:'access-modal-completion',button});
      }
      check(errors.length===0,'page error '+errors.join(','));reports.push({width,errors});
    }finally{await context.close();}
  }
  return {runId:'setup-c-final-render-'+Date.now(),actualDatabaseResourcesCreated:[],reports};
}
