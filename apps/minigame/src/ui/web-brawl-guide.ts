import { BRAWL_ROLE_REGISTRY } from '@avalon/game-core';
import type { ScreenModel } from './widgets.js';
import type { WebLayout, WebNode } from './web-layout.js';
import { wrapText, type SafeViewport } from './layout.js';
import { BRAWL_PHASE_NAMES, getBrawlTacticalTip } from '../../../web/src/brawl-roles.js';

type Measure=(text:string,size:number,face?:WebNode['fontFace'],weight?:string)=>number;

/** Reuses the existing Canvas cards and touch regions, with no React or DOM dependency. */
export function layoutBrawlGuide(model:ScreenModel,v:SafeViewport,measure:Measure):WebLayout{
  const doc=model.web!.document!,nodes:WebNode[]=[],pad=16,w=v.width-pad*2,top=v.top+8,bottom=v.height-v.bottom-8;
  const add=(kind:WebNode['kind'],id:string,text:string,x:number,y:number,width:number,height:number,extra:Partial<WebNode>={})=>{const n={kind,id,text,x,y,width,height,...extra};nodes.push(n);return n;};
  const button=(id:string,text:string,x:number,y:number,width:number,height=38,extra:Partial<WebNode>={})=>add('button',id,text,x,y,width,height,{skin:'pill',fontSize:13,...extra});
  const para=(id:string,text:string,y:number,size=14)=>{const lines=wrapText(text,w-24,t=>measure(t,size,'sans'));const height=lines.length*(size*1.6)+24;add('panel',id+':frame','',pad,y,w,height,{skin:'card'});add('label',id,text,pad+12,y+12,w-24,height-24,{skin:'text',fontSize:size,lineHeight:size*1.6,lines,align:'left'});return y+height+10;};
  button(model.web!.backId??'back',doc.kind==='art'?'关闭':'返回',pad,top,58,36,{fixed:true});
  add('label','page-title',doc.kind==='art'?'神魔法相':'仙魔大乱斗 · 识妖谱',pad+66,top,v.width-pad*2-66,36,{skin:'text',fontFace:'display',fontSize:v.width<360?17:19,align:'center',tone:'gold',fixed:true});
  let contentTop=top+48,y=contentTop;
  if(doc.kind!=='art'){
    ['rules','roles','config'].forEach((id,i)=>button('guide:'+id,['乱斗规则','三十神魔','人数配置'][i]!,pad+i*(w+6)/3,y,(w-12)/3,36,{fixed:true,selected:doc.activeTab===id}));
    y+=48;contentTop=y;
  }
  const role=BRAWL_ROLE_REGISTRY[doc.brawlRoleId??''];
  if(role){
    const diameter=Math.min(doc.kind==='art'?280:190,w-24),portraitY=y+8;
    add(doc.kind==='art'?'portrait':'button',doc.kind==='art'?'role-large':'guideArt',role.fullName,(v.width-diameter)/2,portraitY,diameter,diameter,{skin:'art-circle',image:'roles/'+role.artPrefix+'-160.webp',team:role.camp});
    y=portraitY+diameter+14;
    y=para('brawl-guide-role-name',role.fullName+' · '+role.title,y,17);
    y=para('brawl-guide-motto',role.motto,y);
    for(const row of model.rows.filter(r=>r.id!=='guide:roles'))y=para(row.id,row.text,y);
    if(doc.kind==='art'&&doc.game){
      button(model.web!.backId??'back','返回真身',pad,y,w);y+=48;
    }else if(doc.kind==='art'){
      button('guideArtPrev','上一位',pad,y,(w-8)/2);button('guideArtNext','下一位',pad+(w+8)/2,y,(w-8)/2);y+=48;
    }else{button('guide:roles','返回三十神魔图鉴',pad,y,w);y+=48;}
  }else if(doc.activeTab==='roles'){
    const roles=Object.values(BRAWL_ROLE_REGISTRY);
    for(const r of roles){
      const start=y,frame=add('panel','guide-role-frame:'+r.id,'',pad,y,w,1,{skin:'card',team:r.camp});
      add('portrait','guide-role-portrait:'+r.id,'',pad+12,y+12,60,60,{skin:'avatar',image:'roles/'+r.artPrefix+'-160.webp',team:r.camp});
      button('guide-role:brawl:'+r.id,r.fullName,pad+82,y+12,w-94,34,{fontFace:'display',fontSize:16,tone:r.camp});
      add('label','guide-role-title:'+r.id,r.title+' · '+(r.camp==='blue'?'取经仙佛':'混世妖魔'),pad+82,y+50,w-94,20,{skin:'text',fontSize:12,lines:[r.title+' · '+(r.camp==='blue'?'取经仙佛':'混世妖魔')],align:'left'});y+=84;
      for(const [kind,text] of [
        ['timing','施法时机：'+(BRAWL_PHASE_NAMES[r.skill.triggerPhase]??r.skill.triggerPhase)+' · '+(r.skill.actionType==='passive'?'常驻被动':'整局限用 1 次')],
        ['ability','【'+r.skill.skillName+'】'+r.skill.description],
        ['tip','嘻游战术：'+getBrawlTacticalTip(r.id)],
      ]){
        const lines=wrapText(text!,w-24,t=>measure(t,13,'sans')),height=lines.length*20;
        add('label','guide-role-'+kind+':'+r.id,text!,pad+12,y,w-24,height,{skin:'text',fontSize:13,lineHeight:20,lines,align:'left'});y+=height+8;
      }
      frame.height=y-start+4;y+=14;
    }
  }else for(const row of model.rows)y=para(row.id,row.text,y);
  const maxScroll=Math.max(0,y-bottom),scroll=Math.min(maxScroll,Math.max(0,model.scroll??0));
  for(const node of nodes)if(!node.fixed){node.y-=scroll;node.clipTop=contentTop;node.clipBottom=bottom;}
  return {nodes,maxScroll,contentTop,contentBottom:bottom};
}
