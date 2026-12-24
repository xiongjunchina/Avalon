import type {ScreenModel} from './widgets.js';
import type {SafeViewport} from './layout.js';
import type {WebLayout,WebNode} from './web-layout.js';

export interface PracticeSeatChoice {id:string;seat:number;nickname:string;roleName:string;bonusRoleName?:string;current:boolean}

/** The practice picker owns its scrollable rows; other tools keep their layout. */
export function layoutPracticeSeats(model:ScreenModel,v:SafeViewport,measure:(text:string,size:number,face?:WebNode['fontFace'],weight?:string)=>number):WebLayout{
 const choices=model.web!.document!.practiceSeats??[],width=Math.min(v.width-20,560),ox=(v.width-width)/2,rowX=ox+12,rowW=width-24;
 const headerH=94,footerH=24,step=50,rowH=44,bodyH=Math.max(0,choices.length*step-6),available=v.height-v.top-v.bottom;
 const height=Math.min(680,available-24,headerH+bodyH+footerH),fy=v.top+(available-height)/2,clipTop=fy+headerH,clipBottom=fy+height-footerH,maxScroll=Math.max(0,bodyH-(clipBottom-clipTop)),scroll=Math.max(0,Math.min(model.scroll??0,maxScroll));
 const roleW=Math.max(64,...choices.map(p=>measure(p.roleName,13,'sans','600')+(p.bonusRoleName?12:0))),nicknameBase=Math.max(60,rowW-28-8-roleW-8-30-24),roleStart=44+nicknameBase+8;
 const nodes:WebNode[]=[];
 const add=(kind:WebNode['kind'],id:string,text:string,x:number,y:number,w:number,h:number,extra:Partial<WebNode>={})=>nodes.push({kind,id,text,x,y,width:w,height:h,...extra});
 add('panel','dialog-frame','',ox,fy,width,height,{skin:'dialog-frame',fixed:true});
 add('panel','practice-seats-header','',ox+1,fy+1,width-2,headerH-1,{skin:'practice-seats-header',fixed:true});
 add('label','practice-seats-title','选择演练视角',rowX,fy+10,rowW-96,30,{skin:'text',fontFace:'display',fontSize:17,tone:'gold',align:'left',fixed:true});
 add('button',model.web!.backId??'auxiliaryClose','返回对局',ox+width-100,fy+8,88,36,{skin:'pill',fixed:true});
 const current=choices.find(p=>p.current);
 add('label','practice-seats-current','当前视角：'+(current?.seat??'?')+'号 · 点击一行切换',rowX,fy+46,rowW,18,{skin:'text',fontFace:'sans',fontSize:12,align:'left',fixed:true});
 for(const [id,text,left,w] of [['seat','席号',8,28],['nickname','昵称',44,nicknameBase],['role','人物',roleStart,roleW]] as const)add('label','practice-seats-column:'+id,text,rowX+left,fy+72,w,18,{skin:'text',fontFace:'sans',fontSize:12,weight:'600',align:'left',fixed:true});
 choices.forEach((p,index)=>{
  const nicknameWidth=Math.max(nicknameBase,measure(p.nickname,13,'system','400')+1),roleX=44+nicknameWidth+8,markX=roleX+roleW+8,contentWidth=markX+38,maxX=Math.max(0,contentWidth-rowW),offset=Math.max(0,Math.min(model.web!.document!.practiceSeatOffsets?.[p.id]??0,maxX));
  const x=rowX-offset,y=clipTop+index*step-scroll,clip={clipLeft:rowX,clipRight:rowX+rowW,clipTop,clipBottom};
  add('button','practiceSeat:'+p.id,p.nickname,x,y,contentWidth,rowH,{skin:'practice-seat-row',selected:p.current,fontSize:13,practiceSeat:{...p,nicknameWidth,roleX,roleWidth:roleW,markX},...clip,...(maxX?{scrollMaxX:maxX}:{})});
  if(p.bonusRoleName)add('button','practiceSeatInfo:'+p.id,p.roleName,x+roleX,y+4,roleW,36,{skin:'practice-seat-info',selected:p.current,fontSize:13,detail:p.bonusRoleName,...clip});
 });
 add('panel','practice-seats-footer','',ox+1,clipBottom,width-2,footerH-1,{skin:'practice-seats-header',fixed:true});
 add('label','practice-seats-hint','上下滑动列表 · 长行左右滑动 · ◇查看法宝',rowX,clipBottom+3,rowW,18,{skin:'text',fontSize:11,fontFace:'sans',tone:'muted',align:'center',fixed:true});
 add('hitbox','noop','',ox,fy,width,height,{skin:'hitbox',fixed:true});
 add('hitbox',model.web!.backId??'auxiliaryClose','',0,v.top,v.width,available,{skin:'hitbox',fixed:true});
 return {nodes,maxScroll,contentTop:clipTop,contentBottom:clipBottom};
}
