import { BRAWL_ROLE_REGISTRY } from '@avalon/game-core';
import { rolePresenceLabel } from '../../../web/src/setup-roster.js';
import type { ScreenModel } from './widgets.js';
import type { WebLayout, WebNode } from './web-layout.js';
import { wrapText, type SafeViewport } from './layout.js';
import { WUYUE_MISSIONS } from '../../../web/src/roles.js';
import { brawlPlayerConfig } from '../screens/guide.js';

const roleTitle=(role:typeof BRAWL_ROLE_REGISTRY[string])=>
  [role.title,role.camp==='blue'?'取经仙佛':'混世妖魔',rolePresenceLabel('brawl',role.id)].filter(Boolean).join(' · ');

type Measure=(text:string,size:number,face?:WebNode['fontFace'],weight?:string)=>number;

// Standalone detail from setup, gallery artwork and the in-game private portrait only.
export function layoutBrawlDetail(model:ScreenModel,v:SafeViewport,measure:Measure):WebLayout{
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
  }
  paper.height=y-paper.y+4;y+=12;
  const maxScroll=Math.max(0,y-bottom),scroll=Math.min(maxScroll,Math.max(0,model.scroll??0));
  for(const node of nodes)if(!node.fixed){node.y-=scroll;node.clipTop=contentTop;node.clipBottom=bottom;}
  return {nodes,maxScroll,contentTop,contentBottom:bottom};
}

/** Feed mode-specific copy into the same sections and mission grids as classic. */
export function brawlGuideSections(rows: ScreenModel['rows'], configOnly: boolean) {
  const byId = new Map(rows.map(row => [row.id, row.text]));
  const copy = (id: string, label = '') => ({kind:'guide-copy' as const, id, label, text:byId.get(id)!});
  const config = {
    label:'人数配置', eyebrow:'02 / 人数配置', title:'5–12 人局固定领军与天机盲盒',
    blocks:[copy('guide:config:core'), {
      kind:'configs' as const,
      items:Array.from({length:8}, (_, i) => {
        const { title, core, draws, missions, twoFailHint } = brawlPlayerConfig(i+5);
        return {
          title, paragraphs:[core,draws,'五难出征人数 · '+twoFailHint].map(text => ({text})),
          missions:missions.map((m, j) => {
            const label=WUYUE_MISSIONS[j]!.shortLabel, count=m.size+'人';
            return {label, count, text:label+count};
          }),
        };
      }),
    }],
  };
  if (configOnly) return [{...config, eyebrow:'01 / 人数配置'}];
  return [
    {label:'胜负条件', eyebrow:'01 / 仙魔三界对决', title:'五难取经，真假相争', blocks:[
      copy('guide:win'),
      {kind:'victories' as const, items:[
        {team:'blue',title:'蓝方 · 取经仙佛',text:byId.get('guide:win:blue')!},
        {team:'red',title:'红方 · 混世妖魔',text:byId.get('guide:win:red')!},
      ]},
    ]},
    config,
    {label:'组队出征', eyebrow:'03 / 组队与出征', title:'领队点将，众仙论道', blocks:[
      copy('guide:team','组队表决'), copy('guide:force','两流必发'), copy('guide:mission','任务出牌'),
    ]},
    {label:'奇劫军令', eyebrow:'04 / 奇劫与军令', title:'流局、军令状与奇劫', blocks:[
      copy('guide:wager','军令状'), copy('guide:ordeals','八十一难奇劫'),
      ...rows.filter(row=>row.id.startsWith('guide:ordeal:')).map(row=>copy(row.id,row.text.split('：')[0])),
    ]},
    {label:'本命技能', eyebrow:'05 / 三十神魔', title:'私密线索与本命技能', blocks:[
      copy('guide:role'), copy('guide:design'),
    ]},
    {label:'房主与复盘', eyebrow:'06 / 房主设置与战报', title:'公屏知法，终局见真', blocks:[
      copy('guide:host','房主设置'), copy('guide:privacy','复盘解密'),
    ]},
  ];
}
