async (page, artifacts = {}) => {
  // Open the builder's /@fs preview URL, or use run-browser-check.mjs for AVALON_ARTIFACTS_DIR.
  const previewUrl = new URL(page.url().startsWith('http:') ? page.url() : 'http://127.0.0.1:6099/');
  const previewDir = artifacts.previewDirectory || (previewUrl.pathname.startsWith('/@fs/') ? decodeURIComponent(previewUrl.pathname.slice(4)).replace(/\/[^/]*$/, '') : '/tmp/avalon-artifacts/previews/ui-remediation');
  const artifactOut = artifacts.directory ? await artifacts.directory('ui/verify-native-remediation') : '/tmp/avalon-artifacts/ui/verify-native-remediation-' + Date.now();
  const origin='http://127.0.0.1:6099',out=artifactOut;
  const params=new URL(page.url().startsWith(origin)?page.url():origin).searchParams;
  const batch=params.get('batch')||'core',onlyScenes=params.get('scenes')?.split(','),seven=params.has('seven');
  await page.route('**/qa-native',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#fefcf5}canvas{display:block}</style><canvas id="c"></canvas>'}));
  await page.goto(origin+'/qa-native');
  const fixtures=await page.evaluate(async previewDir=>await (await fetch('/@fs'+previewDir+'/fixtures.json')).json(),previewDir);
  const {sourcePackage}=await page.evaluate(async previewDir=>await (await fetch('/@fs'+previewDir+'/preview-info.json')).json(),previewDir);
  await page.addScriptTag({url:origin+'/@fs'+previewDir+'/canvas.js'});
  await page.evaluate(async ({origin,sourcePackage})=>{
    const A=window.UiPreview,families={};
    for(const name of ['calligraphy','sans']){const font=new FontFace('Packaged-'+name,`url(${origin}/@fs${sourcePackage}/art/fonts/${name}.ttf)`);document.fonts.add(await font.load());families['art/fonts/'+name+'.ttf']='Packaged-'+name;}
    A.installWebFonts({loadFont:path=>families[path]});
    let pending=0,queued=false;window.failedAssets=[];
    const setter=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src').set;
    window.qaArtwork=A.createArtwork({createImage:()=>{const i=new Image();pending++;i.addEventListener('load',()=>{pending--;window.pendingImages=pending;});i.addEventListener('error',()=>{pending--;window.pendingImages=pending;window.failedAssets.push(i.dataset.assetPath);});Object.defineProperty(i,'src',{set(path){i.dataset.assetPath=path;setter.call(i,path.startsWith('art/')?origin+'/@fs'+sourcePackage+'/'+path:path);}});return i;}},()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;window.paintNative?.();});}});
    window.paintNative=()=>{if(!window.nativeModel)return;window.nativeHits=A.renderScreen(window.nativeModel,document.querySelector('canvas'),window.nativeViewport,window.qaArtwork);window.nativeLayout=A.layoutWebScreen(window.nativeModel,window.nativeViewport);window.pendingImages=pending;};
    window.setNativeCase=async(f,scene,width,height)=>{
      const v={width,height,top:width<700?88:24,bottom:width<700?34:24},canvas=document.querySelector('canvas');canvas.width=width;canvas.height=height;window.nativeViewport=v;
      const ui={privateRoleVisible:false,ballotVisible:false,selectedIds:[]};let model,panel;
      if(scene==='home'){model=A.entryScreen(f.user);model.web.settings=f.room.settings;}
      else if(scene==='setup'){model=A.settingsScreen(f.room.settings);model.web.document.activeTab='setup';model.rows.push({id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'});}
      else if(scene==='waiting')model=A.lobbyScreen(f.room,f.user);
      else if(scene==='guide'||scene==='roles')model=A.guideScreen(undefined,scene==='guide'?'rules':'roles',false,false,0,f.mode==='brawl');
      else if(['friends','direct','profile','replay','sound'].includes(scene)){
        const api={statistics:async()=>f.playerData.stats,friends:async()=>({friends:f.playerData.friends}),directChat:async()=>({messages:[{id:'msg1',senderId:f.playerData.friends[0].id,receiverId:f.user.id,message:'下次一起玩，先看看这一局的真实复盘。',isSelf:false,createdAt:'2026-12-01T00:00:00Z'}]})};
        panel=new A.PlayerPanel(api,f.user);
        if(scene==='profile'){await panel.open('account');await panel.handle('profileToggle',async()=>undefined);model=panel.model();}
        else if(scene==='friends'||scene==='direct'){await panel.open('friends');await panel.handle('friendTab:friends',async()=>undefined);if(scene==='direct')await panel.handle('friend:'+f.playerData.friends[0].id,async()=>undefined);model=panel.model();}
        else if(scene==='replay')model={title:'对局复盘',rows:[],web:{page:'sheet',background:'dawn',document:{kind:'replay',replay:f.replay,user:f.user}}};
        else model={title:'声音设置',rows:[],web:{page:'sheet',document:{kind:'sound',modal:true,soundPreferences:{music:false,effects:true}}}};
      }else{
        if(scene==='identity'||scene==='treasures'){ui.overlay=scene;ui.privateRoleVisible=true;}
        if(scene==='vote'){ui.overlay='vote';ui.voteChoice=true;}
        if(scene==='report'){ui.overlay='report';ui.reportMission=4;}
        if(scene==='warning')A.handleGameOverlay(ui,f.room,'mission-choice:fail',f.user.id);
        model=A.gameScreen(f.room,f.user,ui);
      }
      if(scene==='waiting'||['game','mission','warning','result','vote','identity','treasures','report'].includes(scene)){
        model.web.voice={joined:false,connecting:false,muted:true,deafened:false,members:0,speakers:0,players:{}};
      }
      window.nativeFixture=f;window.nativeUi=ui;window.nativePanel=panel;window.nativeModel=model;window.nativeScene=scene;window.paintNative();
    };
    window.nativeAction=async id=>{
      if(window.nativePanel){await window.nativePanel.handle(id,async()=>undefined);window.nativeModel=window.nativePanel.model();}
      else {A.handleGameOverlay(window.nativeUi,window.nativeFixture.room,id,window.nativeFixture.user.id);window.nativeModel=A.gameScreen(window.nativeFixture.room,window.nativeFixture.user,window.nativeUi);}
      window.paintNative();
    };
  },{origin,sourcePackage});
  const coreScenes=['home','setup','waiting','game','vote','mission','warning','result'];
  const secondaryScenes=['identity','treasures','guide','roles','friends','direct','profile','replay','sound','report'];
  const sizes=batch==='short'?[[393,650],[393,700]]:batch==='secondary'?[[393,844],[1280,800]]:[[320,568],[393,844],[430,932],[1280,800],[1440,900]];
  const scenes=onlyScenes??(batch==='secondary'?secondaryScenes:coreScenes),results=[];
  for(const mode of ['classic','brawl'])for(const [width,height]of sizes)for(const scene of scenes){
    const result={case:`${mode}/${scene}/${width}x${height}${seven?'/seven':''}`,visualReview:'pending',screenshot:`${out}/native-${mode}-${scene}-${width}x${height}${seven?'-seven':''}.png`};
    try{
      await page.setViewportSize({width,height});
      const f=structuredClone(fixtures[mode+':'+scene]);
      if(seven&&scene==='replay'){f.replay.rounds[0].team=f.replay.players.slice(0,7).map(p=>p.id);}
      await page.evaluate(async ({f,scene,width,height})=>window.setNativeCase(f,scene,width,height),{f,scene,width,height});
      await page.waitForFunction(()=>window.pendingImages===0,{},{timeout:6000});
      await page.evaluate(()=>window.paintNative());
      result.geometry=await page.evaluate(()=>{
        const {nodes,contentTop,contentBottom,maxScroll}=window.nativeLayout,v=window.nativeViewport;
        const controls=nodes.filter(n=>n.kind==='button'&&['role','treasures','history','guide','abort','submitMission','submitVote','propose','ready','start','practice','createRoom','startPractice','rematch','leave'].includes(n.id));
        const visible=n=>n.y>=Math.max(v.top,n.clipTop??v.top)&&n.y+n.height<=Math.min(v.height-v.bottom,n.clipBottom??v.height-v.bottom);
        const control=controls.map(n=>({id:n.id,text:n.text,width:n.width,top:n.y,bottom:n.y+n.height,firstScreen:visible(n)}));
        const people=nodes.filter(n=>n.kind==='seat');
        const outside=nodes.filter(n=>n.width<0||n.x<-.5||n.x+n.width>v.width+.5).map(n=>({id:n.id,width:n.width,x:n.x,right:n.x+n.width}));
        const vertical=nodes.filter(n=>n.kind==='label'&&n.lines?.length>=3&&n.lines.every(l=>[...l.trim()].length===1)).map(n=>({id:n.id,text:n.text,width:n.width}));
        const name=nodes.find(n=>n.id==='direct-name');
        return {contentTop,contentBottom,maxScroll,control,people:people.length,peopleInFirstScreen:people.filter(visible).length,outside,vertical,directName:name?{width:name.width,lines:name.lines}:undefined,badImages:window.failedAssets};
      });
      await page.screenshot({path:result.screenshot});
      if(scene==='mission'){
        await page.evaluate(()=>window.nativeAction('mission-choice:success'));
        result.interaction=await page.evaluate(()=>({selected:window.nativeUi.missionChoice===true,submitEnabled:!window.nativeLayout.nodes.find(n=>n.id==='submitMission')?.disabled}));
      }
      if(scene==='vote'){
        await page.evaluate(()=>window.nativeAction('vote-choice:reject'));
        result.interaction=await page.evaluate(()=>({selected:window.nativeUi.voteChoice===false,submitEnabled:!window.nativeLayout.nodes.find(n=>n.id==='submitVote')?.disabled}));
      }
      if(scene==='identity'||scene==='treasures'){
        if(scene==='identity'){
          await page.evaluate(()=>{window.nativeModel.scroll=window.nativeLayout.maxScroll;window.paintNative();});
          await page.screenshot({path:result.screenshot.replace('.png','-scrolled.png')});
          await page.evaluate(()=>window.nativeAction('identityArt'));
          await page.waitForFunction(()=>window.pendingImages===0,{},{timeout:6000});await page.evaluate(()=>window.paintNative());
          result.art=await page.evaluate(()=>({image:window.nativeLayout.nodes.find(n=>n.id==='role-large')?.image,roleId:window.nativeModel.web.document?.brawlRoleId}));
          await page.screenshot({path:result.screenshot.replace('.png','-art.png')});
          await page.evaluate(()=>window.nativeAction('overlayClose'));
          result.artReturned=await page.evaluate(()=>window.nativeUi.overlay==='identity');
        }
        await page.evaluate(()=>window.nativeAction('overlayClose'));
        result.closed=await page.evaluate(()=>!window.nativeModel.web.document?.modal);
      }
      if(scene==='profile'){
        await page.evaluate(()=>window.nativeAction('profile:category:beasts'));
        result.avatarCategory=await page.evaluate(()=>({selected:window.nativeLayout.nodes.find(n=>n.id==='profile:category:beasts')?.selected,choices:window.nativeLayout.nodes.filter(n=>n.id.startsWith('profile:builtin:')).length}));
      }
      if(scene==='roles'||scene==='replay'||scene==='guide'){
        await page.evaluate(()=>{window.nativeModel.scroll=window.nativeLayout.maxScroll;window.paintNative();});
        await page.waitForFunction(()=>window.pendingImages===0,{},{timeout:6000});await page.evaluate(()=>window.paintNative());
        await page.screenshot({path:result.screenshot.replace('.png','-scrolled.png')});
      }
    }catch(error){result.error=String(error.message||error);}
    results.push(result);
  }
  return {batch,total:results.length,results};
}
