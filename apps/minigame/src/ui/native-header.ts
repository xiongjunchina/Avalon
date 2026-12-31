import type {SafeViewport} from './layout.js';
import type {ScreenModel} from './widgets.js';
import type {WebLayout} from './web-layout.js';
import {measureWebText} from './web-document-layout.js';

/** WeChat Mini Games can render an extra ~32pt circular platform icon immediately
 * to the left of the capsule that getMenuButtonBoundingClientRect() omits. */
export const NATIVE_CAPSULE_EXTRA_LEFT = 48;

export function nativeNavigation(v:SafeViewport){
  const menu=v.menuButton;
  if(!menu||menu.left>=v.width)return undefined;
  const top=Math.max(v.top,menu.top),height=Math.max(32,menu.height);
  return {top,height,right:menu.left-8,bodyTop:Math.max(menu.bottom,top+height)+8};
}

/** Reuse the native navigation row for simple left-aligned titles; place headers
 * with right-hand actions cleanly below the capsule row so WeChat platform badges
 * next to the capsule never cover interactive buttons. */
export function alignDocumentHeader(model:ScreenModel,v:SafeViewport,layout:WebLayout){
  const nav=nativeNavigation(v),doc=model.web?.document;
  if(!nav||!doc)return layout;
  const nodes=layout.nodes,left=Math.max(12,(v.width-720)/2+12),right=Math.min(nav.right,left+696);
  const pageRight=Math.min(nav.right-NATIVE_CAPSULE_EXTRA_LEFT,left+696);
  const fullRight=Math.min(v.width-12,left+696);
  const title=(node:WebLayout['nodes'][number],text:string,width:number,size=18)=>{
    // Renderers use pre-wrapped lines when present, so text and lines must agree.
    Object.assign(node,{text,lines:[text],width,fontSize:size,lineHeight:32,height:32,fixed:true});
  };
  const frame=(id='native-nav-surface',y=nav.top,frameRight=pageRight)=>{
    const panel=nodes.find(n=>n.id===id);
    const bounds={x:left,y:Math.max(v.top,y-3),width:frameRight-left,height:38,skin:'reading-sheet',fixed:true};
    if(panel)Object.assign(panel,bounds);
    else nodes.unshift({id,kind:'panel',text:'',...bounds});
  };
  if(doc.kind==='settings'&&doc.activeTab==='setup'){
    const back=nodes.find(n=>n.id==='cancelSettings'),heading=nodes.find(n=>n.id==='setup-title');
    if(back&&heading){
      const oldScroll=Math.max(0,Math.min(model.scroll??0,layout.maxScroll));
      const barY=nav.bodyTop,bodyStart=barY+40;
      for(const n of nodes)if(!n.fixed)n.y+=oldScroll;
      frame('native-nav-surface',barY,fullRight);
      Object.assign(back,{x:left+6,y:barY,width:32,height:32,fixed:true});
      const titleW=fullRight-left-128,compact=titleW<100?'创建房间':heading.text;
      Object.assign(heading,{x:left+46,y:barY,width:Math.max(64,titleW),height:32,fontSize:titleW<100?16:18,text:compact,lines:[compact],lineHeight:32,fixed:true});
      for(const [id,x,width] of [['sound',fullRight-72,32],['guide',fullRight-36,36]] as const){const button=nodes.find(n=>n.id===id);if(button)Object.assign(button,{x,y:barY,width,height:32,fixed:true});}
      const headerIds=new Set(['native-nav-surface','cancelSettings','setup-title','sound','guide']);
      const body=nodes.filter(n=>!headerIds.has(n.id)&&!n.fixed);
      const first=body.length?Math.min(...body.map(n=>n.y)):bodyStart;
      const shift=bodyStart-first;
      for(const n of body){n.y+=shift;n.clipTop=bodyStart;}
      layout.contentTop=bodyStart;
      layout.maxScroll=Math.max(0,layout.maxScroll+shift);
      const scroll=Math.max(0,Math.min(model.scroll??0,layout.maxScroll));
      for(const n of nodes)if(!n.fixed)n.y-=scroll;
    }
  }else if(!doc.modal||doc.brawlMode&&doc.kind==='art'){
    const commonGuide=doc.kind==='guide'||doc.kind==='guide-role'&&!doc.brawlMode;
    // LayoutDocument has already applied scroll. Recover the unscrolled geometry
    // before deciding which nodes belong below the native row; otherwise tab
    // positions and maxScroll change as paragraphs cross the top boundary.
    const oldScroll=Math.max(0,Math.min(model.scroll??0,layout.maxScroll));
    for(const n of nodes)if(!n.fixed)n.y+=oldScroll;else if(commonGuide)n.y+=Math.min(oldScroll,14);
    let heading=nodes.find(n=>n.id==='page-title'||n.id==='guide-title');
    if(commonGuide&&!heading){heading={id:'guide-title',kind:'label',skin:'text',text:doc.brawlMode?'仙魔大乱斗 · 识妖谱':'嘻游识妖谱',x:left+46,y:nav.top,width:pageRight-left-50,height:32,fontFace:'display',fontSize:18,align:'left',tone:'gold',fixed:true};nodes.push(heading);}
    const back=nodes.find(n=>n.kind==='button'&&(n.id===model.web?.backId||n.id==='back'||n.id==='guideClose'));
    if(heading&&back){
      const oldHeadingY=heading.y,headerId=commonGuide?'guide-toolbar':doc.brawlMode?'brawl-guide-toolbar':'native-nav-surface';
      frame(headerId);Object.assign(back,{x:left+6,y:nav.top,width:32,height:32,fixed:true});
      const headingW=pageRight-left-50,size=v.width<360?16:18;
      let copy=heading.text;
      if(copy.includes('仙魔大乱斗')&&measureWebText(copy,size,heading.fontFace,heading.weight)>headingW)copy='乱斗识妖谱';
      Object.assign(heading,{x:left+46,y:nav.top});title(heading,copy,headingW,size);
      if(commonGuide){
        const tabs=['guide:rules','guide:roles','guide:chapters','guide:directory'].map(id=>nodes.find(n=>n.fixed&&n.id===id)!),inner=Math.min(696,v.width-24),unit=(inner-18)/5;
        let at=left;
        tabs.forEach((n,i)=>{if(!n)return;const width=unit*(i===2?2:1);Object.assign(n,{x:at,y:nav.bodyTop,width,height:34,lines:undefined,fontSize:12,fixed:true});at+=width+6;});
        const body=nodes.filter(n=>!n.fixed),first=body.length?Math.min(...body.map(n=>n.y)):nav.bodyTop+42,shift=nav.bodyTop+42-first;
        for(const n of body){n.y+=shift;n.clipTop=nav.bodyTop+42;}
        const menu=nodes.find(n=>n.id==='guide-chapter-menu');
        if(menu){const shift=nav.bodyTop+38-menu.y;for(const n of nodes.filter(n=>n===menu||n.fixed&&n.id.startsWith('guide-jump:')))n.y+=shift;}
        layout.contentTop=nav.bodyTop+42;layout.maxScroll=Math.max(0,layout.maxScroll+shift);
      }else{
        const body=nodes.filter(n=>n!==heading&&n!==back&&n.id!==headerId&&n.y>=nav.bodyTop);
        const content=doc.brawlMode?nodes.filter(n=>n!==heading&&n!==back&&n.id!==headerId):body;
        const first=content.length?Math.min(...content.map(n=>n.y)):nav.bodyTop;
        const shift=doc.brawlMode?nav.bodyTop-first:-Math.max(0,Math.min(oldHeadingY-nav.top,first-nav.bodyTop));
        for(const n of content)n.y+=shift;
        // The mode selector can no longer share the title row with the system capsule.
        if(doc.brawlMode&&doc.kind!=='art'){
          const width=(fullRight-left-8)/2;
          const modes=nodes.filter(n=>n.id.startsWith('guide:mode:'));
          modes.forEach((n,i)=>{
            const text=n.id==='guide:mode:classic'?'经典模式':'仙魔大乱斗';
            Object.assign(n,{x:left+i*(width+8),width,text,lines:[text],fontSize:12});
          });
        }
        layout.contentTop=Math.max(nav.bodyTop,layout.contentTop+shift);layout.maxScroll=Math.max(0,layout.maxScroll+shift);
        for(const n of nodes)if(!n.fixed)n.clipTop=Math.max(layout.contentTop,n.clipTop===undefined?layout.contentTop:n.clipTop+shift);
      }
    }
    const scroll=Math.max(0,Math.min(model.scroll??0,layout.maxScroll));
    for(const n of nodes)if(!n.fixed)n.y-=scroll;
  }else{
    const title=nodes.find(n=>n.id==='dialog-title'||n.id==='practice-seats-title'),back=nodes.find(n=>n.fixed&&n.kind==='button'&&n.id===(model.web?.backId??'back'));
    if(title&&back&&back.y<nav.bodyTop&&back.x+back.width>nav.right){
      const x=Math.max(left,title.x),copy=title.text;
      const panel=nodes.find(n=>n.id==='dialog-frame');
      const padTop=12,targetY=panel?Math.max(v.top+4,Math.min(panel.y,nav.top-padTop)):nav.top,btnY=targetY+padTop;
      if(panel&&panel.y>targetY){panel.height+=panel.y-targetY;panel.y=targetY;}
      Object.assign(back,{x,y:btnY,width:32,height:32,skin:'nav-back'});
      Object.assign(title,{x:x+42,y:btnY,width:Math.max(60,right-x-42),fontSize:18,height:32,lineHeight:32,lines:[copy]});
      const rule=nodes.find(n=>n.fixed&&n.id==='dialog-rule');
      if(rule)rule.y=Math.max(rule.y,btnY+32+8);
    }
  }
  return layout;
}
