// Actual main.tsx local practice only; HTTP/socket writes never reach a service.
async (page,artifacts)=>{
  const out=await artifacts.directory('practice-seat-picker'),reports=[];
  const onlyCase=new URL(page.url()).searchParams.get('pickerCase');
  for(const mode of ['classic','brawl'])for(const viewport of [
    {width:320,height:568},{width:393,height:650},{width:450,height:700},
    {width:637,height:664},{width:1280,height:800},
  ]){
    if(onlyCase&&onlyCase!==mode+'-'+viewport.width)continue;
    const context=await page.context().browser().newContext({viewport}),p=await context.newPage();
    const errors=[],writes=[];
    const nickname=mode==='brawl'&&viewport.width===320?'这是一位昵称比较长的西游演练玩家':'齐天大圣的小伙伴';
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/api/**',r=>{
      if(r.request().method()!=='GET')writes.push(r.request().url());
      const path=new URL(r.request().url()).pathname;
      return r.fulfill({json:path==='/api/me'?{user:{id:'picker-local',nickname,playerCode:'246813',hasPassphrase:true},roomId:null}:{friends:[],presets:[],messages:[],rooms:[],freeAccessMode:true,announcement:{enabled:false,text:''}}});
    });
    await p.routeWebSocket('**/api/**',ws=>ws.close());
    try{
      await p.goto('http://127.0.0.1:5176/');
      await p.getByRole('button',{name:'开常规房',exact:true}).click();
      await p.getByRole('radio',{name:mode==='brawl'?'仙魔大乱斗':'经典模式',exact:true}).click();
      await p.getByRole('radio',{name:'12',exact:true}).click();
      const reveal=p.getByRole('switch',{name:'倒计时后亮明真身',exact:true});
      if(await reveal.isChecked())await reveal.uncheck();
      await p.getByRole('button',{name:'单人试玩',exact:true}).click();
      await p.locator('.game-play-priority').waitFor();
      const close=p.getByRole('button',{name:'关闭弹窗返回法坛'});
      if(await close.isVisible())await close.click();
      await p.getByRole('button',{name:'切换试玩视角',exact:true}).click();
      const sheet=p.locator('.practice-view-sheet');await sheet.waitFor();
      await p.evaluate(()=>document.fonts.ready);
      const sample=await sheet.evaluate(el=>{
        const list=el.querySelector('.practice-view-options'),header=el.querySelector('.table-modal-head');
        const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom};};
        return{sheet:rect(el),header:rect(header),list:rect(list),listScrollHeight:list.scrollHeight,
          rows:[...list.querySelectorAll('button')].map(b=>{
            const row=b.querySelector('.practice-view-row'),role=b.querySelector('.practice-view-role')??b.querySelector('small');
            const name=b.querySelector('.practice-view-player-name')??b.querySelector('span');
            const s=getComputedStyle(b),n=getComputedStyle(name),r=getComputedStyle(role);
            const nr=name.getBoundingClientRect(),rr=role.getBoundingClientRect(),br=(b.querySelector('.practice-view-scroll')??b).getBoundingClientRect();
            return{...rect(b),id:b.dataset.playerId,text:b.textContent,name:name.textContent,role:role.textContent,
              pressed:b.getAttribute('aria-pressed'),background:s.backgroundColor,color:n.color,
              nameWhiteSpace:n.whiteSpace,roleWhiteSpace:r.whiteSpace,nameOverflow:n.textOverflow,
              commonFits:nr.left>=br.left&&nr.right<=br.right&&rr.left>=br.left&&rr.right<=br.right,
              scrollWidth:b.scrollWidth,clientWidth:b.clientWidth,hasRow:!!row};
          })};
      });
      const failures=[];
      if(sample.rows.length!==12)failures.push('Not all 12 practice players are listed');
      if(sample.rows.some((r,i)=>r.width<sample.list.width-4||(i&&r.y<sample.rows[i-1].bottom)))failures.push('Players are not one full-width horizontal row each');
      if(sample.rows.some(r=>r.nameWhiteSpace!=='nowrap'||r.roleWhiteSpace!=='nowrap'||r.nameOverflow==='ellipsis'))failures.push('Nickname/role wraps or truncates by default');
      if(sample.rows.some(r=>/取经护法\s*·|女妖精\s*·/.test(r.role)))failures.push('Role names retain redundant category prefixes');
      if(sample.rows.some(r=>r.name.length<=8&&!r.commonFits))failures.push('A common nickname or role is not fully visible');
      if(sample.sheet.y<0||sample.sheet.bottom>viewport.height)failures.push('Picker exceeds the viewport');
      await p.screenshot({path:out+'/'+mode+'-'+viewport.width+'.png'});
      const current=sheet.locator('[aria-pressed="true"]');await current.hover();
      if(await current.evaluate(e=>getComputedStyle(e).backgroundColor)!=='rgb(120, 53, 15)')failures.push('Hover erases the selected deep amber background');
      const before=sample.header.y;
      await sheet.locator('.practice-view-options').evaluate(e=>{e.scrollTop=e.scrollHeight;});
      const after=await sheet.locator('.table-modal-head').evaluate(e=>e.getBoundingClientRect().y);
      if(before!==after)failures.push('Header moved when the 12-player list scrolled');
      await sheet.locator('.practice-view-options').evaluate(e=>{e.scrollTop=0;});
      const long=p.locator('.practice-view-options button[data-player-id="p1"]');
      if(await long.count()){
        await long.locator('.practice-view-scroll').evaluate(e=>{e.scrollLeft=e.scrollWidth;});
        if(!((await long.getAttribute('aria-label'))??'').includes(nickname))failures.push('Full nickname is not accessible');
        if(nickname.length>8){
          if(!(await long.locator('.practice-view-scroll').evaluate(e=>e.scrollLeft>0&&e.scrollLeft>=e.scrollWidth-e.clientWidth-1)))failures.push('Long row cannot be read horizontally');
          await p.screenshot({path:out+'/'+mode+'-'+viewport.width+'-long-read.png'});
        }
      }
      await sheet.locator('.practice-view-options').evaluate(e=>{e.scrollTop=0;});
      const target=sheet.locator('.practice-view-options button').nth(11),targetId=await target.getAttribute('data-player-id');
      await target.click();await sheet.waitFor({state:'detached'});
      await p.getByRole('button',{name:'切换试玩视角',exact:true}).click();
      if(await p.locator('.practice-view-options [aria-pressed="true"]').getAttribute('data-player-id')!==targetId)failures.push('Selecting a row did not change the practice viewpoint');
      await p.locator('.practice-view-sheet').getByRole('button',{name:'返回',exact:true}).click();
      if(writes.length)failures.push('Local practice issued an HTTP write');
      reports.push({mode,viewport,...sample,failures,errors,writes});
    }catch(error){reports.push({mode,viewport,error:String(error),errors,writes});}
    finally{await context.close();}
  }
  return{passed:reports.every(r=>!r.error&&!r.failures.length&&!r.errors.length),resourcesCreated:[],reports};
}
