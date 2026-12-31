import {roomFilters,roomTiming} from '../../../../packages/contracts/src/room-monitor.js';
import {LOGIN_PROFILE_NOTICE} from '../screens/login-profile.js';
import {buildLabel} from '../../../../packages/contracts/src/build-version.js';
import {ADMIN_QQ} from '../../../web/src/account-support.js';
import { settlementText, adjustedVoteText, proposalNotice } from '@avalon/contracts';
import {drillSeatPosition} from '@avalon/game-core';
import { preferenceModeInfo } from '../../../../packages/contracts/src/preference-mode.js';
import {layoutPracticeSeats} from './practice-seats.js';
import { theme } from './theme.js';
import { CORE_ACTION_STYLE as actionStyle } from '../../../web/src/core-action-style.js';
import { brawlGuideSections, layoutBrawlDetail } from './web-brawl-guide.js';
import { brawlReplaySkills } from '../../../web/src/brawl-replay-labels.js';
import { brawlTimelineText } from '../screens/brawl.js';
import { BRAWL_PHASE_NAMES, getBrawlTacticalTip } from '../../../web/src/brawl-roles.js';
import { MINI_GAME_VOICE_ENABLED } from '../features.js';
import { roomVoiceGuidance } from '../screens/web-handoff.js';
import {settingOptions} from '../screens/settings.js';
import {webTreasureCopy} from './web-treasure-copy.js';
import { SOUND_OPTIONS } from '../../../web/src/audio-catalog.js';
import {settingsText} from '../../../web/src/settings-summary.js';
import {brawlOrdealNote, buildSetupRoster, guidePlayerConfig, rolePresenceLabel} from '../../../web/src/setup-roster.js';
import {AVATAR_CATEGORIES, BUILTIN_AVATARS} from '../../../web/src/avatar-catalog.js';
import {CHAT_CONTENT_SAFETY_NOTICE, NICKNAME_CONTENT_SAFETY_NOTICE, PROFILE_CONTENT_SAFETY_NOTICE} from '../../../web/src/content-safety-copy.js';
import type { GameView, Player, Replay, Role, Score, RoundView } from '@avalon/contracts';
import { BRAWL_PLAYER_CONFIG, BRAWL_ROLE_REGISTRY, isBrawlRoleEligible, assignFemaleDemons, assignLoyalGuardians, failuresRequiredFor, GUANYIN_WINDOW_MS, ROLE_CONFIG, teamOf } from '@avalon/game-core';
import { defaultRoleArtPrefix, ALL_GALLERY_ROLES, formatRoleName, getRoleGalleryItem, roleMottos, roleNames, roleTitles, WUYUE_MISSIONS } from '../../../web/src/roles.js';
import { webGuideSections } from './web-guide-sections.js';
import { classicNineMinionNote, roleDescriptions, roleTreasures } from '../../../../packages/contracts/src/role-descriptions.js';
import { missionSizeLabel, reasons } from '../../../web/src/game-presentation.js';
import { guardianSealReceipt, identityKnowledge, identityTreasure } from '../../../web/src/identity-presentation.js';
import { wrapText, textGraphemes, type SafeViewport } from './layout.js';
import type { ScreenModel } from './widgets.js';
import type { WebLayout, WebNode } from './web-layout.js';

const pad2=(value:number)=>String(value).padStart(2,'0');
const formatDate=(value:string)=>{
  const d=new Date(value);
  if(Number.isNaN(d.getTime()))return value;
  return d.getFullYear()+'/'+pad2(d.getMonth()+1)+'/'+pad2(d.getDate())+' '+pad2(d.getHours())+':'+pad2(d.getMinutes());
};
const clamp=(a:number,n:number,b:number)=>Math.max(a,Math.min(n,b));
let textMeasurer:((text:string,size:number,face?:WebNode['fontFace'],weight?:string)=>number)|undefined;
export function setDocumentTextMeasurer(value:((text:string,size:number,face?:WebNode['fontFace'],weight?:string)=>number)|undefined){textMeasurer=value;}
export const measureWebText=(text:string,size:number,face:WebNode['fontFace']='sans',weight='400')=>textMeasurer?.(text,size,face,weight)??Array.from(text).reduce((sum,c)=>sum+(/[^\u0020-\u007e]/.test(c)?size:size*.55),0);
const measure=measureWebText;
export function layoutDocument(model:ScreenModel,v:SafeViewport):WebLayout {
  if(v.width>760){const width=720,offset=(v.width-width)/2,layout=layoutDocument(model,{...v,width});for(const node of layout.nodes){node.x+=offset;if(node.clipLeft!==undefined)node.clipLeft+=offset;if(node.clipRight!==undefined)node.clipRight+=offset;}return layout;}
  const doc=model.web!.document!, nodes:WebNode[]=[];
  if(doc.kind==='practice-seats')return layoutPracticeSeats(model,v,measureWebText);
  if(doc.brawlMode && (doc.kind==='guide-role'||doc.kind==='art'))return layoutBrawlDetail(model,v,measureWebText);
  const drawer=doc.kind==='chat'&&doc.activeTab!=='direct';
  const adminFriends=doc.kind==='admin-friends',auth=doc.kind==='auth',sound=doc.kind==='sound';
  const registration=auth&&!doc.switchingAccount&&model.web!.authMode!=='switch';
  const social=doc.kind==='friends'||doc.kind==='chat'&&doc.activeTab==='direct', socialPad=v.width<=380?17:23;
  const adminReplay=!!doc.adminReplay;
  const brawlPrivate=(doc.kind==='identity'||doc.kind==='treasures')&&!!doc.brawlIdentity&&!!doc.brawlItems;
  const modal=!!doc.modal,roomLocked=Boolean(doc.kind==='settings'&&doc.activeTab==='room'&&doc.settingsLocked),width=adminReplay?Math.min(v.width-24,720):doc.kind==='art'?Math.min(v.width-32,v.width*.92,480):drawer?v.width:adminFriends?Math.min(v.width-40,500):sound?Math.min(v.width-44,420):modal?Math.min(doc.kind==='treasures'&&!brawlPrivate?v.width*.92:v.width-(registration?12:20),doc.kind==='guanyin-window'?450:doc.kind==='private-notice'?(doc.noticeKind==='jingu'?380:420):doc.kind==='treasures'&&!brawlPrivate?440:doc.kind==='identity'||brawlPrivate?500:doc.kind==='vote'?520:570):v.width;
  const ox=(v.width-width)/2, pad=modal?(adminReplay?17:doc.profileEditing?17:doc.kind==='abort-confirm'?(v.width<=380?17:23):doc.kind==='guanyin-window'?17:doc.kind==='private-notice'?(doc.noticeKind==='bell'?21:doc.noticeKind==='jingu'?(v.width<=360?17:23):v.width<=360?15:1+clamp(16,v.width*.04,24)):doc.kind==='art'?22:adminFriends?19:doc.kind==='treasures'&&!brawlPrivate?17:auth?21:doc.kind==='presets'&&doc.presetEditing?21:sound?23:social?socialPad:doc.kind==='vote'?18:doc.kind==='report'?19:doc.kind==='special-editor'||doc.kind==='code-editor'?19:doc.kind==='history'?17:15):doc.kind==='guide'||doc.kind==='guide-role'?12:doc.kind==='replay'?31:18, x=ox+pad, w=width-pad*2;
  const playerReplay=doc.kind==='replay'&&!adminReplay;
  const top=(registration||playerReplay||['privacy','account','presets','history'].includes(doc.kind)||(modal&&['identity','treasures','vote','report','friends','settings'].includes(doc.kind)))&&v.menuButton?Math.max(v.top,v.menuButton.bottom+8):v.top, bottom=v.height-v.bottom, available=bottom-top;
  let replayRoundEnd=0;
  let y=modal?(adminFriends?19:doc.kind==='treasures'&&!brawlPrivate?17:auth?21:sound?23:social?socialPad:doc.kind==='history'?17:16):18, headerH=39, footerH=0, bodyStart=0, bodyEnd=0;
  const add=(kind:WebNode['kind'],id:string,text:string,px:number,py:number,pw:number,ph:number,props:Partial<WebNode>={})=>{const n:WebNode={kind,id,text,x:px,y:py,width:pw,height:ph,skin:kind==='button'?'button':kind==='label'?'text':'surface',...props};nodes.push(n);return n;};
  const txt=(id:string,text:string,py:number,size=14,props:Partial<WebNode>={},px=x,pw=w)=>{
    if(adminReplay)props={fontFace:'system',...props};
    if(['admin','admin-friends','special-editor','code-editor'].includes(doc.kind)){props={fontFace:'system',...props};if(props.fontFace==='display'){props={letterSpacing:.5,...props};if(size===15){size=16;props={weight:'700',lineHeight:24,...props};}}}
    if(doc.profileEditing)props={weight:'500',...props};
    const textWidth=(t:string)=>{
      let width=measure(t,size,props.fontFace,props.weight);
      if(props.emphasis?.length){const start=text.indexOf(t);if(start>=0)for(const span of props.emphasis){const at=text.indexOf(span.text),left=Math.max(start,at),right=Math.min(start+t.length,at+span.text.length);if(at>=0&&right>left){const part=text.slice(left,right);width+=measure(part,size,props.fontFace,span.weight??props.weight)-measure(part,size,props.fontFace,props.weight);}}}
      return width+Math.max(0,textGraphemes(t).length-1)*(props.letterSpacing??0);
    };let lines=props.lines??wrapText(text,pw,textWidth);if(id!=='auth-title'&&!(doc.kind==='private-notice'&&id==='notice-title')&&!(doc.kind==='history'&&id==='dialog-title')&&props.fontFace==='display'&&lines.length>1&&lines.length<=6){const count=lines.length;let low=0,high=pw;for(let i=0;i<12;i++){const mid=(low+high)/2;if(wrapText(text,mid,textWidth).length<=count)high=mid;else low=mid;}lines=wrapText(text,high,textWidth);}if(id==='treasure-role-name'&&lines.length>1){for(let i=0;i<lines.length-1;i++)if(lines[i]!.trimEnd().endsWith('·')){lines[i]=lines[i]!.trimEnd().slice(0,-1).trimEnd();lines[i+1]='· '+lines[i+1]!.trimStart();}}const lh=props.lineHeight??size*1.5;
    return add('label',id,text,px,py,pw,Math.max(lh,lines.length*lh),{fontSize:size,lineHeight:lh,lines,align:'left',...props});
  };
  const brawlRoster=(game:Pick<Replay,'players'|'brawlRoles'|'brawlBonusRoles'>,prefix:string,py:number,px:number,pw:number)=>{
    for(const p of game.players){
      const roleId=game.brawlRoles?.[p.id],role=BRAWL_ROLE_REGISTRY[roleId??''];
      const skills=brawlReplaySkills(roleId,game.brawlBonusRoles?.[p.id]);
      const left=role?40:0;
      const name=txt(prefix+'-player:'+p.id,p.seat+'号 '+p.nickname+' · '+(role?.name??'未知乱斗角色'),py+5,12.5,
        {weight:'700',tone:role?.camp,lineHeight:18},px+left,pw-left);
      let end=name.y+name.height;
      if(skills.length){
        const lines=skills.flatMap(text=>{
          const formatted=measure(text,11.5)>pw-left?text.replace('（源自','\n（源自'):text;
          return wrapText(formatted,pw-left,t=>measure(t,11.5));
        });
        const skill=txt(prefix+'-skills:'+p.id,skills.join('\n'),end+1,11.5,{lineHeight:16,tone:'gold',lines},px+left,pw-left);
        end=skill.y+skill.height;
      }
      const next=Math.max(py+44,end+6);
      if(role)add('portrait',prefix+'-art:'+p.id,'',px,(py+next-32)/2,32,32,{skin:'avatar',image:'roles/'+role.artPrefix+'-160.webp'});
      add('label',prefix+'-divider:'+p.id,'',px,next,pw,1,{skin:'rule'});
      py=next+1;
    }
    return py;
  };
  const panel=(id:string,py:number,ph:number,skin='card',px=x,pw=w)=>add('panel',id,'',px,py,pw,ph,{skin});
  const button=(id:string,text:string,py:number,props:Partial<WebNode>={},px=x,pw=w,ph=42)=>add('button',id,text,px,py,pw,ph,{fontSize:13,...(adminReplay?{fontFace:'system' as const}:{}),...props});
  const para=(id:string,text:string,size=13,skin='hint')=>{const lines=wrapText(text,w-28,t=>measure(t,size)),h=lines.length*size*1.6+20;panel(id+':panel',y,h,skin);txt(id,text,y+10,size,{lineHeight:size*1.6},x+14,w-28);y+=h+10;};
  const brawlCardPara=(id:string,text:string,size=12,tone:'gold'|'blue'|'red'|'green'='gold',px=x,pw=w)=>{const lines=wrapText(text,pw-24,t=>measure(t,size)),h=lines.length*Math.round(size*1.55)+16;panel(id+':panel',y,h,'brawl-timeline-card',px,pw).tone=tone;txt(id,text,y+8,size,{lineHeight:Math.round(size*1.55),lines,tone:tone==='gold'?undefined:tone},px+14,pw-24);y+=h+8;};
  const heading=(id:string,text:string)=>{const lines=wrapText(text,w-16,t=>measure(t,17,'display')),h=Math.max(30,lines.length*25.5);add('label',id,text,x,y,w,h,{skin:'section-title',fontSize:16,fontFace:'display',align:'center',tone:'gold',lines,lineHeight:30});y+=h+8;};
  const token=(id:string,p:Player,px:number,py:number,pw:number,ph=72,badge?:string)=>add('portrait',id,p.nickname,px,py,pw,ph,{skin:'token',image:p.avatarUrl??p.wechatAvatarUrl??'emblems/'+(p.avatar??'cards')+'.png',count:p.seat,detail:badge});
  const rowButtons=(items:{id:string;text:string;primary?:boolean;disabled?:boolean}[],py:number,ph=42)=>items.forEach((item,i)=>button(item.id,item.text,py,{primary:item.primary,disabled:item.disabled},x+i*(w+8)/items.length,(w-8*(items.length-1))/items.length,ph));
  const feedback=model.rows.filter(r=>['status','error'].includes(r.id)||!['vote','identity','report','history','confirm'].includes(doc.kind)&&['notice','announcement'].includes(r.id));
  const modalHeader=(title:string,subtitle?:string)=>{
    const isIdentityBack=doc.kind==='identity'||brawlPrivate;
    const socialLines=social?wrapText(title,w-56,t=>measure(t,24,'display')):undefined,socialTitleH=(socialLines?.length??1)*36;
    headerH=doc.profileEditing?47:sound?48:social?socialTitleH+15:doc.kind==='report'?52.78125:doc.kind==='vote'?28.390625+clamp(14,v.width*.043,19)*1.4:subtitle?51.9:isIdentityBack?44:42;
    if(isIdentityBack){
      button(model.web!.backId??'back','返回对局',y,{skin:'nav-back',fixed:true},x,32,32);
      add('label','dialog-title',title,x+42,y,w-46,32,{fontSize:18,fontFace:'display',weight:'700',tone:'gold',align:'left',fixed:true});
    }else{
      add('label','dialog-title',title,x,y,social||(doc.kind==='treasures'&&!brawlPrivate)?w-56:w-96,subtitle?18:social?socialTitleH:32,{lines:socialLines,lineHeight:social?36:undefined,fontSize:doc.profileEditing?18:sound?25:social?24:subtitle?11:17,fontFace:sound?'home':'display',weight:sound?'600':undefined,tone:'gold',align:'left',fixed:true});
      if(subtitle)add('label','dialog-subtitle',subtitle,x,y+(doc.kind==='report'||doc.kind==='vote'?17.390625:20),doc.kind==='vote'?w-87.25:w-92,doc.kind==='vote'?clamp(14,v.width*.043,19)*1.4:26,{letterSpacing:doc.kind==='vote'?.5:undefined,fontSize:doc.kind==='report'?22:clamp(14,v.width*.043,19),fontFace:'calligraphy',weight:'700',align:'left',fixed:true});
      button(model.web!.backId??'back',doc.kind==='art'?'✕ 关闭':doc.kind==='presets'&&doc.presetEditing?'取消':social||doc.kind==='treasures'||doc.profileEditing||['friends','sound','special-editor','treasures','rejudge','preferences'].includes(doc.kind)?'关闭':'返回法坛',y+(doc.kind==='report'?5.890625:doc.kind==='vote'?4.421875:0),{skin:doc.kind==='vote'||doc.kind==='report'?'modal-return':'pill',fixed:true,fontSize:13},x+w-(sound?66:social||doc.profileEditing||(doc.kind==='treasures'&&!brawlPrivate)||doc.kind==='presets'?42:doc.kind==='vote'?79.25:doc.kind==='report'?75.25:84),sound?66:social||doc.profileEditing||(doc.kind==='treasures'&&!brawlPrivate)||doc.kind==='presets'?42:doc.kind==='vote'?79.25:doc.kind==='report'?75.25:84,sound?48:32);
    }
    if(!sound)add('label','dialog-rule','',x,y+headerH-1,w,1,{skin:'rule',fixed:true});
    if(doc.profileEditing){for(const n of nodes.filter(n=>n.fixed)){if(n.id==='dialog-title'||n.id==='dialog-rule'){n.x-=2;n.width+=4;}else if(n.kind==='button')n.x+=2;}}
    if(doc.kind==='presets'&&doc.presetEditing){for(const n of nodes.filter(n=>n.fixed)){n.y+=n.id==='dialog-rule'?12:4;if(n.id==='dialog-title'||n.id==='dialog-rule'){n.x-=4;n.width+=8;}else if(n.kind==='button')n.x+=4;}}
    y+=headerH+(sound?10:social?16:isIdentityBack?10:8);bodyStart=y;
  };
  const avatarGrid=()=>{
    const draft=doc.profileDraft;
    txt('avatar-heading','预置头像',y,14);y+=24;
    const category=doc.profileAvatarCategory??'chibi',categoryGap=6,categoryW=(w-categoryGap*2)/3;
    AVATAR_CATEGORIES.forEach((item,i)=>button('profile:category:'+item.id,item.label,y,{skin:'pill',fontSize:12,selected:category===item.id},x+i*(categoryW+categoryGap),categoryW,36));y+=44;
    const avatarHint=txt('avatar-hint',AVATAR_CATEGORIES.find(c=>c.id===category)!.hint+'；点击预览，保存后生效。',y+2,13,{lineHeight:20});y+=avatarHint.height+10;
    const cols=v.width<=360?3:4,gap=8,aw=(w-gap*(cols-1))/cols,group=BUILTIN_AVATARS.map((a,index)=>({...a,index})).filter(a=>a.category===category);
    group.forEach((a,i)=>add('button','profile:builtin:'+a.index,a.name,x+(i%cols)*(aw+gap),y+Math.floor(i/cols)*95.796875,aw,87.796875,{skin:'avatar-choice',image:a.src,selected:a.src===draft?.avatarUrl}));y+=Math.ceil(group.length/cols)*95.796875;
  };
  const roundNavigation=(rounds:RoundView[],compactNav=false)=>{
    const navH=adminReplay?42.796875:compactNav?38:50,btnH=adminReplay?28.796875:compactNav?26:36,py=compactNav?6:7;
    panel('round-navigation',y,navH,'round-navigation');
    const jumps=[['round-jump:'+rounds.at(-1)?.number,'最近一轮'],...rounds.map(r=>['round-jump:'+r.number,'第'+r.number+'次 · 第'+r.mission+'难'])],widths=jumps.map(([,label])=>measure(label!,12,'sans','600')+(compactNav?24:22)),max=Math.max(0,widths.reduce((a,b)=>a+b,0)+(jumps.length-1)*6-(w-14));
    let px=x+7-Math.min(max,Math.max(0,model.horizontalScroll??0));
    for(const [i,[id,label]] of jumps.entries()){const bw=widths[i]!;button(id!,label!,y+py,{skin:'round-jump',fontSize:12,weight:'600',lines:[label!],selected:i>0&&model.activeRound===Number(id!.slice(11)),clipLeft:x+7,clipRight:x+w-7,scrollMaxX:max},px,bw,btnH);px+=bw+6;}
  };
  if(drawer){
    const quick=model.rows.filter(r=>r.id.startsWith('quick:')),quickWidth=v.width-28;
    let qx=14,qy=32,rowHeight=0;
    const quickRows=quick.map(r=>{
      const width=Math.min(quickWidth,measure(r.text,12,'sans','500')+24),lines=wrapText(r.text,width-24,t=>measure(t,12,'sans','500')),height=Math.max(28,lines.length*18+10);
      if(qx>14&&qx+width>v.width-14){qx=14;qy+=rowHeight+6;rowHeight=0;}
      const item={...r,x:qx,y:qy,width,height,lines};qx+=width+6;rowHeight=Math.max(rowHeight,height);return item;
    });
    const quickHeight=qy+rowHeight+12;
    const messages=doc.messages??[], streamRows=messages.map(msg=>{const split=msg.name.indexOf(' '),seat=split<0?'旁观':msg.name.slice(0,split),name=(split<0?msg.name:msg.name.slice(split+1))+'：',seatWidth=measure(seat,11,'sans','700'),nw=measure(name,13,'sans','600'),textWidth=measure(msg.text,13),free=v.width-28-nw-32,sw=Math.max(11,Math.min(seatWidth,free*seatWidth/(seatWidth+textWidth))),mw=Math.max(30,v.width-28-sw-nw-16),lines=wrapText(msg.text,mw-16,t=>measure(t,13));return {msg,seat,name,sw,nw,mw,lines,h:lines.length*18.2+6};});
    const emptyLines=wrapText('暂无法坛发言，点击上方密语或输入打字传音',v.width-28,t=>measure(t,12)),streamNatural=messages.length?Math.max(70,20+streamRows.reduce((sum,r)=>sum+r.h+8,0)):52+emptyLines.length*25;
    const noticeLines=wrapText(CHAT_CONTENT_SAFETY_NOTICE,v.width-28,t=>measure(t,11)),noticeH=noticeLines.length*16.5+12;
    const bodyNatural=quickHeight+streamNatural,h=Math.min(available*.9,67+bodyNatural+noticeH+55),fy=bottom-h,bodyTop=fy+67,bodyBottom=bottom-55-noticeH,maxScroll=Math.max(0,bodyNatural-(bodyBottom-bodyTop)),scroll=Math.min(maxScroll,Math.max(0,model.scroll??0)),clip={clipTop:bodyTop,clipBottom:bodyBottom};
    add('panel','dialog-frame','',0,fy,v.width,h,{skin:'chat-sheet',fixed:true});
    button(model.web!.backId??'back','',fy+10,{skin:'chat-handle',fixed:true},v.width/2-20,40,4);
    txt('chat-title','💬 法坛传音',fy+30,15,{skin:'chat-copy',weight:'700',tone:'gold',fixed:true,lineHeight:22.5},16,111);
    txt('chat-hint','（实时全场冒泡）',fy+33,11,{skin:'chat-copy',tone:'muted',fixed:true,lineHeight:16.5},114,110);
    button(model.web!.backId??'back','✕ 关闭',fy+26,{skin:'chat-close',fontSize:12.5,weight:'600',fixed:true},v.width-80.05,64.05,30);
    add('panel','chat-tactical-section','',0,bodyTop-scroll,v.width,quickHeight,{skin:'chat-tactical',...clip});
    txt('chat-tactical-label','⚡ 常用密语（点击直接发送）：',bodyTop+8-scroll,11,{skin:'chat-copy',weight:'600',tone:'muted',lineHeight:16,...clip},14,quickWidth);
    for(const r of quickRows)button(r.id,r.text,bodyTop+r.y-scroll,{skin:'chat-quick',fontSize:12,weight:'500',lines:r.lines,lineHeight:18,clipLeft:14,clipRight:v.width-14,...clip},r.x,r.width,r.height);
    const streamTop=bodyTop+quickHeight;
    let my=streamTop+10-scroll;
    for(const r of streamRows){txt('chat-seat:'+r.msg.id,r.seat,my+5,11,{skin:'chat-copy',weight:'700',tone:'blue',lineHeight:15.4,...clip},14,r.sw);txt('chat-name:'+r.msg.id,r.name,my+3,13,{skin:'chat-copy',weight:'600',tone:'gold',lineHeight:18.2,...clip},22+r.sw,r.nw);add('label','chat:'+r.msg.id,r.msg.text,30+r.sw+r.nw,my,Math.min(r.mw,Math.max(...r.lines.map(t=>measure(t,13)))+16),r.h,{skin:'chat-bubble',lines:r.lines,fontSize:13,lineHeight:18.2,...clip});my+=r.h+8;}
    if(!messages.length)add('label','chat-empty','暂无法坛发言，点击上方密语或输入打字传音',14,streamTop+26-scroll,v.width-28,emptyLines.length*25,{skin:'chat-copy',tone:'muted',fontSize:12,lines:emptyLines,lineHeight:25,align:'center',...clip});
    txt('chat-content-safety',CHAT_CONTENT_SAFETY_NOTICE,bodyBottom+6,11,{skin:'chat-copy',tone:'muted',fixed:true,lines:noticeLines,lineHeight:16.5},14,v.width-28);
    add('panel','chat-input-bar','',0,bottom-55,v.width,55,{skin:'chat-input-bar',fixed:true});
    button('chat:input','⌨️',bottom-46,{skin:'chat-mic',fontSize:18,fixed:true},12,38,38);
    button('chat:input',doc.chatDraft||'输入传音，或用手机键盘语音输入…',bottom-46,{skin:'chat-input',fontSize:13.5,fixed:true,muted:!doc.chatDraft},58,v.width-136,38);
    button('chat:sendroom','发送',bottom-46,{skin:'chat-send',fontSize:14,weight:'700',fixed:true,disabled:!doc.chatDraft?.trim()},v.width-70,58,38);
    return {nodes,maxScroll,contentTop:bodyTop,contentBottom:bodyBottom};
  }
  const renderRounds=(rounds:RoundView[],players:Player[],anonymous:boolean)=>{
      const roundFace=adminReplay?'system':'sans';
      for(const r of rounds){
        txt('round:'+r.number,'第 '+r.number+' 次提案 · '+(WUYUE_MISSIONS[r.mission-1]?.title??'任务 '+r.mission),y,18,{fontFace:'display',weight:'700',letterSpacing:.5,lineHeight:25.1875,tone:'gold',align:'center'});y+=33.1875;
        const compact=v.width<=360||v.height<=620,sectionPad=compact?9:15,sectionGap=compact?6:8;
        const gridColumns=(count:number,gap:number)=>Math.max(1,Math.min(count,6,Math.floor((w-sectionPad*2+gap)/(70+gap))));
        const stateLabelHeight=(labels:string[],cardWidth:number)=>4+Math.max(1,...labels.map(label=>wrapText(label,Math.max(11,cardWidth-26),t=>measure(t,11)).length))*11;
        const captain=players.find(p=>p.id===r.captainId),captainWidth=captain?52+measure(captain.seat+'号 '+captain.nickname,14,roundFace,'600')+12.1:0,directionWidth=158.21875,captainInline=captainWidth+12+directionWidth+26<=w-sectionPad*2,captainH=captainInline?60:94.25,captainTop=compact?9:13;
        const cols=r.team.length<=4?Math.max(1,r.team.length):6,portrait=compact?32:clamp(38,v.width*.095,48),rowStep=portrait+24.875,partyH=(compact?122.25:130.25)-(94.25-captainH)+Math.ceil(r.team.length/cols)*rowStep;
        panel('round-party:'+r.number,y,partyH,'battle-section');panel('round-captain:'+r.number,y+captainTop,captainH,'profile',x+sectionPad,w-sectionPad*2);
        if(captain)add('label','round-captain-token:'+r.number,captain.nickname,x+sectionPad+13,y+captainTop+9,captainInline?captainWidth:w-sectionPad*2-26,42,{skin:'replay-captain',fontFace:roundFace,image:captain.avatarUrl??captain.wechatAvatarUrl??'emblems/'+(captain.avatar??'cards')+'.png',count:captain.seat});
        add('label','round-direction:'+r.number,(r.direction==='clockwise'?'↻ 顺时针':'↺ 逆时针')+'发言',captainInline?x+w-sectionPad-13-directionWidth:x+sectionPad+13,y+captainTop+(captainInline?(60-22.25)/2:63),captainInline?directionWidth:w-sectionPad*2-26,22.25,{skin:'replay-direction',fontFace:roundFace});
        for(const [i,id] of r.team.entries()){const p=players.find(p=>p.id===id);if(p){const cell=(w-sectionPad*2+6)/cols;token('round-team:'+r.number+':'+id,p,x+sectionPad+i%cols*cell,y+(compact?113.25:117.25)-(94.25-captainH)+Math.floor(i/cols)*rowStep,cell-6,rowStep,'replay');nodes.at(-1)!.fontSize=portrait;nodes.at(-1)!.fontFace=roundFace;}}y+=partyH+sectionGap;
        const voteFrame=panel('round-vote-frame:'+r.number,y,1,'battle-section');y+=compact?9:13;
        add('label','round-vote-title:'+r.number,r.militaryWager?'组队表决 · 已立军令状':'组队表决',x+sectionPad,y,w-sectionPad*2,27,{skin:'battle-heading'});y+=37.5;
        if(proposalNotice(r))para('round-cancellation:'+r.number,proposalNotice(r));
        if(r.vote?.forced){para('round-forced:'+r.number,'两流必发 · 本轮免表决直接出征');}
        else if(r.vote){
          const totals=[{text:'✓ '+r.vote.approvals+' 赞成',tone:'green',weight:'600'},{text:'× '+r.vote.rejections+' 反对',tone:'red',weight:'600'},{text:'− '+(r.vote.abstentions??0)+' 弃权',tone:'gold',weight:'600'},{text:r.vote.passed?'组队通过':'组队未通过（流局）',weight:'700'}] as const;
          const totalWidth=w-sectionPad*2,inner=totalWidth-22,rows:{index:number;width:number}[][]=[[]];let used=0;
          totals.forEach((item,index)=>{const tw=measure(item.text,13.5,roundFace,item.weight);if(used&&used+12+tw>inner){rows.push([]);used=0;}rows.at(-1)!.push({index,width:tw});used+=tw+(used?12:0);});
          const totalHeight=18+rows.length*20.25+(rows.length-1)*6;panel('round-vote:'+r.number,y,totalHeight,'battle-vote-totals',x+sectionPad,totalWidth);
          rows.forEach((row,ri)=>{const rw=row.reduce((sum,item)=>sum+item.width,0)+(row.length-1)*12;let tx=x+sectionPad+(totalWidth-rw)/2;for(const {index,width:tw} of row){const item=totals[index]!;txt(index===3?'round-vote-outcome:'+r.number:'round-vote-total:'+r.number+':'+index,item.text,y+9+ri*26.25,13.5,{tone:'tone' in item?item.tone:undefined,weight:item.weight,lineHeight:20.25,lines:[item.text],align:'center'},tx,tw+.1);tx+=tw+12;}});y+=totalHeight+6;
          if((doc.kind==='replay'||adminReplay||doc.game?.phase==='finished'||doc.game?.phase==='aborted') && adjustedVoteText(r.vote)){
            y+=txt('round-original-votes:'+r.number,adjustedVoteText(r.vote),y,13,{fontFace:'sans'},x+sectionPad,totalWidth).height+6;
          }
          const showBallots=(!anonymous||doc.kind==='replay'||adminReplay||doc.game?.phase==='finished'||doc.game?.phase==='aborted')&&Boolean(r.vote.ballots);
          if(showBallots){
            const gap=compact?3:6,columns=gridColumns(players.length,gap),cw=(w-sectionPad*2-gap*(columns-1))/columns,labelH=stateLabelHeight(['准行','封驳','旁观'],cw),rowH=portrait+28.875+labelH,rowGap=compact?6:10;
            y+=compact?2:6;
            players.forEach((p,i)=>{const ballot=r.vote!.ballots![p.id];add('portrait','public-ballot:'+r.number+':'+p.id,p.nickname,x+sectionPad+i%columns*(cw+gap),y+Math.floor(i/columns)*(rowH+rowGap),cw,rowH,{skin:'battle-token',fontSize:portrait,image:p.avatarUrl??p.wechatAvatarUrl??'emblems/'+(p.avatar??'cards')+'.png',count:p.seat,badge:ballot===true?'✓':ballot===false?'×':ballot==='abstain'?'−':undefined,selected:p.id===doc.user?.id,detail:ballot===true?'准行':ballot===false?'封驳':ballot==='abstain'?'旁观':'',tone:ballot===true?'green':ballot===false?'red':'gold'});});y+=Math.ceil(players.length/columns)*rowH+(Math.ceil(players.length/columns)-1)*rowGap+(compact?8:6);
            const hint=txt('round-vote-privacy:'+r.number,(doc.kind==='replay'||adminReplay)?'复盘已解密各仙友当时所投真实票型。':'图标表示组队投票，不代表任务出牌。',y,12.5,{align:'center',tone:'muted',lineHeight:17.5},x+sectionPad,w-sectionPad*2);y+=hint.height+(compact?9:13);
          }else{const hint=txt('round-vote-privacy:'+r.number,anonymous?'匿名组队投票，仅展示总票数。':'本次未记录个人票型，仅展示总票数。',y,12.5,{align:'center',tone:'muted',lineHeight:17.5},x+sectionPad,w-sectionPad*2);y+=hint.height+(compact?9:13);}
        }else if(!r.cancellation){const hint=txt('round-vote-pending:'+r.number,'本次表决未完成，不展示未收齐的个人选择。',y,12.5,{align:'center',tone:'muted',lineHeight:17.5},x+sectionPad,w-sectionPad*2);y+=hint.height+(compact?9:13);}
        voteFrame.height=y-voteFrame.y;y+=sectionGap;
        if(r.result){
          const revealed=doc.kind==='replay' || doc.game?.phase==='finished' || doc.game?.phase==='aborted';
          const masked=r.result.masked && (!revealed || r.result.successes<0 || r.result.failures<0);
          const showCards=revealed && !masked && Boolean(r.result.cards);
          const cardGap=compact?3:6,cardCols=gridColumns(r.team.length,cardGap),cardCw=(w-sectionPad*2-cardGap*(cardCols-1))/cardCols;
          const cardDetail=(id:string)=>r.result!.cards?.[id]===true?'护经':r.result!.cards?.[id]===false?'作祟':'无记录';
          const cardLabelH=stateLabelHeight(r.team.map(cardDetail),cardCw),cardRowH=portrait+28.875+cardLabelH,cardRowGap=compact?6:10;
          const cardGridH=showCards?Math.ceil(r.team.length/cardCols)*cardRowH+(Math.ceil(r.team.length/cardCols)-1)*cardRowGap+(compact?8:6):0;
          const totalResultH=(compact?105.140625:113.140625)+cardGridH;
          const frame=panel('round-result:'+r.number,y,totalResultH,'battle-section');
          txt('round-result-title:'+r.number,r.result.passed?'✓ 任务成功':'× 任务失败',y+(compact?15:19),19,{fontFace:'display',tone:r.result.passed?'green':'red',align:'center',lineHeight:25.640625},x+14,w-28);
          if(masked)txt('round-masked:'+r.number,'混沌迷雾 · 本次牌数隐藏',y+46,14,{align:'center'});
          else add('label','round-result-count:'+r.number,r.result.successes+'|'+r.result.failures,x+14,y+(compact?46.640625:50.640625),w-28,26,{skin:'battle-card-counts',fontFace:roundFace});
          if(showCards){
            const cardY=y+(compact?78:82);
            r.team.forEach((id,i)=>{
              const p=players.find(item=>item.id===id);
              if(!p)return;
              const card=r.result!.cards![id];
              add('portrait','task-card:'+r.number+':'+id,p.nickname,x+sectionPad+i%cardCols*(cardCw+cardGap),cardY+Math.floor(i/cardCols)*(cardRowH+cardRowGap),cardCw,cardRowH,{
                skin:'battle-token',fontSize:portrait,image:p.avatarUrl??p.wechatAvatarUrl??'emblems/'+(p.avatar??'cards')+'.png',count:p.seat,
                badge:card===true?'✓':card===false?'×':undefined,selected:p.id===doc.user?.id,
                detail:cardDetail(id),tone:card===true?'green':card===false?'red':'muted'
              });
            });
            txt('round-result-privacy:'+r.number,r.result.masked?'混沌迷雾已解密，显示实际出牌。':'复盘已解密出征队员实际出牌。',y+totalResultH-(compact?19:22),12.5,{align:'center',tone:'muted',lineHeight:17.5},x+14,w-28);
          }else if(!masked){
            txt('round-result-privacy:'+r.number,'任务牌未记录个人出牌，仅展示总数。',y+(compact?78.640625:82.640625),12.5,{align:'center',tone:'muted',lineHeight:17.5},x+14,w-28);
          }
          y=frame.y+frame.height+(adminReplay?8:doc.kind==='replay'?22:10);
          if(revealed && r.result.settlement)para('round-settlement:'+r.number,settlementText(r.result));
        }
        if(doc.kind==='replay'){const actions=(doc.replay?.brawlReplayTimeline??[]).filter(action=>action.roundNumber===r.number&&action.roundNumber!==0&&action.phase!=='game_start'&&action.phase!=='assassination');if(actions.length){heading('round-brawl-title:'+r.number,'本轮仙魔法宝');for(const action of actions)brawlCardPara('round-brawl:'+action.id,'⚡ '+brawlTimelineText(action,doc.replay?.brawlRoles?.[action.actorId],doc.replay?.brawlBonusRoles?.[action.actorId]),12,'gold');}}
        // Replay inspection and early-window records are rendered once in the shared disclosure sections below.
      }
  };
  const renderCompactHistoryRounds=(rounds:RoundView[],players:Player[],anonymous:boolean,isReplay=false)=>{
    const revealed=isReplay||doc.game?.phase==='finished'||doc.game?.phase==='aborted';
    const cardPad=8,innerX=x+cardPad,innerW=w-cardPad*2,chipGap=3,chipH=22;
    const playerName=(id:string)=>{const p=players.find(item=>item.id===id);return p?p.seat+'号'+p.nickname:'未知';};
    for(const r of rounds){
      const frame=panel('round-vote-frame:'+r.number,y,1,'battle-section');
      let cy=y+cardPad;
      const state=r.cancellation?'提案撤回':r.result?(r.result.passed?'✓ 任务成功':'× 任务失败'):r.vote?(r.vote.passed?'待结算':'× 流局'):'未完成';
      const stateTone=r.result?(r.result.passed?'green':'red'):r.vote&&!r.vote.passed?'red':'gold';
      const stateW=Math.max(58,measure(state,11,'sans','700')+14);
      const missionLabel=WUYUE_MISSIONS[r.mission-1]?.title??('任务'+r.mission);
      txt('round:'+r.number,'第'+r.number+'次 · '+missionLabel,cy,13,{weight:'700',tone:'gold',lineHeight:20},innerX,innerW-stateW-6);
      add('label','round-state:'+r.number,state,innerX+innerW-stateW,cy,stateW,20,{skin:'compact-state-pill',fontSize:11,tone:stateTone});
      cy+=23;
      const captain=players.find(p=>p.id===r.captainId);
      const metaText='领队：'+(captain?captain.seat+'号'+captain.nickname:'未知')+'('+(r.direction==='clockwise'?'↻':'↺')+') · 出征：'+r.team.map(playerName).join('、');
      const metaLines=wrapText(metaText,Math.max(60,innerW-6),t=>measure(t,11.5,'system','400'));
      txt('round-party:'+r.number,metaText,cy,11.5,{fontFace:'system',weight:'400',lines:metaLines,lineHeight:16},innerX,innerW);
      cy+=metaLines.length*16+4;
      if(proposalNotice(r)){const noticeLines=wrapText(proposalNotice(r),innerW,t=>measure(t,11));txt('round-cancellation:'+r.number,proposalNotice(r),cy,11,{tone:'muted',lines:noticeLines,lineHeight:15},innerX,innerW);cy+=noticeLines.length*15+3;}
      if(r.vote?.forced){txt('round-forced:'+r.number,'两流必发 · 免表决直接出征',cy,11,{tone:'gold',lineHeight:16},innerX,innerW);cy+=18;}
      else if(r.vote){
        const voteLine='表决：✓'+r.vote.approvals+'  ×'+r.vote.rejections+'  −'+(r.vote.abstentions??0)+'  '+(r.vote.passed?'通过':'流局')+(r.militaryWager?' · 军令状':'');
        txt('round-vote:'+r.number,voteLine,cy,11.5,{weight:'600',lineHeight:17},innerX,innerW);
        cy+=19;
        if(revealed&&adjustedVoteText(r.vote)){const adjLines=wrapText(adjustedVoteText(r.vote),innerW,t=>measure(t,11));txt('round-original-votes:'+r.number,adjustedVoteText(r.vote),cy,11,{tone:'muted',lines:adjLines,lineHeight:15},innerX,innerW);cy+=adjLines.length*15+3;}
        const showBallots=(!anonymous||revealed)&&Boolean(r.vote.ballots);
        if(showBallots){
          const cols=innerW>=340?4:3,cw=(innerW-chipGap*(cols-1))/cols;
          players.forEach((p,i)=>{
            const b=r.vote!.ballots![p.id],mark=b===true?'✓':b===false?'×':b==='abstain'?'−':'?';
            const tone=b===true?'green':b===false?'red':b==='abstain'?'gold':undefined;
            add('label','public-ballot:'+r.number+':'+p.id,p.seat+' '+p.nickname+' '+mark,innerX+i%cols*(cw+chipGap),cy+Math.floor(i/cols)*(chipH+chipGap),cw,chipH,{skin:'compact-ballot-chip',fontSize:11,weight:'600',tone,badge:b===true?'✓':b===false?'×':b==='abstain'?'−':undefined,detail:b===true?'准行':b===false?'封驳':b==='abstain'?'旁观':''});
          });
          cy+=Math.ceil(players.length/cols)*(chipH+chipGap)+2;
        }else if(anonymous){txt('round-vote-privacy:'+r.number,'匿名组队投票，终局揭晓个人票型。',cy,11,{tone:'muted',lineHeight:15},innerX,innerW);cy+=17;}
      }else if(!r.cancellation){txt('round-vote-pending:'+r.number,'本次表决未完成',cy,11,{tone:'muted',lineHeight:15},innerX,innerW);cy+=17;}
      if(r.result){
        cy+=2;
        add('label','round-result-rule:'+r.number,'',innerX,cy,innerW,1,{skin:'rule'});cy+=5;
        const masked=r.result.masked&&(!revealed||r.result.successes<0||r.result.failures<0);
        const resultText=masked?'任务：混沌迷雾 · 牌数隐藏':'任务：成功×'+r.result.successes+'  失败×'+r.result.failures;
        txt('round-result:'+r.number,resultText,cy,11.5,{weight:'700',tone:masked?'gold':r.result.passed?'green':'red',lineHeight:17},innerX,innerW);
        cy+=19;
        if(revealed&&!masked&&r.result.cards){
          const cols=innerW>=340?4:3,cw=(innerW-chipGap*(cols-1))/cols;
          r.team.forEach((id,i)=>{
            const p=players.find(item=>item.id===id),card=r.result!.cards![id];
            const label=(p?p.seat+'号 ':'')+(card===true?'✓护经':card===false?'×作祟':'无记录');
            add('label','task-card:'+r.number+':'+id,label,innerX+i%cols*(cw+chipGap),cy+Math.floor(i/cols)*(chipH+chipGap),cw,chipH,{skin:'compact-task-chip',fontSize:11,weight:'600',tone:card===true?'green':card===false?'red':'muted',badge:card===true?'✓':card===false?'×':undefined,detail:card===true?'护经':card===false?'作祟':'无记录'});
          });
          cy+=Math.ceil(r.team.length/cols)*(chipH+chipGap)+2;
        }
        if(revealed&&r.result.settlement){const sLines=wrapText(settlementText(r.result),innerW,t=>measure(t,11));txt('round-settlement:'+r.number,settlementText(r.result),cy,11,{tone:'muted',lines:sLines,lineHeight:15},innerX,innerW);cy+=sLines.length*15+2;}
      }
      if(isReplay){
        const actions=(doc.replay?.brawlReplayTimeline??[]).filter(action=>action.roundNumber===r.number&&action.roundNumber!==0&&action.phase!=='game_start'&&action.phase!=='assassination');
        for(const action of actions){
          const text='⚡ '+brawlTimelineText(action,doc.replay?.brawlRoles?.[action.actorId],doc.replay?.brawlBonusRoles?.[action.actorId]);
          const lines=wrapText(text,innerW-14,t=>measure(t,11)),ch=lines.length*15+10;
          panel('round-brawl:'+action.id+':panel',cy,ch,'brawl-timeline-card',innerX,innerW).tone='gold';
          txt('round-brawl:'+action.id,text,cy+5,11,{tone:'gold',lines,lineHeight:15},innerX+10,innerW-14);
          cy+=ch+4;
        }
      }
      frame.height=cy-y+cardPad-2;
      y=frame.y+frame.height+8;
    }
  };
  const game=doc.game;
  if(doc.kind==='privacy'&&doc.privacy){
    const {confirming,ready,requiresPassphrase}=doc.privacy;
    const copy=(id:string)=>model.rows.find(row=>row.id===id)!.text;
    const gap=available<540?7:12;
    txt('privacy-title',model.title,y,21,{weight:'700',fixed:true,lineHeight:34},x,w-64);
    button('privacy:close','关闭',y,{skin:'pill',fixed:true,fontSize:13},x+w-54,54,34);
    y+=34+gap;bodyStart=y;
    const identity=copy('privacy:identity');
    y+=txt('privacy:identity',measure(identity,15,'sans','700')<=w?identity:identity.replace(' · ','\n'),y,15,{weight:'700',lineHeight:22}).height+gap;
    for(const row of feedback.filter(row=>row.id==='status'||row.id==='error')){
      y+=txt(row.id,row.text,y,12,{tone:row.id==='error'?'red':'gold',weight:'400',lineHeight:18}).height+gap;
    }
    if(confirming){
      y+=txt('privacy:effect',copy('privacy:effect'),y,14,{lineHeight:21}).height+gap;
      y+=txt('privacy:warning',copy('privacy:warning'),y,14,{tone:'red',weight:'700',lineHeight:21}).height+gap;
      y+=txt('privacy:proof',copy('privacy:proof'),y,14,{lineHeight:21}).height+6;
      button('privacy:verify',copy('privacy:verify'),y,{skin:requiresPassphrase?'input':'setup-c-select',selected:ready&&!requiresPassphrase,muted:!ready&&requiresPassphrase,fontSize:15},x,w,44);
      y+=44+gap;
      button('privacy:cancel',copy('privacy:cancel'),y,{skin:'pill',fontSize:16},x,(w-8)/2,48);
      button('privacy:submit',copy('privacy:submit'),y,{skin:'tool-action',fontSize:16,weight:'700',tone:'red',disabled:!ready},x+(w+8)/2,(w-8)/2,48);
      y+=48;
    }else{
      for(const id of ['privacy:profile','privacy:messages','privacy:account']){
        button(id,copy(id),y,{skin:'tool-action',tone:id==='privacy:account'?'red':undefined,fontSize:16,weight:'700'},x,w,46);
        y+=46+gap;
      }
      y+=txt('privacy:help',copy('privacy:help'),y,13,{tone:'muted',lineHeight:20}).height+gap;
      button('privacy:contract',copy('privacy:contract'),y,{skin:'pill',fontSize:14},x,w,40);y+=40;
    }
    bodyEnd=y;
  }else if(doc.kind==='passphrase-reminder'&&doc.user){
    const title=txt('newAccount:title',model.title,y+8,22,{weight:'700',tone:'gold',lineHeight:31});y=title.y+title.height+16;
    const target=txt('newAccount:identity',doc.user.nickname+' · 玩家 ID '+doc.user.playerCode,y,16,{weight:'700',lineHeight:24});y+=target.height+12;
    const warning=model.rows.find(r=>r.id==='newAccount:avatarWarning');
    if(warning)y+=txt(warning.id,warning.text,y,13,{tone:'red',lineHeight:19}).height+10;
    const detail=txt('newAccount:help',model.rows.find(r=>r.id==='newAccount:help')!.text,y,14,{lineHeight:23});y+=detail.height+20;
    button('newAccount:now','现在设置',y,{skin:'waiting-primary',fontSize:16,weight:'700'},x,w,48);y+=58;
    button('newAccount:later','稍后设置',y,{skin:'pill',fontSize:16},x,w,44);y+=58;bodyEnd=y;
  }else if(doc.kind==='passphrase'&&doc.passphrase){
    const p=doc.passphrase;y+=8;
    const title=txt('passphrase-title',p.mode==='admin'?'重置玩家口令':p.forced?'设置自己的私密口令':'账号口令',y,22,{weight:'700',tone:'gold',lineHeight:31});y+=title.height+16;
    const target=txt('passphrase-target',p.nickname+' · 玩家 ID '+p.playerCode,y,16,{weight:'700',lineHeight:24});y+=target.height+12;
    for(const row of feedback){const message=txt(row.id,row.text,y,row.id==='error'?12:14,{tone:row.id==='error'?'red':'gold',lineHeight:row.id==='error'?18:23,weight:'400'});y+=message.height+12;}
    const help=txt('passphrase-help',p.mode==='admin'?'请先线下核实本人身份。重置会退出该 ID 的所有旧登录；玩家用临时口令登录后，必须更换自己的私密口令。':p.forced?'你正在使用管理员提供的临时口令。请设置不同的新口令，完成后才能继续游戏。':'在自己的设备上保持自动登录；换设备时使用玩家 ID 和口令。保存后其他设备将退出。',y,14,{lineHeight:23});y+=help.height+16;
    txt('passphrase-label',p.mode==='admin'?'临时口令':'新私密口令',y,16,{weight:'700'});y+=30;
    button('passphrase:input',p.inputMask||'口令≥8位，含字母和数字',y,{skin:'input',fontSize:16,muted:!p.hasInput},x,w,48);y+=62;
    txt('passphrase-confirm-label','再次输入确认',y,16,{weight:'700'});y+=30;
    button('passphrase:confirm',p.confirmationMask||'再次输入相同口令',y,{skin:'input',fontSize:16,muted:!p.hasConfirmation},x,w,48);y+=58;
    if(p.mismatch){
      const issue=txt('passphrase-mismatch','两次输入的口令不一致，请重新确认。',y,12,{tone:'red',weight:'400',lineHeight:18});
      y+=issue.height+6;
    }
    const policyHint='口令≥8位，须含字母和数字，可使用符号。';
    const note=txt('passphrase-note',policyHint+(p.mode==='admin'?'临时口令请线下单独告诉本人。':'请避免使用容易猜到的内容。'),y,12,{tone:'muted',lineHeight:18,weight:'400'});y+=note.height+16;
    button('passphrase:submit',p.mode==='admin'?'确认重置口令':'保存私密口令',y,{skin:'waiting-primary',fontSize:16,weight:'700',disabled:!p.hasInput||!p.hasConfirmation||p.mismatch},x,w,48);y+=58;
    button(p.forced?'passphrase:logout':'passphrase:cancel',p.forced?'退出登录':'取消',y,{skin:'pill',fontSize:16},x,w,44);y+=58;bodyEnd=y;
  }else if(registration&&doc.profileEditing&&doc.profileDraft){
    const draft=doc.profileDraft;
    y=11;modalHeader('自定义头像和昵称');y+=6;
    const message=feedback.find(r=>r.id==='error'||r.id==='status');
    if(message)y+=txt(message.id,message.text,y,13,{tone:'red'}).height+10;
    add('portrait','registration:avatar','',x,y,56,56,{skin:'avatar',image:draft.avatarUrl??draft.wechatAvatarUrl??'emblems/leaf.png'});
    button('registration:upload','上传自定义头像',y+6,{skin:'pill',fontSize:14},x+68,w-68,44);y+=68;
    txt('nickname-label','昵称（选填）',y,14,{tone:'gold',weight:'700'});y+=26;
    button('input:nickname',draft.nickname||'留空将自动生成昵称',y,{skin:'input',fontSize:15,fontFace:'system',muted:!draft.nickname},x,w,44);y+=54;
    y+=txt('auth-content-safety',LOGIN_PROFILE_NOTICE,y,12,{tone:'muted',lineHeight:17}).height+12;
    avatarGrid();bodyEnd=y;
  }else if(auth){
    const switching=model.web!.authMode==='switch', compact=available<550;
    const gap=registration&&compact?(available<475?3:7):compact?7:12, fieldH=compact?42:48;
    const copy=(id:string,text:string,size=13,tone:WebNode['tone']='muted')=>{
      const node=txt(id,text,y,size,{tone,lineHeight:size+5,weight:registration&&id==='auth-label'?'700':'400'});
      y+=node.height+gap;
    };
    y=compact?12:18;
    txt('auth-title',switching?'恢复我的账号':'微信登录',y,21,{fontFace:'sans',weight:'700',tone:'gold',fixed:true,lineHeight:32},x,w-50);
    button(model.web!.backId??'authClose','关闭',y,{skin:'pill',fontSize:12,fixed:true},x+w-44,44,32);
    y+=32+gap;
    add('label','auth-rule','',x,y,w,1,{skin:'rule',fixed:true}); y+=gap; bodyStart=y;
    const tabW=(w-8)/2;
    button('auth:create','微信登录',y,{skin:'auth-tab',fontSize:13.5,selected:!switching},x,tabW,fieldH);
    button('auth:switch','恢复我的账号',y,{skin:'auth-tab',fontSize:13.5,selected:switching},x+tabW+8,tabW,fieldH);
    y+=fieldH+gap;
    if (switching) {
      copy('auth-label','玩家 ID（非房间号）',15,'gold');
      button('input:switch',model.web!.switchCode||'请输入 6 位玩家 ID',y,{skin:'input',fontSize:16,muted:!model.web!.switchCode},x,w,fieldH);
      y+=fieldH+gap;
      copy('auth-key-label','账号口令',15,'gold');
      button('input:recovery','•'.repeat(model.web!.recoveryCode?.length??0)||'账号口令或管理员临时口令',y,{skin:'input',fontSize:16,muted:!model.web!.recoveryCode},x,w,fieldH);
      y+=fieldH+gap;
      copy('auth-note','忘记口令或尚未设置？请联系管理员核实身份后重置。',12);
    } else {
      copy('auth-intro','首次登录将用当前微信创建玩家账号，保存对局战绩。下次进入自动登录。');
      if(registration){
        copy('auth-label','新玩家资料（选填）',15,'gold');
        const rowH=compact?44:45;
        panel('registration:options',y,rowH*3,'registration-options');
        for(const [option,label] of [['wechat','使用微信头像和昵称'],['custom','自定义头像和昵称'],['skip','暂不设置']] as const){
          const selected=option===(doc.loginSelection??'skip');
          const preview=selected&&option!=='skip'?doc.profileDraft:undefined;
          const awaiting=option==='wechat'&&doc.loginAwaitTap;
          button('registration:'+option,awaiting?'点击选择微信头像和昵称':label,y,{
            skin:'registration-option',selected,fontSize:14,
            image:preview?.avatarUrl??preview?.wechatAvatarUrl??(preview?'emblems/leaf.png':undefined),
            detail:preview?preview.nickname||'自动生成昵称':option==='skip'?'自动生成昵称':undefined,
            badge:option==='wechat'&&!selected&&!awaiting?'推荐':undefined,
          },x,w,rowH);
          y+=rowH;
        }
        y+=gap;
        copy('auth-content-safety',LOGIN_PROFILE_NOTICE,12);
      }else{
        copy('auth-label','新玩家昵称（选填）',15,'gold');
        button('input:nickname',model.web!.nickname||'留空将自动生成昵称',y,{skin:'input',fontSize:15,muted:!model.web!.nickname},x,w,fieldH);
        y+=fieldH+gap;
        copy('auth-content-safety',NICKNAME_CONTENT_SAFETY_NOTICE,12);
      }
      const termsWidth=registration?Math.min(100,Math.max(76,w*.30)):Math.min(100,w*.30),privacyWidth=registration?Math.min(126,Math.max(102,w*.38)):Math.min(126,w*.38);
      button('consent:toggle','我同意',y,{skin:'consent-check',selected:!!model.web!.loginAccepted},x,w-termsWidth-privacyWidth,38);
      button('consent:terms','用户协议',y,{skin:'consent-link'},x+w-termsWidth-privacyWidth,termsWidth,38);
      button('consent:privacy','隐私保护指引',y,{skin:'consent-link'},x+w-privacyWidth,privacyWidth,38);
      y+=38+gap;
    }
    const message=feedback.find(r=>r.id==='error'||r.id==='status');
    if(message)copy(message.id,message.text,12,message.id==='error'?'red':'gold');
    const disabled=switching?!/^\d{6}$/.test(model.web!.switchCode??'')||!model.web!.recoveryCode:!model.web!.loginAccepted;
    button('login',switching?'验证口令，恢复账号':'同意并微信登录',y,{skin:'waiting-primary',fontSize:16,disabled:disabled||message?.id==='status'},x,w,46);
    y+=46;
    for(const account of model.web!.knownAccounts??[]){
      y+=gap;
      const removeW=account.id?42:0;
      button('known:'+account.playerCode,account.nickname+'  #'+account.playerCode+' · 继续',y,{skin:'pill'},x,w-(removeW?removeW+6:0),42);
      if(account.id)button('forgetAccount:'+account.id,'✕',y,{skin:'social-remove',tone:'red',fontSize:14,weight:'700'},x+w-removeW,removeW,42);
      y+=42;
    }
    bodyEnd=y;
  }else if(adminFriends){
    const title=txt('admin-friends-title','【'+(doc.adminFriendOwner??'')+'】的仙友圈子',y+3.5,21,{fontFace:'display',tone:'gold',fixed:true,lineHeight:21},x,w-60);button('page:users','关闭',y,{skin:'admin-tool',fontSize:12,fixed:true},x+w-49,49,28);y+=Math.max(42,title.height+21);bodyStart=y;
    if(!doc.adminFriends?.length){txt('admin-friends-empty','暂无好友记录',y+12,14,{fontFace:'system',tone:'muted'});y+=48;}
    for(const [i,f] of (doc.adminFriends??[]).entries()){const lines=wrapText(f.nickname+' ('+f.player_code+')',w-98,t=>measure(t,16,'system')),h=Math.max(37,lines.length*21+16);panel('admin-friend:'+i,y,h,'admin-friend-row');txt('admin-friend-name:'+i,f.nickname+' ('+f.player_code+')',y+8,16,{fontFace:'system',lines,lineHeight:21},x+12,w-98);txt('admin-friend-status:'+i,f.status==='accepted'?'已互关好友':'申请中',y+11,12,{fontFace:'system',tone:f.status==='accepted'?'green':'gold',align:'right'},x+w-80,68);y+=h+8;}y-=8;bodyEnd=y;
  }else if(doc.kind==='code-editor'&&doc.playerCodeEditor){
    const d=doc.playerCodeEditor;y=19;bodyStart=19;
    txt('codeEditor-title',d.user.nickname+' · 仙友码管理',y+7.5,15,{weight:'700',tone:'gold',lineHeight:22.5},x,w-56);button('codeEditor:close','关闭',y,{skin:'admin-back',fontSize:13},x+w-44,44,37.5);add('label','codeEditor-rule','',x,y+47.5,w,1,{skin:'admin-rule'});y+=62.5;
    txt('codeEditor-current','当前仙友码：'+d.currentCode,y,13,{lineHeight:19.5,emphasis:[{text:d.currentCode,weight:'700'}]});y+=32.5;
    const help=txt('codeEditor-help','改号保留账号、好友和会员；从未开局则释放旧号，存在任何已开局记录则保留旧号。',y,13,{tone:'muted',lineHeight:19.5});y+=help.height+12;
    txt('codeEditor-label','新仙友码',y,12.5,{weight:'600',lineHeight:18.75});y+=24.75;button('codeEditor:input',d.code,y,{skin:'admin-input',fontSize:13.5},x,w,38);y+=38;
    const available=d.check&&['available','reserved'].includes(d.check.status),status=d.check?.status;
    if(d.check){const hint=txt('codeEditor-status',status==='occupied'?'已占用：'+(d.check.nickname??'')+'，不能分配。':status==='retired'?'该旧号关联历史对局，不能分配。':status==='current'?'这是玩家当前号码。':status==='reserved'?'后台预留号，可以分配。':'号码可用。',y,13,{tone:available?'green':'muted',lineHeight:19.5});y+=hint.height+26;}
    button('codeEditor:save','保存仙友码',y,{skin:'admin-primary',fontSize:14,disabled:!available},x,102,39);y+=53;add('label','codeEditor-history-rule','',x,y,w,1,{skin:'admin-rule'});y+=10;button('codeEditor:history',(d.expanded?'▾':'▸')+' 改号记录',y,{skin:'plain-summary',fontSize:13},x,w,22);y+=49;
    if(d.expanded){if(!d.history.length){txt('codeEditor-empty','尚无改号记录。',y,13);y+=32.5;}for(const [i,h] of d.history.entries()){const n=txt('codeEditor-history:'+i,h.oldCode+' → '+h.newCode+' · 旧号'+(h.retained?'保留':'释放')+' · '+formatDate(h.createdAt),y,13);y+=n.height+13;}}
    if(d.notice){const n=txt('codeEditor-notice',d.notice,y,13,{tone:'green'});y+=n.height+13;}for(const n of nodes)n.fontFace='system';bodyEnd=y;
  }else if(doc.kind==='admin'){
    panel('admin-header',0,80.59375,'admin-header',0,v.width);
    button('back','返回大厅',0,{skin:'nav-back'},8,44,44);
    txt('admin-title','⛩️ 法坛中枢',10,16,{fontFace:'display',tone:'gold',lineHeight:24},56,v.width-150);
    add('label','admin-status','● 系统正常',v.width-88,11,72,21,{skin:'admin-status',fontSize:11});
    button('admin:refresh','🔄 刷新数据',44,{skin:'admin-tool',fontSize:12.5},v.width/2-86,94,28);
    button('admin:logout','🚪 登出',44,{skin:'admin-tool',fontSize:12.5,tone:'red'},v.width/2+16,70,28);
    // The web admin header stays pinned while the navigation and cards scroll.
    for(const node of nodes)node.fixed=true;
    const tabs=[['page:overview','📊 运营看板'],['page:settings','⚙️ 运营策略'],['page:users','👥 仙友用户 ('+(doc.adminUserTotal??0)+')'],['page:rooms','🏛️ 法坛对局'],['page:codes','🎟️ 兑换码 ('+(doc.adminCodes?.length??0)+')'],['page:reviews','🛡️ 内容审核'],['page:special','专属房与靓号']];
    y=86.59375;const navFrame=panel('admin-nav',80.59375,1,'admin-nav',0,v.width);let nx=12;for(const [id,label] of tabs){const tw=measure(label!,12.5,'system','600')+22;if(nx+tw>v.width-12){nx=12;y+=36;}button(id!,label!,y,{skin:'admin-tab',selected:model.web?.activeTab===id||id==='page:rooms'&&model.web?.activeTab==='page:games',fontSize:12.5,weight:'600'},nx,tw,30);nx+=tw+6;}navFrame.height=y+37-80.59375;y+=53;
    const aw=v.width-32,ax=16;
    if(model.web?.activeTab==='page:overview'&&doc.adminOverview){
      const a=doc.adminOverview,bannerText=a.freeAccessMode?'当前系统处于【冷启动全员免费体验阶段】。所有对局复盘、高级角色板子均向所有玩家零门槛免费开放，无任何弹窗广告或付费限制，让玩家尽享纯粹开黑乐趣！':'当前已切换至【商业化运营模式】。玩家看激励视频广告可获得 24 小时灵气特权或兑换 VIP 会员。';
      const lines=wrapText(bannerText,aw-42,t=>measure(t,12.5)),bh=109+lines.length*18.75;
      panel('admin-banner',y,bh,'admin-banner',ax,aw);txt('admin-banner-title',a.freeAccessMode?'🎉 公测全员畅玩模式生效中':'💼 商业化运营模式生效中',y+17,15,{tone:'green',fontFace:'display'},ax+21,aw-42);
      txt('admin-banner-text',bannerText,y+42,12.5,{lineHeight:18.75},ax+21,aw-42);
      button('admin:mode',a.freeAccessMode?'切换为商业化模式':'一键恢复全员免费模式',y+bh-53,{skin:'admin-primary',fontSize:14},ax+21,144,37);y+=bh+20;
      const metrics=[['👥 累计注册用户',a.totalUsers],['🌱 今日新增用户',a.todayNewUsers],['⚡ 活跃房间',a.activeRoomsCount],['🔌 在线长连接 (WS)',a.onlineConnections],['📜 累计对局总数',a.totalGames],['⚔️ 今日对局场次',a.todayGames]];
      const metricCols=Math.max(1,Math.floor((aw+12)/162));metrics.forEach(([label,value],i)=>add('label','admin-metric:'+i,String(value),ax+i%metricCols*(aw+12)/metricCols,y+Math.floor(i/metricCols)*86,(aw-12*(metricCols-1))/metricCols,74,{skin:'admin-metric',detail:String(label)}));y+=Math.ceil(metrics.length/metricCols)*86+8;
      panel('admin-shortcuts',y,142,'admin-card',ax,aw);txt('admin-shortcuts-title','⚡ 运营快捷捷径',y+18,15,{fontFace:'display'},ax+19,aw-38);
      const actions=[['page:settings','📢 发送全服实时公告'],['page:users','🔍 查询与管理仙友'],['page:rooms','🏛️ 巡查法坛房间'],['page:codes','🎟️ 批量生成 VIP 兑换码']];
      let shortcutX=ax+19,shortcutY=y+56;for(const [id,label] of actions){const bw=measure(label!,12,'system','700')+24;if(shortcutX+bw>ax+aw-19){shortcutX=ax+19;shortcutY+=40;}button(id!,label!,shortcutY,{skin:'admin-tool',fontSize:12},shortcutX,bw,28);shortcutX+=bw+12;}y=shortcutY+46;
    }else if(model.web?.activeTab==='page:special'&&doc.adminSpecial&&!doc.adminSpecial.editing){
      const d=doc.adminSpecial,roomPanel=panel('admin-special-rooms',y,1,'admin-card',ax,aw);y+=19;
      txt('special-room-title','专属房管理',y+7.5,16,{fontFace:'display'},ax+18,aw-150);button('special:new','新建专属房',y,{skin:'admin-primary',fontSize:14},ax+aw-121,102,39);y+=53;
      const intro=txt('special-room-help','专属房长期保留房号与默认配置。只指定房主管理者，朋友无需提前登记。',y,13,{tone:'muted',lineHeight:19.5},ax+19,aw-38);y+=intro.height+12;
      if(!d.rooms.length){y+=13;txt('special-room-empty','尚无专属房，可在此创建。',y,13,{},ax+19,aw-38);y+=51.5;}
      for(const r of d.rooms){
        const card=panel('special-room:'+r.id,y,1,'admin-special-card',ax+19,aw-38),px=ax+32,cw=aw-64;
        txt('special-room-name:'+r.id,r.code+' · '+r.name,y+13,14,{weight:'700'},px,cw);y+=40;
        const phase=r.activeRoomId?({waiting:'等待入席',playing:'对局进行中',finished:'已结束 · 待续局'}[r.activePhase??'waiting']):'待开桌';
        const info=txt('special-room-info:'+r.id,'房主：'+r.managerName+' #'+r.managerCode+' · '+r.settings.playerCount+'人 · '+(r.hasPassword?'有密码':'无密码')+' · '+phase,y,13,{lineHeight:19.5},px,cw);y+=info.height+8;
        button('special:edit:'+r.id,'修改配置与密码',y,{skin:'admin-tool',fontSize:11.5,disabled:!!r.activeRoomId},px,107,28);
        if(r.activeRoomId)button('special:end:'+r.id,'结束本次房间',y-2,{skin:'admin-tool',fontSize:11.5,tone:'red'},px+110,92,30);y+=36;
        if(r.activeRoomId){const hint=txt('special-room-hint:'+r.id,r.activePhase==='finished'?'本局已结束，房主可返回等待区续局；也可结束本次房间后重新开桌。':'本次房间关闭后可编辑配置；等待区改密可由房主直接操作。',y,13,{tone:'muted',lineHeight:19.5},px,cw);y+=hint.height+8;}
        y+=3;card.height=y-card.y;y+=10;
      }if(d.rooms.length)y+=9;roomPanel.height=y-roomPanel.y;y+=20;
      const codePanel=panel('admin-special-codes',y,1,'admin-card',ax,aw);y+=19;txt('special-code-title','仙友靓号管理',y,15,{fontFace:'display'},ax+19,aw-38);y+=38;const help=txt('special-code-help','预留号不会随机分配；分配后仍在此显示持有玩家和分配记录。分配号码请在“仙友用户”中点击“改仙友码”。',y,13,{tone:'muted',lineHeight:19.5},ax+19,aw-38);y+=help.height+12;
      const columns=aw-38>=310?2:1,fw=(aw-38-(columns-1)*10)/columns;
      for(const [i,id,label,value] of [[0,'special:reserveCode','六位仙友码',d.reserveDraft?.code??''],[1,'special:reserveNote','备注',d.reserveDraft?.note??'']] as const){const px=ax+19+i%columns*(fw+10),py=y+Math.floor(i/columns)*72.75;txt(id+'-label',label,py,12.5,{weight:'600',lineHeight:18.75},px,fw);button(id,value,py+18.75,{skin:'admin-input',fontSize:13.5},px,fw,38);}y+=Math.ceil(2/columns)*72.75;
      button('special:reserve','预留号码',y,{skin:'admin-primary',fontSize:14},ax+19,fw,39);y+=51;
      txt('special-code-counts','待分配 '+d.codes.filter(c=>c.state==='reserved').length+' · 已分配 '+d.codes.filter(c=>c.state==='assigned').length+' · 历史旧号 '+d.codes.filter(c=>c.state==='retired').length,y,13,{tone:'muted'},ax+19,aw-38);y+=31.5;
      if(!d.codes.length){txt('special-code-empty','暂无预留或已分配的靓号。',y,13,{},ax+18,aw-36);y+=36;}
      for(const c of d.codes){const card=panel('special-code-card:'+c.code,y,1,'admin-special-card',ax+19,aw-38),px=ax+32,cw=aw-64;txt('special-code:'+c.code,c.code+' · '+(c.state==='assigned'?'已分配':c.state==='retired'?'历史旧号保留':'待分配'),y+13,14,{weight:'700'},px,cw);y+=40;
        for(const [key,value] of [['owner',c.nickname?(c.state==='assigned'?'持有玩家':'原玩家')+'：'+c.nickname:''],['note',c.note?'备注：'+c.note:''],['allocation',c.state==='assigned'?'原仙友码：'+c.oldCode+' · 分配时间：'+(c.assignedAt?new Date(c.assignedAt).toLocaleString('zh-CN'):'—'):'']])if(value){const n=txt('special-code-'+key+':'+c.code,value,y,13,{lineHeight:19.5},px,cw);y+=n.height+6;}
        if(c.state==='reserved'){button('special:release:'+c.code,'解除预留',y,{skin:'admin-tool',fontSize:11.5},px,70,30);y+=36;}y+=c.state==='reserved'?7:13;card.height=y-card.y;y+=10;
      }if(d.codes.length)y+=9;codePanel.height=y-codePanel.y;y+=20;
      const historyPanel=panel('admin-special-history',y,1,'admin-card',ax,aw);y+=18;txt('special-history-title','分配记录',y,15,{fontFace:'display'},ax+18,aw-36);y+=36;const historyHelp=txt('special-history-help','按时间倒序展示改号历史；号码释放或重新分配后，历史记录仍可回看。',y,13,{tone:'muted'},ax+18,aw-36);y+=historyHelp.height+14;
      if(!d.history.history.length){txt('special-history-empty','暂无分配记录。',y,13,{},ax+19,aw-38);y+=32;}
      for(const h of d.history.history){const card=panel('special-allocation-card:'+h.id,y,1,'admin-special-card',ax+19,aw-38),px=ax+32,cw=aw-64;txt('special-allocation:'+h.id,h.oldCode+' → '+h.newCode,y+13,14,{weight:'700'},px,cw);y+=40;const info=txt('special-allocation-player:'+h.id,'玩家：'+(h.nickname??'账号已删除')+' · '+(h.retained?'当时保留旧号':'当时释放旧号'),y,13,{lineHeight:19.5},px,cw);y+=info.height+6;if(h.note){const note=txt('special-allocation-note:'+h.id,'预留备注：'+h.note,y,13,{lineHeight:19.5},px,cw);y+=note.height+6;}txt('special-allocation-date:'+h.id,new Date(h.createdAt).toLocaleString('zh-CN'),y,10.833,{tone:'muted'},px,cw);y+=30.5;card.height=y-card.y;y+=10;}
      if(d.history.nextCursor){button('special:more','加载更多分配记录',y,{skin:'admin-tool'},ax+18,aw-36,38);y+=50;}y+=12;historyPanel.height=y-historyPanel.y;
    }else if(model.web?.activeTab==='page:rooms'||model.web?.activeTab==='page:games'){
      const frame=panel('admin-rooms-panel',y,1,'admin-card',ax,aw);y+=19;
      txt('admin-rooms-title','法坛对局监控',y,16,{weight:'700'},ax+19,aw-38);y+=34;
      const history=model.web.activeTab==='page:games',monitor=doc.roomMonitor;
      const selected=history?'page:games':'roomFilter:'+(monitor?.filter??'active');
      const filters=[...Object.entries(roomFilters).map(([key,label])=>['roomFilter:'+key,label]),['page:games','历史对局'],['roomFilter:special','专属房间']];
      const cols=aw-38>=440?5:3,cellWidth=(aw-38-6*(cols-1))/cols;
      filters.forEach(([id,label],i)=>{
        button(id!,label!,y+Math.floor(i/cols)*50,{skin:'admin-tab',selected:id===selected,fontSize:13},
          ax+19+(i%cols)*(cellWidth+6),cellWidth,44);
      });
      y+=Math.ceil(filters.length/cols)*50+8;
      if(!history){
        if(monitor&&(monitor.offset>0||monitor.hasMore)){
          if(monitor.offset)button('roomsPrev','上一页',y,{skin:'admin-tool'},ax+19,74,44);
          txt('roomsPage','第 '+(monitor.offset/20+1)+' 页',y+12,13,{align:'center'},ax+95,aw-190);
          if(monitor.hasMore)button('roomsNext','下一页',y,{skin:'admin-tool'},ax+aw-93,74,44);
          y+=56;
        }
        if(!doc.adminRooms?.length){txt('admin-rooms-empty','当前没有符合条件的房间',y+20,13,{tone:'muted',align:'center'},ax+18,aw-36);y+=76;}
        for(const r of doc.adminRooms??[]){
          const card=panel('admin-room:'+r.id,y,1,'admin-user-card',ax+19,aw-38),px=ax+34,cw=aw-68;
          const phase=({'waiting':'等待入席','playing':'对局进行中','finished':'已结束 · 待续局','closed':'已关闭'}[r.phase]??r.phase);
          const phaseWidth=measure(phase,13,'system','700')+8;
          const stacked=cw<phaseWidth+128;
          txt('admin-room-title:'+r.id,'房间 #'+r.code,y+13,16,{tone:'gold',weight:'700'},px,stacked?cw:cw-phaseWidth);
          txt('admin-room-phase:'+r.id,phase,y+(stacked?39:15),13,{weight:'700',align:stacked?'left':'right'},stacked?px:px+cw-phaseWidth,phaseWidth);
          y+=stacked?64:44;
          const info=txt('admin-room-info:'+r.id,'房主：'+r.hostNickname+'\n在线 '+r.onlineCount+' 人 · 在席 '+r.memberCount+' / '+r.playerCount+' 人\n语音：'+(r.voiceChatEnabled?'开启':'无语音'),y,13,{lineHeight:21},px,cw);
          y+=info.height+4;
          for(const [i,line] of roomTiming(r,monitor?.now??Date.now()).entries()){
            y+=txt('admin-room-time:'+r.id+':'+i,line,y,13,{tone:'gold',weight:'600'},px,cw).height;
          }
          y+=txt('admin-room-created:'+r.id,'创建于 '+new Date(r.createdAt).toLocaleTimeString('zh-CN'),y+4,12,{tone:'muted'},px,cw).height+14;
          button('room:'+r.id,'强制解散',y,{skin:'admin-tool',fontSize:13,tone:'red'},px,104,44);
          y+=57;card.height=y-card.y;y+=14;
        }
      }else{
        if(!doc.adminGames?.length){txt('admin-games-empty','暂无历史对局数据',y+20,13,{tone:'muted',align:'center'},ax+18,aw-36);y+=76;}
        for(const g of doc.adminGames??[]){
          const start=y,card=panel('admin-game:'+g.id,y,1,'admin-user-card',ax+19,aw-38),px=ax+34,cw=aw-68;
          const title='房间 #'+g.roomCode,suffix='('+g.playerCount+'人局)',winner=g.winner==='blue'?'蓝方 · 取经正果':g.winner==='red'?'红方 · 群妖乱道':'平局/中止',titleNatural=measure(title,16,'system','700')+5+measure(suffix,14,'sans'),winnerNatural=measure(winner,13.5,'system','700'),leftW=Math.min(titleNatural,cw*titleNatural/(titleNatural+winnerNatural)),rightW=Math.min(winnerNatural,cw-leftW),titleWrapped=titleNatural>leftW+.1,titleH=titleWrapped?42:21,winnerLines=wrapText(winner,rightW,t=>measure(t,13.5,'system','700')),winnerH=winnerLines.length*19,headH=Math.max(titleH,winnerH);
          txt('admin-game-title:'+g.id,title,y+13+(headH-titleH)/2,16,{weight:'700',lineHeight:21},px,leftW);
          txt('admin-game-count:'+g.id,suffix,y+13+(headH-titleH)/2+(titleWrapped?21:1),14,{fontFace:'sans',tone:'muted',lineHeight:20},titleWrapped?px:px+measure(title,16,'system','700')+5,titleWrapped?leftW:measure(suffix,14,'sans')+.1);
          txt('admin-game-winner:'+g.id,winner,y+13+(headH-winnerH)/2,13.5,{weight:'700',tone:g.winner==='red'?'red':g.winner==='blue'?'blue':'muted',align:'right',lineHeight:19,lines:winnerLines},px+cw-rightW,rightW);y+=13+headH+8;
          add('label','admin-game-rule:'+g.id,'',px,y,cw,1,{skin:'admin-rule'});y+=7;
          for(const [key,value] of [['reason','结案原因：'+(g.reason||'—')],['ended','结束时间：'+(g.endedAt?new Date(g.endedAt).toLocaleString('zh-CN'):'—')],['id','对局ID：'+g.id]]){const n=txt('admin-game-'+key+':'+g.id,value!,y,key==='id'?11:12,{fontFace:key==='id'?'mono':'system',tone:key==='id'?'gold':'muted',lineHeight:16},px,cw);y+=n.height+3;}
          y+=3;add('label','admin-game-end-rule:'+g.id,'',px,y,cw,1,{skin:'admin-rule'});y+=9;
          button('replay:'+g.id,'🔍 查看本局完整复盘',y,{skin:'admin-primary',fontSize:14},px,cw,37);y+=50;card.height=y-start;y+=10;
        }
        if(model.rows.some(r=>r.id==='more:games')){button('more:games','加载更多对局',y,{skin:'admin-tool'});y+=50;}
      }y+=5;frame.height=y-frame.y;
    }else if(model.web?.activeTab==='page:codes'){
      const d=doc.adminCodeDraft??{count:'5',days:'30',note:''},frame=panel('admin-code-generator',y,334,'admin-card',ax,aw),px=ax+19,iw=aw-38;y+=19;
      txt('admin-code-title','🎟️ 批量生成 VIP 兑换码',y,15,{fontFace:'display'},px,iw);y+=51;
      txt('codeDraft-count-label','生成数量',y,12.5,{weight:'600'},px,100);txt('codeDraft-days-label','VIP 有效天数',y,12.5,{weight:'600'},px+110,120);y+=30;
      button('codeDraft:count',d.count,y,{skin:'admin-web-input',fontSize:13.5},px,100,48);button('codeDraft:days',d.days,y,{skin:'admin-web-input',fontSize:13.5},px+110,120,48);y+=74;
      const inlineGenerate=iw>=321.1,noteW=inlineGenerate?iw-121.1:iw;txt('codeDraft-note-label','备注说明（可选）',y,12.5,{weight:'600'},px,noteW);y+=30;button('codeDraft:note',d.note||'如：小红书公测抽奖福利 / 社群专属',y,{skin:'admin-web-input',fontSize:13.5,detail:d.note?undefined:'placeholder'},px,noteW,48);
      button('generateDraft','🚀 立即生成',y+(inlineGenerate?-9.5:58),{skin:'admin-primary',fontSize:14},inlineGenerate?px+noteW+10:px,111.1,37);y+=inlineGenerate?103:150;frame.height=inlineGenerate?287:334;
      const list=panel('admin-code-list',y,1,'admin-card',ax,aw);y+=19;
      const copyWidth=157.1,title=txt('admin-code-list-title','兑换码库存与核销记录 ('+(doc.adminCodes?.length??0)+')',y,15,{fontFace:'display',lineHeight:16},px,iw-copyWidth-12);
      button('copy:unused','📋 一键复制全部可用码',y+2,{skin:'admin-tool',fontSize:12.5},px+iw-copyWidth,copyWidth,28);y+=Math.max(30,title.height)+16;
      const codes=doc.adminCodes??[],labels=['兑换码','VIP 天数','备注说明','核销状态','兑换玩家','兑换时间','创建时间'];
      const values=codes.map(c=>[c.code,c.days+' 天',c.note||'—',c.redeemedAt?'已核销':'● 可使用',c.redeemerNickname||'—',c.redeemedAt?new Date(c.redeemedAt).toLocaleString('zh-CN'):'—',new Date(c.createdAt).toLocaleDateString('zh-CN')]);
      const widths=labels.map((label,i)=>Math.max(measure(label,13,'system','600'),...values.map(row=>i===0?measure(row[i]!,14,'mono','700')+row[i]!.length:measure(row[i]!,i>=3?12:13,'system')))+28),total=Math.max(700,widths.reduce((a,b)=>a+b,0));const naturalTotal=widths.reduce((a,b)=>a+b,0);widths.forEach((value,i)=>widths[i]=value*total/naturalTotal);
      const max=Math.max(0,total-iw+2),offset=Math.min(max,Math.max(0,model.horizontalScroll??0)),clip={clipLeft:px+1,clipRight:px+iw-1,scrollMaxX:max};
      panel('codes-table',y,38+Math.max(1,codes.length)*39,'admin-card',px,iw);let colX=px+1-offset;
      labels.forEach((label,i)=>{add('button','codes-heading:'+i,label,colX,y+1,widths[i]!,37,{skin:'admin-table-head',fontSize:13,...clip});colX+=widths[i]!;});y+=38;
      if(!codes.length){txt('admin-code-empty','暂无兑换码记录，请在上方批量生成',y+12,13,{tone:'muted',align:'center'},px,iw);y+=48;}
      values.forEach((row,r)=>{let cellX=px+1-offset;row.forEach((value,i)=>{add('button',i===0?'code:'+codes[r]!.code:'codes-cell:'+r+':'+i,value,cellX,y,widths[i]!,39,{skin:'admin-table-cell',fontSize:i===0?14:i>=3?12:13,fontFace:i===0?'mono':'system',weight:i===0?'700':i===3&&!codes[r]!.redeemedAt?'600':'400',letterSpacing:i===0?1:0,tone:i===0?'gold':i===3&&!codes[r]!.redeemedAt?'green':i>=5?'muted':undefined,...clip});cellX+=widths[i]!;});y+=39;});y+=19;list.height=y-list.y;
    }else if(model.web?.activeTab==='page:users'){
      const frame=panel('admin-users-panel',y,1,'admin-card',ax,aw);y+=18;
      y+=1;txt('admin-users-title','👥 仙友用户列表 ('+(doc.adminUserTotal??0)+')',y,15,{fontFace:'display'},ax+19,aw-38);y+=35;
      const searchWidth=83.09375,cleanupWidth=147.78125,searchInner=aw-38,clearWidth=doc.adminUserQuery?measure('清空',12.5,'system','700')+24:0,clearSpace=clearWidth?clearWidth+8:0,searchWrap=searchInner<52+searchWidth+cleanupWidth+16+clearSpace,inputWidth=searchInner-searchWidth-8-clearSpace-(searchWrap?0:cleanupWidth+8);
      button('search:input',doc.adminUserQuery||'搜索仙友（输入6位仙友码 / 昵称 / UUID）…',y,{skin:'admin-web-input',fontSize:13.5,detail:doc.adminUserQuery?undefined:'placeholder'},ax+19,inputWidth,48);
      button('search:submit','🔍 搜索',y+5.5,{skin:'admin-primary',fontSize:14},ax+27+inputWidth,searchWidth,37);
      if(clearWidth)button('search:clear','清空',y+10,{skin:'admin-tool',fontSize:12.5},ax+35+inputWidth+searchWidth,clearWidth,28);
      button('cleanup','🗑️ 批量清理无战绩账号',y+(searchWrap?56:10),{skin:'admin-tool',fontSize:11.5,tone:'red'},searchWrap?ax+19:ax+35+inputWidth+searchWidth+clearSpace,cleanupWidth,28);y+=searchWrap?100:64;
      if(!doc.adminUsers?.length){txt('admin-users-empty','暂未找到匹配的仙友',y+24,13,{tone:'muted',align:'center'},ax+18,aw-36);y+=72;}
      for(const u of doc.adminUsers??[]){const uy=y,uc=panel('admin-user:'+u.id,y,1,'admin-user-card',ax+19,aw-38),cw=aw-68,px=ax+34;
        const nameWidth=measure(u.nickname,14.5,'system','700'),codeWidth=measure('#'+u.playerCode,12,'mono','700')+12,membershipWidth=measure(u.isVip?'⭐ 会员':'公测全免',11,'system',u.isVip?'600':'400')+14,statusWidth=measure(u.isBanned?'🚫 封禁':'● 正常',11,'system','600')+(u.isBanned?14:0),badgeWidth=membershipWidth+5+statusWidth,wrapped=nameWidth+6+codeWidth+8+badgeWidth>cw;
        txt('admin-user-name:'+u.id,u.nickname,y+13,14.5,{weight:'700',lines:[u.nickname]},px,Math.min(nameWidth,cw-codeWidth-6));
        add('label','admin-user-code:'+u.id,'#'+u.playerCode,px+Math.min(nameWidth,cw-codeWidth-6)+6,y+13,codeWidth,20,{skin:'admin-user-code',fontSize:12});
        const badgeY=y+13+(wrapped?28:0),badgeX=wrapped?px:px+cw-badgeWidth;
        add('label','admin-user-membership:'+u.id,u.isVip?'⭐ 会员':'公测全免',badgeX,badgeY,membershipWidth,20,{skin:'admin-membership',selected:u.isVip,fontSize:11});
        add('label','admin-user-status:'+u.id,u.isBanned?'🚫 封禁':'● 正常',badgeX+membershipWidth+5,badgeY,statusWidth,20,{skin:u.isBanned?'admin-ban-badge':'text',fontSize:11,tone:u.isBanned?'red':'green',weight:'600',align:'left'});
        const metaY=y+41+(wrapped?28:0);add('label','admin-user-meta-rule:'+u.id,'',px,metaY,cw,1,{skin:'admin-rule'});
        txt('admin-user-meta:'+u.id,'⚔️ '+u.gamesCount+' 局   👥 '+u.friendsCount+' 位好友   📅 '+new Date(u.createdAt).toLocaleDateString('zh-CN'),metaY+7,11.5,{tone:'muted',lineHeight:16},px,cw);add('label','admin-user-meta-end:'+u.id,'',px,metaY+29,cw,1,{skin:'admin-rule'});y=metaY+38;
        const actions=[['playerCode','改仙友码'],['vip','🎁 赠VIP'],['ban',u.isBanned?'✅ 解封':'🚫 封禁'],['friends','👥 社交'],['reset','🔄 资料'],['passphrase','重置口令'],['delete','🗑️ 删除']];
        const minWidths=Array.from({length:4},(_,column)=>Math.max(...actions.filter((_,i)=>i%4===column).map(([,label])=>measure(label!,11.5,'system','700')+6)));let fr=(cw-18)/4;for(let i=0;i<4;i++){const fixed=minWidths.filter(m=>m>fr);fr=(cw-18-fixed.reduce((a,b)=>a+b,0))/Math.max(1,4-fixed.length);}const columns=minWidths.map(m=>Math.max(m,fr));
        actions.forEach(([action,label],i)=>button('userAction:'+action+':'+u.id,label!,y+Math.floor(i/4)*35,{skin:'admin-tool',fontSize:11.5,disabled:action==='delete'&&u.gamesCount>0,tone:action==='delete'||action==='ban'&&!u.isBanned?'red':undefined},px+columns.slice(0,i%4).reduce((a,b)=>a+b+6,0),columns[i%4]!,29));y+=77;uc.height=y-uy;y+=10;
      }
      if(model.rows.some(r=>r.id==='more:users')){button('more:users','加载更多用户',y,{skin:'admin-tool'},ax+18,aw-36,38);y+=50;}y+=6;frame.height=y-frame.y;
    }else if(model.web?.activeTab==='page:settings'&&doc.adminSettings){
      const s=doc.adminSettings,card=panel('admin-strategy',y,1,'admin-card',ax,aw);y+=18;
      txt('strategy-title','⚙️ 商业化与功能放开策略',y,15,{fontFace:'display'},ax+18,aw-36);y+=42;
      const modeWidth=aw-196,modeTitle=txt('strategy-mode','公测全员畅玩模式（冷启动零摩擦）',y-4,15,{weight:'700',lineHeight:20.6666667},ax+19,modeWidth);modeTitle.y-=1;
      const modeHelp=txt('strategy-mode-help','开启后，全体玩家无需看广告、无需开通 VIP，即可免费体验战绩复盘、高级阵营板子与房主管理特权。',modeTitle.y+modeTitle.height+4,13,{tone:'muted',lineHeight:22.75},ax+19,modeWidth);
      const modeBottom=modeHelp.y+modeHelp.height;
      button('mode',s.freeAccessMode?'已开启（全员免费）':'已关闭（商业模式）',modeTitle.y+(modeBottom-modeTitle.y-37)/2,{skin:'admin-primary',fontSize:14,weight:'700'},ax+aw-177,158,37);y=modeBottom+19;
      add('label','strategy-rule','',ax+18,y,aw-36,1,{skin:'admin-rule'});y+=20;
      txt('strategy-reward-title','激励视频广告特权奖励时长',y,15,{weight:'700',lineHeight:20},ax+19,aw-38);y+=25;
      const rewardHelp=txt('strategy-reward-help','在商业化模式下，玩家观看 1 次激励视频所获得的地仙特权时长（单位：小时）。',y,13,{tone:'muted',lineHeight:22.75},ax+19,aw-38);y+=rewardHelp.height+6;
      button('reward:input',String(s.adRewardHours),y,{skin:'admin-web-input'},ax+19,Math.max(70,aw-158),48);txt('reward-unit','小时',y+15,13,{lines:['小时']},ax+29+Math.max(70,aw-158),26);button('reward:save','保存配置',y+10,{skin:'admin-tool',fontSize:12.5},ax+aw-93,74,28);y+=67;card.height=y-card.y;y+=20;
      const announcement=panel('admin-announcement',y,1,'admin-card',ax,aw);y+=19;txt('announcement-title','📢 全服跑马灯实时广播推送',y,16,{fontFace:'display',lineHeight:21,letterSpacing:.5,weight:'700'},ax+19,aw-38);y+=35;
      const help=txt('announcement-help','编辑文字并点击推送后，全服所有当前在线的 WebSocket 客户端将立即同步弹出跑马灯或置顶广播。',y,13,{tone:'muted',lineHeight:22.75},ax+19,aw-38);y+=help.height+14;
      const broadcastLines=wrapText(s.announcement.text||'请输入要向全服仙友广播的公告内容…',aw-60,t=>measure(t,13.5,'system')),broadcastHeight=Math.max(65,broadcastLines.length*20+24);button('broadcast:input',s.announcement.text||'请输入要向全服仙友广播的公告内容…',y,{skin:'admin-textarea',fontSize:13.5,lines:broadcastLines,lineHeight:20,selected:!!s.announcement.text},ax+18,aw-36,broadcastHeight);y+=broadcastHeight+28;
      const saveWidth=Math.min(aw-100,measure('📢 立即推送全服广播',14,'system','700')+32),toggleWidth=aw-36-saveWidth;const toggleLines=wrapText('启用此广播横幅并在大厅循环展示',toggleWidth-27,t=>measure(t,13,'system'));const actionHeight=Math.max(54,toggleLines.length*19.5);button('broadcast:toggle','启用此广播横幅并在大厅循环展示',y,{skin:'admin-broadcast-check',fontSize:13,lines:toggleLines,lineHeight:19.5,selected:s.announcement.enabled},ax+18,toggleWidth,actionHeight);button('broadcast:save','📢 立即推送全服广播',y+4.5,{skin:'admin-primary',fontSize:14},ax+aw-18-saveWidth,saveWidth,37);y+=actionHeight+27;announcement.height=y-announcement.y;
    }else{
      txt('admin-page-title',model.title,y,18,{fontFace:'display'},ax,aw);y+=38;
      for(const r of model.rows){if(r.id==='back'||r.id.startsWith('page:'))continue;
        const lines=wrapText(r.text,aw-24,t=>measure(t,13)),h=Math.max(38,lines.length*20+20);
        if(/^(stats:|guide:|empty|summary|notice|error)/.test(r.id)){panel(r.id+':panel',y,h,'admin-card',ax,aw);txt(r.id,r.text,y+10,13,{},ax+12,aw-24);}
        else button(r.id,r.text,y,{skin:/^(search|input|codeDraft:)/.test(r.id)?'admin-input':'admin-tool',fontSize:13,lines,tone:/^(delete|ban|cleanup)/.test(r.id)?'red':undefined},ax,aw,h);
        y+=h+12;
      }
    }
    for(const node of nodes)if(node.fontFace!=='display'&&node.fontFace!=='mono')node.fontFace='system';
    bodyEnd=y;
  } else if(doc.kind==='special-editor'&&doc.specialDraft){
    const d=doc.specialDraft;y=19;bodyStart=19;
    txt('special-editor-title',d.id?'编辑专属房':'创建专属房',y+7.5,15,{weight:'700',tone:'gold',lineHeight:22.5},x,w-56);button('special:cancel','关闭',y,{skin:'admin-back',fontSize:13},x+w-44,44,37.5);add('label','special-header-rule','',x,y+47.5,w,1,{skin:'admin-rule'});y+=62.5;
    for(const [key,label] of [['code','固定房号'],['name','房间名称'],['managerCode','房主管理者仙友码']] as const){txt('special-label:'+key,label,y,12.5,{weight:'600',lineHeight:18.75});y+=18.75;button('special:'+key,d[key],y,{skin:'admin-input',fontSize:13.5,disabled:key==='code'&&!!d.id},x,w,38);y+=48;}
    const passwordNew=typeof d.password==='string',passwordPanel=panel('special-password-box',y+10,1,'admin-password-frame');txt('special-password-label','入房密码',y+2,12.5,{lineHeight:18.75,tone:'gold'},x+16,60);let passwordX=x+11,passwordY=y+26.75;
    for(const [mode,label,selected] of [...(d.id?[['keep','保持原密码设置',d.password===undefined] as const]:[]),['none','不设密码',d.password===null||!d.id&&d.password===undefined] as const,['new','设置新密码',passwordNew] as const]){const bw=measure(label,12.5,'system','600')+24;if(passwordX+bw>x+w-11){passwordX=x+11;passwordY+=38;}button('special:password:'+mode,label,passwordY,{skin:'admin-radio',fontSize:12.5,selected},passwordX,bw,32);passwordX+=bw+16;}
    y=passwordY+47;if(passwordNew){button('special:password',d.password||'请输入4–8位密码',y,{skin:'admin-input',fontSize:13.5},x+11,Math.min(220,w-22),38);y+=52;}passwordPanel.height=y-passwordPanel.y;y+=20;
    settingsForm(d.settings);y+=26;button('special:save','保存专属房',y,{skin:'admin-primary',fontSize:14,disabled:passwordNew&&(d.password!.length<4||d.password!.length>8)},x,102,39);y+=45;bodyEnd=y;
    for(const n of nodes)n.fontFace='system';
  } else if(doc.kind==='presets'&&doc.presetEditing){
    modalHeader(doc.roomPreset?'保存房间预设':'编辑常用设置');y+=22;
    txt('preset-name-label','预设名称',y+12,16);y+=42;button('preset:name',doc.presetName||'例如：八人法宝局',y,{skin:'input',fontSize:14},x,w,50);y+=60;
    if(doc.roomPreset&&doc.settings)para('preset-room-summary','将保存当前房间 · '+settingsText(doc.settings)+'。玩法修改请返回房间设置。');else settingsForm(doc.settings);
    bodyEnd=y;footerH=88;
  } else if(doc.kind==='account'&&doc.profileEditing&&doc.user){
    y=11;modalHeader('修改昵称与头像');y+=6;
    const user=doc.user,draft=doc.profileDraft;
    const builtin=BUILTIN_AVATARS.find(a=>a.src===draft?.avatarUrl),source=builtin?builtin.categoryLabel+'（'+builtin.name+'）':draft?.avatarUrl?'自定义头像':draft?.wechatAvatarUrl?'微信头像':'预置头像（'+BUILTIN_AVATARS[0]!.name+'）';
    const sourceText='头像预览：'+source,metaW=w-104,sourceLines=wrapText(sourceText,metaW-18,t=>measure(t,11.5,'sans','700')),sourceH=sourceLines.length*17.25+6;
    const profileHelp='选择预置头像或上传照片；昵称和头像通过内容检测后才会展示给其他玩家。';
    const helpLines=wrapText(profileHelp,metaW,t=>measure(t,14,'sans','500')),metaH=sourceH+4+helpLines.length*21,previewH=Math.max(64,metaH),managerH=26+previewH+10+44.75;
    panel('profile-preview',y,managerH,'profile-preview');
    add('portrait','profile-avatar','',x+13,y+13+(previewH-64)/2,64,64,{skin:'avatar',image:draft?.avatarUrl??draft?.wechatAvatarUrl??'emblems/'+(draft?.avatar??user.avatar??'leaf')+'.png'});
    add('label','avatar-source',sourceText,x+91,y+13,metaW,sourceH,{skin:'profile-source',fontSize:11.5,lines:sourceLines,lineHeight:17.25});
    txt('avatar-help',profileHelp,y+13+sourceH+4,14,{lineHeight:21},x+91,metaW);
    button('uploadAvatar','上传自定义头像',y+13+previewH+10,{skin:'pill',fontSize:12.5},x+13,w-26,44.75);y+=managerH+16;
    button('profile:wechat','授权使用微信头像与昵称',y,{skin:'pill',fontSize:13},x,w,44);y+=56;
    para('profile-content-safety',PROFILE_CONTENT_SAFETY_NOTICE,12);
    txt('nickname-label','昵称',y,14);y+=28;
    button('profile:nickname',draft?.nickname??user.nickname,y,{skin:'input'},x,w,44);y+=60;
    avatarGrid();
    txt('profile-history-help','旧对局保留当时昵称。更换设备后，可用当前微信身份重新登录找回账号。',y+4,13);y+=70;
    const vipFrame=panel('profile-vip-frame',y,70,'replay-details');button('details:profile-vip',(doc.expanded?.includes('profile-vip')?'▾':'▸')+' VIP 兑换与权益',y+14,{skin:'plain-summary',fontSize:14},x+13,w-26,36);y+=70;
    if(doc.expanded?.includes('profile-vip')){const vipCard=panel('profile-vip-card',y,1,'vip-card',x+13,w-26);y+=13;txt('vip-title',user.isVip?'⭐ 尊享 VIP 仙友':'🎉 公测全员畅玩阶段',y,14,{weight:'700',tone:'gold'},x+28,w-56);y+=24;
      const hint=txt('vip-description',user.isVip?'VIP 到期时间：'+new Date(user.vipUntil!).toLocaleDateString():'当前处于公测体验期，全员零门槛免费畅享战绩复盘与高级板子！',y,12,{lineHeight:21,tone:'muted'},x+28,w-56);y+=hint.height+10;
      button('redeem:input',doc.redeemCode||'输入 8 位 VIP 授权兑换码…',y,{skin:'vip-input',selected:!!doc.redeemCode,fontSize:13},x+28,w-162,40);button('redeem:submit','核销兑换',y,{skin:'vip-redeem',disabled:!doc.redeemCode?.trim(),fontSize:13.5},x+w-124,96,40);y+=53;vipCard.height=y-vipCard.y;y+=24;vipFrame.height=y-vipFrame.y;}bodyEnd=y;footerH=60;
  } else if(doc.kind==='preferences'){
    modalHeader('心仪选角');
    const mode=preferenceModeInfo(doc.settings?.preferenceMode),selected=doc.preferences??[],count=doc.settings!.playerCount;
    const note=txt('wish:note',mode.label+' · '+mode.detail+' 按顺序选择最多 5 位，不保证命中，仅自己可见。'+(count<=6?'5–6 人局不抽二郎神。':''),y,11.5,{lineHeight:17,tone:'muted'});
    y+=note.height+8;
    const slotCols=w>=300?2:1,slotGap=6,slotW=(w-slotGap*(slotCols-1))/slotCols;
    for(let s=0;s<5;s++){
      const roleId=selected[s],role=roleId?BRAWL_ROLE_REGISTRY[roleId]:undefined;
      const sx=x+(s%slotCols)*(slotW+slotGap),sy=y+Math.floor(s/slotCols)*38;
      button(roleId?'wish:role:'+roleId:'noop',role?role.name:'点击下方添加',sy,{skin:'preference-slot',count:s+1,selected:Boolean(role),disabled:!role,image:role?'roles/'+role.artPrefix+'-160.webp':undefined},sx,s===4&&slotCols===2?w:slotW,32);
    }
    y+=Math.ceil(5/slotCols)*38+6;
    for(const camp of ['blue','red'] as const){
      txt('wish:camp:'+camp,camp==='blue'?'蓝方 · 取经正果':'红方 · 群妖乱道',y,13.5,{tone:camp==='blue'?'blue':'red',weight:'700'});y+=24;
      const roles=Object.values(BRAWL_ROLE_REGISTRY).filter(role=>role.camp===camp&&isBrawlRoleEligible(role.id,count));
      roles.forEach(role=>{
        const order=selected.indexOf(role.id)+1;
        const skillLine='【'+role.skill.skillName+'】'+role.skill.description;
        const descLines=wrapText(skillLine,w-66,t=>measure(t,11,'sans'));
        const h=Math.max(62,33+descLines.length*15.5+8);
        button('wish:role:'+role.id,role.name,y,{skin:'preference-choice',team:camp,image:'roles/'+role.artPrefix+'-160.webp',detail:role.title,selected:order>0,badge:order?'志愿 '+order:undefined,disabled:!order&&selected.length>=5},x,w,h);
        txt('wish:desc:'+role.id,skillLine,y+31,11,{lines:descLines,lineHeight:15.5,tone:'muted'},x+51,w-66);
        y+=h+8;
      });
      y+=4;
    }
    footerH=48;
  } else if(doc.kind==='sound'){
    modalHeader('声音设置');
    const voiceRows=model.rows.filter(r=>r.id.startsWith('voice:')||r.id.startsWith('guide:voice'));
    for(const row of voiceRows){if(row.id.startsWith('voice:')){button(row.id,row.text,y,{skin:'pill',primary:row.id==='voice:join'});y+=50;}else if(row.id!=='guide:voice-scope'){para(row.id,row.text,13);}}
    const scope=voiceRows.find(r=>r.id==='guide:voice-scope');if(scope)para(scope.id,scope.text,12);
    for(const {key:id,label,detail} of SOUND_OPTIONS){
      const lines=wrapText(detail,w-60,t=>measure(t.replace(/·/g,''),12,'sans','400')+(t.match(/·/g)?.length??0)*2.89),h=58+lines.length*17;
      button('sound:'+id,label,y,{skin:'sound-option',selected:doc.soundPreferences?.[id],detail,lines,fontSize:16},x,w,h);y+=h+10;
    }
    for(const [i,t] of ['仅影响自己的设备，自动记住选择。音量使用手机或电脑的媒体音量键调整。','全部操作都有声音反馈，投票与出牌使用相同点击声。胜负音效按自己的结果播放；音效开关不影响实时语音。'].entries()){const n=txt('sound-hint:'+i,t,y,12,{tone:'muted',lineHeight:19.8,fontFace:'home',weight:'650'},x,w);y+=n.height+10;}
    for(const row of model.rows.filter(r=>!r.id.startsWith('sound:')&&!voiceRows.includes(r)&&!feedback.includes(r))){if(row.id.startsWith('guide:')){para(row.id,row.text,13);}else{button(row.id,row.text,y,{skin:'pill'});y+=50;}}bodyEnd=y;
  } else if(doc.kind==='guanyin-window'&&game){
    y=19;bodyStart=y;const active=doc.self?.role==='guinevere',seconds=doc.remainingSeconds??0;
    txt('mirror-kicker',active?'✨ 慈航至宝 · 照妖神镜':'🪞 佛光初现 · 仙魔辨察',y,11.5,{weight:'700',tone:'gold',letterSpacing:.5,lineHeight:16.1},x,w-78);
    txt('mirror-title',active?'辨察出征车队心性':'观音菩萨正在审视出征车队',y+18.1,clamp(15,v.width*.042,20),{fontFace:'calligraphy',lines:[active?'辨察出征车队心性':'观音菩萨正在审视出征车队'],lineHeight:clamp(15,v.width*.042,20)*1.25},x,w-78);
    add('label','mirror-timer','⏱️ '+seconds+'s',x+w-66,y+5,66,30,{skin:'mirror-timer',fontSize:13});y+=50.46875;add('label','mirror-rule','',x,y,w,1,{skin:'rule'});y+=15;
    if(active){
      const prompt=txt('mirror-prompt','本轮组队表决已通过！你可在 '+seconds+' 秒 内私密照耀车队中 1 位队员 的心性纯浊，亦可保留宝镜后续再用。',y,13,{align:'center',lineHeight:20.15});y+=prompt.height+14;
      txt('mirror-candidates-title','—◇ 点击选择欲辨察的车队仙友 ◇—',y,12,{tone:'gold',align:'center',letterSpacing:.5});y+=30;
      const candidates=game.players.filter(p=>game.rounds.at(-1)?.team.includes(p.id)&&p.id!==doc.user?.id),cols=Math.max(1,Math.floor((w+10)/140)),cw=(w-(cols-1)*10)/cols;
      y+=14;
      for(let start=0;start<candidates.length;start+=cols){
        const row=candidates.slice(start,start+cols),diameters=row.map(p=>p.avatar||p.avatarUrl||p.wechatAvatarUrl?cw-18:40),height=Math.max(...diameters)+71;
        row.forEach((p,i)=>{const px=x+i*(cw+10),py=y,d=diameters[i]!,contentY=py+(height-d-45)/2;
          panel('mirror-candidate:'+p.id,py,height,'mirror-candidate',px,cw);
          add('portrait','mirror-avatar:'+p.id,'',px+(cw-d)/2,contentY,d,d,{skin:'avatar',image:p.avatarUrl??p.wechatAvatarUrl??'emblems/'+(p.avatar??'cards')+'.png'});
          add('label','mirror-seat:'+p.id,p.seat+'号',px+(cw+d)/2-20,contentY+d-14,26,18,{skin:'mirror-seat',fontSize:10.5});
          txt('mirror-name:'+p.id,p.nickname,contentY+d+8,13,{weight:'700',align:'center',lines:[p.nickname],lineHeight:19},px+8,cw-16);
          txt('mirror-action:'+p.id,'🪞 照耀此仙心性',contentY+d+29,11,{weight:'600',tone:'gold',align:'center',lineHeight:16},px+8,cw-16);
          add('button','treasure:guanyinPick:'+p.id,'',px,py,cw,height,{skin:'hitbox',disabled:Boolean(doc.guanyinSubmitting)||!doc.self?.treasures?.guanyinMirror?.available});
        });y+=height+24;
      }y+=6;
      button('treasure:guanyinSkip','暂不发动 · 保留宝镜',y,{skin:'mirror-skip',fontSize:13,disabled:Boolean(doc.guanyinSubmitting)},x,w,48);y+=60;
    }else{
      y+=10;add('label','mirror-aura','',x+(w-64)/2,y,64,64,{skin:'mirror-aura'});y+=92.5;
      const waiting=txt('mirror-waiting','车队表决已准行，天机流转，佛光微显。',y,14.5,{align:'center',weight:'700',lineHeight:25.375},x+8,w-16);y+=waiting.height+19;
      const detail=txt('mirror-waiting-detail','观音菩萨正在审视出征车队（'+seconds+'s），稍后即将开启取经出难试炼…',y,13,{align:'center',lineHeight:22.75},x+8,w-16);y+=detail.height+14;
      const lineup=txt('mirror-lineup','本轮出征车队：'+game.rounds.at(-1)?.team.map(id=>{const p=game.players.find(p=>p.id===id);return p?p.seat+'号 '+p.nickname:'';}).join('、'),y+9,12,{align:'center',lineHeight:17},x+21,w-42);
      const lineupPanel=panel('mirror-lineup-frame',y,lineup.height+18,'mirror-lineup',x+8,w-16);nodes.splice(nodes.indexOf(lineupPanel),1);nodes.splice(nodes.indexOf(lineup),0,lineupPanel);y+=lineup.height+32;
      panel('mirror-progress-track',y,4,'mirror-track',x+8,w-16);panel('mirror-progress',y,4,'mirror-progress',x+8,(w-16)*Math.min(1,seconds*1000/GUANYIN_WINDOW_MS));y+=18;
    }
    const footnote=txt('mirror-footnote',active?'※ 超时自动保留宝镜，后续轮次仍可使用。照耀心性纯属观音私密心证，绝不公开。':'※ 照妖宝镜仅限观音菩萨私密心证，不公开结果，不影响任务出牌，亦不会暴露仙友身份。',y,11,{tone:'muted',align:'center',lineHeight:16.5},x+(active?0:8),w-(active?0:16));y+=footnote.height+(active?6:12);bodyEnd=y;
  } else if(doc.kind==='private-notice'&&doc.self&&game){
    const kind=doc.noticeKind,t=doc.self.treasures; y=pad;bodyStart=pad;
    if(kind==='jingu'){
      // The web header is a three-column flex row, including its responsive wrapping.
      const haloW=114.86,titleW=(w-haloW-28)*.5442,subW=w-haloW-titleW-28;
      txt('notice-halo','✨ 📿 ✨',y,24,{align:'center',lines:['✨ 📿 ✨']},x,haloW);
      const title=txt('notice-title','金箍显圣 · 护法归位',y,24,{fontFace:'display',tone:'gold',align:'center',letterSpacing:1,lineHeight:36},x+haloW+14,titleW);
      const subtitle=txt('notice-subtitle','阿弥陀佛！绝境之中，真同修舍身自证',y+2,12,{tone:'muted',align:'center',lineHeight:21},x+haloW+titleW+28,subW);
      y+=Math.max(40,title.height,subtitle.height+2)+14;add('label','notice-header-rule','',x,y,w,1,{skin:'rule'});y+=17;
      const ally=game.players.find(p=>p.id===t?.jinguAllyId);panel('notice-ally',y,78.5,'jingu-ally');add('portrait','notice-avatar','',x+15,y+17.25,44,44,{skin:'avatar',image:ally?.avatarUrl??ally?.wechatAvatarUrl??'emblems/'+(ally?.avatar??'cards')+'.png'});
      txt('notice-seat',(ally?.seat??'')+' 号位',y+11,11,{tone:'gold',weight:'700',lineHeight:15.5},x+73,w-88);txt('notice-name',ally?.nickname??'护法同修',y+28.5,15,{weight:'700',lineHeight:21},x+73,w-88);txt('notice-role','🌟 取经护法同修（纯正蓝方）',y+51.5,11.5,{tone:'blue',weight:'600',lineHeight:16},x+73,w-88);y+=90.5;
      const block=panel('notice-proof',y,1,'jingu-proof');y+=12;
      for(const [i,copy] of ['仙友 '+(ally?ally.seat+' 号 '+ally.nickname+(ally.id===doc.user?.id?'（你）':''):'护法同修')+' 已在暗中捏动紧箍佛印向你自证！','唐三藏圣僧慧眼洞开：此仙友确系百分之百纯正取经护法同修，绝非妖魔潜伏！','💡 提示：该仙友头上已标注【📿 护法】金印，请全力倚重其发言与投票，护送车队通关。'].entries()){
        if(i===2){add('label','notice-tip-rule','',x+12,y,w-24,1,{skin:'dashed-rule'});y+=7;}
        const n=txt('notice-proof:'+i,copy,y,i===2?12:13.5,{tone:i===1?'blue':i===2?'muted':undefined,lineHeight:i===2?21:23.625,emphasis:i===0&&ally?[{text:ally.seat+' 号 '+ally.nickname,weight:'700'}]:i===1?[{text:'百分之百纯正取经护法同修',weight:'700'}]:undefined},x+12,w-24);y+=n.height+(i===2?0:8);
      }y+=12;block.height=y-block.y;y+=52;
      button('overlayClose','阿弥陀佛，贫僧知晓了',y,{skin:'jingu-confirm',fontSize:14.5},x,w,48);y+=66;
    }else{
      const mirror=kind==='mirror',gap=mirror&&v.width<=360?8:12;txt('notice-title',mirror?'慈航照妖镜':'同心铃 · 私密传音',y,mirror?clamp(20,v.width*.05,24):clamp(18,v.width*.05,22),{fontFace:'display'},x,w-72);txt('notice-private','仅你可见',y+7,12,{tone:'muted',align:'right'},x+w-70,70);y+=mirror?43:42.25;add('label','notice-header-rule','',x,y,w,1,{skin:'rule'});y+=gap;
      if(mirror&&t?.guanyinMirror?.result){const r=t.guanyinMirror.result,p=game.players.find(p=>p.id===r.targetId),pure=r.alignment==='pure';txt('notice-kicker','查验已完成',y,14,{align:'center',tone:'muted',lineHeight:24.5});y+=24.5+gap;const d=clamp(64,v.height*.14,108);add('portrait','notice-avatar','',x+(w-d)/2,y,d,d,{skin:'avatar',image:p?.avatarUrl??p?.wechatAvatarUrl??'emblems/'+(p?.avatar??'cards')+'.png'});y+=d+gap;
        const name=txt('notice-name',p?String(p.seat).padStart(2,'0')+'号 · '+p.nickname:'本轮查验的仙友',y,20,{weight:'600',align:'center',lineHeight:28});y+=name.height+gap;
        const ph=v.width<=360?82.4:90.4;panel('notice-alignment',y,ph,pure?'notice-pure':'notice-evil');txt('notice-alignment-label',pure?'心性纯良':'妖气内伏',y+(v.width<=360?9:13),26,{fontFace:'display',align:'center',tone:pure?'green':'red',lineHeight:36.4});txt('notice-team',pure?'取经阵营 · 好人':'妖魔阵营 · 恶妖',y+(v.width<=360?48.2:52.2),16,{align:'center',tone:pure?'green':'red',lineHeight:22.4});y+=ph+gap;
        const note=txt('notice-note','仅知阵营，不揭示具体角色。其他玩家正常继续对局。',y,16,{align:'center',lineHeight:24});y+=note.height+gap;
      }else if(t?.incomingHeartBell){const msg=t.incomingHeartBell,card=panel('notice-message',y,1,'bell-message');y+=15;txt('notice-round','第 '+msg.mission+' 难 · 第 '+msg.roundNumber+' 次组队',y,14,{align:'center',lineHeight:21});y+=29;txt('notice-advice',msg.advice==='protect'?'建议护经':'建议作祟',y,28,{fontFace:'display',tone:'gold',align:'center',lineHeight:39.2});y+=47.2;const body=txt('notice-message-text',msg.active?'一位已相认同伙发来的建议，如何出牌由你决定。':'此传音已过出牌时机，仅供回看。',y,14,{align:'center',lineHeight:21},x+15,w-30);y+=body.height+15;card.height=y-card.y;y+=12;
        const hint=txt('notice-note','无需回复，不改变任何出牌。其他玩家正常继续对局。',y,14,{tone:'muted',lineHeight:21});y+=hint.height+12;
      }
      button('overlayClose','已阅，返回对局',y,{skin:'treasure-confirm',fontSize:14},x,w,46);y+=46+gap;const footer=txt('notice-footer',mirror?'稍后可点击对局页「法宝」再次查看':'可从对局页「法宝」回看',y,12,{align:'center',tone:'muted',lineHeight:17});y+=footer.height;
    }y+=pad-13;bodyEnd=y;
  } else if((doc.kind==='identity'||doc.kind==='treasures') && doc.brawlIdentity && doc.brawlItems) {
    const b=doc.brawlIdentity,self=doc.self;
    modalHeader('真身法相底牌');y+=2;
    const bx=x+2,bw=w-4;
    const badgeCamp=b.camp==='blue'?'蓝方 · 取经仙佛':'红方 · 群妖乱道';
    const subTitle=b.roleTitle+(b.wishRank?' · 命中第'+b.wishRank+'心愿':'')+(b.isAwakened?' · 已觉醒':'');
    add('button','identityArt',b.roleName,bx,y,bw,109.84375,{skin:'identity-card',image:'roles/'+b.artPrefix+'-160.webp',team:b.camp,detail:subTitle+'|'+(b.motto??''),badge:badgeCamp});y+=115.84375;

    // 1. 本命绝技 / 附带仙宝结构化卡片
    if(b.skill){
      const skillCard=panel('brawl-skill-panel',y,1,'brawl-skill-card',bx,bw);
      const skillLabel='📿 '+(b.bonusRoleName?'附带副法宝（'+b.bonusRoleName+'）':'本命绝技')+' · '+b.skill.skillName;
      const usageLabel=b.skill.actionType==='passive'?'常驻被动':b.skillUsed?'已施展':'整局限用 1 次';
      const usageW=measure(usageLabel,10.5,'sans','700')+14;
      const skillTitleLines=wrapText(skillLabel,bw-24-usageW-6,t=>measure(t,12.5,'sans','700'));
      txt('brawl-skill-title',skillLabel,y+9,12.5,{tone:'gold',weight:'700',lines:skillTitleLines,lineHeight:18},bx+11,bw-24-usageW-6);
      add('label','brawl-skill-usage',usageLabel,bx+bw-11-usageW,y+9,usageW,18,{skin:'brawl-skill-pill',fontSize:10.5,tone:b.skillUsed?'muted':'gold'});
      let sy=y+9+Math.max(18,skillTitleLines.length*18)+6;
      const phaseText='⏳ 发动时机：'+(BRAWL_PHASE_NAMES[b.skill.triggerPhase]??b.skill.triggerPhase);
      const phaseLines=wrapText(phaseText,bw-22,t=>measure(t,11.5,'sans','500'));
      txt('brawl-skill-timing',phaseText,sy,11.5,{tone:'blue',lines:phaseLines,lineHeight:16.5,emphasis:[{text:'⏳ 发动时机：',weight:'700'}]},bx+11,bw-22);
      sy+=phaseLines.length*16.5+4;
      const effectText='✨ 法宝效果：'+b.skill.description;
      const effectLines=wrapText(effectText,bw-22,t=>measure(t,11.5));
      txt('brawl-skill-effect',effectText,sy,11.5,{lines:effectLines,lineHeight:16.5,emphasis:[{text:'✨ 法宝效果：',weight:'700',color:theme.goldInk}]},bx+11,bw-22);
      sy+=effectLines.length*16.5+10;
      skillCard.height=sy-y;y=sy+8;
    }

    // 2. 开局视野 / 同伙头像网格（复用经典模式 knowledge 皮肤与 PlayerToken）
    if(self && game){
      const isNiu=b.roleId==='niu_mowang';
      const candidatesIds=self.merlinCandidates.length?self.merlinCandidates:self.guinevereCandidates?.length?self.guinevereCandidates:self.evilIds;
      const visionTitle=self.merlinCandidates.length?'两位大圣 · 真假待辨'
        :self.guinevereCandidates?.length?'两道天机 · 尚待查证'
        :self.role==='merlin'?'你火眼金睛识破的群妖'
        :isNiu?'孤身霸主 · 独断乾坤'
        :self.evilIds.length?'与你相认的群妖同伙'
        :'取经漫漫 · 静观其变';
      const visionDesc=self.merlinCandidates.length?'一位是真大圣孙悟空，一位是假大圣六耳猕猴，真假大圣尚无法分辨对应身份。'
        :self.guinevereCandidates?.length?'一位是假扮佛祖的黄眉老怪，一位是取经正果同伴，无法分辨对应身份。'
        :self.role==='merlin'?'本局潜伏群妖在你的火眼金睛中显出妖气（若抽中黄眉老怪，其假佛金身不在其中）；仅知阵营，不知角色。'
        :isNiu?'平天大圣牛魔王独霸一方，不与红方妖魔互认；群妖不知你是谁，但孙悟空依然能看见你的妖气。'
        :self.evilIds.length?'以上是与你相认的群妖同伙（若抽中牛魔王，其孤身独霸不在相认之列）；仅知阵营，不知角色。'
        :'没有其他初始身份线索，请从发言与取经战况中判断。';
      const candidatePlayers=candidatesIds.map(id=>game.players.find(p=>p.id===id)).filter((p):p is Player=>!!p);
      const columns=Math.max(1,Math.min(4,candidatePlayers.length)),tokenRows=Math.ceil(candidatePlayers.length/columns);
      const phantomCopy=b.phantomVisionActive?'⚠️【画皮惑眼生效】妖气混杂！所见中混入了 1 位无辜仙友，请结合局势自行甄别！':'';
      const phantomLines=phantomCopy?wrapText(phantomCopy,bw-36,t=>measure(t,11,'sans','700')):[];
      const phantomH=phantomLines.length?phantomLines.length*15.5+10:0;
      const descLines=wrapText(visionDesc,bw-24,t=>measure(t,11.5));
      const visionDiameter=clamp(32,v.height*.055,42),visionStep=visionDiameter+22;
      const kh=36+(phantomH?phantomH+6:0)+(candidatePlayers.length?tokenRows*visionStep+4:0)+descLines.length*16.675+12;
      panel('identity-knowledge',y,kh,'knowledge',bx,bw);
      txt('identity-vision-title',visionTitle,y+9,14,{fontFace:'display',align:'center',lineHeight:18.2},bx+10,bw-20);
      let vy=y+32;
      if(phantomLines.length){
        panel('brawl-phantom-warning',vy,phantomH,'brawl-notice-card',bx+12,bw-24).tone='gold';
        txt('brawl-info:phantom',phantomCopy,vy+5,11,{tone:'gold',weight:'700',lines:phantomLines,lineHeight:15.5,align:'center'},bx+18,bw-36);
        vy+=phantomH+6;
      }
      candidatePlayers.forEach((p,i)=>{
        const tw=candidatePlayers.length<=2?60:(bw-24)/columns;
        const sx=candidatePlayers.length<=2?bx+bw/2-(candidatePlayers.length*tw+(candidatePlayers.length-1)*16)/2:bx+12;
        token('vision:'+p.id,p,sx+(i%columns)*(tw+(candidatePlayers.length<=2?16:0)),vy+Math.floor(i/columns)*visionStep,tw,visionDiameter+16);
        const node=nodes.at(-1)!;node.detail='vision';node.fontSize=visionDiameter;
      });
      if(candidatePlayers.length)vy+=tokenRows*visionStep+4;
      txt('identity-vision-description',visionDesc,vy,11.5,{lineHeight:16.675,align:'center',tone:'muted',lines:descLines},bx+12,bw-24);
      y+=kh+8;
    }

    // 3. 私密反馈、技能选人区、军令状查验区
    const items=doc.brawlItems;
    const skipIds=new Set(['brawl-info:role','brawl-info:wish','brawl-info:awakened','brawl-info:candidates','brawl-info:guanyin','brawl-info:known','brawl-info:phantom','brawl-info:skill','brawl-info:used','brawl:useSkill']);
    const skillTargets=items.filter(item=>item.id.startsWith('brawlTarget:skill:'));
    const wagerTargets=items.filter(item=>item.id.startsWith('brawlTarget:wager:'));
    const blockedItem=items.find(item=>item.id==='brawl-info:blocked');
    const inspectItem=items.find(item=>item.id==='brawl-info:inspect');
    const wagerSubmitItem=items.find(item=>item.id==='brawl:wagerInspect');

    const renderTargetGrid=(targets:typeof items,gridX:number,gridW:number)=>{
      for(let i=0;i<targets.length;i+=2){
        const pair=targets.slice(i,i+2),columnWidth=(gridW-8)/2,fontSize=12.5,lineHeight=18;
        const cells=pair.map(target=>({target,lines:wrapText(target.text,columnWidth-16,t=>measure(t,fontSize,'sans','500'))}));
        const height=Math.max(36,...cells.map(cell=>cell.lines.length*lineHeight+8));
        for(const [column,{target,lines}] of cells.entries()){
          button(target.id,target.text,y,{fontSize,lineHeight,lines,weight:'500',selected:target.selected,disabled:target.disabled},gridX+column*(columnWidth+8),columnWidth,height);
        }
        y+=height+6;
      }
    };

    for(const item of items){
      if(skipIds.has(item.id)||item.id.startsWith('brawlTarget:')||item===blockedItem||item===inspectItem||item===wagerSubmitItem)continue;
      if(item.button){
        if(item.id==='earlyAttempt'){
          button(item.id,item.text,y,{skin:'early-assassination',fontSize:15,weight:'700',selected:item.selected,disabled:item.disabled,primary:true},bx,bw,46);y+=54;
        }else{
          const lines=wrapText(item.text,bw-24,t=>measure(t,14)),height=Math.max(42,lines.length*20+16);
          button(item.id,item.text,y,{fontSize:14,lines,lineHeight:20,selected:item.selected,disabled:item.disabled,primary:true},bx,bw,height);y+=height+8;
        }
      }else{
        const tone=item.id==='brawl-info:mirror'?(b.zhaoyaoResult?'red':'green'):item.id==='brawl-info:wager'?(b.wagerInspectResult?.team==='blue'?'green':'red'):item.id==='brawl-info:ganlu'?(b.guanyinGanluResult?.success?'green':'red'):item.id==='brawl-info:generalFeedback'?'blue':'gold';
        const lines=wrapText(item.text,bw-24,t=>measure(t,12,'sans','600')),nh=lines.length*18+14;
        panel(item.id+':panel',y,nh,'brawl-notice-card',bx,bw).tone=tone;
        txt(item.id,item.text,y+7,12,{tone,weight:'600',lines,lineHeight:18},bx+12,bw-24);
        y+=nh+7;
      }
    }

    if(skillTargets.length||blockedItem){
      const box=panel('brawl-skill-action-box',y,1,'treasure-action-box',bx,bw);y+=10;
      const headText=blockedItem?blockedItem.text:'✨ 绝技蓄势待发 · 请选择目标后点击底部施展';
      const headLines=wrapText(headText,bw-20,t=>measure(t,12,'sans','700'));
      txt(blockedItem?'brawl-info:blocked':'brawl-skill-action-head',headText,y,12,{tone:blockedItem?'red':'gold',weight:'700',lines:headLines,lineHeight:17},bx+10,bw-20);
      y+=headLines.length*17+8;
      if(skillTargets.length)renderTargetGrid(skillTargets,bx+10,bw-20);
      y+=4;box.height=y-box.y;y+=8;
    }

    if(inspectItem||wagerTargets.length||wagerSubmitItem){
      const box=panel('brawl-wager-action-box',y,1,'treasure-action-box',bx,bw);y+=10;
      const headText=inspectItem?.text??'📜 军令状护经成功 · 请选择一位仙友查验阵营';
      const headLines=wrapText(headText,bw-20,t=>measure(t,12,'sans','700'));
      txt('brawl-info:inspect',headText,y,12,{tone:'gold',weight:'700',lines:headLines,lineHeight:17},bx+10,bw-20);
      y+=headLines.length*17+8;
      if(wagerTargets.length)renderTargetGrid(wagerTargets,bx+10,bw-20);
      if(wagerSubmitItem){
        button(wagerSubmitItem.id,wagerSubmitItem.text,y,{skin:'treasure-confirm',detail:'gold',fontSize:13.5,weight:'700',disabled:wagerSubmitItem.disabled},bx+10,bw-20,40);
        y+=46;
      }
      box.height=y-box.y;y+=8;
    }

    // 4. 神魔心法统一胶囊卡（复用经典模式 tip 皮肤）
    const baseTip=(b.roleId?getBrawlTacticalTip(b.roleId):undefined)||(b.camp==='blue'?'凝聚仙佛神力，明辨真假猴王，严防妖魔作祟，护持灵山大道。':'潜伏同流隐匿妖气，伺机制造失败，混淆视听以夺天机。');
    const bonusTip=b.bonusRoleId&&getBrawlTacticalTip(b.bonusRoleId)?' ｜ 附带仙宝心法：'+getBrawlTacticalTip(b.bonusRoleId):'';
    const fullTip=(b.motto?'「'+b.motto+'」—— ':'')+baseTip+bonusTip;
    const tipLines=wrapText(fullTip,bw-110,t=>measure(t,11)),tipH=Math.max(48,tipLines.length*15.5+14);
    panel('identity-tip',y,tipH,'tip',bx,bw);add('label','identity-tip-badge','💡 神魔心法',bx+10,y+8,74,20,{skin:'badge',fontSize:10.5,tone:'gold'});
    txt('brawl-role-tactics',fullTip,y+7,11,{lineHeight:15.5,lines:tipLines},bx+90,bw-100);y+=tipH+9;

    bodyEnd=y;
    footerH=81;
  } else if(doc.kind==='identity'&&doc.self&&game) {
    const self=doc.self,item=getRoleGalleryItem(self.role,self.loyalGuardian,self.femaleDemon), knowledge=identityKnowledge(self,game.players.length);
    modalHeader('真身法相底牌');y+=2;
    const bx=x+2,bw=w-4;
    add('button','identityArt',item.name,bx,y,bw,109.84375,{skin:'identity-card',image:'roles/'+item.artPrefix+'-160.webp',team:self.team,detail:item.title+'|'+item.motto,badge:(self.team==='blue'?'蓝方 · 取经正果':'红方 · 群妖乱道')});y+=115.84375;
    const candidatePlayers=knowledge.candidates.map(id=>game.players.find(p=>p.id===id)).filter((p):p is Player=>!!p);
    const columns=Math.max(1,Math.min(4,candidatePlayers.length)),tokenRows=Math.ceil(candidatePlayers.length/columns);
    const descLines=wrapText(knowledge.description,bw-24,t=>measure(t,11.5));
    const visionDiameter=clamp(32,v.height*.055,42),visionStep=visionDiameter+22;
    const kh=36+(candidatePlayers.length?tokenRows*visionStep:0)+descLines.length*16.675+11.825;
    panel('identity-knowledge',y,kh,'knowledge',bx,bw);
    txt('identity-vision-title',knowledge.title,y+9,14,{fontFace:'display',align:'center',lineHeight:18.2},bx+10,bw-20);
    candidatePlayers.forEach((p,i)=>{const tw=candidatePlayers.length<=2?60:(bw-24)/columns;const sx=candidatePlayers.length<=2?bx+bw/2-(candidatePlayers.length*tw+(candidatePlayers.length-1)*16)/2:bx+12;token('vision:'+p.id,p,sx+(i%columns)*(tw+(candidatePlayers.length<=2?16:0)),y+32.1875+Math.floor(i/columns)*visionStep,tw,visionDiameter+16);const node=nodes.at(-1)!;node.detail='vision';node.fontSize=visionDiameter;});
    txt('identity-vision-description',knowledge.description,y+(candidatePlayers.length?38.828125+tokenRows*visionStep:30),11.5,{lineHeight:16.675,align:'center',tone:'muted'},bx+12,bw-24);y+=kh+6;
    const tip=roleDescriptions[self.role].tip,tipLines=wrapText(tip,bw-110,t=>measure(t,11)),tipH=Math.max(48,tipLines.length*15.390625+14);
    panel('identity-tip',y,tipH,'tip',bx,bw);add('label','identity-tip-badge','💡 玩法心法',bx+10,y+8,72,20,{skin:'badge',fontSize:10.5,tone:'gold'});
    txt('role-tip',tip,y+7,11,{lineHeight:15.390625},bx+88,bw-98);y+=tipH+9;
    const treasure=identityTreasure(self,game.players.length,model.web!.underlay?.web?.room?.settings.treasuresEnabled??false,{...game,self},doc.user?.id);
    const noHeartBell=self.treasures?.disabledReason==='heart_bell_player_count';
    button('treasures','本命法宝 · 仙家神兵',y,{skin:'treasure-entry',detail:noHeartBell?classicNineMinionNote:treasure.description,
      tone:noHeartBell?'muted':undefined,disabled:!treasure.enabled},bx,bw,43.53125);y+=48.53125;
    for(const row of model.rows.filter(r=>r.id.startsWith('inspection:')||['confirmInspection','confirmRole','earlyAttempt','earlySkip'].includes(r.id))) {
      if(row.id.startsWith('inspection:')){const n=txt(row.id,row.text,y,11,{},bx,bw);y+=n.height+6;}
      else if(row.id==='earlyAttempt'){button(row.id,row.text,y,{skin:'early-assassination',fontSize:15,weight:'700',primary:true},bx,bw,46);y+=54;}
      else{button(row.id,row.text,y,{primary:true},bx,bw,36);y+=42;}
    }
    bodyEnd=y;footerH=81;
  } else if(doc.kind==='mission'&&game){
    y=12;modalHeader('出任务牌','第 '+game.mission+' 难 · '+(game.rounds.at(-1)?.team.length??0)+' 人出征');
    const team=model.rows.find(r=>r.id==='team'),rule=model.rows.find(r=>r.id==='guide:mission-rule');
    for(const row of [team,rule])if(row){const n=txt(row.id,row.text,y,12,{lineHeight:18,tone:row===rule?'muted':undefined});y+=n.height+10;}
    if(!doc.submitted){
      const choiceW=(w-actionStyle.gap)/2,core={fontFace:'sans' as const,fontSize:actionStyle.fontSize,weight:actionStyle.fontWeight};
      for(const [i,success,label] of [[0,true,'任务成功'],[1,false,'任务失败']] as const)add('choice','mission-choice:'+(success?'success':'fail'),label,x+i*(choiceW+actionStyle.gap),y,choiceW,actionStyle.height,{...core,skin:'mission-card',tone:success?'green':'red',selected:doc.missionChoice===success});
      y+=actionStyle.height+actionStyle.gap;button('submitMission','确认提交任务牌',y,{...core,skin:'compact-mission-submit',primary:true,disabled:doc.missionChoice===undefined},x,w,actionStyle.height);y+=actionStyle.height+actionStyle.gap;
    }else {const n=txt('mission-submitted','任务牌已提交，等待其余队员。',y,14,{lineHeight:22,tone:'green'});y+=n.height+10;}
    const error=model.rows.find(r=>r.id==='error');if(error){const n=txt('mission-warning',error.text,y,12,{lineHeight:18,tone:'red'});y+=n.height+8;}bodyEnd=y;
  } else if(doc.kind==='vote'&&game) {
    y=12;modalHeader('出征组队表决','第 '+game.mission+' 难 · '+(game.rounds.at(-1)?.team.length??0)+' 人出征');
    const ruleText='准行多于封驳方可出征，平票记流局',ruleHeight=26;
    panel('vote-rule',y,ruleHeight,'vote-prompt').fixed=true;txt('guide:vote-rule',ruleText,y+4,11,{align:'center',lineHeight:18,lines:[ruleText],fixed:true},x+8,w-16);y+=ruleHeight+6;bodyStart=y;const voteBodyStart=nodes.length;
    const round=game.rounds.at(-1),party=(round?.team??[]).map(id=>game.players.find(p=>p.id===id)).filter((p):p is Player=>!!p),captain=game.players.find(p=>p.id===game.captainId);
    // Reserve the name budget before placing fixed-size avatars, including seven-member expeditions.
    const columns=Math.max(1,Math.min(party.length,3,Math.floor((w-10)/122))),slotH=32,captainH=32,gap=4,avatarD=28;
    const teamH=captainH+6+Math.ceil(party.length/columns)*slotH+Math.max(0,Math.ceil(party.length/columns)-1)*gap+6;
    panel('vote-team-panel',y,teamH,'expedition');
    add('label','vote-captain',captain?'队长：'+captain.seat+'号 '+captain.nickname+(captain.id===doc.user?.id?'（你）':''):'队长：待定',x+2,y+2,w-4,captainH,{skin:'compact-captain',image:captain?.avatarUrl??captain?.wechatAvatarUrl??'emblems/'+(captain?.avatar??'cards')+'.png',fontSize:14,fontFace:'calligraphy',tone:'gold'});
    party.forEach((p,i)=>{
      const rowCount=Math.min(columns,party.length-Math.floor(i/columns)*columns),slotW=(w-16-(rowCount-1)*gap)/rowCount;
      const px=x+8+i%columns*(slotW+gap),py=y+captainH+6+Math.floor(i/columns)*(slotH+gap),label=p.seat+'号 '+p.nickname+(p.id===doc.user?.id?'（我）':'');
      add('portrait','vote-party-avatar:'+p.id,'',px,py+2,avatarD,avatarD,{skin:'avatar',image:p.avatarUrl??p.wechatAvatarUrl??'emblems/'+(p.avatar??'cards')+'.png'});
      txt('party:'+p.id,label,py+7,12,{lines:[label],lineHeight:18,weight:'600',tone:p.id===doc.user?.id?'blue':undefined},px+avatarD+6,slotW-avatarD-6);
    });
    y+=teamH+8;
    if(!doc.submitted){
      const choiceW=(w-actionStyle.gap*2)/3,core={fontFace:'sans' as const,fontSize:actionStyle.fontSize,weight:actionStyle.fontWeight};
      for(const [i,key,label,icon] of [[0,'approve','准行','✓'],[1,'reject','封驳','×'],[2,'abstain','旁观','−']] as const)add('choice','vote-choice:'+key,label,x+i*(choiceW+actionStyle.gap),y,choiceW,actionStyle.height,{...core,skin:'vote-choice',badge:icon,selected:doc.voteChoice===(key==='approve'?true:key==='reject'?false:'abstain'),tone:key==='approve'?'green':key==='reject'?'red':'gold'});
      y+=actionStyle.height+actionStyle.gap;button('submitVote','确认提交表决',y,{...core,skin:'vote-submit',primary:true,disabled:doc.voteChoice===undefined},x,w,actionStyle.height);y+=actionStyle.height+actionStyle.gap;
    }else{panel('vote-submitted',y,64,'vote-submitted-card');txt('submitted-title','法旨已落印，静候众仙表决',y+10,15,{align:'center',fontFace:'calligraphy',tone:'green',lines:['法旨已落印，静候众仙表决'],lineHeight:22},x+10,w-20);txt('submitted','全员表决后自动返回法坛',y+36,12,{align:'center',lines:['全员表决后自动返回法坛'],lineHeight:18},x+10,w-20);y+=74;}
    const completed=game.rounds.filter(r=>r.result);
    txt('vote-history-heading','📜 往难功过簿（'+(completed.length?'已历 '+completed.length+' 难':'初难暂无记录')+'）',y,12,{tone:'gold',lineHeight:16.8});y+=30.8;
    if(!completed.length){txt('vote-history-empty','此乃西行首难，尚无往难战况记录，凭慧眼明断！',y+4,11,{align:'center'});y+=45.25;}
    else for(const r of completed){
      const failures=r.result?.masked&&(!game.result||r.result.failures<0)?'迷雾隐藏牌数':'成功'+r.result?.successes+' / 失败'+r.result?.failures;
      const voteMeta=r.vote?.forced?'两流必发免表决':r.vote?'准行'+r.vote.approvals+' 封驳'+r.vote.rejections+' 弃权'+(r.vote.abstentions??0):'';
      const ballots=r.vote?.ballots&&!(model.web?.underlay?.web?.room?.settings.anonymousTeamVote&&!game.result)?'\n票型：'+game.players.map(p=>p.seat+'号'+(r.vote!.ballots![p.id]===true?'✓':r.vote!.ballots![p.id]===false?'×':'−')).join(' '):'';
      para('vote-history:'+r.number,'第'+r.mission+'难 · '+(r.result?.passed?'🪷 护经功成':'🔥 妖魔作祟')+'（'+failures+'）\n领队：'+(game.players.find(p=>p.id===r.captainId)?.nickname??'')+' · 出征：'+r.team.map(id=>game.players.find(p=>p.id===id)?.nickname??'').join('、')+(voteMeta?'\n表决：'+voteMeta:'')+ballots,11.5);
    }
    // A separate status line avoids the legacy chip splitting “1号” and “待落印” into vertical fragments.
    const columnsV=Math.max(1,Math.floor((w-20)/120)),rows=Math.ceil(game.players.length/columnsV),chipW=(w-26-(columnsV-1)*6)/columnsV,chipH=44,progressH=60.046875+rows*(chipH+6);
    panel('vote-progress',y,progressH,'progress');txt('progress','投票进度',y+10,12,{},x+10,96);txt('progress-total',(game.teamVote?.votedIds.length??0)+' / '+game.players.length+' 人已投',y+10,13,{tone:'gold',weight:'700',align:'right'},x+110,w-120);
    game.players.forEach((p,i)=>{
      const done=game.teamVote?.votedIds.includes(p.id),ballot=game.teamVote?.ballots?.[p.id],px=x+13+i%columnsV*(chipW+6),py=y+31.796875+Math.floor(i/columnsV)*(chipH+6);
      const label=p.seat+'号 '+p.nickname,status=ballot==='abstain'?'− 旁观':ballot===true?'✓ 准行':ballot===false?'× 封驳':done?'已落印':'待落印';
      panel('ballot-card:'+p.id,py,chipH,'card',px,chipW);
      txt('ballot:'+p.id,label,py+4,12,{lines:[label],lineHeight:18,weight:'600'},px+7,chipW-14);
      txt('ballot-status:'+p.id,status,py+25,11,{lines:[status],lineHeight:15,tone:done?'green':'gold'},px+7,chipW-14);
    });
    txt('vote-privacy',(game.teamVote?.ballots?'🔓 公开表决：提交后全员可见票型':'🔒 匿名表决：仅公开落印进度，不公开个人票型')+(doc.voteLateAwaiting?.length?'\n⏳ 等待：'+doc.voteLateAwaiting.join('、'):''),y+progressH-(doc.voteLateAwaiting?.length?36:25),10.5,{align:'center',lineHeight:14},x+5,w-10);y+=progressH+6;for(const n of nodes.slice(voteBodyStart)){if(n.x===x&&n.width===w){n.x+=2;n.width-=4;}if(n.id==='vote-captain'){n.x+=2;n.width-=4;}}bodyEnd=y;
  } else if(doc.kind==='art'&&doc.roleItem) {
    const item=doc.roleItem,gallery=model.web?.backId==='guideArtClose';y=20;
    const faction=item.team==='blue'?'蓝方 · 取经正果':'红方 · 群妖乱道',badgeWidth=58+measure(faction,12.5,'sans','600')+measure('·',12.5,'sans')+measure(item.title,12.5,'sans','700');
    add('label','art-faction',faction,x,y+3,badgeWidth,28,{skin:'art-faction',team:item.team,fontSize:12.5,detail:item.title});
    button(model.web!.backId??'overlayClose','✕ 关闭',y,{skin:'pill',fontSize:13},x+Math.max(w-69.5625,badgeWidth+10),69.5625,32);add('label','art-header-rule','',x,y+48,w,1,{skin:'rule'});y+=67;
    const diameter=Math.min(v.width*.72,300);
    add('portrait','role-large',item.fullName,(v.width-diameter)/2,y,diameter,diameter,{skin:'art-circle',image:'/art/roles/'+item.artPrefix+'-640.webp',team:item.team});
    if(gallery){button('guideArtPrev','⟨',y+diameter/2-22,{skin:'art-nav',fontSize:22},x+6,44,44);button('guideArtNext','⟩',y+diameter/2-22,{skin:'art-nav',fontSize:22},x+w-50,44,44);}y+=diameter+(gallery?18:14);
    const artSize=gallery?17:28,artMeasure=(t:string)=>measure(t,artSize,'display')+Math.max(0,textGraphemes(t).length-1)*3,initialArtLines=wrapText(item.fullName,w,artMeasure),artLineHeight=gallery?20.4:33.6;
    let artWidth=w;if(initialArtLines.length>1){let low=0,high=w;for(let i=0;i<12;i++){const mid=(low+high)/2;if(wrapText(item.fullName,mid,artMeasure).length<=initialArtLines.length)high=mid;else low=mid;}artWidth=high;}const artLines=wrapText(item.fullName,artWidth,artMeasure);
    add('label','art-name',item.fullName,x,y,w,artLineHeight*artLines.length,{skin:'art-name',fontFace:'display',fontSize:artSize,lines:artLines,lineHeight:artLineHeight,tone:gallery?'gold':undefined});y+=artLineHeight*artLines.length+8;
    const motto=txt('art-motto','“'+item.motto+'”',y,14,{align:'center',tone:'gold',lineHeight:21});y+=motto.height+10;
    const story=txt('art-story',item.story,y+11,13,{lineHeight:21.45,skin:'art-story-copy'},x+15,w-30);const storyPanel=panel('art-story-panel',y,story.height+22,'art-story');nodes.splice(nodes.indexOf(storyPanel),1);nodes.splice(nodes.indexOf(story),0,storyPanel);y+=storyPanel.height;if(gallery){add('label','art-footer-rule','',x,y,w,1,{skin:'rule'});const index=ALL_GALLERY_ROLES.findIndex(r=>r.id===item.id),counter=(index+1)+' / '+ALL_GALLERY_ROLES.length,bw=76.921875,cw=measure(counter,13,'sans','700'),left=(v.width-bw*2-cw-32)/2;button('guideArtPrev','⟨ 上一位',y+11,{skin:'art-page',fontSize:13},left,bw,32);txt('art-counter',counter,y+20.5,13,{lineHeight:13,tone:'gold',weight:'700',align:'center'},left+bw+16,cw);button('guideArtNext','下一位 ⟩',y+11,{skin:'art-page',fontSize:13},left+bw+32+cw,bw,32);y+=81;}else y+=31;bodyEnd=y;
  } else if(doc.kind==='report'&&game){
    const r=game.rounds.find(r=>r.mission===doc.reportMission&&r.result);
    y=19;modalHeader('第 '+doc.reportMission+' 难 · 战报落定',WUYUE_MISSIONS[(doc.reportMission??1)-1]?.title??'取经战报');y+=4;
    if(r?.result){const passed=r.result.passed;
      panel('report-hero',y,140,passed?'report-success-hero':'report-failure-hero');
      txt('report-outcome-icon',passed?'🪷':'🔥',y+18,24,{lineHeight:34},x+12,34);
      txt('report-kicker',passed?'MISSION SUCCESS · 取经护持':'MISSION FAILED · 妖孽作祟',y+10,10,{skin:'report-kicker',weight:'700',letterSpacing:.6,tone:passed?'green':'red'},x+46,w-58);
      txt('report-result',passed?'✓ 护经成功 · 此难化解':'× 妖魔作祟 · 任务失败',y+28,17,{skin:'report-headline',fontFace:'calligraphy',letterSpacing:.5,lineHeight:22.1,tone:passed?'green':'red'},x+46,w-58);
      if(r.result.masked && (!game.result || r.result.failures<0)){txt('report-masked','混沌迷雾 · 本次牌数隐藏（终局复盘公开）',y+64,14,{align:'center'});}
      else {panel('report-success',y+58,34,'report-stat-success',x+12,(w-30)/2);panel('report-fail',y+58,34,'report-stat-failure',x+18+(w-30)/2,(w-30)/2);
      txt('report-success-total','🪷 成功牌 '+r.result.successes+' 张',y+65,14,{skin:'report-stat-copy',count:r.result.successes,tone:'green',align:'center'},x+12,(w-30)/2);
      txt('report-fail-total','🔥 失败牌 '+r.result.failures+' 张',y+65,14,{skin:'report-stat-copy',count:r.result.failures,tone:'red',align:'center'},x+18+(w-30)/2,(w-30)/2);
      }
      txt('report-rule',(failuresRequiredFor(game.players.length,doc.reportMission??game.mission,!!game.brawl,game.rulesetVersion)===2?'本难规则：需 2 张及以上失败牌方判定失败':'本难规则：只要出现 1 张失败牌即判定失败')+'，局中匿名，终局公开。',y+100,11,{align:'center',lineHeight:15.4},x+12,w-24);y+=150;
      const party=r.team.map(id=>game.players.find(p=>p.id===id)).filter((p):p is Player=>!!p),ph=82+Math.ceil(party.length/2)*34+8;
      panel('report-party',y,ph,'report-section');txt('report-party-title','出征领队与执行阵容',y+10,13,{tone:'gold',fontFace:'calligraphy'},x+38,w-48);
      add('label','report-crown','',x+10,y+8,22,22,{skin:'guide-emblem',image:'emblems/crown.png'});
      const captain=game.players.find(p=>p.id===r.captainId);
      txt('report-captain','领队：'+(captain?captain.seat+'号 '+captain.nickname:'')+' · '+(r.direction==='counterclockwise'?'逆时针':'顺时针')+'发言'+(r.militaryWager?' · 📜 立军令状亲征':''),y+36,12,{tone:'gold',weight:'600',lineHeight:16.8},x+10,w-20);
      txt('report-party-label','同行出征仙众（'+party.length+'人）：',y+59,12,{},x+10,w-20);
      party.forEach((p,i)=>add('label','report-player:'+p.id,p.seat+'号 '+(p.id===doc.user?.id?'（你） ':'')+p.nickname,x+10+i%2*(w-14)/2,y+82+Math.floor(i/2)*34,(w-26)/2,34,{skin:'report-person',fontSize:12,image:p.avatarUrl??p.wechatAvatarUrl??'emblems/'+(p.avatar??'cards')+'.png'}));y+=ph+10;
      const anonymous=game.phase!=='finished' && game.phase!=='aborted' && (model.web?.underlay?.web?.room?.settings.anonymousTeamVote??true);
      const publicBallots=!anonymous&&r.vote?.ballots;
      const reportColumns=game.players.length===6?3:game.players.length===7||game.players.length===8?4:5;
      const voteHeight=publicBallots?96+Math.ceil(game.players.length/reportColumns)*122:146;
      panel('report-vote',y,voteHeight,'report-section');txt('report-vote-title','全员组队表决记录',y+10,13,{tone:'gold',fontFace:'calligraphy'},x+38,w-48);
      add('label','report-record-icon','',x+10,y+8,22,22,{skin:'guide-emblem',image:'emblems/chronicle.png'});
      if(!r.vote?.forced)for(const [i,total,label,tone] of [[0,r.vote?.approvals??0,'准行','green'],[1,r.vote?.rejections??0,'封驳','red'],[2,r.vote?.abstentions??0,'旁观','gold']] as const){add('label','report-vote-total:'+i,['✓','×','−'][i]+' '+total+' '+label,x+10+i*71,y+37,63,24,{skin:'report-vote-chip',tone,fontSize:12});}
      txt('report-vote-pass',r.vote?.forced?'两流必发 · 本轮免表决直接出征':r.vote?.passed?'【组队表决通过 · 准予启程】':'【组队表决未通过 · 记为流局】',y+72,13,{tone:r.vote?.passed||r.vote?.forced?'green':'red',align:'right'},x+10,w-20);
      if(publicBallots){const cw=(w-14)/reportColumns;game.players.forEach((p,i)=>{const ballot=publicBallots[p.id];add('portrait','report-ballot:'+p.id,p.nickname,x+10+i%reportColumns*cw,y+96+Math.floor(i/reportColumns)*122,cw-6,104,{skin:'report-ballot',fontSize:Math.min(46,Math.max(40,v.width*.105)),image:p.avatarUrl??p.wechatAvatarUrl??'emblems/'+(p.avatar??'cards')+'.png',count:p.seat,badge:ballot===true?'✓':ballot===false?'×':ballot==='abstain'?'−':'?',selected:p.id===doc.user?.id,detail:ballot===true?'准行':ballot===false?'封驳':ballot==='abstain'?'旁观':'未记录',tone:ballot===true?'green':ballot===false?'red':'gold'});});}
      else if(!r.vote?.forced)txt('report-vote-privacy',anonymous?'🛡️ 匿名组队表决 · 局中仅显示总票数，终局公开个人选票。':'本次未记录全员公开票型。',y+102,12,{align:'center',lineHeight:21},x+12,w-24);y+=voteHeight+10;
    }
    for(const n of nodes)if(!n.fixed){n.x=x+2+(n.x-x)*(w-4)/w;n.width*= (w-4)/w;}
    bodyEnd=y;footerH=60;
  } else if(doc.kind==='history'&&game){
    const rounds=doc.reportMission?game.rounds.filter(r=>r.mission===doc.reportMission):game.rounds;
    const failures=failuresRequiredFor(game.players.length,doc.reportMission??game.mission,!!game.brawl,game.rulesetVersion);
    const heading=doc.reportMission?WUYUE_MISSIONS[doc.reportMission-1]!.title:'取经录（'+rounds.length+'次提案）';
    const title=txt('dialog-title',heading,y,17,{fontFace:'sans',weight:'700',lineHeight:24,tone:'gold',fixed:true},x,w-74);
    headerH=Math.max(30,title.height)+8;
    if(doc.reportMission){
      const rule=missionSizeLabel(game,doc.reportMission)+'人出征 · '+failures+'张失败牌'+(failures===1?'即':'才')+'失败';
      const detail=txt('mission-condition',rule,y+30,13,{fontFace:'sans',weight:'500',tone:'muted',fixed:true,lineHeight:20},x,w);
      headerH=detail.y+detail.height-y+9;
    }
    button(model.web!.backId??'overlayClose','返回法坛',y,{skin:'pill',fontSize:12,fixed:true},x+w-66,66,30);
    add('label','dialog-rule','',x,y+headerH-1,w,1,{skin:'rule',fixed:true});y+=headerH+6;bodyStart=y;
    if(doc.reportMission){
      // The outer track extends 6px per side, with 4px insets and four 1px gaps.
      const tabWidth=w/WUYUE_MISSIONS.length;
      panel('mission-tabs',y,42,'mission-tabs',x-6,w+12);
      WUYUE_MISSIONS.forEach((m,i)=>button('historyMission:'+(i+1),m.title,y+4,{
        skin:'mission-tab',fontSize:Math.min(14,Math.floor((tabWidth-8)/4)),selected:doc.reportMission===i+1
      },x-2+i*(tabWidth+1),tabWidth,34));
      y+=48;
    }
    if(!rounds.length){const empty=txt('empty',doc.reportMission?WUYUE_MISSIONS[doc.reportMission-1]!.title+' 尚未产生组队提案记录。':'尚无已完成的组队提案。',y+18,14,{tone:'muted',lineHeight:22});y=empty.y+empty.height+12;}
    else{
      roundNavigation(rounds,true);y+=44;
      const revealed=game.phase==='finished'||game.phase==='aborted';
      const legend=txt('history-legend','图例：✓准行/护经 · ×封驳/作祟 · −弃权'+(revealed?'（已解密）':''),y,11,{tone:'muted',align:'center',lineHeight:15},x,w);
      y+=legend.height+6;
      renderCompactHistoryRounds(rounds,game.players,model.web?.underlay?.web?.room?.settings.anonymousTeamVote??true);
    }
    if(!doc.reportMission&&game.earlyAssassination?.windows.length){
      button('earlyHistory',(doc.earlyHistoryExpanded?'▾':'▸')+' 轮间确认记录（'+game.earlyAssassination.windows.length+' 次）',y,{skin:'accordion'});y+=48;
      if(doc.earlyHistoryExpanded)for(const [i,window] of game.earlyAssassination.windows.entries()){
        const item=txt('early-window:'+i,'已完成 '+window.afterMission+' 个任务 · 第 '+window.afterProposal+' 次提案后：'+(window.decision==='attempt'?'发起提前刺杀':'本次跳过')+'。',y,14);y+=item.height+12;
      }
    }
    const revealedForTimeline=game.phase==='finished'||game.phase==='aborted';
    const broadcasts=game.brawl?.enabled?game.brawl.events.filter(event=>event.visibility==='anonymous_broadcast'&&event.summary.trim()):[];
    const broadcastMission=(event:typeof broadcasts[number])=>'mission' in event&&typeof event.mission==='number'&&Number.isInteger(event.mission)&&event.mission>=0&&event.mission<=5?event.mission:undefined;
    const visibleBroadcasts=doc.reportMission?broadcasts.filter(event=>broadcastMission(event)===doc.reportMission):broadcasts;
    const replayActions=revealedForTimeline&&game.brawl?.replayTimeline?.length?(doc.reportMission?game.brawl.replayTimeline.filter(a=>a.mission===doc.reportMission):game.brawl.replayTimeline):[];
    if(replayActions.length){
      y+=8;const rt=txt('brawl-replay-history','本局法宝与技能解密记录',y,16,{fontFace:'display',tone:'gold',lineHeight:24});y+=rt.height+10;
      for(const action of replayActions)brawlCardPara('brawl-history-action:'+action.id,'⚡ '+brawlTimelineText(action,game.revealedBrawlRoles?.[action.actorId],game.brawl?.playerStates?.[action.actorId]?.bonusRoleId),12,'gold');
    }
    if(visibleBroadcasts.length){
      y+=8;const publicTitle=txt('brawl-public-history','已公开法宝与奇劫记录',y,16,{fontFace:'display',tone:'gold',lineHeight:24});y+=publicTitle.height+12;
      const missions=[...new Set(visibleBroadcasts.map(broadcastMission))].sort((a,b)=>(a??Infinity)-(b??Infinity));
      for(const mission of missions){
        const label=mission===undefined?'未记录难次':mission===0?'开局天机':'第'+mission+'难';
        txt('brawl-public-mission:'+(mission??'unknown'),label,y,14,{fontFace:'display',tone:'gold',lineHeight:22,lines:[label]});y+=28;
        // Older event records have no mission; never infer a round or reveal silent event metadata.
        for(const event of visibleBroadcasts.filter(event=>broadcastMission(event)===mission))brawlCardPara('brawl-public-event:'+event.id,event.summary,12.5,'gold');
      }
    }
    bodyEnd=y;
  } else if(doc.kind==='treasures'&&doc.self&&game){
    modalHeader('📿 本命法宝 · 仙家神兵');y+=6;bodyStart=y;
    const self=doc.self,t=self.treasures,disabled=model.rows.find(r=>r.id==='treasure-disabled'||r.id==='empty');
    if(disabled&&self.role!=='assassin'&&(!t?.enabled||t.disabledReason||game.players.length<8)){const card=panel('treasure-empty',y,1,'card');txt('treasure-empty-icon','🏮',y+18,36,{align:'center'});txt('treasure-empty-title','仙家法宝 · 隐而不出',y+78,18,{fontFace:'display',tone:'gold',align:'center'});const hint=txt('treasure-empty-description',disabled.id==='treasure-disabled'?disabled.text:game.players.length<8?'专属法宝需至少 8 人且房间开启法宝模式。红孩儿仍可使用刺客神兵。':'当前房间未开启【8-12人专属法宝模式】。唯有红孩儿可在终局刺杀阶段祭出火尖枪。',y+112,13,{tone:'muted',align:'center'},x+18,w-36);y=hint.y+hint.height+24;card.height=y-card.y;}
    else{
      const legacyGuanyin=self.role==='guinevere'&&!t?.bambooLots;
      const copy=legacyGuanyin&&t?.savingHair?webTreasureCopy.savingHair:
        legacyGuanyin&&t?.guanyinMirror?webTreasureCopy.guanyinMirror:webTreasureCopy[self.role];
      const card=panel('treasure-role-card',y,1,'treasure-card');
      const headerW=w-30,badgeNatural=measure(copy.badge,11,'sans','700')+18,titleNatural=measure(copy.title,16,'display','700')+textGraphemes(copy.title).length*.5,shrink=Math.min(1,headerW/(badgeNatural+titleNatural)),badgeW=badgeNatural*shrink,titleW=Math.min(titleNatural,headerW-badgeW);
      const badgeLines=wrapText(copy.badge,badgeW-18,t=>measure(t,11,'sans','700')),titleLines=wrapText(copy.title,titleW,t=>measure(t,16,'display','700')+textGraphemes(t).length*.5),badgeH=badgeLines.length*16+6,headingH=Math.max(badgeH,titleLines.length*20.8);
      add('label','treasure-badge',copy.badge,x+15,y+15+(headingH-badgeH)/2,badgeW,badgeH,{skin:'treasure-badge',fontSize:11,lines:badgeLines,lineHeight:16});
      txt('treasure-role-name',copy.title,y+15+(headingH-titleLines.length*20.8)/2,16,{fontFace:'display',weight:'700',tone:'gold',align:'left',letterSpacing:.5,lineHeight:20.8},x+15+headerW-titleW,titleW);
      add('label','treasure-header-rule','',x+15,y+24+headingH,w-30,1,{skin:'rule'});
      const [intro,...notes]=(copy.description||roleTreasures[self.role]).split('\n');
      const description=txt('treasure-role-description',intro!,y+34+headingH,self.role==='minion'?14:13,{lineHeight:self.role==='minion'?21.7:20.15,tone:'muted'},x+15,w-30);y=description.y+description.height;
      if(notes.length){const note=txt('treasure-role-note',notes.join('\n'),y,14,{lineHeight:25.2,tone:'muted'},x+15,w-30);y+=note.height;}y+=12;
      let actionBox:WebNode|undefined;
      if(self.role==='loyal'&&t?.jinguSeal?.available&&!t.jinguSeal.used){
        actionBox=panel('treasure-action-box',y,1,'treasure-action-box',x+15.5,w-31);y+=27;
        const alert=txt('jingu-alert','取经队伍濒临绝境！紧箍信物已发光激活：',y,16,{lineHeight:28},x+26.5,w-53);
        // The web paragraph uses text-wrap:pretty: avoid a two-character orphan.
        if(alert.lines&&alert.lines.length>1&&Array.from(alert.lines.at(-1)!).length<3){const previous=Array.from(alert.lines.at(-2)!);alert.lines[alert.lines.length-1]=previous.pop()+alert.lines.at(-1)!;alert.lines[alert.lines.length-2]=previous.join('');}
        y+=alert.height+26;
      }
      if(self.role==='oberon'&&!t?.bananaFan?.used){
        const status=t?.bananaFan?.armed?'🌪️ 聚风待发（通过时吹飞换人）':'🍃 平息放行（按兵不动）';
        const indicator=txt('fan-status','当前预设状态：'+status,y,13,{lineHeight:20.15,emphasis:[{text:status,weight:'700',color:t?.bananaFan?.armed?theme.danger:theme.blue}]},x+15,w-30);y+=indicator.height+10;
      }
      const targets=model.rows.filter(r=>r.id.startsWith('player:')),selected=targets.find(r=>r.id==='player:'+(model.web?.targetId??t?.bananaFan?.targetId)),targetLabel=(id:string)=>{const p=game.players.find(p=>id==='player:'+p.id);return p?String(p.seat).padStart(2,'0')+'号 · '+p.nickname:'';};
      if(targets.length&&self.role!=='minion'){actionBox=panel('treasure-action-box',y,1,'treasure-action-box',x+15.5,w-31);y+=26;txt('treasure-target-label',self.role==='assassin'?'请选择刺杀目标：':self.role==='mordred'?'请选择欲收入袋中禁选的仙友：':self.role==='oberon'?'选择欲吹飞的车队成员：':'请选择查验目标（盲区仙友）：',y,12,{tone:'gold',weight:'600',lineHeight:17},x+26.5,w-53);y+=33;button('treasureTargets',((selected?targetLabel(selected.id):undefined)??(self.role==='mordred'?'点击选择禁锢目标':self.role==='oberon'?'点击选择欲吹飞的队员':'点击选择待查验仙友'))+' ▾',y,{skin:'treasure-select',fontSize:13},x+26.5,w-53,48);y+=58;
        if(doc.treasureTargetsExpanded){for(const r of targets){button(r.id,targetLabel(r.id),y,{skin:'target',selected:r===selected,fontSize:12},x+25,w-50,36);y+=42;}}
      }
      if(self.role==='minion'&&!t?.heartBell?.sent){
        const box=panel('bell-action-box',y,1,'treasure-action-box',x+15,w-30);y+=22;
        txt('bell-target-label','选择同车同伙',y,13,{tone:'gold'},x+25,w-50);y+=38;
        button(targets.length?'treasureTargets':'noop',((selected?targetLabel(selected.id):undefined)??(targets.length?'点击选择同车同伙':'当前没有可传音的同伙'))+' ▾',y,{skin:'treasure-select',fontSize:13,disabled:!targets.length},x+25,w-50,48);y+=58;
        if(doc.treasureTargetsExpanded)for(const r of targets){button(r.id,targetLabel(r.id),y,{skin:'target',selected:r===selected,fontSize:12},x+25,w-50,36);y+=42;}
        const bw=(w-60)/2;for(const [i,[id,text]] of [['treasure:heartProtect','建议护经'],['treasure:heartSabotage','建议作祟']].entries())button(id!,text!,y,{skin:'treasure-confirm',fontSize:16,disabled:!t?.heartBell?.available||!selected},x+25+i*(bw+10),bw,46);y+=56;
        const info=txt('bell-consumption','点击即发送并消耗本局次数。只能发送固定建议，不能指定对方实际出牌。',y,14,{lineHeight:21,tone:'muted'},x+25,w-50);y+=info.height+10;
        if(!t?.heartBell?.available){const hint=txt('bell-unavailable','需已进入出牌阶段、你与已相认同伙同车且双方未出牌；两张失败牌才失败的轮次不可用。',y,14,{lineHeight:21,tone:'muted'},x+25,w-50);y+=hint.height+12;}
        box.height=y-box.y;y+=10;
      }
      const resultRows=new Set<string>();
      const treasureName=(id:string)=>{const p=game.players.find(p=>p.id===id);return p?String(p.seat).padStart(2,'0')+'号 · '+p.nickname:'未知仙友';};
      const treasureResult=(id:string,title:string,content:string)=>{const box=panel(id+':result',y,1,'treasure-result',x+15,w-30);txt(id+':result-title',title,y+11,12,{tone:'gold',weight:'700'},x+28,w-56);const emphasis:NonNullable<WebNode['emphasis']>=[];for(const p of game.players){const name=treasureName(p.id);if(content.includes(name))emphasis.push({text:name,weight:'700'});}for(const phrase of ['✨ 取经正道（蓝方）','✨ 心性纯良（好人）'])if(content.includes(phrase))emphasis.push({text:phrase,weight:'700',color:theme.blue});for(const phrase of ['🔥 混世妖魔（红方）','🔥 妖气内伏（恶妖）'])if(content.includes(phrase))emphasis.push({text:phrase,weight:'700',color:theme.danger});if(id==='treasure:jinguSeal')emphasis.push({text:content.split('\n')[1]!,color:theme.blue});const body=txt(id+':result-body',content,y+33,13,{lineHeight:19.5,tone:'muted',emphasis},x+28,w-56);y=body.y+body.height+11;box.height=y-box.y;y+=10;resultRows.add(id);};
      if(t?.tinStaff?.result)treasureResult('treasure:tinStaff','【锡杖显灵秘录】','仙友：'+treasureName(t.tinStaff.result.targetId)+'\n气息：'+(t.tinStaff.result.team==='blue'?'✨ 取经正道（蓝方）':'🔥 混世妖魔（红方）'));
      if(t?.guanyinMirror?.result)treasureResult('treasure:guanyinMirror','【照妖镜显圣】','车队队员：'+treasureName(t.guanyinMirror.result.targetId)+'\n心性照映：'+(t.guanyinMirror.result.alignment==='pure'?'✨ 心性纯良（好人）':'🔥 妖气内伏（恶妖）'));
      if(t?.bambooLots?.used)treasureResult('treasure:bambooLots','【紫竹灵签显圣】',t.bambooLots.swappedLeaderId?'✨ 紫竹灵签已摇动显圣！天机移位，已将队长令移交至【'+treasureName(t.bambooLots.swappedLeaderId)+'】。':'✅ 紫竹灵签本局已使用完毕。');
      if(t?.savingHair?.used)treasureResult('treasure:savingHair','【救命毫毛显圣】',t.savingHair.armed?'✨ 救命毫毛已在此轮车队祭起！若本轮仅有 1 张失败牌，将被毫毛化险为夷。':'✅ 救命毫毛本局已使用完毕。');
      if(t?.humanBag?.used)treasureResult('treasure:humanBag','【袋中乾坤】','已在本局祭出后天人种袋！\n禁锢仙友：'+treasureName(t.humanBag.targetId??''));
      if(t?.jinguSeal?.used){
        const receipt=guardianSealReceipt(t.jinguSeal.activatedBy,doc.user?.id);
        treasureResult('treasure:jinguSeal',receipt.title,receipt.body+'\n'+receipt.hint);
      }
      if(t?.bananaFan?.used)treasureResult('treasure:bananaFan','【芭蕉扇已出】','神扇妖风已在先前轮次席卷车队替补出征，本局法宝已消耗完毕。');
      if(t?.jinguAllyId)treasureResult('treasure:ally','👑【紧箍佛印 · 同修来投】',treasureName(t.jinguAllyId)+'\n此仙友确系忠良取经护法同修，绝非妖魔！可全力倚重！');
      const rows=model.rows.filter(r=>!resultRows.has(r.id)&&!r.id.startsWith('player:')&&!['back','overlayClose','empty','treasure:heartProtect','treasure:heartSabotage'].includes(r.id));
      if(!rows.length&&self.role==='assassin')rows.push({id:'assassin-idle',text:copy.idle});
      for(const row of rows){
        const actionable=row.id==='treasure:tinStaff'?t?.tinStaff?.available:row.id==='treasure:guanyinMirror'?t?.guanyinMirror?.available:row.id==='treasure:bambooLots'?t?.bambooLots?.available:row.id==='treasure:savingHair'?t?.savingHair?.available:row.id==='treasure:humanBag'?t?.humanBag?.available:row.id==='treasure:jinguSeal'?t?.jinguSeal?.available:row.id==='treasure:bananaFan'?t?.bananaFan?.available:/^(early|assassinate|treasure:heart|treasure:guanyinSkip)/.test(row.id);
        const idle=row.id==='treasure:tinStaff'&&!t?.tinStaff?.used&&!t?.tinStaff?.result||row.id==='treasure:guanyinMirror'&&!t?.guanyinMirror?.used&&!t?.guanyinMirror?.result||row.id==='treasure:bambooLots'&&!t?.bambooLots?.used||row.id==='treasure:humanBag'&&!t?.humanBag?.used||row.id==='treasure:jinguSeal'&&!t?.jinguSeal?.used;
        const text=!actionable&&idle&&copy.idle?copy.idle:row.text,lines=wrapText(text,w-50,v=>measure(v,actionable?13:12)),h=actionable?Math.max(36,lines.length*16.8+8):Math.max(38,lines.length*18+16);
        if(actionable)button(row.id,({'treasure:humanBag':'🎒 祭起后天人种袋 · 禁选上车','treasure:tinStaff':'📿 祭出九环锡杖 · 私密查验','treasure:jinguSeal':'👑 默念紧箍佛印 · 向圣僧明示真身','treasure:bananaFan':t?.bananaFan?.armed?'🍃 取消聚风（改为平息放行）':'🌪️ 聚风待发（预设吹飞并随机换人）'} as Record<string,string>)[row.id]??text,y,{skin:'treasure-confirm',detail:row.id==='treasure:jinguSeal'?'gold':row.id==='treasure:bananaFan'?(t?.bananaFan?.armed?'cancel-fan':'arm-fan'):undefined,fontSize:12,disabled:targets.length>0&&!selected&& !(row.id==='treasure:bananaFan'&&t?.bananaFan?.armed)&& !['earlyAttempt','earlySkip','treasure:guanyinSkip'].includes(row.id)},x+(actionBox?26.5:15),w-(actionBox?53:30),h);
        else{panel(row.id+':frame',y,h,'treasure-idle',x+15,w-30);txt(row.id,text,y+8,12,{lineHeight:18,align:'center',tone:'muted'},x+25,w-50);}y+=h+10;
      }
      if(actionBox){y+=1;actionBox.height=y-actionBox.y;y+=15;}
      y+=actionBox?1.5:5;card.height=y-card.y;y+=1;
    }bodyEnd=y;
  } else if(doc.kind==='abort-confirm'){
    y=pad;bodyStart=y;
    const title=txt('abort-title',model.title,y,24,{fontFace:'display',tone:'gold',lineHeight:36},x,w-90);
    button('confirm:back','返回对局',y,{skin:'pill',fontSize:12},x+w-66,66,32);y+=Math.max(title.height,32)+14;
    add('label','abort-rule','',x,y,w,1,{skin:'rule'});y+=17;
    for(const row of model.rows.filter(r=>!r.id.startsWith('confirm:'))){const paragraph=txt(row.id,row.text,y,16,{lineHeight:28});y+=paragraph.height+16;}
    const actions=model.rows.filter(r=>r.id.startsWith('confirm:')),bw=(w-10*(actions.length-1))/Math.max(1,actions.length),lines=actions.map(r=>wrapText(r.text,bw-38,t=>measure(t,16,'sans','700'))),bh=Math.max(48,...lines.map(l=>l.length*24+26));
    if(actions.length){y+=14;actions.forEach((row,i)=>button(row.id,row.text,y,{skin:row.id==='confirm:yes'?'abort-primary':'abort-secondary',fontSize:16,lines:lines[i],lineHeight:24},x+i*(bw+10),bw,bh));y+=bh;}
    y+=pad-13;bodyEnd=y;
  } else if(doc.kind==='setup-access') {
    modalHeader('房号与密码');
    const roomRow=model.rows.find(r=>r.id==='chooseDedicated');
    if(roomRow){
      txt('chooseDedicated:label','开桌方式',y+5,13,{weight:'600',lineHeight:20});y+=30;
      button('chooseDedicated',roomRow.text,y,{skin:'setup-c-practice',fontFace:'sans',fontSize:14},x,w,44);y+=56;
    }
    txt('creationPassword:label','入房密码',y+5,13,{weight:'600',lineHeight:20});y+=30;
    if(doc.dedicatedSelected){
      const mode=doc.creationPasswordMode??'keep';
      for(const [mid,label] of [['keep','沿用已保存设置'],['none','不设密码'],['set','设置新密码']] as const){
        button('passwordMode:'+mid,label,y,{skin:'admin-radio',selected:mode===mid,fontSize:13},x,w,30);y+=34;
      }
      if(mode==='set'){
        const pwRow=model.rows.find(r=>r.id==='creationPassword');
        button('creationPassword',pwRow?.text??'点击输入新密码（4–8位）',y,{skin:'setup-c-practice',fontFace:'sans',fontSize:14},x,w,44);y+=52;
      }
      y+=4;
    }else{
      const pwRow=model.rows.find(r=>r.id==='creationPassword');
      if(pwRow){button('creationPassword',pwRow.text,y,{skin:'setup-c-practice',fontFace:'sans',fontSize:14},x,w,44);y+=56;}
    }
    const note=txt('setup-access-note','房号入房按需验证密码；有效邀请链接可直接入房。倒计时开始后锁定密码设置。',y,12,{lineHeight:20,tone:'muted'});y+=note.height+17;
    const issue=feedback.find(row=>row.id==='error');if(issue){const message=txt('setup-access-error',issue.text,y,12,{tone:'red',lineHeight:19});y+=message.height+12;}
    button('auxiliaryClose','完成，返回设置',y,{skin:'setup-c-submit',fontFace:'sans',fontSize:16,weight:'700'},x,w,48);y+=60;bodyEnd=y;
  } else if(doc.kind==='join') {
    modalHeader(model.title);
    txt('join-field-label','房间号或邀请链接',y,14,{weight:'600'});y+=27;
    const draft=doc.joinDraft??'',input=model.rows.find(r=>r.id==='input:join');
    button('input:join',input?.text??draft,y,{skin:'input',fontSize:15,lines:[input?.text??draft],muted:!draft,disabled:doc.joinSubmitting},x,w,50);y+=62;
    // Keep errors in the form flow so a failed room never hides the editable field.
    const issue=feedback.find(r=>r.id==='error');
    if(issue){const message=txt('join-error',issue.text,y,13,{tone:'red',lineHeight:20});y+=message.height+12;}
    const hint=txt('guide:join',model.rows.find(r=>r.id==='guide:join')?.text??'',y,13,{tone:'muted',lineHeight:20});y+=hint.height+18;
    button('joinSubmit',doc.joinSubmitting?'正在加入…':'确认加入房间',y,{skin:'gold-button',fontSize:16,weight:'700',primary:true,disabled:doc.joinSubmitting||!draft.trim()},x,w,48);y+=62;
    button(model.web!.backId??'auxiliaryClose','返回首页',y,{skin:'pill',fontSize:14},x,w,44);y+=44;
    bodyEnd=y;
  } else if(doc.kind==='rejudge' && doc.drill){
    const d=doc.drill;
    modalHeader('重判这一难');
    const line=(id:string,text:string,size=14)=>{y+=txt('drill-'+id,text,y,size,{fontFace:'sans',weight:size>14?'700':'500'}).height+7;};
    line('meta',d.meta+' · 练习不计战绩',12);
    line('name',d.title,17);
    const half=(w-8)/2;
    if(d.reveal){
      d.reveal.forEach((text,i)=>i===2?para('drill-result',text,14):line('response'+i,text));
      button('drill:retry','重试本题',y,{skin:'setup-c-practice'},x,half,44);
      button('drill:next',d.nextLabel,y,{skin:'setup-c-submit'},x+half+8,half,44);
    }else{
      line('prompt',d.prompt);
      para('drill-clue',d.clue,14);
      line('progress',d.progress);
      const width=Math.min(360,w);
      add('panel','drill-table','',x+w/2-width*.21,y+45,width*.42,90,{skin:'pantao-table',image:'scenes/pantao-table-perspective.png'});
      d.seats.forEach((seat,i)=>{
        const pos=drillSeatPosition(i,d.seats.length);
        button(seat.id,seat.label,y+pos.y*1.8-22,{skin:'setup-c-tab',fontSize:13,selected:seat.selected,disabled:seat.disabled},x+w/2+(pos.x-50)*width/100-29,58,44);
      });
      y+=188;
      d.votes.forEach((v,i)=>button(v.id,v.label,y,{skin:'setup-c-tab',fontSize:14,selected:v.selected},x+i*(half+8),half,44));
      y+=52;
      button('drill:submit','提交判断，查看原局',y,{skin:d.ready?'setup-c-submit':'setup-c-practice',disabled:!d.ready,fontSize:14},x,w,44);
    }
    y+=52;bodyEnd=y;
  } else if(doc.kind==='public-status'){
    modalHeader(model.title);
    for(const row of model.rows){
      if(row.id==='summary:playerCode'){
        panel('member-code-card',y,44,'friend-code-card');
        add('label',row.id,row.text,x+12,y+10,w-24,24,{skin:'member-code-value',fontFace:'mono',fontSize:16,tone:'gold',align:'center',lineHeight:24});
        y+=56;
      }else if(row.id==='editMyProfile'||row.id.startsWith('memberCode:copy:')||row.id.startsWith('memberFriend:')||row.id.startsWith('memberTransfer:')||row.id.startsWith('memberKick:')||row.id.startsWith('playerMute:toggle:')){
        const primary=row.id==='editMyProfile'||row.id.startsWith('memberFriend:');
        const danger=row.id.startsWith('memberKick:');
        button(row.id,row.text,y,{skin:'tool-action',fontFace:'sans',fontSize:14,weight:'700',primary,tone:danger?'red':undefined},x,w,44);
        y+=52;
      }else{
        const muted=row.id==='guide:metadata',isFeedback=row.id==='notice:feedback',isFriendState=row.id==='guide:friendState',isPlayer=row.id==='summary:player';
        const line=txt(row.id,row.text,y,muted?12:14,{fontFace:isPlayer?'system':'sans',weight:isPlayer?'400':isFriendState?'700':'400',tone:muted?'muted':isFeedback||isFriendState?'green':undefined,lineHeight:21});
        y+=line.height+12;
      }
    }
    bodyEnd=y;
  } else if(['confirm','tools'].includes(doc.kind)) {
    modalHeader(model.title);
    const ignored=new Set(['back','overlayClose',model.web!.backId??'back','result','rematch','report-result']);
    if(doc.kind==='confirm'){
      const cleanup=doc.adminCleanup,excluded=new Set(cleanup?.excludedIds);
      for(const r of model.rows){
        if(r.id.startsWith('confirm:'))continue;
        if(!r.id.startsWith('cleanupItem:')){para(r.id,r.text);continue;}
        const lines=wrapText(r.text,w-28,t=>measure(t,14,'sans','600')),height=Math.max(44,lines.length*21+16);
        const marked=!excluded.has(r.id.slice('cleanupItem:'.length));
        button(r.id,r.text,y,{skin:'tool-action',fontFace:'sans',fontSize:14,weight:'600',lineHeight:21,lines,tone:marked?'red':undefined},x,w,height);
        y+=height+8;
      }
      if(cleanup){
        button('confirm:no','取消',y,{},x,w/3,44);
        button('confirm:yes',`确认删除 ${cleanup.selectedCount} 个`,y,{skin:'tool-action',tone:'red',disabled:!cleanup.selectedCount},x+w/3+8,w*2/3-8,44);
      }else rowButtons([{id:'confirm:no',text:'取消'},{id:'confirm:yes',text:model.rows.find(r=>r.id==='confirm:yes')?.text??'确认执行',primary:true}],y);
      y+=50;
    }else{
      const rows=model.rows.filter(r=>!ignored.has(r.id)&&!feedback.includes(r));
      const roomTools=rows.some(r=>r.id.startsWith('member:'));
      const drawActions=(actions:typeof rows,columns=2,primary=false,tone?:WebNode['tone'])=>{
        const cols=Math.max(1,Math.min(columns,actions.length)),gap=8;
        for(let i=0;i<actions.length;i+=cols){
          const group=actions.slice(i,i+cols),cw=(w-gap*(group.length-1))/group.length,wrapped=group.map(row=>wrapText(row.text,cw-20,t=>measure(t,14,'sans','600'))),height=Math.max(42,...wrapped.map(lines=>lines.length*20+16));
          group.forEach((row,index)=>button(row.id,row.text,y,{skin:'tool-action',fontFace:'sans',fontSize:14,weight:'600',lineHeight:20,lines:wrapped[index],primary,tone,disabled:'disabled' in row&&typeof row.disabled==='boolean'?row.disabled:undefined,selected:row.text.includes('已选')},x+index*(cw+gap),cw,height));
          y+=height+8;
        }
      };
      const groupTitle=(id:string,title:string)=>{y+=6;txt('tools-group:'+id,title,y,15,{fontFace:'calligraphy',tone:'gold',lineHeight:23});y+=30;};
      if(roomTools){
        const source=model.web!.underlay?.web,selfId=source?.user?.id;
        const members=rows.filter(row=>row.id.startsWith('member:'));
        const first=members.find(row=>row.id==='member:'+selfId)??members[0];
        if(first){const status=txt(first.id,first.text,y+4,12.5,{tone:'muted',lineHeight:20},x+4,w-8);y+=status.height+16;}
        groupTitle('play','准备与开局');drawActions(rows.filter(row=>['ready','start'].includes(row.id)),2,true);
        const management=rows.filter(row=>['settings','roomPassword','presets'].includes(row.id));
        if(management.length){groupTitle('settings','房间管理');drawActions(management);}
        const social=rows.filter(row=>['share','friends','chat','web:open','practice'].includes(row.id));
        if(social.length){groupTitle('social','邀请与沟通');drawActions(social);}
        const others=members.filter(row=>row!==first);
        if(others.length){groupTitle('members',source?.room?.hostId===selfId?'房内仙友 · 点选管理':'房内仙友');drawActions(others,1);}
        const known=new Set([...members.map(row=>row.id),'ready','start','settings','roomPassword','presets','share','friends','chat','web:open','practice','leave']);
        const extra=rows.filter(row=>!known.has(row.id));if(extra.length){groupTitle('other','其他操作');drawActions(extra,1);}
        const leave=rows.filter(row=>row.id==='leave');if(leave.length){groupTitle('leave','离开当前房间');drawActions(leave,1,false,'red');}
      }else for(const row of rows){
        if(row.id.startsWith('guide:')){const note=txt(row.id,row.text,y,13,{fontFace:'sans',tone:'muted',lineHeight:21});y+=note.height+12;}
        else drawActions([row],1);
      }
      y+=4;
      const backLabel=model.web!.sheet==='ready'?'稍后准备':'返回法坛';
      button(model.web!.backId??'overlayClose',backLabel,y,{skin:'tool-action',fontFace:'sans',fontSize:14,weight:'600',lines:[backLabel],primary:false});y+=50;
    }
    bodyEnd=y;
  } else {
    // Full pages share the original web header, sections and input/card primitives.
    const title=doc.kind==='account'||doc.kind==='presets'?'取经功果':doc.kind==='guide'||doc.kind==='guide-role'?'嘻游识妖谱':model.title;
    if(!modal&&!playerReplay&&!['account','presets','guide','guide-role'].includes(doc.kind)&&!(doc.kind==='settings'&&doc.activeTab==='setup')){
      add('label','page-title',title,x,y,w,54,{skin:'page-heading',fontSize:26,fontFace:'display',align:'center'});y+=72;
    }
    if(doc.kind==='account'||doc.kind==='presets') {
      y=18;
      const user=doc.user!,nameSpace=w-90,nameWidth=Math.min(nameSpace,Math.max(48,measure(user.nickname,22,'system','400')+4)),nameLines=wrapText(user.nickname,nameSpace,t=>measure(t,22,'system','400')),codeBelow=nameWidth+120>nameSpace,profileExtra=(nameLines.length-1)*30+(codeBelow?30:0);
      panel('account-profile',y,126+profileExtra,'account-profile');
      button('back','返回原页面',y+4,{skin:'nav-back'},x+5,44,44);
      const titleSpace=w-155, titleSize=Math.min(16,Math.floor((titleSpace-48)/6));
      const titleW=Math.min(titleSpace-48,Math.ceil(measure('我的取经手记',titleSize,'sans','700'))+2);
      txt('account-kicker','我的取经手记',y+13,titleSize,{tone:'gold',weight:'700',lineHeight:26,lines:['我的取经手记']},x+53,titleW);
      const version=model.web!.clientVersion??buildLabel;
      const versionW=Math.min(106,titleSpace-titleW-4);
      const lines=measure(version,11,'sans','400')+4>versionW?version.split(' · '):[version];
      button('copyVersion',version,y+4,{skin:'account-version',fontSize:11,tone:'muted',lines},x+57+titleW,versionW,44);
      button('switch','🚪 更换身份',y+9,{skin:'pill',fontSize:12},x+w-98,88,34);
      add('portrait','account-avatar',user.nickname,x+12,y+54,56,56,{skin:'avatar',image:user.avatarUrl??user.wechatAvatarUrl??'emblems/'+(user.avatar??'leaf')+'.png'});
      add('label','account-name',user.nickname,x+78,y+52,nameWidth,nameLines.length*30,{skin:'text',fontSize:22,fontFace:'system',weight:'400',lines:nameLines,lineHeight:30,align:'left'});
      button('copyCode','#'+(user.playerCode??'')+' 📋 复制',y+55+(codeBelow?nameLines.length*30:0),{skin:'code-badge',fontSize:11},codeBelow?x+78:x+84+nameWidth,Math.min(110,nameSpace),24);
      txt('account-help','ID 公开，换设备用 ID 和口令登录。',y+87+profileExtra,11.5,{tone:'red',weight:'600'},x+78,w-90);
      y+=136+profileExtra;
      button('profileToggle','修改昵称与头像',y,{skin:'pill',fontSize:13},x,(w-8)/2,40);button('sound','声音设置',y,{skin:'pill',fontSize:13},x+(w+8)/2,(w-8)/2,40);y+=50;
      button('setPassphrase','设置或修改账号口令',y,{skin:'pill',fontSize:13},x,doc.roomPreset?w:(w-8)/2,40);
      if(!doc.roomPreset)button('privacy:open','隐私与注销',y,{skin:'pill',fontSize:13},x+(w+8)/2,(w-8)/2,40);
      y+=50;
      const recoveryNote=txt('account-recovery-help','口令≥8位，须含字母和数字，可用符号。',y,12,{lineHeight:18,weight:'400',tone:'red'});y+=recoveryNote.height+5;
      button('copyAdminQQ','忘记口令？联系管理员',y,{skin:'account-contact',detail:'QQ '+ADMIN_QQ,fontSize:w<320?12:13},x,w,44);
      y+=50;
      const tabs=[['stats','我的战绩'],['history','历史对局'],['favorites','我的收藏'],['presets','常用设置']];
      panel('account-tab-frame',y,56,'tabs');tabs.forEach(([id,text],i)=>button('page:'+id,text!,y+4,{skin:'account-tab',selected:id===doc.activeTab,fontSize:14},x+4+i*(w-8)/4,(w-8)/4,48));y+=70;
      if(doc.kind==='presets') {
        const hint=txt('preset-hint','最多 10 个；同名保存会更新原预设。只保存玩法，不包含房间和成员。',y,14,{lineHeight:25.2});y+=hint.height+20;
        button('preset:new',doc.roomPreset?'保存当前房间为预设':'新建常用设置',y,{skin:'pill',fontSize:14},x,w,46);y+=74;
        for(const preset of doc.presets??[]){
          const card=panel('preset:'+preset.id,y,1,'preset-card');const title=txt('preset-name:'+preset.id,preset.name,y+19,22,{fontFace:'display'},x+21,w-42);
          const summary=txt('preset-settings:'+preset.id,settingsText(preset.settings),title.y+title.height+8,14,{lineHeight:25.2},x+21,w-42),by=summary.y+summary.height+14;
          button('apply:'+preset.id,(doc.roomPreset?'应用 ':'编辑 ')+preset.name,by,{skin:'pill',fontSize:13,disabled:!!doc.roomPreset&&!doc.canApplyPreset},x+21,(w-50)/2,44);button('delete:'+preset.id,'删除 '+preset.name,by,{skin:'quiet-button',fontSize:13},x+29+(w-50)/2,(w-50)/2,44);card.height=by+65-y;y+=card.height+12;
        }
        if(!doc.presets?.length)para('empty','还没有常用设置。',13);txt('preset-apply-help','应用预设需要房主在等待区操作，并会清除全员准备；人数不足以容纳现有座位时不能应用。',y,14,{lineHeight:25.2});y+=70;
      } else if(doc.activeTab==='history'||doc.activeTab==='favorites') {
        const games=doc.games??[];
        if(!games.length)para('empty',doc.activeTab==='favorites'?'暂无收藏，可在复盘中收藏对局':'暂无已完成的对局');
        const infoY=y;const info=txt('history-info','只显示你参与且已结束的对局，按结束时间倒序。'+(doc.activeTab==='favorites'?'取消收藏不会删除对局。':'中断局也保留记录。'),y+12,14,{lineHeight:25.2},x+14,w-28);const infoFrame=panel('history-info-panel',infoY,info.height+24,'hint');nodes.splice(nodes.indexOf(infoFrame),1);nodes.splice(nodes.indexOf(info),0,infoFrame);y+=info.height+40;
        for(const g of games){
          const expanded=doc.expanded?.includes(g.id);
          const isWin=g.result.winner!==null&&g.result.winner===g.self.team;
          const isAborted=g.result.winner===null;
          const cardSkin=isAborted?'history-card-aborted':isWin?'history-card-victory':'history-card-defeat';
          const outcomeText=isAborted?'中断':isWin?'👑 胜利':'失败';
          const outcomeTone=isAborted?'muted':isWin?'green':'red';
          const roleLabel=g.self.brawlRoleName??BRAWL_ROLE_REGISTRY[g.self.brawlRoleId??'']?.name??formatRoleName(g.self.role);
          const teamLabel=(g.self.team==='blue'?'蓝方':'红方')+(g.favorite?' · ★已收藏':'');
          const reasonText=reasons[g.result.reason]??'';
          const dateText=formatDate(g.endedAt);
          const dateW=Math.min(130,measure(dateText,11,'sans','500')+4);
          let h=124;
          const historyCard=panel('history:'+g.id,y,h,cardSkin);
          const outcomeW=measure(outcomeText,isWin?20:19,'sans','800')+6;
          txt('history-outcome:'+g.id,outcomeText,y+10,isWin?20:19,{weight:'800',tone:outcomeTone,lineHeight:26},x+14,outcomeW);
          txt('history-player-count:'+g.id,g.playerCount+' 人局',y+14,12,{tone:'muted',lineHeight:20},x+14+outcomeW+6,Math.max(40,w-28-outcomeW-6-dateW));
          txt('history-ended:'+g.id,dateText,y+14,11,{tone:'muted',align:'right',lineHeight:20},x+w-12-dateW,dateW);
          const roleW=measure(roleLabel,15,'sans','700')+6;
          txt('history-role:'+g.id,roleLabel,y+40,15,{weight:'700',lineHeight:21},x+14,Math.min(w-90,roleW));
          txt('history-team:'+g.id,teamLabel,y+42,12,{tone:g.self.team==='blue'?'blue':'red',lineHeight:19},x+14+Math.min(w-90,roleW)+4,Math.max(40,w-28-Math.min(w-90,roleW)-4));
          txt('history-reason:'+g.id,reasonText,y+63,12,{tone:'muted',lineHeight:17},x+14,w-28);
          add('label','history-rule:'+g.id,'',x+12,y+84,w-24,1,{skin:'rule'});
          button('details:'+g.id,(expanded?'▾':'▸')+' 对局信息',y+90,{skin:'plain-summary',fontSize:13,weight:'500'},x+14,Math.max(88,w-132),28);
          button('game:'+g.id,'查看复盘 →',y+90,{skin:'history-replay-cta',fontSize:12,weight:'700'},x+w-106,94,28);
          if(expanded){
            const roster=doc.historyRosters?.[g.id];
            const dateY=roster?brawlRoster(roster,'history:'+g.id,y+126,x+14,w-28)+10:y+126;
            const date=txt('history-date:'+g.id,dateText+' · 当时昵称：'+g.self.nickname,dateY,12,{lineHeight:18,tone:'muted'},x+14,w-28);
            const uid=txt('history-id:'+g.id,'对局编号：'+g.id,date.y+date.height+4,11,{lineHeight:17,tone:'muted'},x+14,w-28);
            h=uid.y+uid.height+12-y;
            historyCard.height=h;
          }
          y+=h+10;
        }
        if(model.rows.some(r=>r.id==='more')){button('more','加载更多',y);y+=50;}
      } else if(doc.stats){
        y-=6;const s=doc.stats;const metrics=[[s.completed,'完成对局'],[s.wins,'胜利'],[s.losses,'失败'],[s.winRate==null?'—':Math.round(s.winRate*100)+'%','总胜率']];
        panel('stat-grid',y,58,'metrics');metrics.forEach(([value,label],i)=>add('label','metric:'+i,String(value),x+i*w/4,y,w/4,58,{skin:'metric',detail:String(label),fontSize:20}));y+=72;
        const statHint=txt('statistics-aborted','另 '+s.aborted+' 局中断不计胜负；提前刺杀按终局胜方统计。',y+10,12.5,{lineHeight:19},x+14,w-28);const statFrame=panel('statistics-aborted:panel',y,statHint.height+20,'hint');nodes.splice(nodes.indexOf(statFrame),1);nodes.splice(nodes.indexOf(statHint),0,statFrame);y+=statHint.height+20+12;
        heading('faction-heading','阵营战绩');y-=2;
        for(const [i,team] of ['blue','red'].entries()){const score=s.byTeam[team as 'blue'|'red'];scoreCard('team:'+team,team==='blue'?'蓝方阵营':'红方阵营',score,x+i*(w+8)/2,y,(w-8)/2,team==='blue'?'emblems/blue-faction.png':'emblems/red-faction.png',team as 'blue'|'red');}y+=205.875;
        const brawlScores=Object.entries(s.byBrawlRole??{});
        if(brawlScores.length){heading('brawl-role-heading','乱斗角色战绩');brawlScores.forEach(([id,score],i)=>{const role=BRAWL_ROLE_REGISTRY[id];scoreCard('brawl-role:'+id,role?.name??'未知乱斗角色',score,x+(i%2)*(w+8)/2,y+Math.floor(i/2)*161.125,(w-8)/2,role?'roles/'+role.artPrefix+'-160.webp':undefined,role?.camp);});y+=Math.ceil(brawlScores.length/2)*161.125;}
        heading('role-heading',s.byBrawlRole?'经典角色战绩':'角色战绩');
        Object.entries(roleNames).forEach(([role,name],i)=>{scoreCard('role:'+role,name,s.byRole[role as Role],x+(i%2)*(w+8)/2,y+Math.floor(i/2)*161.125,(w-8)/2,'roles/'+defaultRoleArtPrefix(role as Role)+'-160.webp',teamOf(role as Role));});y+=Math.ceil(Object.keys(roleNames).length/2)*161.125;
      }
      if(model.rows.some(r=>r.id==='admin')){button('admin','管理员入口',y,{skin:'pill'});y+=52;}
    } else if(doc.kind==='friends') {
      modalHeader('仙友录');


      const pending=(doc.friends??[]).filter(f=>f.status==='pending'&&!f.isSender).length;
      const tabs=[['invite','房间召集'],['friends','我的仙友'],['add','添加仙友']];tabs.forEach(([id,text],i)=>button('friendTab:'+id,text!,y,{skin:'social-tab',count:id==='friends'?pending:undefined,selected:doc.friendTab===id,fontSize:13,weight:'600',fixed:true},x+i*(w+6)/3,(w-12)/3,38));
      add('label','friends-tabs-rule','',x,y+46,w,1,{skin:'rule',fixed:true});y+=62;bodyStart=y;
      if(doc.friendTab==='invite') {
        if(doc.roomCode){
          panel('invite-code-card',y,144,'social-code');
          txt('invite-title','房间号',y+15,12,{tone:'gold'},x+14,60);
          add('label','invite-room',doc.roomCode,x+65,y+6,w-132,38,{skin:'social-code-number'});
          button('copyRoomCode','复制',y+7,{skin:'invite-copy',fontSize:12},x+w-60,50,36);
          const inviteW=(w-36)/2;
          button('share','微信邀请',y+52,{skin:'invite-accept'},x+14,inviteW,40);
          button('copyRoomLink','复制邀请链接',y+52,{skin:'invite-chat'},x+22+inviteW,inviteW,40);
          txt('invite-hint','分享卡片、链接或房间号均可入房。',y+101,12,{align:'center',tone:'muted',lineHeight:17},x+10,w-20);
          y+=156;
          const friends=(doc.friends??[]).filter(f=>f.status==='accepted').sort((a,b)=>Number(!!b.online)-Number(!!a.online));
          txt('invite-friends-heading','仙友  '+friends.filter(f=>f.online).length+'/'+friends.length+' 在线',y+7,14,{tone:'gold',weight:'700'});
          button('refresh:friends','刷新',y,{skin:'invite-copy'},x+w-52,52,34);y+=40;
          if(!friends.length){const empty=txt('invite-empty','暂无仙友，前往「添加仙友」结识道友吧！',y,12,{tone:'muted'});y+=empty.height+12;}
          for(const f of friends){
            const inRoom=doc.roomMemberIds?.includes(f.id),invited=doc.invitedUserIds?.includes(f.id);
            const actionW=44, right=x+w, chatX=right-actionW*2-4;
            add('label','invite-friend:'+f.id,f.nickname,x,y,chatX-x-5,74,{
              skin:'invite-person',online:f.online,image:f.avatarUrl??'emblems/'+(f.avatar??'cards')+'.png',
              badge:f.playerCode,detail:inRoom?'房内':f.online?'在线':'离线'
            });
            button('friend:'+f.id,'私聊',y+15,{skin:'friend-message-icon'},chatX,actionW,44);
            if(inRoom)add('label','invite-in-room:'+f.id,'已在房',right-actionW,y+15,actionW,44,{skin:'friend-invite-icon',disabled:true});
            else button('inviteFriend:'+f.id,invited?'已邀请':'邀请',y+15,{skin:'friend-invite-icon',disabled:Boolean(invited)},right-actionW,actionW,44);
            add('label','invite-line:'+f.id,'',x,y+73,w,1,{skin:'rule'});y+=74;
          }
        }else para('no-room','🏯 当前尚未进入对局房间\n先创建或加入房间，再邀请仙友一起取经。',16);
      } else if(doc.friendTab==='add') {
        panel('friend-code-card',y,152,'friend-code-card');txt('friend-code-label','我的专属仙友号',y+18,13,{align:'center',tone:'muted'});
        txt('friend-code',doc.user?.playerCode??'------',y+54,28,{skin:'friend-code-digits',tone:'gold'},x+16,118.375);button('copyCode','复制仙友号',y+55,{skin:'social-copy',fontSize:12},x+139.375,w-156.375,48);
        txt('friend-code-tip','把你的仙友号分享给好友，好友可直接搜索添加你！',y+111,12,{lineHeight:21,align:'center',tone:'muted'},x+17,w-34);y+=175;
        txt('friend-search-label','搜索添加仙友',y,13.5,{tone:'gold',weight:'700',lineHeight:20});y+=36;
        button('input:friend',doc.friendQuery||'输入好友 6 位数字仙友号 或 完整昵称',y,{skin:'friend-input',fontSize:13.5,selected:!!doc.friendQuery},x,w-94,40);button('friend:add','发送申请',y,{skin:'friend-submit',fontSize:13,primary:true,disabled:!doc.friendQuery?.trim()},x+w-86,86,40);y+=42;
      }
      else {
        const groups=[['incoming','待处理的仙缘申请'],['outgoing','已发送的申请'],['accepted','仙友列表']];
        for(const [key,label] of groups){const list=(doc.friends??[]).filter(f=>key==='accepted'?f.status==='accepted':f.status==='pending'&&f.isSender===(key==='outgoing'));if(!list.length){if(key==='accepted'){para('friends-accepted-empty','还没有仙友，前往「添加仙友」发送申请吧。');}continue;}
          txt('friend-group:'+key,label+' ('+list.length+')',y,14,{tone:'gold',fontFace:'display',weight:'700'});y+=26;
          for(const friend of list){
            if(key==='outgoing'){const name=txt('outgoing-name:'+friend.id,friend.nickname+'  '+(friend.playerCode??''),y+10,13,{tone:'gold',lines:[friend.nickname+'  '+(friend.playerCode??'')]},x+12,w-24);const waiting=txt('outgoing-waiting:'+friend.id,'等待对方回应...',name.y+name.height+4,12,{tone:'muted'},x+12,w-24);y=waiting.y+waiting.height+18;continue;}
            const cardW=w-4;
            add('label','friend-card:'+friend.id,friend.nickname,x,y,cardW,76,{skin:'friend-card',textRightInset:14,online:key==='accepted'?friend.online:undefined,selected:key==='incoming',image:friend.avatarUrl??'emblems/'+(friend.avatar??'cards')+'.png',detail:friend.status==='pending'?'申请与你结为仙友':friend.online?(friend.roomCode?'在房间 '+friend.roomCode:'大厅闲逛'):'离线',badge:friend.playerCode});
            const actions:{id:string;text:string;skin:string;tone?:WebNode['tone'];disabled?:boolean}[]=key==='incoming'?[{id:'acceptFriend:'+friend.id,text:'结为仙友',skin:'social-primary'}]:[{id:'friend:'+friend.id,text:'密札',skin:'social-chat'}];
            if(key==='accepted'&&doc.canInvite&&friend.online&&!doc.roomMemberIds?.includes(friend.id)){const invited=doc.invitedUserIds?.includes(friend.id);actions.push({id:'inviteFriend:'+friend.id,text:invited?'已召集':'召集',skin:'social-primary',disabled:Boolean(invited)});}
            if(key==='accepted'&&!doc.canInvite&&friend.online&&friend.roomCode&&friend.roomId)actions.push({id:'joinFriend:'+friend.id,text:'加入对局',skin:'social-primary'});
            if(key==='accepted')actions.push({id:'removeFriend:'+friend.id,text:'移除',skin:'social-remove',tone:'red'});
            const gap=6,actionW=(cardW-20-gap*(actions.length-1))/actions.length;
            actions.forEach((action,i)=>button(action.id,action.text,y+82,{skin:action.skin,fontSize:12.5,weight:'700',tone:action.tone,disabled:action.disabled},x+10+i*(actionW+gap),actionW,38));
            y+=130;
          }
        }
      }

      y+=doc.friendTab==='friends'?-8:doc.friendTab==='add'?-4:6;
    } else if(doc.kind==='chat') {
      const noticeLines=wrapText(CHAT_CONTENT_SAFETY_NOTICE,w-16,t=>measure(t,11)),noticeH=noticeLines.length*16.5+8;
      const sheetTop=y,sheetH=Math.min(540,available-2*socialPad-26),headH=60;
      button('page:friends','‹ 返回',y+6,{skin:'nav-back'},x,44,44);
      const f=doc.chatFriend;
      if(f){
        add('portrait','direct-friend','',x+50,y+9,36,36,{skin:'direct-avatar',image:f.avatarUrl??'emblems/'+(f.avatar??'cards')+'.png'});
        txt('direct-name',f.nickname,y+6,15,{fontFace:'system',weight:'400',lines:[f.nickname],lineHeight:20},x+94,w-140);
        txt('direct-status',f.online?'在线':'离线',y+27,11.5,{tone:'muted',lineHeight:17},x+94,w-140);
      }
      button('refresh:direct','↻',y+8,{skin:'direct-refresh'},x+w-40,40,40);
      add('label','direct-rule','',x,y+headH-1,w,1,{skin:'rule'});y+=headH;
      const streamTop=y,streamBottom=sheetTop+sheetH-102-noticeH;
      let messageY=streamTop+10,previousTime=0;const messageStart=nodes.length;
      for(const msg of doc.messages??[]){
        const stamp=Date.parse(msg.timestamp??'');
        if(Number.isFinite(stamp)&&(!previousTime||stamp-previousTime>=300000)){
          txt('chat-time:'+msg.id,new Date(stamp).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}),messageY,11,{tone:'muted',align:'center',lineHeight:16});
          messageY+=22;
        }
        if(Number.isFinite(stamp))previousTime=stamp;
        const tw=Math.min((w-12)*.79,Math.max(48,measure(msg.text,14)+28));
        const lines=wrapText(msg.text,tw-24,t=>measure(t,14)),h=lines.length*21+18;
        add('label','chat:'+msg.id,msg.text,msg.self?x+w-tw-5:x+5,messageY,tw,h,{skin:'direct-message',lines,fontSize:14,selected:msg.self});
        messageY+=h+10;
      }
      if(!doc.messages?.length)txt('direct-empty','还没有消息，和仙友打个招呼吧',streamTop+30,13,{tone:'muted',align:'center'});
      const messageEnd=nodes.length,maxScroll=Math.max(0,messageY-streamBottom),scroll=Math.min(model.scroll??0,maxScroll);
      y=streamBottom;
      const quick=model.rows.filter(r=>r.id.startsWith('quick:')),widths=quick.map(r=>measure(r.text,12)+24);
      const maxX=Math.max(0,widths.reduce((a,b)=>a+b+6,0)-6-w);
      let qx=x-Math.min(maxX,Math.max(0,model.horizontalScroll??0));
      quick.forEach((r,i)=>{button(r.id,r.text,y+6,{skin:'direct-quick',fontSize:12,clipLeft:x,clipRight:x+w,scrollMaxX:maxX},qx,widths[i]!,36);qx+=widths[i]!+6;});y+=48;
      txt('chat-content-safety',CHAT_CONTENT_SAFETY_NOTICE,y+4,11,{tone:'muted',lines:noticeLines,lineHeight:16.5},x+8,w-16);y+=noticeH;
      button('chat:input',doc.chatDraft||'输入消息或用键盘听写…',y+7,{skin:'direct-input',selected:!!doc.chatDraft},x,w-68,40);
      button('chat:send','发送',y+7,{skin:'direct-send',disabled:!doc.chatDraft?.trim()},x+w-60,60,40);y+=54;
      const h=y+socialPad,fy=top+(available-h)/2;
      nodes.forEach((n,i)=>{n.y+=fy;n.fixed=i<messageStart||i>=messageEnd;if(!n.fixed){n.y-=scroll;n.clipTop=fy+streamTop;n.clipBottom=fy+streamBottom;}});
      const frame=add('panel','dialog-frame','',ox,fy,width,h,{skin:'dialog-frame',fixed:true});nodes.splice(nodes.indexOf(frame),1);nodes.unshift(frame);
      feedback.slice(0,1).forEach(r=>button(r.id==='error'?'error':'dismissFeedback',r.text,fy+Math.min(60,h-70),{skin:'toast',tone:r.id==='error'?'red':'gold',fixed:true,fontSize:12},x,w,56));
      add('hitbox','noop','',ox,fy,width,h,{skin:'hitbox',fixed:true});add('hitbox',model.web!.backId??'back','',0,top,v.width,available,{skin:'hitbox',fixed:true});return {nodes,maxScroll,contentTop:fy+streamTop,contentBottom:fy+streamBottom};
    } else if(doc.kind==='guide'||doc.kind==='guide-role') {
      const brawl=!!doc.brawlMode, rolesTab=doc.activeTab==='roles';
      const brawlSections=brawl&&!rolesTab?brawlGuideSections(model.rows,doc.activeTab==='config'):undefined;
      const brawlRoles=brawl&&rolesTab?Object.values(BRAWL_ROLE_REGISTRY):[];
      y=14;
      panel('guide-toolbar',y,50,'card');
      button('back','返回',y+5,{skin:'nav-back',fixed:true},x+4,38,40);
      button('guide:rules','规则',y+5,{skin:'pill',fixed:true,fontSize:12,selected:doc.activeTab!=='roles'},x+46,42,40);
      button('guide:roles','角色',y+5,{skin:'pill',fixed:true,fontSize:12,selected:doc.activeTab==='roles'},x+92,42,40);
      button('guide:chapters','章节跳转 ▾',y+5,{skin:'input',fixed:true,fontSize:12},x+138,Math.max(40,w-194),40);
      button('guide:directory','目录↑',y+5,{skin:'pill',fixed:true,fontSize:12},x+w-52,48,40);
      nodes.find(n=>n.id==='guide-toolbar')!.fixed=true;
      y+=58;
      button('guide:mode:classic','经典模式',y,{skin:'pill',fontSize:12,selected:!brawl},x,(w-8)/2,30);
      button('guide:mode:brawl','仙魔大乱斗',y,{skin:'pill',fontSize:12,selected:brawl},x+(w+8)/2,(w-8)/2,30);
      y+=38;
      panel('guide-brand',y,87.5,'profile');
      txt('guide-brand-title',brawl?'《嘻游 · 仙魔大乱斗》':'《嘻游 · 谁是真悟空》',y+12,20,{fontFace:'display'},x+14,w-28);
      txt('guide-brand-tagline',brawl?'三界神魔同局，法宝奇劫辨真身':'一念佛魔皆幻相，谁是修道取经人',y+53,13,{},x+14,w-28);
      y+=87.5;
      const chapters=rolesTab
        ? brawl ? brawlRoles.map(r=>({id:'guide-anchor:brawl:'+r.id,label:r.name}))
          : Object.entries(roleNames).map(([role,label])=>({id:'guide-anchor:'+role,label}))
        : (brawlSections?.map(s=>s.label)??['胜负条件','对局流程','人数配置','房主设置','终局与刺杀','专属法宝'])
          .map((label,i)=>({id:'guide-anchor:'+(i+1),label}));
      if(doc.guideChaptersOpen){
        // Thirty roles need a grid so the menu stays readable above the home indicator.
        const cols=brawl&&rolesTab?3:1,rows=Math.ceil(chapters.length/cols);
        const menuY=64,menuW=Math.min(cols===3?480:240,w-4),menuX=x+w-menuW-2,cell=(menuW-4)/cols;
        const safeY=v.menuButton?Math.max(v.menuButton.bottom,v.menuButton.top+32,v.top+32)+46-top:menuY;
        const itemH=Math.min(34,(available-safeY-10)/rows);
        panel('guide-chapter-menu',menuY,rows*itemH+4,'input',menuX,menuW).fixed=true;
        chapters.forEach((c,i)=>button('guide-jump:'+c.id,c.label,menuY+2+Math.floor(i/cols)*itemH,
          {skin:'chapter-option',fixed:true,fontSize:13},menuX+2+i%cols*cell,cell,itemH));
      }
      const dh=34.796875+Math.ceil(chapters.length/3)*46;
      panel('guide-directory',y,dh,'card');txt('guide-index-label',doc.activeTab==='roles'?'角色目录':'规则目录',y+10,12,{tone:'gold'},x+8,w-16);
      chapters.forEach((c,i)=>button('guide-jump:'+c.id,c.label,y+31.796875+Math.floor(i/3)*46,{skin:'pill',fontSize:12},x+8+i%3*(w-10)/3,(w-22)/3,40));y+=dh+8;
      if(doc.roleItem){const item=doc.roleItem,presence=rolePresenceLabel('classic',item.role);
        if(presence){const pw=Math.min(w,measure(presence,12,'sans','700')+20);add('label','guide-presence:'+item.id,presence,x+(w-pw)/2,y,pw,22,{skin:'compact-state-pill',tone:'red',fontSize:12,weight:'700'});y+=28;}
        add('button','guideArt',item.fullName,x,y,w,142,{skin:'identity-card',image:'roles/'+item.artPrefix+'-160.webp',detail:item.title+'|'+item.motto,team:item.team});y+=156;
        for(const r of model.rows.filter(r=>r.id.startsWith('role-')))para(r.id,r.text,14);
      } else if(rolesTab) {
        const intro= brawl?'30 位神魔各有本命技能。5–8 人局固定 4 位核心，9–12 人局固定 6 位。点击法相可看大图。':'以下为各角色通用规则，点击法相可看大图。';
        const introPrivacy=txt('guide-privacy',intro,y-2,12,{lineHeight:18,tone:'muted'});y=introPrivacy.y+introPrivacy.height+10;
        const detail=(id:string,label:string,value:string)=>{
          const lines=wrapText(value,w-116,t=>measure(t,12.5)),h=10+Math.max(17.515625,lines.length*17.25);
          panel(brawl?'guide-frame:'+id:id+':frame',y,h,'guide-role-detail',x+13,w-26);
          txt(brawl?'guide-label:'+id:id+':label',label,y+7,11.5,{tone:'gold',weight:'700',letterSpacing:.5,lineHeight:15.525},x+22,64);
          txt(id,value,y+5,12.5,{fontFace:'sans',lineHeight:17.25,lines},x+94,w-116);
          y+=h+4;
        };
        for(const team of ['blue','red'] as const){
          const faction=team==='blue'?(brawl?'蓝方 · 取经仙佛':'蓝方 · 取经正果'):(brawl?'红方 · 混世妖魔':'红方 · 群妖乱道');
          const campRoles=brawlRoles.filter(r=>r.camp===team);
          add('label','guide-faction:'+team,faction+(brawl?'（'+campRoles.length+'位）':''),x,y,w,40,{skin:'guide-faction',team});y+=48;
          const roleHeader=(id:string,name:string,title:string,motto:string,artPrefix:string,presence='')=>{
            const tw=w-84;
            const nameWidth=(value:string)=>measure(value,18,'display','600')+Math.max(0,textGraphemes(value).length-1);
            const lines=brawl&&nameWidth(name)>tw ? name.split(' · ') : wrapText(name,tw,nameWidth);
            const mottoLines=wrapText(motto,tw,t=>measure(t,12,'sans','500'));
            let dx=0,dy=0;
            const badges=[faction,title,presence].filter(Boolean).map(text=>{
              const width=measure(text,10.5,'sans','600')+Math.max(0,textGraphemes(text).length-1)*.5+14;
              if(dx&&dx+width>tw){dx=0;dy+=21;}
              const badge={text,x:dx,y:dy,width};dx+=width+4;return badge;
            });
            const height=95.53125+dy+(lines.length-1)*20.6875+(mottoLines.length-1)*17;
            add('button','guide-role:'+id,name,x+5,y,w-10,height,{
              skin:'guide-role-heading',image:'roles/'+artPrefix+'-160.webp',team,lines,
              fontFace:'display',fontSize:18,weight:'600',lineHeight:20.6875,letterSpacing:1,
              guideHeading:{badges,nameY:36.984375+dy,motto:mottoLines},
            });
            y+=height+6;
          };
          if(brawl){
            for(const r of campRoles){
              const frame=panel('guide-anchor:brawl:'+r.id,y,1,team==='blue'?'guide-role-blue':'guide-role-red');y+=5;
              roleHeader('brawl:'+r.id,r.fullName,r.title,r.motto,r.artPrefix,rolePresenceLabel('brawl',r.id));
              detail('guide-role-skill:'+r.id,'专属神通','【'+r.skill.skillName+'】');
              detail('guide-role-timing:'+r.id,'施法时机',(BRAWL_PHASE_NAMES[r.skill.triggerPhase]??r.skill.triggerPhase)+' · '+(r.skill.actionType==='passive'?'常驻被动':'整局限用 1 次'));
              detail('guide-role-ability:'+r.id,'神通效果',r.skill.description);
              detail('guide-role-tip:'+r.id,'嘻游战术',getBrawlTacticalTip(r.id));
              y+=7;frame.height=y-frame.y;y+=8;
            }
          }else for(const role of Object.keys(roleNames).filter(r=>teamOf(r as Role)===team) as Role[]){
            const item=getRoleGalleryItem(role),frame=panel('guide-anchor:'+role,y,1,team==='blue'?'guide-role-blue':'guide-role-red');y+=5;
            const presence=rolePresenceLabel('classic',role);
            const title=roleNames[role]+(presence?' · '+presence:'')+(role==='loyal'?'（白龙 / 猪八戒 / 沙悟净 / 金刚）':role==='minion'?'（玉兔精 / 白骨精 / 老鼠精 / 蜘蛛精）':'');
            roleHeader(item.id,title,roleTitles[role],roleMottos[role],defaultRoleArtPrefix(role));
            for(const [key,label] of [['ability','能力与视野'],['visibility','谁能看见你'],['treasure','专属法宝'],['tip','玩法提示']] as const){
              detail('guide:'+role+':'+key,label,key==='treasure'?roleTreasures[role]:roleDescriptions[role][key]);
            }
            const variants=ALL_GALLERY_ROLES.filter(r=>r.role===role);if(variants.length>1){y+=14;const gallery=panel('guide-variants-frame:'+role,y,1,'guide-gallery',x+13,w-26);y+=13;const n=txt('guide-variants:'+role,'✦ '+(role==='loyal'?'四位取经护法使者':'四位绝色妖仙')+'法相（点击鉴赏高清立绘大图）：',y,13,{tone:'gold',weight:'600',lineHeight:18.2,letterSpacing:.5},x+26,w-52);y+=n.height+24;variants.forEach((r,i)=>add('button','guide-role:'+r.id,r.name,x+26+i%2*(w-44)/2,y+Math.floor(i/2)*176.53125,(w-60)/2,154.53125,{skin:'guide-variant',image:'roles/'+r.artPrefix+'-160.webp',team,detail:r.title}));y+=Math.ceil(variants.length/2)*176.53125-3;gallery.height=y-gallery.y;}
            y+=7;frame.height=y-frame.y;y+=8;
          }y+=4;
        }
        const privacy=txt('guide-end-privacy',brawl?'人物介绍是通用规则，不显示本局谁拿到什么身份。':'蓝方任务只能出成功，红方可出成功或失败。红方互认只看阵营，不知队友具体角色。',y,12,{tone:'muted'});y+=privacy.height+12;
      }
      else {
        (brawlSections??webGuideSections).forEach((section,si)=>{
          const gx=x+13,gw=w-26,frame=panel('guide-anchor:'+(si+1),y,1,'guide-section',x,w);y+=14;
          txt('guide-eyebrow:'+si,section.eyebrow,y,12.5,{tone:'muted',lineHeight:18.125},gx,gw);y+=22.125;
          const title=txt('guide-title:'+si,section.title,y,16.5,{fontFace:'display',tone:'gold',lineHeight:23.921875},gx,gw);y+=title.height+8;
          for(const [bi,block] of section.blocks.entries()){
            const id='guide-block:'+si+':'+bi;
            const paragraph=(key:string,text:string,muted=false)=>{const n=txt(key,text,y,12.5,{lineHeight:18.125,tone:muted?'muted':undefined},gx,gw);y+=n.height+3;};
            if(block.kind==='guide-copy'){
              const prefix=block.label+'：',inline=block.text.startsWith(prefix);
              if(block.label&&!inline){
                const sub=txt(block.id+':label',block.label,y+4,13,{tone:'gold',weight:'700',lineHeight:18.84375},gx,gw);
                y=sub.y+sub.height+2;
              }
              const copy=txt(block.id,block.text,y,12.5,{fontFace:'sans',lineHeight:18.125,
                emphasis:inline?[{text:prefix,weight:'700',color:theme.goldInk}]:undefined},gx,gw);
              y+=copy.height+7;
            }
            else if(block.kind==='victories')for(const [i,item] of block.items.entries()){
              const h=52+wrapText(item.text,gw-22,t=>measure(t,12)).length*16.796875,card=panel(id+':'+i,y,h,item.team==='blue'?'guide-victory-blue':'guide-victory-red',gx,gw);
              add('label',id+':emblem:'+i,'',gx+11,y+11,24,24,{skin:'guide-emblem',image:'emblems/'+item.team+'-faction.png'});
              txt(id+':title:'+i,item.title,y+11,15,{fontFace:'display',tone:item.team==='blue'?'blue':'red'},gx+43,gw-54);
              txt(id+':text:'+i,item.text,y+43,12,{lineHeight:16.796875},gx+11,gw-22);y=card.y+card.height+(i===block.items.length-1?3:8);
            }
            else if(block.kind==='steps')for(const [i,item] of block.items.entries()){
              y+=3;const card=panel(id+':'+i,y,1,'guide-step',gx,gw);y+=9;
              add('label',id+':emblem:'+i,'',gx+9,y+4.25,26,26,{skin:'guide-emblem',image:'emblems/'+['cards','crown','chronicle','blue','red'][i]+'.png'});
              txt(id+':title:'+i,item.title,y,13.5,{tone:'gold',weight:'700',lineHeight:19.575},gx+43,gw-54);txt(id+':sub:'+i,item.subtitle,y+19.5625,11.5,{tone:'muted',lineHeight:14.9375},gx+43,gw-54);y+=38.5;
              for(const [pi,p] of item.paragraphs.entries()){const n=txt(id+':'+i+':p:'+pi,p.text,y,12.5,{lineHeight:18.125},gx+9,gw-20);y+=n.height+3;}y+=6;card.height=y-card.y;y+=i===block.items.length-1?9:11;
            }
            else if(block.kind==='configs')for(const [i,item] of block.items.entries()){
              const card=panel(id+':'+i,y,1,'guide-config',gx,gw);y+=9;
              const {blue,red,missions}=guidePlayerConfig(brawl?'brawl':'classic',i+5);
              const title=txt(id+':title:'+i,item.title,y,14,{fontFace:'display',tone:'gold',lineHeight:20.296875,
                emphasis:[{text:blue+'蓝',color:theme.blue},{text:red+'红',color:theme.danger}]},gx+11,gw-22);
              y+=title.height+3;
              for(const [pi,p] of item.paragraphs.entries()){const n=txt(id+':'+i+':p:'+pi,p.text,y,12,{lineHeight:17.390625},gx+11,gw-22);y+=n.height+2;}y+=2;
              const cell=(gw-22-16)/5,missionLines=item.missions.map(m=>wrapText(m.label,cell-10,t=>measure(t,12))),missionH=Math.max(...missionLines.map(lines=>5+lines.length*17.390625+4+16.671875));
              item.missions.forEach((m,mi)=>{
                const px=gx+11+mi*(cell+4);
                add('label',id+':'+i+':mission:'+mi,m.text,px,y,cell,missionH,{skin:'guide-mission',fontSize:12,detail:m.count,badge:m.label,lines:missionLines[mi]});
                if(missions[mi]?.needTwo)txt(id+':'+i+':threshold:'+mi,'需2败',y+missionH+1,11,{tone:'red',weight:'700',align:'center',lineHeight:16},px,cell);
              });
              y+=missionH+(missions.some(m=>m.needTwo)?17:0)+9;card.height=y-card.y;y+=i===block.items.length-1?3:8;
            }
            else if(block.kind==='options')for(const [i,item] of block.items.entries()){
              if(item.tag==='dt'){const n=txt(id+':'+i,item.text,y+(i===0?4.5:0),13,{tone:'gold',weight:'700',lineHeight:18.84375},gx,gw);y=n.y+n.height+2;}else{const n=txt(id+':'+i,item.text,y,12.5,{lineHeight:18.125},gx,gw);y+=n.height+6+(i===block.items.length-1?9.5:0);}
            }
            else if(block.kind==='list'){
              y+=9.5;
              for(const [i,item] of block.items.entries()){
                const prefix=item.text.includes('：')?item.text.split('：')[0]!:'';
                txt(id+':bullet:'+i,'•',y,12.5,{lineHeight:18.125},gx+25,15);
                const n=txt(id+':'+i,item.text,y,12.5,{lineHeight:18.125,emphasis:prefix?[{text:prefix,weight:'700'}]:undefined},gx+40,gw-40);y+=n.height+3;
              }
              y+=9.5;
            }
            else if(block.kind==='paragraph'){if(block.style==='guide-sub-heading'){y+=bi===0?2:7;const n=txt(id,block.text,y,14.5,{fontFace:'display',tone:'gold',lineHeight:21.015625},gx,gw);y+=n.height+4;}else if(block.style==='notice'){const note=txt(id,block.text,y+15,12.5,{lineHeight:18.125,tone:'muted'},x+32,w-64),frame=panel(id+':notice',y,note.height+30,'replay-notice',x+13,w-26);nodes.splice(nodes.indexOf(frame),1);nodes.splice(nodes.indexOf(note),0,frame);y+=frame.height+3;}else paragraph(id,block.text,block.style==='hint');}
          }
          y+=8;frame.height=y-frame.y;y+=26;
        });

      }
    } else if(doc.kind==='settings') {
      if(doc.activeTab==='setup'&&doc.settings){
        const settings=doc.settings,roster=buildSetupRoster(settings),isRoster=doc.setupTab==='roster';
        const setupTitle='开启'+(settings.brawlModeEnabled?'乱斗':'')+(settings.voiceChatEnabled?'语音房':'常规房'),toolsW=76,backW=36,titleW=v.width-32-backW-toolsW-16;
        y=8;button('cancelSettings','‹',y,{skin:'nav-back'},16,backW,36);button('sound','♫',y+2,{skin:'pill'},v.width-16-toolsW,32,32);button('guide','规则',y+2,{skin:'pill',fontSize:12},v.width-54,38,32);
        add('label','setup-title',setupTitle,16+backW+8,y,titleW,36,{skin:'text',fontSize:18,fontFace:'display',weight:'600',lines:[setupTitle],lineHeight:36,tone:'gold',align:'center'});y+=44;
        const gap=8,half=(w-gap)/2;
        for(const [left,right] of [[['gameMode:classic','经典模式',!settings.brawlModeEnabled],['gameMode:brawl','仙魔大乱斗',settings.brawlModeEnabled]],[['setup:offline','线下常规房',!settings.voiceChatEnabled],['setup:web','远端语音房',settings.voiceChatEnabled]]] as const){
          panel(String(left[0])+':frame',y,46,'setup-c-frame');
          [left,right].forEach(([id,label,selected],i)=>button(id,label,y+4,{skin:'setup-c-select',fontFace:'sans',fontSize:14,weight:'700',selected},x+4+i*(half+gap),half-4,38));y+=52;
        }
        const countD=42,countH=126;panel('setup-count-frame',y,countH,'setup-c-frame');
        const summaryParts=[['blue','蓝方 '+roster.blue.total],['muted',' · '],['red','红方 '+roster.red.total]] as const;
        const summaryWidths=summaryParts.map(([,text])=>measure(text,12,'sans','700')+.5),summaryW=summaryWidths.reduce((sum,value)=>sum+value,0);
        let summaryX=x+w-12-summaryW;
        txt('setup-count-label','玩家人数',y+8,13,{weight:'600',lineHeight:20},x+12,summaryX-x-20);
        summaryParts.forEach(([tone,text],i)=>{txt('setup-count-summary:'+tone,text,y+8,12,{tone,weight:'700',lineHeight:20,lines:[text]},summaryX,summaryWidths[i]);summaryX+=summaryWidths[i];});
        const countCell=(w-24)/4;
        for(let count=5;count<=12;count++)button('count:'+count,String(count),y+33+Math.floor((count-5)/4)*47,{skin:'setup-c-count',selected:settings.playerCount===count,fontFace:'display',fontSize:18},x+12+((count-5)%4+.5)*countCell-countD/2,countD,countD);y+=countH+8;
        const primary=model.rows.find(r=>r.id==='createRoom'),practice=model.rows.find(r=>r.id==='startPractice'),practiceW=primary?Math.min(112,w*.34):w;
        if(primary)button(primary.id,setupTitle,y,{primary:true,skin:'setup-c-submit',fontFace:'sans',fontSize:16,weight:'700'},x,w-practiceW-gap,48);
        if(practice)button(practice.id,'单人试玩',y,{skin:'setup-c-practice',fontFace:'sans',fontSize:16,weight:'700'},primary?x+w-practiceW:x,practiceW,48);y+=56;
        panel('setup-tabs:frame',y,44,'setup-c-frame');
        const tabW=(w-14)/2;
        button('setupTab:rules','规则设置',y+3,{skin:'setup-c-tab',fontFace:'sans',fontSize:14,weight:'700',selected:!isRoster},x+3,tabW,38);
        button('setupTab:roster','阵容配置 · '+settings.playerCount+'人',y+3,{skin:'setup-c-tab',fontFace:'sans',fontSize:14,weight:'700',selected:isRoster},x+3+tabW+8,tabW,38);y+=53;
        if(isRoster){
          for(const group of [roster.blue,roster.red]){
            const inner=w-24,cols=Math.min(group.items.length,Math.max(1,Math.floor((inner+8)/64))),cw=(inner-(cols-1)*8)/cols,cardH=84,rows=Math.ceil(group.items.length/cols),height=42+rows*cardH+(rows-1)*8+12;
            panel('setup-faction:'+group.camp,y,height,'setup-c-frame');
            txt('setup-faction-title:'+group.camp,(group.camp==='blue'?'蓝方 · 取经正果':'红方 · 群妖乱道')+'（'+group.total+'人）',y+10,14,{weight:'700',lineHeight:21,tone:group.camp},x+12,inner);
            group.items.forEach((item,i)=>{
              const id=item.pending?'setupPending:'+group.camp:'setupRole:'+(item.brawlRoleId?'brawl:'+item.brawlRoleId:item.role),px=x+12+i%cols*(cw+8),py=y+39+Math.floor(i/cols)*(cardH+8);
              add(item.pending?'label':'button',id,item.name,px,py,cw,cardH,{skin:'setup-c-role',fontFace:'sans',fontSize:12,weight:'600',image:item.artPrefix?'roles/'+item.artPrefix+'-160.webp':undefined,team:group.camp,badge:item.count>1?'×'+item.count:undefined,disabled:item.pending});
            });y+=height+8;
          }
          const note=txt('setup-roster-note',roster.note,y+3,12,{lineHeight:18,tone:'muted'});y+=note.height+9;
          button('guide',settings.brawlModeEnabled?'查看30位仙魔图鉴 ›':'查看角色图鉴与技能 ›',y,{skin:'setup-c-practice',fontFace:'sans',fontSize:14},x,w,42);y+=50;
        }else{
          const frame=panel('setup-rules:frame',y,1,'setup-c-frame');
          txt('setup-rules-heading','对局规则',y+10,15,{weight:'700',lineHeight:22},x+12,w-24);y+=39;
          button('captainMode','队长分配',y,{skin:'setup-c-field',fontFace:'sans',fontSize:13,weight:'600',detail:settings.captainMode==='seat_order'?'按座位循环':'开局打乱一次，整局循环'},x+12,w-24,42);y+=42;
          if(settings.voiceChatEnabled){button('discussionMode','论道交流',y,{skin:'setup-c-field',fontFace:'sans',fontSize:13,weight:'600',detail:settings.discussionMode==='ordered'?'麦序论道（按队长方向依次发言）':'全员自由讨论'},x+12,w-24,42);y+=42;}
          if(!settings.brawlModeEnabled){button('rejectionScope','流局计数',y,{skin:'setup-c-field',fontFace:'sans',fontSize:13,weight:'600',detail:settings.rejectionScope==='game'?'全局累计，5次判负':'每难累计，5次判负'},x+12,w-24,42);y+=42;}
          const choices:[keyof typeof settings,string,string?,boolean?][]=[['anonymousTeamVote','匿名组队投票',undefined,true],['earlyAssassinationEnabled','提前刺杀',undefined,true],['autoRevealRoleEnabled','倒计时亮真身'],...(settings.brawlModeEnabled?[['brawlOrdealsEnabled','八十一难奇劫']] as [keyof typeof settings,string][]:[['treasuresEnabled','专属法宝',settings.playerCount>=8?'8–12人可用':'8人起可用']] as [keyof typeof settings,string,string][])];
          const toggleW=(w-34)/2;
          choices.forEach(([id,title,detail,critical],i)=>button(String(id),title,y+Math.floor(i/2)*46,{skin:'setup-c-toggle',fontFace:'sans',fontSize:13,weight:critical?'700':'500',tone:critical?'red':undefined,detail,selected:Boolean(settings[id])&&(id!=='treasuresEnabled'||settings.playerCount>=8),disabled:id==='treasuresEnabled'&&settings.playerCount<8},x+12+i%2*(toggleW+10),toggleW,46));y+=Math.ceil(choices.length/2)*46+8;
          preferenceField(settings,'',12);frame.height=y-frame.y;y+=9;
          if(!settings.brawlModeEnabled&&settings.playerCount===9&&settings.treasuresEnabled)para('settings-treasure-rule',classicNineMinionNote,12,'setup-c-frame');
          if(settings.brawlModeEnabled){const note=txt('brawl-rejections','两流必发：每难两次流局后，第三轮强制出征。'+(settings.brawlOrdealsEnabled?brawlOrdealNote(settings.playerCount):''),y+8,12,{lineHeight:19,tone:'muted'},x+12,w-24);const frame=panel('brawl-rejections:panel',y,note.height+16,'setup-c-frame');nodes.splice(nodes.indexOf(frame),1);nodes.splice(nodes.indexOf(note),0,frame);y+=frame.height+8;}
          const accessRows=model.rows.filter(r=>['chooseDedicated','creationPassword'].includes(r.id));
          if(accessRows.length){const room=accessRows.find(r=>r.id==='chooseDedicated'),password=accessRows.find(r=>r.id==='creationPassword');button('setupAccessToggle','房号与密码',y,{skin:'setup-c-access',fontFace:'sans',fontSize:13,weight:'600',detail:(room?.text.startsWith('普通房')?'随机房号':room?.text??'普通房')+' · '+(password?.text.includes('已设置')?'已设密码':password?.text.includes('沿用')?'沿用密码':'无密码')},x,w,66);y+=74;}
          const voiceConstraint=settings.voiceChatEnabled?'网页语音需全员使用网页版，与微信语音不互通。':MINI_GAME_VOICE_ENABLED&&settings.playerCount>10?'微信语音最多10人；'+settings.playerCount+'人局请自行通话。':'';
          if(voiceConstraint){const lines=wrapText(voiceConstraint,w-24,t=>measure(t,12,'sans')),height=lines.length*18+16;panel('setup-voice-constraint:panel',y,height,'setup-c-frame');txt('setup-voice-constraint',voiceConstraint,y+8,12,{fontFace:'sans',lineHeight:18,lines,tone:'muted'},x+12,w-24);y+=height+8;}
        }
      } else {if(modal)modalHeader('房间设置');settingsForm(doc.settings);const locked=Boolean(doc.activeTab==='room'&&doc.settingsLocked);for(const r of model.rows.filter(r=>['apply','createRoom','startPractice'].includes(r.id))){button(r.id,r.text,y,{primary:true,skin:'gold-button',disabled:r.id==='apply'&&locked});y+=52;}if(modal&&doc.activeTab==='room'&&!locked){const sw=(w-12)/3;button('roomPassword','房间密码',y,{skin:'pill',fontSize:12},x,sw,36);button('presets','常用预设',y,{skin:'pill',fontSize:12},x+sw+6,sw,36);button('more','成员与准入',y,{skin:'pill',fontSize:12},x+(sw+6)*2,sw,36);y+=44;}}
    }
    else if(doc.kind==='replay'&&doc.replay){
      const g=doc.replay,name=(id:string)=>{const p=g.players.find(p=>p.id===id);return p?p.seat+' 号 '+p.nickname:'未知成员';};
      const replayFrame=adminReplay?undefined:panel('replay-frame',0,1,'guide-section',13,v.width-26);
      const favRow=model.rows.find(r=>r.id==='favorite');
      if(adminReplay){
        y=v.width>=430?70:77;
        if(favRow)button(favRow.id,favRow.text,y-.5,{skin:'pill'},x,90,45);
        button('copyReplayId:'+g.id,favRow?'复制编号':'复制对局编号',y-.5,{skin:'pill',fontSize:13},favRow?x+98:x,favRow?100:110,45);
        y+=50;
      }else{
        // A single sticky row below the capsule leaves the result and the roster unobstructed.
        const actionW=v.width<360?64:78,right=v.width-20;
        const copyX=right-actionW-(favRow?actionW+6:0);
        add('panel','replay-toolbar','',13,0,v.width-26,52,{skin:'reading-sheet',fixed:true});
        button(model.web?.backId??'back','返回记录',4,{skin:'nav-back',fixed:true},16,44,44);
        txt('replay-title',title,12,v.width<360?17:19,{fontFace:'display',tone:'gold',lineHeight:28,fixed:true},64,copyX-68);
        button('copyReplayId:'+g.id,'复制编号',8,{skin:'pill',fontSize:12,fixed:true},copyX,actionW,36);
        if(favRow)button(favRow.id,favRow.text,8,{skin:'pill',fontSize:12,fixed:true},right-actionW,actionW,36);
        y=62;
      }
      const myOutcome=g.result.winner===null?'中断':g.result.winner===g.self.team?'你赢了':'你输了';
      panel('replay-result-panel',y,adminReplay?118:102,adminReplay?'admin-replay-result':'replay-hero');
      txt('replay-result',g.result.winner===null?'本局中断':g.result.winner==='blue'?'蓝方获胜':'红方获胜',y+(adminReplay?15:12),adminReplay?25:22,{fontFace:'display',tone:g.result.winner==='blue'?'blue':g.result.winner==='red'?'red':'gold',align:'center',lineHeight:adminReplay?25:28},x+(adminReplay?15:16),w-(adminReplay?30:32));
      txt('replay-reason',(reasons[g.result.reason]??g.result.reason)+(g.result.targetId?' · 刺杀目标：'+name(g.result.targetId):''),y+(adminReplay?60:44),adminReplay?16:13,{align:'center',lineHeight:adminReplay?28:18},x+(adminReplay?15:16),w-(adminReplay?30:32));
      if(!adminReplay)txt('replay-self-outcome','你的结果：'+myOutcome+' · '+formatDate(g.endedAt),y+68,12,{align:'center',tone:g.result.winner===g.self.team?'green':g.result.winner===null?'muted':'red',weight:'700',lineHeight:18},x+16,w-32);
      y+=adminReplay?132:114;
      const identities=panel('replay-identities',y,36,'replay-details');txt('replay-identities-heading','全员最终身份（'+g.players.length+' 人）',y+8,14,{fontFace:'display',tone:'gold',lines:['全员最终身份（'+g.players.length+' 人）']},x+12,w-24);y+=36;
      if(g.brawlRoles||g.settings.brawlModeEnabled){
        y=brawlRoster(g,'replay',y,x+12,w-24);
      }else{
        const guardians=assignLoyalGuardians(g.id,g.players,g.roles,g.rulesetVersion),demons=assignFemaleDemons(g.id,g.players,g.roles);
        if(adminReplay){
          for(const p of g.players){
            const role=g.roles[p.id];if(!role)continue;
            const item=getRoleGalleryItem(role,guardians[p.id],demons[p.id]);
            add('label','replay-player:'+p.id,name(p.id),x+12,y,w-24,64,
              {skin:'admin-replay-identity',image:'roles/'+item.artPrefix+'-160.webp',detail:formatRoleName(role,guardians[p.id],demons[p.id]),team:item.team});
            y+=72;
          }
        }else{
          const cols=2,gap=6,cw=(w-24-gap)/cols,rowH=42;
          g.players.forEach((p,i)=>{
            const role=g.roles[p.id];if(!role)return;
            const item=getRoleGalleryItem(role,guardians[p.id],demons[p.id]);
            add('label','replay-player:'+p.id,p.seat+'号 '+p.nickname,x+12+i%cols*(cw+gap),y+Math.floor(i/cols)*(rowH+gap),cw,rowH,
              {skin:'replay-identity-compact',image:'roles/'+item.artPrefix+'-160.webp',detail:formatRoleName(role,guardians[p.id],demons[p.id]),team:item.team});
          });
          y+=Math.ceil(g.players.length/cols)*(rowH+gap)-gap;
        }
      }
      y+=10;identities.height=y-identities.y;y+=12;
      const lifecycle=(g.brawlReplayTimeline??[]).filter(action=>action.roundNumber===0||action.phase==='game_start'||action.phase==='assassination'||!g.rounds.some(r=>r.number===action.roundNumber));
      if(lifecycle.length){heading('brawl-timeline','开局与终局法宝记录');for(const action of lifecycle)brawlCardPara('brawl-timeline:'+action.id,'⚡ '+brawlTimelineText(action,g.brawlRoles?.[action.actorId],g.brawlBonusRoles?.[action.actorId]),12,'gold');}
      txt('replay-rounds','逐轮记录',y,17,{fontFace:'display'});y+=28;
      roundNavigation(g.rounds,!adminReplay);y+=adminReplay?70.796875:44;
      if(!adminReplay){
        const legend=txt('replay-legend','图例：✓准行  ×封驳  −旁观 ｜ 护经＝成功牌  作祟＝失败牌',y,11,{tone:'muted',align:'center',lineHeight:16},x,w);
        y+=legend.height+6;
        renderCompactHistoryRounds(g.rounds,g.players,false,true);
      }else{
        renderRounds(g.rounds,g.players,false);
      }
      replayRoundEnd=y;
      for(const [key,label,items] of [['inspections','宝镜查验记录',g.inspections.map(i=>'第'+i.afterMission+'难：'+name(i.inspectorId)+' 查验 '+name(i.targetId)+'，随后交接给被查验者。')],['earlyWindows','轮间确认记录',g.earlyWindows.map(e=>'第'+e.afterProposal+'次提案后：'+(e.decision==='skip'?'跳过提前刺杀':'发起提前刺杀')+'（完成任务 '+e.afterMission+' 后）')]] as const){if(!items.length)continue;const opened=doc.expanded?.includes(key),frame=panel('replay-'+key,y,70,'replay-details');button('details:'+key,(opened?'▾':'▸')+' '+label,y+10,{skin:'plain-summary',fontSize:13},x+12,w-24,30);y+=70;if(opened){for(const [i,value] of items.entries()){const n=txt('replay-'+key+':'+i,value,y,14,{lineHeight:25.1875},x+12,w-24);y+=n.height+14;}y+=12;frame.height=y-frame.y;}y+=adminReplay?0:8;}
      const audit=adminReplay?g.roleAssignmentAudit:undefined;
      if(audit&&g.endedAt&&g.result){
        y+=14;const frame=panel('audit-frame',y,49,'admin-audit-frame'),opened=doc.expanded?.includes('audit');button('details:audit',(opened?'▾':'▸')+' 发牌依据',y+1,{skin:'plain-summary',fontSize:13,weight:'600'},x+12,w-24,48);y+=49;
        if(opened){
          const auditRows=(prefix:string,rows:[string,string][],px:number,pw:number)=>{for(const [i,[label,value]] of rows.entries()){const l=txt(prefix+'-label:'+i,label,y,13,{fontFace:'system',tone:'muted',lineHeight:19.5},px,71.5),r=txt(prefix+'-value:'+i,value,y,13,{fontFace:'system',lineHeight:19.5},px+79.5,pw-79.5);y+=Math.max(l.height,r.height)+4;}y-=4;};
          auditRows('audit-meta',[['算法版本',audit.algorithmVersion],['权重版本',audit.weightVersion],['保护退让',['0 · 全部保护生效','1 · 放宽特殊角色冷却','2 · 同时放宽蓝方保护','3 · 同时放宽视野角色保护'][audit.protectionLevel]!],...(audit.roleOrder?.length?[['角色区间顺序',audit.roleOrder.map(r=>roleNames[r]).join(' → ')] as [string,string]]:[])],x+13,w-26);
          y+=10;const note=txt('audit-note','以下为开局时保存的依据。权重是相对抽取机会，并非命中概率；完整分配还需满足本局角色数量与保护约束。',y,13,{fontFace:'system',tone:'muted',lineHeight:19.5},x+13,w-26);y+=note.height+10;
          for(const id of audit.playerOrder){const e=audit.players[id];if(!e)continue;const p=g.players.find(p=>p.id===id),draw=audit.draws.find(d=>d.userId===id),card=panel('audit-player:'+id,y,1,'admin-audit-player',x+13,w-26),px=x+24,pw=w-48; y+=11;const title=p?p.seat+'号 '+p.nickname:'未知玩家',result='最终：'+roleNames[e.assignedRole],tw=measure(title,13,'system','600'),rw=measure(result,13,'system');txt('audit-player-name:'+id,title,y,13,{fontFace:'system',weight:'600',lineHeight:19.5},px,pw);if(tw+rw+12>pw)y+=23.5;txt('audit-player-role:'+id,result,y,13,{fontFace:'system',tone:'gold',align:tw+rw+12>pw?'left':'right',lineHeight:19.5},px,pw);y+=27.5;
            auditRows('audit-player-data:'+id,[['心仪志愿',e.preferences.length?e.preferences.map((r,i)=>(i+1)+'. '+roleNames[r]).join(' / '):'未设置'],['最近角色',e.recentRoles.length?e.recentRoles.map(r=>roleNames[r]).join(' → ')+'（最近在前）':'无历史记录'],['保护条件',[e.protections.visionGuaranteed&&'视野角色保护',e.protections.blueGuaranteed&&'蓝方保护',e.protections.bossCooldown&&'特殊角色冷却'].filter(Boolean).join('、')||'无'],['相对权重',Object.entries(e.weights).map(([r,n])=>roleNames[r as Role]+' '+n).join(' / ')||'无'],...(draw?[['随机抽样','票值 '+draw.ticket+'\n区间总权重 '+draw.totalWeight] as [string,string]]:[])],px,pw);y+=11;card.height=y-card.y;y+=8;
          }y+=5;frame.height=y-frame.y;
        }y+=1;
      }

      // R33: player identities and the complete round record precede optional identifiers.
      const metadataOpen=doc.expanded?.includes('metadata');
      const metadata=panel('replay-metadata',y,70,'replay-details');button('details:metadata',(metadataOpen?'▾':'▸')+' 时间、编号与规则配置',y+10,{skin:'plain-summary',fontSize:13},x+12,w-24,30);y+=70;
      if(metadataOpen){const result=g.result.winner===null?'中断':g.result.winner===g.self.team?'胜利':'失败';const date=txt('replay-date','开始 '+formatDate(g.startedAt)+'\n结束 '+formatDate(g.endedAt)+' · 你的结果：'+result,y+2,14,{lineHeight:25.1875},x+12,w-24);y=date.y+date.height+14;
        const idLines=wrapText(g.id,w-48,t=>measure(t,12,'mono','400'));
        const uid=button('replay-uid','复制编号',y,{skin:'replay-copy',detail:g.id,lines:idLines},x+12,w-24,42+idLines.length*18);
        y+=uid.height+14;
        const settings=txt('replay-settings',settingsText(g.settings,g.rulesetVersion)+'\n规则版本：'+g.rulesetVersion,y,14,{lineHeight:25.1875},x+12,w-24);y+=settings.height+16;
        const privacy=txt('replay-privacy','仅本局参与者可看。复盘已解密展示真实组队投票与各队员任务出牌。',y+15,16,{lineHeight:28,tone:'muted',emphasis:[{text:'仅本局参与者可看。',color:theme.goldInk}]},x+31,w-62),notice=panel('replay-privacy-frame',y,privacy.height+30,'replay-notice',x+12,w-24);nodes.splice(nodes.indexOf(notice),1);nodes.splice(nodes.indexOf(privacy),0,notice);y+=notice.height+28;metadata.height=y-metadata.y;
      }y+=8;

      if(doc.user){const hint=txt('replay-favorite-hint','收藏仅自己可见，取消后仍保留记录。',y,12,{lineHeight:18,tone:'muted'});y+=hint.height+10;}if(replayFrame)replayFrame.height=y+8;
    }
    else {
      if(model.subtitle)para('subtitle',model.subtitle,13);
      for(const r of model.rows){if(r.id==='back')continue;
        if(/^(stats:|replay:|guide:|empty|summary|notice|error)/.test(r.id)){para(r.id,r.text,13,/^stats:/.test(r.id)?'profile':'card');}
        else if(/^(user:|room:|game:|code:)/.test(r.id)){button(r.id,r.text,y,{skin:'table-row',fontSize:12});y+=52;}
        else {button(r.id,r.text,y,{skin:/^(search|input|codeDraft:)/.test(r.id)?'input':'button',tone:/^(delete|ban|cleanup)/.test(r.id)?'red':undefined});y+=50;}
      }
      button(model.web!.backId??'back','返回原页面',y,{skin:'nav-back'},x,44,44);y+=50;
    }
    bodyEnd=y;
  }
  if(adminReplay){
    const h=Math.min(available*.92,y+17),fy=top+(available-h)/2,head=v.width>=430?53:60,clipTop=fy+head+1,clipBottom=fy+h-1,maxScroll=Math.max(0,y+17-h),scroll=Math.min(maxScroll,Math.max(0,model.scroll??0));
    for(const n of nodes){n.y+=fy-scroll;n.clipTop=clipTop;n.clipBottom=clipBottom;}
    const nav=nodes.find(n=>n.id==='round-navigation'),roundEnd=fy+replayRoundEnd-scroll;if(nav&&roundEnd>clipTop){const delta=Math.max(nav.y,Math.min(fy+78,roundEnd-nav.height))-nav.y;nav.y+=delta;nav.fixed=true;for(const n of nodes.filter(n=>n.id.startsWith('round-jump:'))){n.y+=delta;n.fixed=true;}}
    const frame=add('panel','dialog-frame','',ox,fy,width,h,{skin:'admin-replay-frame',fixed:true});nodes.splice(nodes.indexOf(frame),1);nodes.unshift(frame);
    add('panel','admin-replay-header','',ox+1,fy+1,width-2,head,{skin:'admin-replay-header',fixed:true});
    const titleW=Math.max(80,w-72.671875),tw=titleW*.521,th=v.width>=430?20:35;
    txt('admin-replay-title','📜 法坛对局全景复盘',fy+1+(head-th)/2,15,{fontFace:'display',weight:'700',tone:'gold',lineHeight:17.5,fixed:true},x,tw);
    txt('admin-replay-summary','('+doc.replay!.playerCount+'人局 · 胜者：'+(doc.replay!.result.winner==='blue'?'蓝方':doc.replay!.result.winner==='red'?'红方':'中断')+')',fy+1+(head-(v.width>=430?13.5:27))/2,12,{fontFace:'display',weight:'500',tone:'gold',lineHeight:13.5,fixed:true},x+tw+14,titleW-tw-14);
    button('page:games','✕ 关闭',fy+1+(head-28)/2,{skin:'admin-tool',fontSize:13,fixed:true},ox+width-73,56,28);
    return {nodes,maxScroll,contentTop:clipTop,contentBottom:clipBottom};
  }
  const appendSettingChoices=()=>{
    const choice=doc.settingChoice;if(!choice)return;const anchor=nodes.find(n=>n.id===choice.id);if(!anchor)return;
    const options=settingOptions[choice.key],height=options.length*40,py=Math.max(top+8,Math.min(bottom-height-8,anchor.y+anchor.height+height<bottom-8?anchor.y+anchor.height:anchor.y-height)),px=Math.max(8,anchor.x),pw=Math.min(v.width-16,anchor.width);
    add('button','settingChoice:close','',0,top,v.width,available,{skin:'hitbox',fixed:true});
    panel('setting-options',py,height,'select-menu',px,pw).fixed=true;
    options.forEach(([value,label],i)=>button('settingChoice:value:'+value,label,py+i*40,{skin:'select-option',fontSize:13,selected:value===choice.value,fixed:true},px,pw,40));
  };
  if(!bodyEnd)bodyEnd=y;
  if(modal) {
    const identity=doc.kind==='identity',profile=(doc.kind==='account'||registration)&&doc.profileEditing,preset=doc.kind==='presets'&&doc.presetEditing,report=doc.kind==='report';
    const intrinsic=doc.kind==='art'?bodyEnd:profile?bodyEnd+94:identity||brawlPrivate?bodyEnd+footerH+17:preset||report||doc.kind==='preferences'?bodyEnd+footerH+23:y+(doc.kind==='code-editor'||adminFriends?19:sound?13:social?socialPad:13);
    const h=doc.kind==='friends'?Math.min(available-28,620):brawlPrivate?Math.min(available-24,intrinsic):doc.kind==='treasures'?Math.min(intrinsic,bodyStart+available*.65+17):doc.kind==='art'?Math.min(available*.94,760,intrinsic):adminFriends?Math.min(available*.8,intrinsic):doc.kind==='history'?Math.min(available-20,Math.max(220,intrinsic)):Math.min(drawer?available*.6:available-(registration?12:identity?24:28),intrinsic),fy=drawer?bottom-h:registration?Math.max(top+6,(v.height-h)/2):top+(available-h)/2-(adminFriends?10:0);
    const frame=add('panel','dialog-frame','',ox,fy,width,h,{team:doc.roleItem?.team,skin:doc.kind==='guanyin-window'?'mirror-frame':doc.kind==='private-notice'?(doc.noticeKind==='jingu'?'jingu-frame':'notice-frame'):profile?'profile-frame':doc.kind==='art'?'art-frame':adminFriends?'admin-card':auth?'auth-frame':sound?'sound-frame':doc.kind==='treasures'&&!brawlPrivate?'treasure-frame':doc.kind==='special-editor'||doc.kind==='code-editor'?'admin-card':doc.kind==='vote'?'vote-frame':'dialog-frame',fixed:true});
    nodes.splice(nodes.indexOf(frame),1);nodes.unshift(frame);
    const maxScroll=Math.max(0,intrinsic-h),scroll=Math.min(model.scroll??0,maxScroll);
    const historyStickyNav=doc.kind==='history'&&nodes.some(n=>n.id==='round-navigation')?44:0;
    const clipTop=fy+(doc.kind==='special-editor'?1:(bodyStart||12)+(preset?16:0))+historyStickyNav,clipBottom=fy+h-(brawlPrivate||identity||preset||report||doc.kind==='preferences'?footerH+17:doc.kind==='treasures'?17:12);
    for(const node of nodes){if(node===frame)continue;node.y+=fy;if(node.fixed||(identity||brawlPrivate)&&node.y<fy+bodyStart){node.fixed=true;}else {node.y-=scroll;node.clipTop=clipTop;node.clipBottom=clipBottom;}}
    if(doc.kind==='history'){const nav=nodes.find(n=>n.id==='round-navigation');if(nav){const targetY=fy+(bodyStart||12),delta=targetY-nav.y;nav.y+=delta;nav.fixed=true;delete nav.clipTop;delete nav.clipBottom;for(const n of nodes.filter(n=>n.id.startsWith('round-jump:'))){n.y+=delta;n.fixed=true;delete n.clipTop;delete n.clipBottom;}}}
    if(report)button(model.web!.backId??'overlayClose','📜 知道了 · 继续取经',fy+h-67,{skin:'report-ack',fontSize:17,fontFace:'calligraphy',fixed:true,primary:true},x,w,48);
    if(doc.kind==='preferences'){
      button('wish:clear','清空',fy+h-57,{skin:'waiting-secondary',fixed:true,disabled:!doc.preferences?.length},x,72,44);
      button('wish:save','保存志愿 ('+(doc.preferences?.length??0)+'/5)',fy+h-57,{skin:'setup-c-submit',fontSize:14,fixed:true,primary:true},x+80,w-80,44);
    }
    if(preset)button('preset:save',doc.roomPreset?'保存当前房间设置':'保存预设',fy+h-82,{skin:'gold-button',fixed:true,primary:true,disabled:!doc.presetName?.trim()},x-4,w+8,47);
    if(profile){add('label','profile-footer-rule','',x,fy+h-84,w,1,{skin:'rule',fixed:true});button(registration?'registration:confirm':'profile:save',registration?'确认使用':'保存资料',fy+h-76,{skin:'gold-button',fontSize:15,weight:'700',fixed:true,primary:true},x-2,w+4,47);}
    if(brawlPrivate){
      const footerY=fy+h-footerH-11,cast=doc.brawlItems!.find(item=>item.id==='brawl:useSkill');
      const team=doc.brawlIdentity?.camp??doc.self?.team;
      add('label','identity-footer-rule','',x,footerY,w,1,{skin:'rule',fixed:true});
      txt('identity-permission','出牌权限：'+(team==='blue'?'仅能护经（成功）':'可护经（成功）/ 作祟（失败）')+' · 离页自动收起',footerY+8,10,{align:'center',fixed:true,tone:'muted',letterSpacing:2,fontFace:'display',lineHeight:14});
      if(cast){
        const castW=Math.round((w-8)*0.58),closeW=w-8-castW;
        button(cast.id,cast.text,footerY+26,{skin:'brawl-spell-cta',team,fontSize:14.5,weight:'700',fixed:true,primary:true,disabled:cast.disabled},x,castW,42);
        button(model.web!.backId??'overlayClose','返回对局',footerY+26,{skin:'pill',fontSize:13.5,weight:'600',fixed:true},x+castW+8,closeW,42);
      }else{
        button(model.web!.backId??'overlayClose','返回对局页面',footerY+27,{skin:'identity-return',fontSize:14,weight:'700',fixed:true,primary:true},x,w,38);
      }
    }else if(identity){const footerY=fy+h-footerH-11;add('label','identity-footer-rule','',x,footerY,w,1,{skin:'rule',fixed:true});txt('identity-permission','出牌权限：'+(doc.self?.team==='blue'?'仅能护经（成功）':'可护经（成功）/ 作祟（失败）')+' · 离页自动收起',footerY+8,10,{align:'center',fixed:true,tone:'muted',letterSpacing:2,fontFace:'display',lineHeight:14});button(model.web!.backId??'overlayClose','返回对局页面',footerY+27,{skin:'identity-return',fontSize:14,weight:'700',fixed:true,primary:true},x,w,38);}
    if(!['auth','join','passphrase','privacy','setup-access'].includes(doc.kind))feedback.slice(0,1).forEach(r=>add('button',r.id==='error'?'error':'dismissFeedback',r.text,x,fy+Math.min(60,h-70),w,56,{skin:'toast',tone:r.id==='error'?'red':'gold',fixed:true,fontSize:12}));
    // Block taps within the sheet; only its outer backdrop dismisses it.
    add('hitbox','noop','',ox,fy,width,h,{skin:'hitbox',fixed:true});add('hitbox',doc.kind==='passphrase'&&doc.passphrase?.forced?'noop':model.web!.backId??'back','',0,top,v.width,available,{skin:'hitbox',fixed:true});
    appendSettingChoices();
    return {nodes,maxScroll,contentTop:clipTop,contentBottom:clipBottom};
  }
  const maxScroll=Math.max(0,y+(doc.kind==='settings'&&doc.activeTab==='setup'?18:doc.kind==='guide'&&doc.activeTab!=='roles'?6:doc.kind==='guide'||doc.kind==='guide-role'?12:doc.kind==='account'&&['history','favorites'].includes(doc.activeTab??'')?8:doc.kind==='admin'?36:doc.kind==='replay'?39:40)-available),scroll=Math.min(model.scroll??0,maxScroll);
  if(doc.kind==='replay'){
    const nav=nodes.find(n=>n.id==='round-navigation');
    if(nav){const originalY=nav.y,stuckY=Math.max(54,originalY-scroll);nav.fixed=true;nav.y=stuckY;for(const n of nodes.filter(n=>n.id.startsWith('round-jump:'))){n.fixed=true;n.y=stuckY+n.y-originalY;}}
  }
  for(const node of nodes){node.y+=top-(node.fixed?(['guide','guide-role'].includes(doc.kind)?Math.min(scroll,14):0):scroll);node.clipTop=doc.kind==='admin'&&!node.fixed?top+80.59375:doc.kind==='replay'&&!node.fixed&&node.id!=='replay-frame'?top+52:top;node.clipBottom=bottom;}
  if(doc.kind!=='passphrase')feedback.slice(0,1).forEach(r=>add('button',r.id==='error'?'error':'dismissFeedback',r.text,18,top+58,v.width-36,56,{skin:'toast',tone:r.id==='error'?'red':'gold',fixed:true,fontSize:12}));
  appendSettingChoices();
  return {nodes,maxScroll,contentTop:top,contentBottom:bottom};

  function preferenceField(settings:NonNullable<typeof doc.settings>,prefix='',inset=0){
    return;
  }
  function brawlSettings(settings:NonNullable<typeof doc.settings>,prefix='',compact=false){
    for(const [id,label,detail] of [['brawlOrdealsEnabled','八十一难','每难一劫，按奇劫规则展开取经。']] as const){
      const description=id==='brawlOrdealsEnabled'&&settings.playerCount<=6?'仅前四难触发奇劫。':
        compact?'每难触发一项奇劫。':detail;
      settingRow(prefix+id,label,description,settings[id]);
    }
    const hint='乱斗按每难累计流局，两次流局后强制出征。'+(settings.brawlOrdealsEnabled?brawlOrdealNote(settings.playerCount):''),lines=wrapText(hint,w-24,t=>measure(t,11.5,'sans')),height=lines.length*18+16;
    panel('brawl-rejections:panel',y,height,'setup-note');txt('brawl-rejections',hint,y+8,11.5,{fontFace:'sans',lines,lineHeight:18,tone:'muted'},x+12,w-24);y+=height+12;
  }
  function settingRow(id:string,title:string,detail:string,selected:boolean){
    const lines=wrapText(detail,w-84,t=>measure(t,11,'sans')),height=Math.max(50,27+lines.length*16+9);
    button(id,title,y,{skin:'setup-setting',fontFace:'sans',fontSize:13,detail,lines,lineHeight:16,selected,disabled:roomLocked},x,w,height);y+=height+5;
  }
  function settingsForm(settings=doc.settings,setupDetails=false) {
    if(!settings)return;
    if(doc.kind==='special-editor'){
      txt('special-count-label','对局人数',y,12.5,{lineHeight:18.75});y+=24.75;for(let count=5;count<=12;count++)button('special:setting:count:'+count,String(count),y,{skin:'admin-count',fontSize:13,selected:settings.playerCount===count},x+(count-5)*(w+3)/8,(w-21)/8,32);y+=52;
      button('special:setting:brawlModeEnabled','仙魔大乱斗',y+4,{skin:'admin-toggle',fontSize:13,selected:settings.brawlModeEnabled},x,w,38);y+=47;
      if(settings.brawlModeEnabled){
        for(const [key,label] of [['brawlOrdealsEnabled','八十一难奇劫']] as const){button('special:setting:'+key,label,y+4,{skin:'admin-toggle',fontSize:13,selected:settings[key]},x,w,38);y+=47;}
      }
      for(const [key,label,value] of [['voiceChatEnabled','房间类型',settings.voiceChatEnabled?'语音房':'线下房'],...(settings.voiceChatEnabled?[['discussionMode','论道交流',settings.discussionMode==='ordered'?'麦序论道（按队长方向依次发言）':'全员自由讨论'] as const]:[]),['captainMode','队长分配',settings.captainMode==='seat_order'?'按座位循环':'开局打乱一次，整局循环'],...(!settings.brawlModeEnabled?[['rejectionScope','流局计数',settings.rejectionScope==='game'?'全局累计，5 次判负':'单次任务累计，5 次判负']]:[])]){txt('special-setting-label:'+key,label!,y,12.5,{weight:'600',lineHeight:18.75});y+=24.75;button('special:setting:'+key,value!,y,{skin:'admin-select',fontSize:13.5},x,w,38);y+=38;if(key==='voiceChatEnabled'){const hint=txt('special-voice-hint',roomVoiceGuidance({settings}),y,13,{lineHeight:19.5,tone:'muted'});y+=hint.height+12;}}
      for(const [key,label] of [['anonymousTeamVote','匿名组队投票'],['earlyAssassinationEnabled','提前刺杀'],['autoRevealRoleEnabled','倒计时后亮明真身'],...(!settings.brawlModeEnabled?[['treasuresEnabled','专属法宝（8-12人专属）'] as const]:[])] as const){button('special:setting:'+key,label,y+4,{skin:'admin-toggle',fontSize:13,selected:settings[key]},x,w,38);y+=47;}return;
    }
    const prefix=doc.kind==='presets'?'preset:':'';
    if(doc.kind==='settings'){
      if(setupDetails){
        if(settings.voiceChatEnabled){button('discussionMode','论道交流 · '+(settings.discussionMode==='ordered'?'麦序论道（按队长方向依次发言）':'全员自由讨论'),y,{skin:'admin-select',fontFace:'sans',fontSize:13.5},x,w,40);y+=46;}
        const captain=settings.captainMode==='seat_order'?'按座位循环':'开局打乱一次，整局循环';
        button('captainMode','队长分配 · '+captain,y,{skin:'admin-select',fontFace:'sans',fontSize:13.5},x,w,40);y+=46;
        if(!settings.brawlModeEnabled){button('rejectionScope','流局计数 · '+(settings.rejectionScope==='game'?'全局累计，5次判负':'每难累计，5次判负'),y,{skin:'admin-select',fontFace:'sans',fontSize:13.5},x,w,40);y+=46;}
        for(const [id,title,detail] of [['anonymousTeamVote','匿名组队投票','进行中仅公开总票数和进度。'],['earlyAssassinationEnabled','提前刺杀',settings.brawlModeEnabled?'完成两次任务后，红孩儿可提前发起刺杀。':'完成两次任务后，红孩儿可在点将或论道时发起。'],['autoRevealRoleEnabled','自动展示真身','倒计时后打开本人的身份牌。'],['treasuresEnabled','专属法宝 · 8–12人',settings.playerCount===9?classicNineMinionNote:settings.playerCount>=8?'双方按角色保留专属法宝。':'本局不足8人，升至8人后生效。']] as const){
          if(settings.brawlModeEnabled&&id==='treasuresEnabled')continue;
          settingRow(id,title,detail,settings[id]);
        }
        if(settings.brawlModeEnabled)brawlSettings(settings,'',true);
        y+=5;return;
      }
      if(roomLocked){const lock=txt('settings-locked-note','当前仅房主可在等待区修改房间玩法。',y,12,{tone:'red',weight:'600',lineHeight:18});y+=lock.height+10;}
      if(!setupDetails)settingRow('brawlModeEnabled','仙魔大乱斗','关闭为经典模式；开启使用30神魔与法宝奇劫。',settings.brawlModeEnabled);
      if(settings.brawlModeEnabled)brawlSettings(settings);
      if(!setupDetails){
      txt('settings-count-title','对局人数',y,14,{fontFace:'display',skin:'setup-caption',lineHeight:24});y+=30;
      const d=40,gap=12,gw=d*4+gap*3,gx=x+(w-gw)/2;
      for(let count=5;count<=12;count++)button('count:'+count,String(count),y+Math.floor((count-5)/4)*(d+10),{skin:'count',fontFace:'display',fontSize:18,selected:settings.playerCount===count,disabled:roomLocked},gx+(count-5)%4*(d+gap),d,d);y+=104;
      }
      for(const [id,label,value] of [['voiceChatEnabled','房间类型',settings.voiceChatEnabled?'语音房':'线下房'],...(settings.voiceChatEnabled?[['discussionMode','论道交流',settings.discussionMode==='ordered'?'麦序论道（按队长方向依次发言）':'全员自由讨论']]:[]),['captainMode','队长分配',settings.captainMode==='seat_order'?'按座位循环':'开局打乱一次，整局循环'],['rejectionScope','流局计数',settings.rejectionScope==='game'?'全局累计，5次判负':'单次任务累计，5次判负']]){
        if(setupDetails&&id==='voiceChatEnabled')continue;
        if(settings.brawlModeEnabled&&id==='rejectionScope')continue;
        txt('field:'+id,label!,y,12,{fontFace:'sans',weight:'600',lineHeight:18});y+=22;
        button(id!,value!,y,{skin:'web-select',fontFace:'sans',fontSize:13,disabled:roomLocked},x,w,40);y+=48;
        if(id==='voiceChatEnabled'){const copy=roomVoiceGuidance({settings}),lines=wrapText(copy,w-24,t=>measure(t,11,'sans')),height=lines.length*17+16;panel('settings-voice-note',y,height,'setup-note');txt('settings-voice-guide',copy,y+8,11,{fontFace:'sans',lines,lineHeight:17,tone:'muted'},x+12,w-24);y+=height+12;}
      }
      for(const [id,title,detail] of [['anonymousTeamVote','匿名组队投票','开启后，进行中只公开落印进度。'],['earlyAssassinationEnabled','提前刺杀',settings.brawlModeEnabled?'完成两次任务后，红孩儿可提前发起刺杀。':'完成两次任务后，红孩儿可在点将或论道时发起。'],['autoRevealRoleEnabled','自动展示真身','倒计时结束后自动打开本人的身份牌。'],['treasuresEnabled','专属法宝','8–12人局按角色保留双方专属法宝。']] as const){
        if(settings.brawlModeEnabled&&id==='treasuresEnabled')continue;
        settingRow(id,title,detail,settings[id]);
      }
      if(!settings.brawlModeEnabled&&settings.treasuresEnabled&&settings.playerCount>=8){const n=txt('settings-treasure-rule','8–12人局开启法宝模式时，双方按角色保留专属法宝。'+(settings.playerCount===9?classicNineMinionNote:''),y,11.5,{fontFace:'sans',lineHeight:18,tone:'muted'});y+=n.height+12;}
      y+=8;return;
    }
    if(doc.kind==='presets'){
      settingRow(prefix+'brawlModeEnabled','仙魔大乱斗','关闭为经典模式。',settings.brawlModeEnabled);
      if(settings.brawlModeEnabled)brawlSettings(settings,prefix);
    }
    txt('settings-count-title','对局人数',y,16);y+=42;
    for(let count=5;count<=12;count++)button(prefix+'count:'+count,String(count),y+Math.floor((count-5)/4)*58,{skin:doc.kind==='presets'?'preset-count':'count',fontSize:18,selected:settings.playerCount===count},x+((count-5)%4+.5)*(w+12)/4-29,46,48);y+=130;
    const fields=[['voiceChatEnabled','房间类型',settings.voiceChatEnabled?'语音房':'线下房'],...(settings.voiceChatEnabled?[['discussionMode','论道交流',settings.discussionMode==='ordered'?'麦序论道（按队长方向依次发言）':'全员自由讨论']]:[]),['captainMode','队长分配',settings.captainMode==='seat_order'?'按座位循环':'开局打乱一次，整局循环'],['rejectionScope','流局计数',settings.rejectionScope==='game'?'全局累计，5 次判负':'单次任务累计，5 次判负']];
    for(const [id,label,value] of fields){if(settings.brawlModeEnabled&&id==='rejectionScope')continue;txt('field:'+id,label!,y,16);y+=32;button(prefix+id,value!,y,{skin:'web-select',fontSize:16},x,w,52);y+=68;if(id==='voiceChatEnabled'){const hint=txt('settings-voice-guide',roomVoiceGuidance({settings}),y-10,14,{lineHeight:25.2,tone:'muted'});y+=hint.height+6;}}
    for(const [id,label] of [['anonymousTeamVote','匿名组队投票'],['earlyAssassinationEnabled','提前刺杀'],['autoRevealRoleEnabled','倒计时后亮明真身'],['treasuresEnabled','专属法宝（8-12人专属）']] as const){if(settings.brawlModeEnabled&&id==='treasuresEnabled')continue;const lines=wrapText(label,w-76,t=>measure(t,16)),height=Math.max(75,lines.length*24+41);button(prefix+id,label,y,{skin:'preset-toggle',fontSize:16,lines,lineHeight:24,selected:settings[id]},x,w,height);y+=height;}
    if(!settings.brawlModeEnabled && settings.treasuresEnabled && settings.playerCount >= 8)para('settings-treasure-rule','8–12人局开启法宝模式时，双方按角色保留专属法宝。'+(settings.playerCount===9?classicNineMinionNote:''),12);
    y+=8;
  }
  function scoreCard(id:string,name:string,score:Score|undefined,px:number,py:number,pw:number,image?:string,team?:'blue'|'red') {
    add('label',id,name,px,py,pw,id.startsWith('role:')||id.startsWith('brawl-role:')?154.125:181.875,{skin:'score-card',image,team,detail:(score?.winRate==null?'—':Math.round(score.winRate*100)+'%')+'|'+(score?.wins??0)+' 胜 · '+(score?.losses??0)+' 负|'+(score?.completed??0)+' 局完成 · '+(score?.aborted??0)+' 局中断'});
  }
}
