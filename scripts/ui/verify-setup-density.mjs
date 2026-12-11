async (page, artifacts = {}) => {
  // Open the builder's /@fs preview URL, or use run-browser-check.mjs for AVALON_ARTIFACTS_DIR.
  const previewUrl = new URL(page.url().startsWith('http:') ? page.url() : 'http://127.0.0.1:6099/');
  const previewDir = artifacts.previewDirectory || (previewUrl.pathname.startsWith('/@fs/') ? decodeURIComponent(previewUrl.pathname.slice(4)).replace(/\/[^/]*$/, '') : '/tmp/avalon-artifacts/previews/real-practice-ui');
  const artifactOut = artifacts.directory ? await artifacts.directory('ui/verify-setup-density') : '/tmp/avalon-artifacts/ui/verify-setup-density-' + Date.now();
  const out=artifactOut,results=[],errors=[];
  const listen=error=>errors.push(String(error));page.on('pageerror',listen);
  const settle=async()=>{await page.waitForFunction(()=>window.RealPracticeRuntime.pending.size===0);await page.evaluate(async()=>{await document.fonts.ready;RealPracticeQa.render();await new Promise(requestAnimationFrame);});};
  try{
    for(const[width,height]of[[320,568],[393,844],[430,932],[1280,800]])for(const mode of['classic','brawl']){
      await page.setViewportSize({width,height});await page.goto('http://127.0.0.1:6099/@fs'+previewDir+'/index.html?width='+width+'&height='+height,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.RealPracticeQa||window.RealPracticeBootError);
      await page.evaluate(async mode=>{RealPracticeQa.prepare('微信仙友超长昵称');await RealPracticeQa.action('gameMode:'+mode);await RealPracticeQa.action('create');await RealPracticeQa.action('count:12');},mode);await settle();
      const record={mode,width,height};
      record.collapsed=await page.evaluate(()=>{const l=RealPracticeQa.layout(),nodes=l.nodes;return {maxScroll:l.maxScroll,labels:nodes.filter(n=>n.text).map(n=>({id:n.id,text:n.text,detail:n.detail,y:n.y,h:n.height})),rowCount:nodes.filter(n=>n.text).length,characters:nodes.reduce((n,r)=>n+[...r.text].length,0)};});
      record.defaultScreenshot=out+'/density-'+mode+'-'+width+'x'+height+'.png';await page.screenshot({path:record.defaultScreenshot});
      await page.evaluate(()=>RealPracticeQa.action('setupDetailsToggle'));await settle();
      record.expanded=await page.evaluate(()=>{const l=RealPracticeQa.layout();return{maxScroll:l.maxScroll,ids:l.nodes.map(n=>n.id),rows:RealPracticeQa.model().rows.map(r=>r.id)};});
      record.expandedScreenshot=record.defaultScreenshot.replace('.png','-expanded.png');await page.screenshot({path:record.expandedScreenshot});
      if(mode==='brawl'){
        record.toggle=await page.evaluate(async()=>{const q=RealPracticeQa,before=q.model().web.settings.brawlOrdealsEnabled;await q.action('brawlOrdealsEnabled');return {before,after:q.model().web.settings.brawlOrdealsEnabled};});
      }
      await page.evaluate(()=>RealPracticeQa.action('setupDetailsToggle'));record.collapsedAgain=await page.evaluate(()=>!RealPracticeQa.layout().nodes.some(n=>n.id==='setup-voice-guide'));
      record.errorState=await page.evaluate(()=>RealPracticeQa.state().error);results.push(record);
    }
    const download=page.waitForEvent('download');await page.evaluate(text=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download='setup-density.json';a.click();},JSON.stringify({results,errors},null,2));await(await download).saveAs(out+'/setup-density.json');
    return{results,errors};
  }finally{page.off('pageerror',listen);}
}
