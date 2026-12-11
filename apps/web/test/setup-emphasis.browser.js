// Focused styling verification in the actual app. API responses are synthetic; no backend or DB.
async (page, artifacts = {}) => {
  // MCP supplies only page; Playwright creates the external screenshot parent directories.
  // The Node runner resolves AVALON_ARTIFACTS_DIR and checks every output against Git worktrees.
  const artifactOut = artifacts.directory ? await artifacts.directory("web/setup-emphasis") : "/tmp/avalon-artifacts/web/setup-emphasis-" + Date.now();
  const out=artifactOut,reports=[];
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const lum=color=>{const v=color.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});return .2126*v[0]+.7152*v[1]+.0722*v[2];};
  const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  for(const width of [393,320,1280]){
    const context=await page.context().browser().newContext({viewport:{width,height:width===320?568:844}}),p=await context.newPage();p.setDefaultTimeout(7000);
    const errors=[],unexpected=[];p.on('pageerror',e=>errors.push(e.message));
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
      await p.goto('http://127.0.0.1:5176/');await p.getByRole('button',{name:'开常规房',exact:true}).click();
      for(const mode of width===393?['classic','brawl']:['brawl']){
        await p.getByRole('radio',{name:mode==='classic'?'经典模式':'仙魔大乱斗',exact:true}).click();
        await p.getByRole('radio',{name:'12',exact:true}).click();
        for(const tab of ['rules','roster']){
          await p.getByRole('tab',{name:tab==='rules'?'规则设置':/阵容配置/}).click();
          await p.evaluate(()=>document.fonts.ready);await p.evaluate(()=>Promise.all([...document.images].filter(i=>i.getClientRects().length).map(i=>i.decode())));
          const sample=await p.locator('.setup-c').evaluate(el=>{
            const read=x=>{const s=getComputedStyle(x),b=x.getBoundingClientRect();return{text:x.textContent,color:s.color,background:s.backgroundColor,gradient:s.backgroundImage,weight:s.fontWeight,size:s.fontSize,border:s.borderTopWidth,borderColor:s.borderTopColor,selected:x.getAttribute('aria-selected'),rect:{left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height}};};
            return{width:innerWidth,clientWidth:document.documentElement.clientWidth,counts:[...el.querySelectorAll('.setup-c-team-blue,.setup-c-team-red')].map(read),tabs:[...el.querySelectorAll('[role=tab]')].map(read),group:getComputedStyle(el.querySelector('.setup-c-tabs')).gap};
          });
          check(sample.counts.length===2&&sample.counts[0].text.includes('7')&&sample.counts[1].text.includes('5'),'faction numbers missing');
          const blue=sample.counts[0],red=sample.counts[1];check(blue.color!==red.color,'factions have same ink');
          check(lum(blue.color)<.3&&lum(red.color)<.3,'faction ink too pale');check(sample.counts.every(c=>Number(c.weight)>=700&&contrast(c.color,'rgb(255,249,233)')>=4.5),'faction contrast/weight');
          const active=sample.tabs.find(t=>t.selected==='true'),idle=sample.tabs.find(t=>t.selected==='false');
          check(active&&idle&&sample.tabs[tab==='rules'?0:1]===active,'wrong selected state');
          const stops=active.gradient.match(/rgb\([^)]+\)/g);check(stops?.length>=2&&stops.every(c=>lum(c)<.3&&contrast(active.color,c)>=4.5),'active tab not dark/high contrast');
          check(contrast(idle.color,idle.background)>=4.5,'idle tab contrast');
          check(sample.tabs.every(t=>Number(t.weight)>=700&&parseFloat(t.border)>=1),'tab text or boundary weak');
          check(sample.tabs[1].rect.left-sample.tabs[0].rect.right>=7.5,'tabs joined without visible gap');
          check(sample.tabs.every(t=>t.rect.left>=0&&t.rect.right<=sample.clientWidth+.5),'tab outside visible area');
          check(red.rect.right<=sample.clientWidth+.5&&blue.rect.right<red.rect.left,'faction summary overflow or overlap');
          const screenshot=out+'/'+mode+'12-'+tab+'-'+width+'.png';await p.screenshot({path:screenshot,fullPage:true});
          reports.push({mode,tab,width,screenshot,...sample,activeContrast:Math.min(...stops.map(c=>contrast(active.color,c))),blueContrast:contrast(blue.color,'rgb(255,249,233)'),redContrast:contrast(red.color,'rgb(255,249,233)')});
        }
      }
      check(errors.length===0&&unexpected.length===0,'page errors or unexpected API');reports.push({width,errors,unexpected});
    }finally{await context.close();}
  }
  return{runId:'setup-emphasis-web-'+Date.now(),actualDatabaseResourcesCreated:[],reports};
}
