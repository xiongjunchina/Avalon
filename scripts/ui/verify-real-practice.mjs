async (page, artifacts = {}) => {
  // Open the builder's /@fs preview URL, or use run-browser-check.mjs for AVALON_ARTIFACTS_DIR.
  const previewUrl = new URL(page.url().startsWith('http:') ? page.url() : 'http://127.0.0.1:6099/');
  const previewDir = artifacts.previewDirectory || (previewUrl.pathname.startsWith('/@fs/') ? decodeURIComponent(previewUrl.pathname.slice(4)).replace(/\/[^/]*$/, '') : '/tmp/avalon-artifacts/previews/real-practice-ui');
  const artifactOut = artifacts.directory ? await artifacts.directory('ui/verify-real-practice') : '/tmp/avalon-artifacts/ui/verify-real-practice-' + Date.now();
  const out=artifactOut;
  const initial=new URL(/^http:\/\/127\.0\.0\.1:\d+\//.test(page.url())?page.url():'http://127.0.0.1:6099/');
  const origin=initial.origin,params=initial.searchParams,batch=params.get('batch')||'minimal';
  const phases=['proposing','discussion','team_vote','mission','finished'];
  const sceneFilter=params.get('scenes')?.split(','),modeFilter=params.get('modes')?.split(','),countFilter=params.get('counts')?.split(',').map(Number);
  const scenes=batch==='minimal'?['proposing']:phases.filter(scene=>!sceneFilter||sceneFilter.includes(scene));
  const combinations=batch==='minimal'?[[12,393,844]]:batch==='emphasis'?[
    [6,393,844],[12,320,568],[12,393,650],[12,393,844],[12,430,932],[12,1280,800],[12,1440,900]
  ]:[
    [5,320,568],[6,393,650],[8,393,844],[10,430,932],
    [12,320,568],[12,393,650],[12,393,844],[12,430,932],[12,1280,800],[12,1440,900]
  ];
  const configs=[];
  for(const mode of ['classic','brawl'])for(const[count,width,height]of combinations){
    if(modeFilter&&!modeFilter.includes(mode)||countFilter&&!countFilter.includes(count))continue;
    if(batch==='phones'&&width>=700||batch==='desktop'&&width<700)continue;
    if(batch==='small'&&!(width<=393&&height<=650)||batch==='large'&&!(width<700&&height>=844))continue;
    configs.push({mode,count,width,height});
  }
  if(!['minimal','matrix','phones','desktop','small','large','emphasis'].includes(batch)||!configs.length||!scenes.length)throw Error('No real-practice cases for '+batch);
  const errors=[],results=[],rawResults=[],boots=[];
  const entityIntersects=(polygon,r)=>{
    const corners=[{x:r.x,y:r.y},{x:r.x+r.width,y:r.y},{x:r.x+r.width,y:r.y+r.height},{x:r.x,y:r.y+r.height}];
    return [{x:1,y:0},{x:0,y:1},...polygon.map((p,i)=>({x:polygon[(i+1)%polygon.length].y-p.y,y:p.x-polygon[(i+1)%polygon.length].x}))].every(axis=>{
      const a=polygon.map(p=>p.x*axis.x+p.y*axis.y),b=corners.map(p=>p.x*axis.x+p.y*axis.y);
      return Math.max(...a)>Math.min(...b)+1e-7&&Math.max(...b)>Math.min(...a)+1e-7;
    });
  };
  const listener=error=>errors.push(String(error.message||error));page.on('pageerror',listener);
  page.setDefaultTimeout(6000);page.setDefaultNavigationTimeout(15000);
  async function settle(){
    await page.waitForFunction(()=>window.RealPracticeRuntime.pending.size===0,{},{timeout:8000});
    await page.evaluate(async()=>{await document.fonts.ready;window.RealPracticeQa.render();await new Promise(resolve=>requestAnimationFrame(resolve));});
    await page.waitForFunction(()=>window.RealPracticeRuntime.pending.size===0,{},{timeout:8000});
  }
  async function snapshot(key,variant='main'){
    await settle();
    const raw=await page.evaluate(()=>{
      const qa=window.RealPracticeQa,runtime=window.RealPracticeRuntime,layout=qa.layout(),model=qa.model(),room=qa.practice();
      const measured=layout.nodes.filter(n=>['seat','label','button','choice','tab','portrait'].includes(n.kind)).map(n=>({id:n.id,text:n.text,width:n.width,height:n.height,fontSize:n.fontSize,fontFace:n.fontFace,lines:n.lines||[n.text],lineCount:(n.lines||[n.text]).length,measuredWidths:(n.lines||[n.text]).map(line=>qa.measure(line,n.fontSize||12,n.fontFace||'sans',n.weight||'400'))}));
      return {state:qa.state(),viewport:qa.viewport(),layout,measured,hitRegions:qa.rows(),members:room?.members.map(member=>({...member,avatarCategory:qa.avatarCategory(member.avatarUrl||member.wechatAvatarUrl)})),modelRows:model.rows,modelMeta:{scene:model.scene,page:model.web?.page,document:model.web?.document?.kind,practice:model.web?.practice,scroll:model.scroll},journal:qa.journal(),fonts:runtime.fonts,canvas:{width:document.querySelector('#real-game').width,height:document.querySelector('#real-game').height,cssWidth:document.querySelector('#real-game').getBoundingClientRect().width,cssHeight:document.querySelector('#real-game').getBoundingClientRect().height},loadedImages:runtime.images,badImages:runtime.failedAssets,blockedRequests:runtime.blockedRequests,sourcePackage:runtime.sourcePackage};
    });
    rawResults.push({case:key,variant,...raw});
    const v=raw.viewport,inside=n=>n.x>=-.5&&n.x+n.width<=v.width+.5&&n.y>=Math.max(v.top,n.clipTop??v.top)-.5&&n.y+n.height<=Math.min(v.height-v.bottom,n.clipBottom??v.height-v.bottom)+.5;
    const nodes=raw.layout.nodes,people=nodes.filter(n=>n.kind==='seat'),controls=nodes.filter(n=>['role','treasures','history','practiceSeats','exitPractice','propose','startTeamVote','submitMission','submitVote','rematch','confirmRole','mission-choice:success','mission-choice:fail'].includes(n.id));
    const menu=nodes.filter(n=>n.skin==='core-utility'&&['role','treasures','history','practiceSeats','exitPractice'].includes(n.id));
    const outside=nodes.filter(n=>['seat','label','button','choice','portrait','tab'].includes(n.kind)&&(n.x<-.5||n.x+n.width>v.width+.5)&&!(n.clipLeft!==undefined&&n.clipRight!==undefined&&n.clipLeft>=0&&n.clipRight<=v.width)).map(n=>({id:n.id,x:n.x,width:n.width,right:n.x+n.width,text:n.text}));
    const vertical=raw.measured.filter(n=>n.lines.length>=3&&n.lines.every(line=>[...line.trim()].length===1));
    const overlaps=[];for(let i=0;i<people.length;i++)for(let j=i+1;j<people.length;j++){const a=people[i],b=people[j],w=Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x),h=Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);if(w>1&&h>1)overlaps.push({a:a.id,b:b.id,width:Math.round(w*10)/10,height:Math.round(h*10)/10});}
    const arena=nodes.find(n=>n.id==='arena-frame'),table=nodes.find(n=>n.id==='pantao-table');
    const tablePlayerOverlaps=table?people.filter(p=>Math.min(p.x+p.width,table.x+table.width)-Math.max(p.x,table.x)>.1&&Math.min(p.y+p.height,table.y+table.height)-Math.max(p.y,table.y)>.1).map(p=>p.count):[];
    const tableEntity=arena?.detail?JSON.parse(arena.detail).tableEntity:undefined;
    const entityPolygon=tableEntity?.polygon.map(p=>({x:p.x+arena.x,y:p.y+arena.y}));
    const opaqueTablePlayerOverlaps=entityPolygon?people.filter(p=>entityIntersects(entityPolygon,p)).map(p=>p.count):[];
    const clockwiseSeats=arena?people.map(p=>({seat:p.count,angle:(Math.atan2(p.y+p.height/2-(arena.y+arena.height/2),p.x+p.width/2-(arena.x+arena.width/2))+Math.PI/2+Math.PI*2)%(Math.PI*2)})).sort((a,b)=>a.angle-b.angle).map(p=>p.seat):[];
    return {state:raw.state,viewport:v,arena:arena&&{x:arena.x,y:arena.y,width:arena.width,height:arena.height,detail:arena.detail,screenFraction:arena.height/(v.height-v.top-v.bottom)},table,tablePlayerOverlaps,opaqueTablePlayerOverlaps,entityWidthRatio:tableEntity?.entityWidthRatio,clockwiseSeats,players:people.length,playersInFirstScreen:people.filter(inside).length,members:raw.members?.map(m=>({seat:m.seat,nickname:m.nickname,avatarUrl:m.avatarUrl,category:m.avatarCategory})),controls:controls.map(n=>({id:n.id,text:n.text,x:n.x,y:n.y,width:n.width,height:n.height,firstScreen:inside(n),disabled:n.disabled,lines:n.lines})),mainMenuFirstScreen:menu.length?menu.every(inside):null,mainMenuCount:menu.length,seatSizes:people.map(n=>({id:n.id,width:n.width,height:n.height,role:n.roleText})),overlaps,horizontalOutside:outside,vertical,fonts:raw.fonts,badImages:raw.badImages,blockedRequests:raw.blockedRequests,canvas:raw.canvas,maxScroll:raw.layout.maxScroll};
  }
  try{
    for(const config of configs){
      const{mode,count,width,height}=config,configKey=mode+'-'+count+'p-'+width+'x'+height,boot={case:configKey};
      try{
        await page.setViewportSize({width,height});
        await page.goto(origin+'/@fs'+previewDir+'/index.html?width='+width+'&height='+height+'&seed=2401',{waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>window.RealPracticeQa||window.RealPracticeBootError,{},{timeout:12000});
        const bootError=await page.evaluate(()=>window.RealPracticeBootError);if(bootError)throw Error(bootError);
        await page.evaluate(async mode=>{window.RealPracticeQa.prepare('测试长昵称仙友');await window.RealPracticeQa.action('gameMode:'+mode);},mode);
        await settle();boot.homeScreenshot=out+'/real-'+configKey+'-home.png';await page.screenshot({path:boot.homeScreenshot});
        const home=await snapshot(configKey,'entry');boot.home={viewport:home.viewport,fonts:home.fonts,badImages:home.badImages,blockedRequests:home.blockedRequests};
        boot.start=await page.evaluate(async count=>{
          const qa=window.RealPracticeQa;await qa.action('practice');await qa.action('practiceSettings');
          const options=qa.layout().nodes.filter(row=>row.id.startsWith('count:')).map(row=>row.id);
          if(!options.includes('count:'+count))throw Error('Real settings did not expose count:'+count+'; '+options.join(','));
          await qa.action('count:'+count);return {countOptions:options,selected:qa.model().web.settings.playerCount,state:qa.state()};
        },count);
        if(boot.start.selected!==count)throw Error('Count selection did not reach '+count);
        await settle();boot.setupScreenshot=out+'/real-'+configKey+'-setup.png';await page.screenshot({path:boot.setupScreenshot});
        await page.evaluate(()=>window.RealPracticeQa.action('startPractice'));
        const state=await page.evaluate(()=>window.RealPracticeQa.state());if(state.mode!==mode||state.count!==count)throw Error('Main started a different mode/count: '+JSON.stringify(state));
        boot.initial=await snapshot(configKey,'initial');boot.initialScreenshot=out+'/real-'+configKey+'-initial.png';await page.screenshot({path:boot.initialScreenshot});
      }catch(error){boot.error=String(error.message||error).split('\n')[0];boots.push(boot);continue;}
      boots.push(boot);
      for(const scene of scenes){
        const key=mode+'-'+count+'p-'+scene+'-'+width+'x'+height,result={case:key,visualReview:'pending',screenshot:out+'/real-'+key+'.png'},errorStart=errors.length;
        try{
          result.progress=await page.evaluate(async scene=>{const qa=window.RealPracticeQa,advance=await qa.advance(scene);await qa.perspectiveForStage();return advance;},scene);
          Object.assign(result,await snapshot(key));await page.screenshot({path:result.screenshot});
          if(batch!=='minimal'&&scene==='team_vote'){
            result.voteInteraction=await page.evaluate(async()=>{const qa=window.RealPracticeQa;await qa.action('vote-choice:approve');return {choice:qa.layout().nodes.find(n=>n.id==='vote-choice:approve')?.selected,submitEnabled:!qa.layout().nodes.find(n=>n.id==='submitVote')?.disabled,state:qa.state()};});
            await snapshot(key,'vote-selected');result.voteScreenshot=result.screenshot.replace('.png','-selected.png');await page.screenshot({path:result.voteScreenshot});
            await page.evaluate(()=>window.RealPracticeQa.action('submitVote'));
          }
          if(batch!=='minimal'&&scene==='mission'){
            result.missionInteraction=await page.evaluate(async()=>{const qa=window.RealPracticeQa;await qa.action('mission-choice:fail');return {warning:qa.layout().nodes.find(n=>n.id==='mission-warning')?.text,state:qa.state()};});
            result.warningGeometry=await snapshot(key,'mission-warning');result.warningScreenshot=result.screenshot.replace('.png','-warning.png');await page.screenshot({path:result.warningScreenshot});
            result.missionSelection=await page.evaluate(async()=>{const qa=window.RealPracticeQa;await qa.action('mission-choice:success');return {selected:qa.layout().nodes.find(n=>n.id==='mission-choice:success')?.selected,submitEnabled:!qa.layout().nodes.find(n=>n.id==='submitMission')?.disabled};});
            await page.evaluate(()=>window.RealPracticeQa.action('submitMission'));
          }
        }catch(error){result.error=String(error.message||error).split('\n')[0];try{await page.screenshot({path:result.screenshot});}catch{}}
        result.pageErrors=errors.slice(errorStart);results.push(result);
      }
    }
    try{
      const downloadPromise=page.waitForEvent('download',{timeout:5000});
      await page.evaluate(text=>{const blob=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='real-practice-geometry.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},JSON.stringify({batch,boots,results:rawResults},null,2));
      const download=await downloadPromise;await download.saveAs(out+'/real-'+batch+'-geometry.json');
    }catch(error){results.push({artifactError:String(error.message||error).split('\n')[0]});}
  }finally{page.off('pageerror',listener);}
  const compact=results.map(result=>result.artifactError?result:{
    case:result.case,visualReview:result.visualReview,screenshot:result.screenshot,error:result.error,state:result.state,arena:result.arena,
    players:[result.players,result.playersInFirstScreen],menus:[result.mainMenuCount,result.mainMenuFirstScreen],
    actions:result.controls?.filter(n=>!['role','treasures','history','practiceSeats','exitPractice'].includes(n.id)).map(n=>({id:n.id,bottom:Math.round((n.y+n.height)*10)/10,firstScreen:n.firstScreen,disabled:n.disabled})),
    avatarGroups:result.members?.reduce((counts,member)=>{counts[member.category||'custom']=(counts[member.category||'custom']||0)+1;return counts;},{}),
    overlaps:result.overlaps,tablePlayerOverlaps:result.tablePlayerOverlaps,opaqueTablePlayerOverlaps:result.opaqueTablePlayerOverlaps,entityWidthRatio:result.entityWidthRatio,clockwiseSeats:result.clockwiseSeats,horizontalOutside:result.horizontalOutside,vertical:result.vertical,badImages:result.badImages,blockedRequests:result.blockedRequests,pageErrors:result.pageErrors,
    voteInteraction:result.voteInteraction,missionInteraction:result.missionInteraction,missionSelection:result.missionSelection,
    warningActions:result.warningGeometry?.controls.filter(n=>n.id==='submitMission').map(n=>({id:n.id,bottom:Math.round((n.y+n.height)*10)/10,firstScreen:n.firstScreen})),
    warningScreenshot:result.warningScreenshot
  });
  return {batch,total:configs.length*scenes.length,rawGeometry:out+'/real-'+batch+'-geometry.json',boots,results:params.has('verbose')?results:compact};
}
