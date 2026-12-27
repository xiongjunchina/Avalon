import { BRAWL_ROLE_REGISTRY } from '@avalon/game-core';
import { rolePresenceLabel } from '../../../web/src/setup-roster.js';
import type { ScreenModel } from './widgets.js';
import type { WebLayout, WebNode } from './web-layout.js';
import { textGraphemes, wrapText, type SafeViewport } from './layout.js';
import { BRAWL_PHASE_NAMES, getBrawlTacticalTip } from '../../../web/src/brawl-roles.js';

const roleTitle=(role:typeof BRAWL_ROLE_REGISTRY[string])=>
  [role.title,role.camp==='blue'?'取经仙佛':'混世妖魔',rolePresenceLabel('brawl',role.id)].filter(Boolean).join(' · ');

type Measure=(text:string,size:number,face?:WebNode['fontFace'],weight?:string)=>number;

/** A reading page follows the web guide's chapter rhythm. Paragraphs share one
 * paper surface; only role cards and genuinely actionable controls have boxes. */
export function layoutBrawlGuide(model:ScreenModel,v:SafeViewport,measure:Measure):WebLayout{
  const doc=model.web!.document!,nodes:WebNode[]=[],pad=14,w=v.width-pad*2,top=v.top+6,bottom=v.height-v.bottom-8;
  const add=(kind:WebNode['kind'],id:string,text:string,x:number,y:number,width:number,height:number,extra:Partial<WebNode>={})=>{const n={kind,id,text,x,y,width,height,...extra};nodes.push(n);return n;};
  const button=(id:string,text:string,x:number,y:number,width:number,height=38,extra:Partial<WebNode>={})=>add('button',id,text,x,y,width,height,{skin:'tool-action',fontSize:13,fontFace:'sans',weight:extra.skin==='pill'||extra.skin==='auth-tab'?'500':'600',lines:[text],primary:false,...extra});
  const copy=(id:string,text:string,x:number,y:number,width:number,size=13.5,extra:Partial<WebNode>={})=>{
    const face=extra.fontFace??'sans',lineHeight=extra.lineHeight??21,lines=extra.lines??wrapText(text,width,t=>measure(t,size,face,extra.weight));
    return add('label',id,text,x,y,width,lines.length*lineHeight,{skin:'text',fontFace:face,fontSize:size,lineHeight,lines,align:'left',...extra});
  };
  add('panel','brawl-guide-toolbar','',pad,top,w,38,{skin:'reading-sheet',fixed:true});
  button(model.web!.backId??'back',doc.kind==='art'?'关闭':'返回',pad+4,top+2,40,34,{fixed:true,skin:doc.kind==='art'?'pill':'nav-back'});
  const titleWidth=w-(doc.kind==='art'?62:142);
  const pageTitle=doc.kind==='art'?'神魔法相':!v.menuButton&&measure('仙魔大乱斗 · 识妖谱',18,'display')>titleWidth?'乱斗识妖谱':'仙魔大乱斗 · 识妖谱';
  copy('page-title',pageTitle,pad+50,top+7,titleWidth,18,{fontFace:doc.game?'calligraphy':'display',lineHeight:25,lines:[pageTitle],tone:'gold',fixed:true});
  if(doc.kind!=='art'){
    button('guide:mode:classic','经典',pad+w-88,top+4,40,30,{skin:'pill',fontSize:12,fixed:true});
    button('guide:mode:brawl','乱斗',pad+w-44,top+4,40,30,{skin:'pill',fontSize:12,selected:true,fixed:true});
  }
  let contentTop=top+46,y=contentTop;
  if(doc.kind!=='art'){
    ['rules','roles','config'].forEach((id,i)=>button('guide:'+id,['乱斗规则','三十神魔','人数配置'][i]!,pad+i*(w+6)/3,y,(w-12)/3,34,{skin:'auth-tab',fontSize:12,fixed:true,selected:doc.activeTab===id}));
    y+=42;contentTop=y;
  }
  const paper=add('panel','brawl-reading-paper','',pad,y,w,1,{skin:'reading-sheet'}),ix=pad+14,iw=w-28;
  y+=14;
  const para=(id:string,text:string,size=12.5,lineHeight=18.125)=>{const node=copy(id,text,ix,y,iw,size,{lineHeight});y+=node.height+10;return node;};
  const section=(id:string,eyebrow:string,title:string)=>{
    if(y>contentTop+18){y+=5;add('label','brawl-section-rule:'+id,'',ix,y,iw,1,{skin:'rule'});y+=15;}
    const label=copy('brawl-section-eyebrow:'+id,eyebrow,ix,y,iw,12.5,{tone:'muted',lineHeight:18.125});y+=label.height+4;
    const headline=copy('brawl-section-title:'+id,title,ix,y,iw,16.5,{fontFace:'display',tone:'gold',lineHeight:23.921875});y+=headline.height+10;
  };
  const eyebrow=copy('brawl-guide-eyebrow',doc.kind==='art'?'神魔法相录':doc.activeTab==='roles'?'三十神魔 · 仙佛与群妖':doc.activeTab==='config'?'人数配额 · 固定领军':'取经天机卷 · 身份推理',ix,y,iw,doc.game?10.5:12.5,
    doc.game?{tone:'gold',weight:'600',lineHeight:16}:{tone:'muted',lineHeight:18.125});
  y+=eyebrow.height+8;
  const role=BRAWL_ROLE_REGISTRY[doc.brawlRoleId??''];
  if(role){
    const diameter=Math.min(doc.kind==='art'?280:180,iw),portraitY=y+2;
    add(doc.kind==='art'?'portrait':'button',doc.kind==='art'?'role-large':'guideArt',role.fullName,(v.width-diameter)/2,portraitY,diameter,diameter,{skin:'art-circle',image:'roles/'+role.artPrefix+(doc.kind==='art'?'-640.webp':'-160.webp'),team:role.camp});
    y=portraitY+diameter+12;
    const gallery=doc.kind==='art'&&!doc.game;
    const name=copy('brawl-guide-role-name',role.fullName,ix,y,iw,doc.game?22:gallery?17:20,
      {fontFace:doc.game?'calligraphy':'display',weight:doc.game||gallery?'400':'700',tone:role.camp,lineHeight:gallery?20.4:30,align:'center'});y+=name.height+3;
    const title=copy('brawl-guide-role-title',roleTitle(role),ix,y,iw,12,{tone:'gold',lineHeight:19,align:'center'});y+=title.height+8;
    const motto=copy('brawl-guide-motto',role.motto,ix,y,iw,13,{tone:'muted',lineHeight:20,align:'center'});y+=motto.height+16;
    for(const row of model.rows.filter(r=>r.id!=='guide:roles')){
      if(doc.game)para(row.id,row.text,13.5,21);
      else if(gallery)para(row.id,row.text,13,21.45);
      else para(row.id,row.text,14,22.4);
    }
    if(doc.kind==='art'&&doc.game){button(model.web!.backId??'back','返回真身',ix,y,iw);y+=48;}
    else if(doc.kind==='art'){button('guideArtPrev','上一位',ix,y,(iw-8)/2);button('guideArtNext','下一位',ix+(iw+8)/2,y,(iw-8)/2);y+=48;}
    else{button('guide:roles','返回三十神魔图鉴',ix,y,44,44,{skin:'nav-back'});y+=48;}
  }else if(doc.activeTab==='roles'){
    section('roles','01 / 神魔图鉴','本命法宝与取经心法');
    para('brawl-role-guide-intro','人物介绍是通用规则，不显示本局谁拿到什么身份。点击角色名，可查看完整法相与神通说明。',12,18);
    for(const r of Object.values(BRAWL_ROLE_REGISTRY)){
      const start=y,frame=add('panel','guide-role-frame:'+r.id,'',ix,y,iw,1,{skin:r.camp==='blue'?'guide-victory-blue':'guide-victory-red',team:r.camp});
      add('portrait','guide-role-portrait:'+r.id,'',ix+10,y+12,48,48,{skin:'avatar',image:'roles/'+r.artPrefix+'-160.webp',team:r.camp});
      // Keep the classic name size. Break at the title/name separator on narrow cards.
      const nameWidth=measure(r.fullName,18,'display','600')+textGraphemes(r.fullName).length-1;
      const lines=nameWidth>iw-100?r.fullName.split(' · '):[r.fullName];
      const nameHeight=30+(lines.length-1)*20.6875;
      button('guide-role:brawl:'+r.id,r.fullName,ix+70,y+10,iw-80,nameHeight,
        {fontFace:'display',fontSize:18,letterSpacing:1,lineHeight:20.6875,lines,tone:r.camp});
      const title=copy('guide-role-title:'+r.id,roleTitle(r),ix+70,y+16+nameHeight,iw-80,10.5,{tone:'muted',weight:'600',lineHeight:17.640625});
      y=Math.max(start+80,title.y+title.height+8);
      for(const [kind,text] of [
        ['timing','施法时机：'+(BRAWL_PHASE_NAMES[r.skill.triggerPhase]??r.skill.triggerPhase)+' · '+(r.skill.actionType==='passive'?'常驻被动':'整局限用 1 次')],
        ['ability','【'+r.skill.skillName+'】'+r.skill.description],
        ['tip','嘻游战术：'+getBrawlTacticalTip(r.id)],
      ]){const node=copy('guide-role-'+kind+':'+r.id,text!,ix+10,y,iw-20,12.5,{lineHeight:17.25});y+=node.height+7;}
      frame.height=y-start+4;y+=16;
    }
  }else{
    const groups=doc.activeTab==='config'?[
      {id:'config',eyebrow:'01 / 人数配额',title:'5–12人，固定领军与天机盲盒',ids:model.rows.map(row=>row.id)},
    ]:[
      {id:'win',eyebrow:'01 / 胜负与身份',title:'五难取经，真假相争',ids:['guide:win','guide:role','guide:design']},
      {id:'team',eyebrow:'02 / 组队与出征',title:'领队点将，众仙论道',ids:['guide:team','guide:force','guide:mission','guide:host']},
      {id:'ordeals',eyebrow:'03 / 奇劫与军令',title:'奇劫变局，法宝破局',ids:['guide:wager','guide:ordeals',...model.rows.filter(row=>row.id.startsWith('guide:ordeal:')).map(row=>row.id)]},
      {id:'privacy',eyebrow:'04 / 公法与私密',title:'公屏知法，终局见真',ids:['guide:privacy']},
    ];
    const rendered=new Set<string>();
    if(doc.activeTab==='rules'){
      const jw=(iw-18)/4;
      groups.forEach((group,gi)=>button('guide-jump:brawl-section-title:'+group.id,['胜负','组队','奇劫','公法'][gi]!,ix+gi*(jw+6),y,jw,28,{skin:'pill',fontSize:12}));
      y+=36;
    }
    for(const group of groups){section(group.id,group.eyebrow,group.title);for(const id of group.ids){const row=model.rows.find(item=>item.id===id);if(row){para(row.id,row.text);rendered.add(row.id);}}}
    for(const row of model.rows)if(!rendered.has(row.id))para(row.id,row.text);
  }
  paper.height=y-paper.y+4;y+=12;
  const maxScroll=Math.max(0,y-bottom),scroll=Math.min(maxScroll,Math.max(0,model.scroll??0));
  for(const node of nodes)if(!node.fixed){node.y-=scroll;node.clipTop=contentTop;node.clipBottom=bottom;}
  return {nodes,maxScroll,contentTop,contentBottom:bottom};
}
