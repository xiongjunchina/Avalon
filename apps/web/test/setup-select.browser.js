// Focused browser rendering and interaction check. Synthetic API responses; no backend or DB.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/setup-select") : "/tmp/avalon-artifacts/web/setup-select-" + Date.now();
  const reports=[],out=artifactOut;
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  for(const width of [393,320,1280]){
    const context=await page.context().browser().newContext({viewport:{width,height:width===320?568:844}}),p=await context.newPage(),errors=[],unexpected=[];p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/**',async r=>{
      const path=new URL(r.request().url()).pathname;let data,status=200;
      if(path==='/api/me')data={user:{id:'00000000-0000-4000-8000-000000000071',nickname:'界面示例',playerCode:'246813',avatar:'leaf',hasPassphrase:true},roomId:null};
      else if(path==='/api/system/announcement')data={freeAccessMode:true,announcement:{enabled:false,text:''}};
      else if(path==='/api/friends')data={friends:[]};
      else if(path==='/api/me/dedicated-rooms')data={rooms:[]};
      else{unexpected.push(path);status=404;data={error:'UNEXPECTED_FIXTURE_REQUEST'};}
      await r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
    });
    try{
      await p.goto('http://127.0.0.1:5176/');await p.getByRole('button',{name:'开常规房',exact:true}).click();await p.getByRole('radio',{name:'12',exact:true}).click();
      for(const mode of width===393?['classic','brawl']:['classic']){
        await p.getByRole('radio',{name:mode==='classic'?'经典模式':'仙魔大乱斗',exact:true}).click();
        const captain=p.getByLabel('队长分配',{exact:true});await captain.selectOption('seat_order');check(await captain.inputValue()==='seat_order','captain seat order failed');await captain.selectOption('random_order');
        if(mode==='classic'){const rejection=p.getByLabel('流局计数',{exact:true});await rejection.selectOption('game');check(await rejection.inputValue()==='game','game scope failed');await rejection.selectOption('mission');check(await rejection.inputValue()==='mission','mission scope failed');}
        else check(await p.getByLabel('流局计数',{exact:true}).count()===0,'brawl gained classic rejection rule');
        await p.getByRole('tab',{name:/阵容配置/}).click();await p.getByRole('tab',{name:'规则设置',exact:true}).click();check(await captain.inputValue()==='random_order','captain selection lost after tabs');
        if(mode==='classic')check(await p.getByLabel('流局计数',{exact:true}).inputValue()==='mission','rejection selection lost after tabs');
        await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode())));
        const fields=await p.locator('.setup-c-select-field').evaluateAll(els=>els.map(el=>{
          const select=el.querySelector('select'),s=getComputedStyle(select),frame=getComputedStyle(el),arrow=getComputedStyle(el,'::before'),chevron=getComputedStyle(el,'::after'),r=el.getBoundingClientRect(),sr=select.getBoundingClientRect(),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.font=s.font;
          return{id:select.id,value:select.value,text:select.selectedOptions[0].textContent,options:[...select.options].map(o=>o.value),textWidth:ctx.measureText(select.selectedOptions[0].textContent).width,available:select.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),font:s.font,weight:s.fontWeight,appearance:s.appearance,border:frame.borderTopWidth,borderColor:frame.borderTopColor,bg:frame.backgroundColor,radius:frame.borderRadius,arrowWidth:arrow.width,arrowBackground:arrow.backgroundImage,chevronBorder:chevron.borderRightWidth,rect:{left:r.left,right:r.right,width:r.width,height:r.height},labelRight:el.previousElementSibling.getBoundingClientRect().right,arrowVisible:sr.top+sr.height/2>=0&&sr.top+sr.height/2<innerHeight,arrowHit:document.elementFromPoint(sr.right-17,sr.top+sr.height/2)?.id,clientWidth:document.documentElement.clientWidth};
        }));
        for(const f of fields){check(f.textWidth<=f.available+.5,'selected option clipped: '+JSON.stringify(f));check(parseFloat(f.border)>=1.5&&parseFloat(f.radius)>=10,'field boundary weak');check(parseFloat(f.arrowWidth)>=28&&parseFloat(f.chevronBorder)>=2&&f.appearance==='none','arrow not distinct');check(!f.arrowVisible||f.arrowHit===f.id,'arrow blocks native select hit: '+JSON.stringify(f));check(f.rect.left>=f.labelRight+7.5&&f.rect.right<=f.clientWidth+.5,'field overlap/overflow');check(Number(f.weight)>=600&&f.rect.height>=43.5,'field type or touch height');}
        await captain.focus();const focus=await p.locator('.setup-c-select-field').first().evaluate(el=>getComputedStyle(el).outlineWidth);check(parseFloat(focus)>=2,'missing keyboard focus');await captain.blur();
        const screenshot=out+'/'+mode+'12-rules-'+width+'.png';await p.screenshot({path:screenshot,fullPage:true});await p.locator('.setup-c-rule-card').screenshot({path:out+'/'+mode+'-controls-'+width+'.png'});reports.push({mode,width,fields,screenshot,focus});
      }
      check(!errors.length&&!unexpected.length,'page errors or unexpected API');reports.push({width,errors,unexpected});
    }finally{await context.close();}
  }
  return{runId:'setup-select-web-'+Date.now(),actualDatabaseResourcesCreated:[],reports};
}
