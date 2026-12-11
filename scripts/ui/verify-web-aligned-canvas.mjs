async (page, artifacts = {}) => {
  // Open the builder's /@fs preview URL, or use run-browser-check.mjs for AVALON_ARTIFACTS_DIR.
  const previewUrl = new URL(page.url().startsWith('http:') ? page.url() : 'http://127.0.0.1:6099/');
  const previewDir = artifacts.previewDirectory || (previewUrl.pathname.startsWith('/@fs/') ? decodeURIComponent(previewUrl.pathname.slice(4)).replace(/\/[^/]*$/, '') : '/tmp/avalon-artifacts/previews/real-practice-ui');
  const artifactOut = artifacts.directory ? await artifacts.directory('ui/verify-web-aligned-canvas') : '/tmp/avalon-artifacts/ui/verify-web-aligned-canvas-' + Date.now();
  // Production main renderer and real practice. Waiting uses explicitly local transport data.
  const out=artifactOut;
  const params=new URL(page.url()).searchParams, width=Number(params.get('width'))||393,height=Number(params.get('height'))||844;
  const modes=params.get('modes')?.split(',')||['classic','brawl'],results=[],errors=[];
  const listener=error=>errors.push(String(error));page.on('pageerror',listener);
  const settle=async()=>{
    await page.waitForFunction(()=>window.RealPracticeRuntime.pending.size===0);
    await page.evaluate(async()=>{await document.fonts.ready;RealPracticeQa.render();await new Promise(requestAnimationFrame);});
  };
  const snapshot=async(mode,scene)=>{
    await settle();
    const result=await page.evaluate(()=>{
      const q=RealPracticeQa,l=q.layout(),v=q.viewport(),menu=v.menuButton;
      const capsuleCollisions=l.nodes.filter(n=>n.fixed&&['label','button','tab'].includes(n.kind)&&menu&&n.x<menu.right&&n.x+n.width>menu.left&&n.y<menu.bottom&&n.y+n.height>menu.top).map(n=>n.id);
      const outside=l.nodes.filter(n=>['label','button','seat','tab','choice'].includes(n.kind)&&(n.x<-.5||n.x+n.width>v.width+.5)&&!(n.clipLeft!==undefined&&n.clipRight!==undefined)).map(n=>n.id);
      const vertical=l.nodes.filter(n=>n.lines?.length>=3&&n.lines.every(line=>[...line.trim()].length===1)).map(n=>n.id);
      return {state:q.state(),viewport:v,capsuleCollisions,outside,vertical,maxScroll:l.maxScroll,fonts:RealPracticeRuntime.fonts,failedAssets:RealPracticeRuntime.failedAssets,blockedRequests:RealPracticeRuntime.blockedRequests};
    });
    result.mode=mode;result.scene=scene;result.width=width;result.height=height;result.visualReview='pending';
    result.screenshot=out+'/aligned-'+mode+'-'+scene+'-'+width+'x'+height+'.png';await page.screenshot({path:result.screenshot});results.push(result);
  };
  try{
    await page.setViewportSize({width,height});
    for(const mode of modes){
      await page.goto('http://127.0.0.1:6099/@fs'+previewDir+'/index.html?width='+width+'&height='+height,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.RealPracticeQa||window.RealPracticeBootError);
      await page.evaluate(async mode=>{if(window.RealPracticeBootError)throw Error(RealPracticeBootError);RealPracticeQa.prepare('微信仙友7962超长昵称');await RealPracticeQa.action('gameMode:'+mode);},mode);
      await snapshot(mode,'home');
      await page.evaluate(async()=>{await RealPracticeQa.action('create');await RealPracticeQa.action('count:12');});await snapshot(mode,'setup');
      await page.evaluate(()=>RealPracticeQa.action('guide'));await snapshot(mode,'rules');
      await page.evaluate(()=>RealPracticeQa.scrollTo(120));await snapshot(mode,'rules-scrolled');
      await page.evaluate(mode=>RealPracticeQa.localWaiting(mode,12,5),mode);await snapshot(mode,'waiting');
      await page.evaluate(()=>RealPracticeQa.action('more'));await snapshot(mode,'tools');
      await page.evaluate(async()=>{await RealPracticeQa.action('auxiliaryClose');await RealPracticeQa.action('practice');await RealPracticeQa.advance('proposing');await RealPracticeQa.perspectiveForStage();});await snapshot(mode,'game');
    }
    const artifact=out+'/aligned-'+width+'x'+height+'.json',downloadPromise=page.waitForEvent('download');
    await page.evaluate(text=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download='alignment.json';a.click();},JSON.stringify({results,errors},null,2));
    await(await downloadPromise).saveAs(artifact);
    return {artifact,errors,results:results.map(r=>({mode:r.mode,scene:r.scene,screenshot:r.screenshot,capsuleCollisions:r.capsuleCollisions,outside:r.outside,vertical:r.vertical,failedAssets:r.failedAssets,blockedRequests:r.blockedRequests}))};
  }finally{page.off('pageerror',listener);}
}
