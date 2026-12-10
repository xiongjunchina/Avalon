// Offline Canvas evidence for setup C only. No API/DB is contacted.
import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join,resolve,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=process.cwd(),out=join(root,'docs/setup-select-20261210/mini');await mkdir(out,{recursive:true});
const beforeRef='8f39cdfb950e464ab31ac7999d7e1bfee81554cc';
const modulePath=process.env.MINIGAME_PLAYWRIGHT_PATH;if(!modulePath)throw Error('Set MINIGAME_PLAYWRIGHT_PATH to an available Playwright index.mjs; do not install dependencies.');
const {chromium}=await import(pathToFileURL(modulePath).href);
const entry=`export {setWebFonts,configureDocumentMetrics} from './apps/minigame/src/ui/web-render.ts';export {renderScreen} from './apps/minigame/src/ui/widgets.ts';export {measureWebText} from './apps/minigame/src/ui/web-document-layout.ts';export {layoutWebScreen} from './apps/minigame/src/ui/web-layout.ts';export {settingsScreen} from './apps/minigame/src/screens/settings.ts';export {defaultSettings,defaultBrawlSettings} from './packages/contracts/src/index.ts';`;
async function bundle(before=false){return (await build({stdin:{contents:entry,resolveDir:root},bundle:true,format:'iife',globalName:'SetupPreview',write:false,logLevel:'silent',plugins:before?[{name:'read-only-before',setup(b){b.onLoad({filter:/web-(document-layout|render)\.ts$/},async args=>({contents:execFileSync('git',['show',beforeRef+':'+relative(root,args.path)],{encoding:'utf8'}),loader:'ts'}));}}]:[]})).outputFiles[0].text;}
const assets={};
for(const [logical,path] of [['home/duel-mobile.jpg','art/home/duel-mobile.jpg'],['home/brawl-duel-mobile.jpg','art/home/brawl-duel-mobile.jpg'],...['merlin','percival','guinevere','bailong-loyal','morgana','assassin','mordred','minion-yutu','oberon','brawl-guanyin','brawl-huangmei'].map(k=>['roles/'+k+'-160.webp','art/roles/'+k+'-160.jpg'])])assets[logical]='data:image/jpeg;base64,'+(await readFile(join(root,'dist/minigame',path))).toString('base64');
const fonts={};for(const name of ['sans','calligraphy','display','sans700','homeInterface'])fonts[name]='data:font/ttf;base64,'+(await readFile(join(root,'dist/minigame',name==='sans'||name==='calligraphy'?'art/fonts':'web-fonts',name+'.ttf'))).toString('base64');
const browser=await chromium.launch({headless:true,executablePath:process.env.MINIGAME_CHROMIUM_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const reports=[];
try{
 for(const before of [true,false])for(const width of before?[393]:[320,393,1280]){
  const height=width===320?568:width===1280?800:844,p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.setContent('<style>body{margin:0}</style><canvas id="screen"></canvas>');
  await p.evaluate(async fonts=>{for(const [name,data] of Object.entries(fonts)){const face=new FontFace('Packaged-'+name,'url('+data+')');document.fonts.add(await face.load());}},fonts);
  await p.addScriptTag({content:await bundle(before)});
  for(const brawl of width===393?[false,true]:[false])for(const tab of ['rules']){
   const result=await p.evaluate(async({width,height,fonts,assets,brawl,tab})=>{
    const app=SetupPreview,canvas=document.querySelector('canvas');canvas.width=width;canvas.height=height;
    app.setWebFonts(Object.fromEntries(Object.keys(fonts).map(n=>[n,'Packaged-'+n])));app.configureDocumentMetrics(canvas);
    const cache=new Map();await Promise.all(Object.entries(assets).map(async([key,value])=>{const image=new Image();image.src=value;await image.decode();cache.set(key,image);}));
    const settings={...(brawl?app.defaultBrawlSettings:app.defaultSettings),playerCount:12,captainMode:'random_order',rejectionScope:width===320?'mission':'game',earlyAssassinationEnabled:true,rolePreferenceEnabled:brawl};
    const model=app.settingsScreen(settings);model.web.document.activeTab='setup';model.web.document.setupTab=tab;
    model.rows.push({id:'createRoom',text:'创建房间'},{id:'startPractice',text:'单人试玩'},{id:'chooseDedicated',text:'普通房 · 随机房号'},{id:'creationPassword',text:'入房密码：不设置'});
    const native=width<500,viewport={width,height,top:native?44:88,bottom:34,...(native?{menuButton:{left:width-100,right:width-12,top:44,bottom:76,width:88,height:32}}:{})};
    const layout=app.layoutWebScreen(model,viewport);app.renderScreen(model,canvas,viewport,{get:name=>cache.get(name)},layout);
    globalThis.currentRender={model,viewport,cache};
    const fieldFit=layout.nodes.filter(n=>n.skin==='setup-c-field').map(n=>{const size=n.fontSize??13,labelWidth=app.measureWebText(n.text,size,'sans','600'),fieldWidth=Math.min(246,n.width-labelWidth-8),textWidth=fieldWidth-50,options=n.id==='captainMode'?['按座位循环','开局打乱一次，整局循环']:['全局累计，5次判负','每难累计，5次判负'];return {id:n.id,value:n.detail,fontSize:size,weight:'600',labelWidth,fieldWidth,textWidth,options:options.map(text=>({text,width:app.measureWebText(text,size,'sans','600'),fits:app.measureWebText(text,size,'sans','600')<=textWidth}))};});
    const bad=layout.nodes.filter(n=>n.x<-.1||n.x+n.width>width+.1).map(n=>n.id);
    return {fieldFit,maxScroll:layout.maxScroll,contentTop:layout.contentTop,contentBottom:layout.contentBottom,nodes:layout.nodes.map(n=>({id:n.id,text:n.text,detail:n.detail,x:n.x,y:n.y,width:n.width,height:n.height,skin:n.skin,fontSize:n.fontSize,weight:n.weight,tone:n.tone,selected:n.selected})),bad,fontStatus:document.fonts.status};
   },{width,height,fonts,assets,brawl,tab});
   const name=(before?'before':'after')+'-'+(brawl?'brawl':'classic')+'-'+tab+'-'+width;await p.screenshot({path:join(out,name+'.png')});
   if(!before&&result.maxScroll>0){await p.evaluate(()=>{const s=currentRender;s.model.scroll=SetupPreview.layoutWebScreen(s.model,s.viewport).maxScroll;SetupPreview.renderScreen(s.model,document.querySelector('canvas'),s.viewport,{get:n=>s.cache.get(n)});});await p.screenshot({path:join(out,name+'-bottom.png')});}
   reports.push({before,width,height,brawl,tab,...result,errors});
  }
  await p.close();
 }
 await writeFile(join(out,'canvas-results.json'),JSON.stringify(reports,null,2));
 console.log(JSON.stringify(reports.map(({before,width,brawl,tab,maxScroll,bad,errors})=>({before,width,brawl,tab,maxScroll,bad,errors})),null,2));
}finally{await browser.close();}
