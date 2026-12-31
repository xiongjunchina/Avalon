import { dealCardBox, type DealSettings } from '../../../web/src/deal-card.js';
import { soundEnabled } from '../../../web/src/audio-catalog.js';
import {buildLabel} from '../../../../packages/contracts/src/build-version.js';
import { CORE_ACTION_STYLE as actionStyle } from '../../../web/src/core-action-style.js';
import { treasureAccess } from '../../../web/src/treasure-access.js';
import {
  TABLE_ENTITY_FOOTPRINT, fitStableTableScene, fitTiltedTableScene, type TableRect, type TiltedTableScene,
} from '../../../../packages/contracts/src/table-layout/index.js';
import { missionSizeLabel, reasons } from '../../../web/src/game-presentation.js';
import { assassinationResult, type AssassinationResult } from '../../../web/src/assassination-result.js';
import type { WebDocument } from './web-document.js';
import { layoutDocument, measureWebText } from './web-document-layout.js';
import type { RoomView, Settings, User } from '@avalon/contracts';
import { missionSizesFor,missionTeamRules,getActiveOrdealId, BRAWL_ROLE_REGISTRY, BRAWL_BASE_ROLE_CONFIG, classicRolesFor, ROLE_CONFIG, failuresRequiredFor, teamOf, assignLoyalGuardians, assignFemaleDemons } from '@avalon/game-core';
import { canSelectGamePlayer } from '../screens/game.js';
import { teamDraftLocked } from '../screens/brawl.js';
import { defaultRoleArtPrefix, roleNames, roleMottos, WUYUE_MISSIONS, getRoleGalleryItem, formatRoleName } from '../../../web/src/roles.js';
import { wrapText, textGraphemes, type HitRegion, type SafeViewport } from './layout.js';
import { MINI_GAME_VOICE_ENABLED } from '../features.js';
import {nativeNavigation,alignDocumentHeader,NATIVE_CAPSULE_EXTRA_LEFT} from './native-header.js';
import type { ScreenModel } from './widgets.js';

// CSS flex wrapping used by .ended-hero-top and .ended-verdict-strip.
export function resultHeroGeometry(width:number,self:string,reason:string){
 const roleW=Math.max(22,measureWebText(self,13,'sans','700')+22),inner=width-32;
 const wrapped=inner<48+24+140+roleW,topH=wrapped?100.75:48;
 const reasonLines=wrapText(reason,Math.max(1,inner-22),t=>measureWebText(t,13,'sans','600'));
 const verdictWrapped=85.203125+8+measureWebText(reason,13,'sans','600')>inner-22;
 const verdictH=verdictWrapped?14+23+8+reasonLines.length*22.75:37;
 return {roleW,wrapped,topH,verdictWrapped,reasonLines,verdictH,height:28+topH+8+verdictH};
}

export interface WebSurface {
  animationTime?:number;
  deal?: DealSettings & { remainingMs: number; rulesetVersion?: string };
  voteFrame?: { stamp: import('../../../web/src/team-vote-feedback.js').VoteStamp; age: number };
  soundPreferences?:{music:boolean;effects:boolean};
  serverNow?:number;
  inviteAvatar?:string;
  clientVersion?:string;
  voice?:{mode?:'open'|'hold'|'listen';players?:Record<string,'live'|'speaking'>;message?:string;joined:boolean;connecting:boolean;muted:boolean;deafened:boolean;members:number;speakers:number};
  chatBubbles?:Record<string,string>;
  unreadChatCount?:number;
  brawlActionPending?:boolean;
  brawlRolePending?:boolean;
  discussionCooldown?:boolean;
  discussionOrder?:string;
  pttPressing?:boolean;
  voteLateAwaiting?:string[];
  guanyinSubmitting?:boolean;
  canAssassinate?:boolean;
  assassinExcludedIds?:string[];
  page: 'home' | 'setup' | 'table' | 'sheet';
  background?: 'gate' | 'pavilion' | 'sword' | 'library' | 'mirror' | 'dawn';
  user?: User; room?: RoomView; settings?: Settings;
  authIntent?:'create'|'join';roleIndex?: number; selectedIds?: string[]; targetId?: string;
  guestHome?:boolean; loginAccepted?:boolean;
  setupAccessExpanded?:boolean;
  setupDetailsExpanded?:boolean;
  nickname?: string; authMode?: 'create' | 'switch'; switchCode?: string; recoveryCode?:string;
  waitingMissionsExpanded?:boolean;
  recordsExpanded?:boolean;
  friendRequests?:number;freeAccess?: boolean; practice?: boolean; sheet?: string;
  backId?: string;
  activeTab?: string;
  document?: WebDocument;
  underlay?: ScreenModel;
  missionChoice?: boolean;
  missionSubmittedId?:string;
  seatAllyId?:string;
  ownTeam?: 'blue'|'red';
  warning?: string;
  knownAccounts?: { id?: string; nickname: string; playerCode: string }[];
}
export interface WebNode extends HitRegion {
  practiceSeat? :import('./practice-seats.js').PracticeSeatChoice&{nicknameWidth:number;roleX:number;roleWidth:number;markX:number};
  kind: 'label' | 'button' | 'input' | 'portrait' | 'quest' | 'seat' | 'altar' | 'panel' | 'choice' | 'tab' | 'metric' | 'hitbox';
  fixed?: boolean; primary?: boolean; selected?: boolean; disabled?: boolean; muted?: boolean;
  skin?: string; emphasis?:{text:string;weight?:string;color?:string}[]; letterSpacing?:number; fontSize?: number; lineHeight?: number; fontFace?: 'sans'|'display'|'calligraphy'|'system'|'home'|'mono'; weight?: string; align?: 'left'|'center'|'right'; tone?: 'blue'|'red'|'gold'|'muted'|'green';
  textRightInset?: number; image?: string; detail?: string; badge?: string; selfPlayer?: boolean; online?: boolean; team?: 'blue' | 'red'; passed?: boolean; count?: number;
  guideHeading?: { badges:{text:string; x:number; y:number; width:number}[]; nameY:number; motto:string[] };
  roleText?: string;
  assassination?: AssassinationResult;
  assassinationTarget?: boolean;
  criticalStatuses?:string[];auxiliaryStatuses?:string[];metadataPinned?:string;
  avatarSize?:number; roleFontSize?:number; statusHeight?:number; metadataOffset?:number; metadataWidth?:number; metadataPage?:number; metadataKey?:string; rotation?:number; collisionRegions?:TableRect[];
  micState?: 'live' | 'speaking' | 'muted' | 'unjoined';
  teamStatus?: '已选' | '出征';
}
export interface WebLayout { editing?:boolean; nodes: WebNode[]; maxScroll: number; contentTop: number; contentBottom: number }
export function orbitMetadataLabels(n:Pick<WebNode,'roleText'|'badge'|'teamStatus'|'selected'|'detail'|'criticalStatuses'|'auxiliaryStatuses'>){
 const labels:{text:string;role:boolean}[]=[];
 if(n.roleText)labels.push({text:n.roleText,role:true});
 if(n.badge?.includes('队长'))labels.push({text:'队长',role:false});
 if(n.badge?.includes('胜'))labels.push({text:'胜利',role:false});
 for(const text of n.criticalStatuses??[])labels.push({text,role:false});
 for(const text of n.auxiliaryStatuses??[])labels.push({text:text==='×2'?'双倍票':text,role:false});
 if(n.teamStatus)labels.push({text:n.teamStatus,role:false});else if(n.selected&&!n.roleText)labels.push({text:'锁定',role:false});
 if(n.detail&&['赞成','反对','弃权','已投','待投','已出牌'].includes(n.detail))labels.push({text:n.detail,role:false});
 return labels;
}
const cssClamp = (min: number, value: number, max: number) => Math.max(min, Math.min(value, max));

/** Keep the original top edge and shorten the actual arena. The action dock
 * follows scene.height; no invisible host or padding absorbs the saved space. */
export function fitMiniGameTableScene(count:number,width:number,maxHeight:number,ended:boolean,statusCounts:number|number[]):TiltedTableScene&{avatarSize:number;statusHeights:number[]}{
  const avatarSize=width>=560?52:width>=400?48:width>=320?44:40;
  const statusHeights=Array.from({length:count},(_,i)=>Math.ceil((ended?0:typeof statusCounts==='number'?statusCounts:statusCounts[i]??0)/2)*17);
  const cardHeights=statusHeights.map(h=>avatarSize+(ended?36:22)+h);
  const preferredWidth=width<320?58:Math.max(62,avatarSize+18),minimumWidth=Math.max(58,avatarSize+12);
  let best:TiltedTableScene|undefined;
  for(let cardWidth=preferredWidth;cardWidth>=minimumWidth;cardWidth-=2){
    // Collision uses visible rows, not the transparent corners beside a round
    // portrait. All real text, badges and avatar pixels keep their own bounds.
    const cardRegions=cardHeights.map((height,i)=>{
      const statusHeight=statusHeights[i]!,regions:TableRect[]=[
        {x:(cardWidth-avatarSize)/2,y:statusHeight,width:avatarSize,height:avatarSize},
        {x:(cardWidth-avatarSize)/2-4,y:statusHeight+avatarSize-11,width:22,height:12},
        {x:0,y:statusHeight+avatarSize+1,width:cardWidth,height:17},
      ];
      if(ended)regions.push({x:0,y:height-14,width:cardWidth,height:14});
      const badges=ended?0:typeof statusCounts==='number'?statusCounts:statusCounts[i]??0;
      for(let j=0;j<badges;j++){
        const row=Math.floor(j/2),items=Math.min(2,badges-row*2);
        regions.push({x:(cardWidth-(items*28+(items-1)*2))/2+(j%2)*30,y:row*17+.5,width:28,height:16});
      }
      return regions;
    });
    const scene=fitTiltedTableScene(count,{width,maxHeight,cardWidth,cardHeights,cardRegions,gap:3});
    if(scene&&(!best||scene.height<best.height))best=scene;
    if(scene&&!scene.overflow){best=scene;break;}
  }
  if(!best)throw new Error('Unable to place readable native player cards');
  return {...best,avatarSize,statusHeights};
}

export function playerMicState(web:WebSurface,id:string):WebNode['micState']{
 if(web.practice||!web.voice||!web.room||web.room.settings.playerCount>10)return;
 if(id===web.user?.id){if(!web.voice.joined)return 'unjoined';if(web.voice.muted)return 'muted';return web.voice.players?.[id]==='speaking'?'speaking':'live';}
 return web.voice.players?.[id]??'unjoined';
}

// A screen can be remeasured while the IME opens or browser chrome changes.
// Keep the initial vertical budget for the lifetime of this room projection.
const openingSizes=new WeakMap<object,{width:number;available:number}>();
function openingSpace(game:object,width:number,available:number){
  const previous=openingSizes.get(game);
  if(previous?.width===width)return previous.available;
  openingSizes.set(game,{width,available});
  return available;
}

export function layoutWebScreen(model: ScreenModel, v: SafeViewport): WebLayout {
  if(v.width<760&&v.bottom<24)v={...v,bottom:24};
  const {left=0,right=0,menuButton}=v;
  if(left||right){
    const local={...v,width:v.width-left-right,left:0,right:0,
      menuButton:menuButton&&{...menuButton,left:menuButton.left-left,right:menuButton.right-left}};
    const layout=layoutWebScreen(model,local);
    for(const node of layout.nodes){
      node.x+=left;
      if(node.clipLeft!==undefined)node.clipLeft+=left;
      if(node.clipRight!==undefined)node.clipRight+=left;
    }
    return layout;
  }
  return alignDocumentHeader(model,v,layoutWebScreenContent(model,v));
}
function layoutWebScreenContent(model: ScreenModel, v: SafeViewport): WebLayout {
  if (model.web?.document) return layoutDocument(model,v);
  if(v.width>760){const width=720,offset=(v.width-width)/2,result=layoutWebScreenContent(model,{...v,width});for(const node of result.nodes){node.x+=offset;if(node.clipLeft!==undefined)node.clipLeft+=offset;if(node.clipRight!==undefined)node.clipRight+=offset;}return result;}
  const web = model.web!, nodes: WebNode[] = [];
  const w = v.width, bottom = v.height - v.bottom - 10, pad = 16, full = w - pad * 2;
  let top = v.top + 12, y = top + 60, contentBottom = bottom;
  const add = (kind: WebNode['kind'], id: string, text: string, x: number, py: number, width: number, height: number, extra: Partial<WebNode> = {}) => {
    nodes.push({ kind, id, text, x, y: py, width, height, ...extra });
  };
  const label = (id: string, text: string, py: number, extra: Partial<WebNode> = {}) => add('label', id, text, pad, py, full, 28, extra);
  if (web.page === 'home') {
    const compact=v.height-v.top-v.bottom<=660,homePad=compact?12:16,homeW=w-homePad*2,fg=compact?7:10,toolbarH=w<=380||compact?36:40;
    top=v.top+(compact?8:12);
    const brawlMode=Boolean(web.settings?.brawlModeEnabled);
    add('label','home-duel','',0,0,w,v.height,{skin:'home-duel',image:brawlMode?'home/brawl-duel-mobile.jpg':'home/duel-mobile.jpg',clipTop:0,clipBottom:v.height});
    const avatarW=Math.min(122,Math.max(74,50+(web.user?.nickname.length??4)*12));
    add('button',web.user?'account':'loginOpen',web.user?.nickname??'游客浏览',homePad,top,avatarW,toolbarH,{fixed:true,badge:'home-avatar',image:web.user?.avatarUrl??web.user?.wechatAvatarUrl??'emblems/'+(web.user?.avatar??'cards')+'.png'});
    const soundW=toolbarH,friendW=w<=380?65:80,switchW=w<=380?53:61.2,toolsW=web.user?friendW+soundW+switchW+12:soundW;
    let toolX=w-homePad-toolsW;
    for(const [id,title,width] of (web.user?[['friends','👥 仙友',friendW],['sound',soundEnabled(web.soundPreferences)?'声音已开':'已静音',soundW],['switch','🚪 换号',switchW]]:[['sound',soundEnabled(web.soundPreferences)?'声音已开':'已静音',soundW]]) as [string,string,number][]){add('button',id,title,toolX,top,width,toolbarH,{fixed:true,fontSize:13,count:id==='friends'?web.friendRequests:undefined});toolX+=width+6;}
    const nav=nativeNavigation(v);
    let modeLeft=0,modeY=top+toolbarH+8;
    if(nav){
      const safeRight=nav.right-NATIVE_CAPSULE_EXTRA_LEFT;
      const controls=nodes.filter(n=>n.fixed&&n.kind==='button'),account=controls.find(n=>n.badge==='home-avatar')!;
      const extras=controls.filter(n=>n!==account),toolGap=4;
      const toolWidth=(n:WebNode)=>n.id==='sound'?30:n.id==='friends'?(web.friendRequests?56:44):42;
      const belowCapsule=safeRight-homePad<172;
      top=belowCapsule?nav.bodyTop:nav.top;
      const maxWidth=(belowCapsule?w-homePad:safeRight)-homePad;
      let active=extras,accountWidth=maxWidth-active.reduce((sum,n)=>sum+toolWidth(n)+toolGap,0);
      if(accountWidth<66){const friend=extras.find(n=>n.id==='friends');if(friend){const fw=web.friendRequests?56:48;active=extras.filter(n=>n!==friend);Object.assign(friend,{text:'仙友',x:homePad,y:top+36+8,width:fw,height:28,fontSize:12});modeLeft=fw+6;accountWidth=maxWidth-active.reduce((sum,n)=>sum+toolWidth(n)+toolGap,0);}}
      const nickW=34+measureWebText(account.text,12,'sans')+10;
      Object.assign(account,{x:homePad,y:top,width:Math.min(104,Math.max(Math.min(66,accountWidth),Math.min(accountWidth,nickW))),height:36,fontSize:12});
      let px=homePad+account.width+toolGap;
      for(const n of active){Object.assign(n,{x:px,y:top,width:toolWidth(n),height:32,fontSize:12,text:n.id==='friends'?'仙友':n.id==='switch'?'换号':n.text});px+=n.width+toolGap;}
      modeY=top+36+8;
    }
    const gameplayW=Math.min(homeW-modeLeft,288),gameplayX=modeLeft?homePad+modeLeft:(w-gameplayW)/2;
    for(const [i,mode] of ['classic','brawl'].entries())add('tab','gameMode:'+mode,i?'仙魔大乱斗':'经典推理',gameplayX+i*(gameplayW+6)/2,modeY,(gameplayW-6)/2,nav?28:32,{fixed:true,selected:brawlMode===(mode==='brawl'),fontSize:13});
    const logoSize=compact?28:cssClamp(28,w*.088,36),logoH=logoSize*1.2,subSize=compact?11:cssClamp(11,w*.033,14);
    const hasInvitation=model.rows.some(r=>r.id==='invitation'),promotion=web.freeAccess!==false,inviteH=hasInvitation?16.8+fg:0,footerH=(compact?202:230)+inviteH+(promotion?0:-5);
    let footer=bottom-(compact?4:6)-footerH;
    const brandY=nav?modeY+40:top+toolbarH+48;
    add('label','brand',brawlMode?'嘻游 · 仙魔大乱斗':'嘻游 · 谁是真悟空',homePad,brandY,homeW,logoH,{fontSize:logoSize});
    add('label','home-subtitle',brawlMode?'三界神魔同局，法宝奇劫辨真身':'一念佛魔皆幻相，谁是修道取经人',homePad,brandY+logoH+(compact?8:12),homeW,subSize*1.45,{skin:'home-copy',fontSize:subSize});
    // A message gets its own space between the two blocks of home copy.
    // It scrolls with them, leaving the fixed mode selector available.
    const message=['error','notice','announcement'].map(id=>model.rows.find(r=>r.id===id)).find(Boolean);
    let afterBrand=brandY+logoH+subSize*1.45+24;
    if(message){
      const lines=wrapText(message.text,homeW-44,t=>measureWebText(t,13,'sans'));
      const h=Math.max(40,lines.length*19+14);
      add('button',message.id,message.text,homePad,afterBrand,homeW,h,{skin:'home-alert',lines,fontSize:13});
      afterBrand+=h+8;
    }
    const headlineY=Math.max(afterBrand,footer-(compact?62:84));
    footer=Math.max(footer,headlineY+(compact?54:66));
    add('label','home-headline',brawlMode?'三界全明星，谁执天命？':'两个悟空，你信哪一个？',homePad,headlineY,homeW,compact?26:34,{skin:'home-copy',fontSize:compact?22:28,fontFace:'calligraphy'});
    add('label','home-description',brawlMode?'法宝奇劫藏玄机，识破三界众仙魔。':'组队、表决、暗中试探，找出取经路上的妖。',homePad,headlineY+(compact?28:38),homeW,20,{skin:'home-copy',fontSize:compact?10:12});
    add('panel','mode-frame','',homePad,footer,homeW,52);
    const modeSize=cssClamp(12,w*.036,15);
    add('tab','mode:offline','🏛️ 线下常规房',homePad+4,footer+4,(homeW-14)/2,44,{selected:!web.settings?.voiceChatEnabled,fontSize:modeSize});
    add('tab','mode:voice','🎙️ 远端语音房',w/2+3,footer+4,(homeW-14)/2,44,{selected:!!web.settings?.voiceChatEnabled,fontSize:modeSize});
    if(hasInvitation)add('label','home-invite-hint','已收到朋友邀请，点击加入即可继续入座。',homePad,footer+52+fg,homeW,16.8,{skin:'home-copy',fontSize:12});
    const actionsY=footer+52+fg+inviteH,actionH=compact?46:52,actionSize=cssClamp(16,w*.045,19),practiceH=compact?34:40;
    add('button','create',web.settings?.voiceChatEnabled?'开语音房':'开常规房',homePad,actionsY,(homeW-10)/2,actionH,{primary:true,fontSize:actionSize,image:'emblems/mountain.png'});
    add('button',hasInvitation?'invitation':'join',hasInvitation?'加入邀请房间':'加入房间',homePad+(homeW+10)/2,actionsY,(homeW-10)/2,actionH,{fontSize:actionSize,image:hasInvitation&&web.inviteAvatar?web.inviteAvatar:'emblems/crown.png',badge:hasInvitation&&web.inviteAvatar?'inviter':undefined});
    add('button','practice','🐒 幻境单人试玩 ›',w/2-72,actionsY+actionH+fg,144,practiceH,{fontSize:14});
    const linksY=actionsY+actionH+fg+practiceH+fg+1,linkSize=cssClamp(11,w*.0325,14),linkH=compact?34:38;
    const links=[['guide','玩法与角色'],[web.user?'account':'loginOpen','📜 功果簿'],[web.user?'logout':'loginOpen',web.user?'🚪 退出登录':'登录 / 注册']];
    const widths=links.map(([,t])=>measureWebText(t!,linkSize,'sans','400')+18),linkW=widths.reduce((a,b)=>a+b,0)+32;
    let linkX=(w-linkW)/2;add('label','footer-rule','',homePad,linksY-1,homeW,1);
    links.forEach(([id,t],i)=>{add('button',id!,t!,linkX,linksY,widths[i]!,linkH,{muted:true,fontSize:linkSize});linkX+=widths[i]!;if(i<2){add('label','footer-dot:'+i,'·',linkX+2,linksY,12,linkH);linkX+=16;}});
    // Share the promotion baseline, or the empty right margin of the practice
    // row when the promotion is off. Neither case adds height or a tap target.
    const stamp=web.clientVersion??buildLabel;
    const stampY=promotion?linksY+linkH+4:actionsY+actionH+fg+(practiceH-13)/2;
    const availableStamp=promotion?(homeW-158)/2:(homeW-152)/2;
    const stampText=measureWebText(stamp,10,'sans','400')+3<=availableStamp?stamp:stamp.split(' · ')[0]!;
    const stampW=Math.min(availableStamp,Math.max(44,measureWebText(stampText,10,'sans','400')+4));
    if(promotion)add('label','home-promotion','公测盛典 · 全特权限时免费畅玩中',homePad+stampW,stampY,homeW-2*stampW,13,{skin:'home-copy',fontSize:10});
    add('label','home-version',stampText,w-homePad-stampW,stampY,stampW,13,{skin:'home-version',fontSize:10});
    const last = nodes.filter(n=>n.id!=='home-duel').reduce((max, node) => Math.max(max, node.y + node.height), 0);
    const maxScroll = Math.max(0, last - bottom);
    const scroll = Math.min(model.scroll ?? 0, maxScroll);
    for (const node of nodes) if (!node.fixed&&node.id!=='home-duel') { node.y -= scroll; node.clipTop = modeY + (nav?28:32) + 2; node.clipBottom = bottom; }
    return { nodes, maxScroll, contentTop: top, contentBottom: bottom };
  }
  add('button', web.backId ?? (web.page === 'table' ? web.practice ? 'exitPractice' : 'leave' : web.page === 'setup' ? 'cancelSettings' : 'back'), '‹', pad, top, 34, 36, { fixed: true, skin: 'nav-back' });
  add('label', 'page-title', web.page === 'table' ? '嘻游 · 谁是真悟空' : model.title, 58, top, w - 120, 36, { fixed: true });
  if (web.page === 'table' && web.room) {
    nodes.length = 0;
    const room = web.room, game = room.game, count = room.settings.playerCount;
    const availableH = v.height - v.top - v.bottom,tableBottom=v.height-v.bottom;
    top = Math.max(6, v.top);
    const compactView=availableH<530,tightView=availableH<470;
    const tools=web.practice?[['bot','代操'],['practiceSeats','视角'],['practiceSettings','配置'],['guide','规则']]:[['sound','声音'],['friends','仙友'],['more','设置'],['guide','规则']];
    const nav=nativeNavigation(v);
    // Keep the room toolbar on its own full-width row below the WeChat capsule so
    // native badges drawn to the left of the capsule never obstruct “规则”.
    // Chat lives in the mission heading row so the remaining three buttons stay large and tappable.
    const barY=nav?Math.max(v.top,v.menuButton!.bottom)+4:top;
    // Reserve the utility row before spending spare height on the header.
    const tableHeight=game?openingSpace(game,w-24,tableBottom-barY):tableBottom-barY;
    const shortBar=!!game&&w<560&&tableHeight<550;
    const barH=game&&!shortBar?44:shortBar&&tableHeight<528?34:36;
    const barX=w<360?10:12,barRight=w-barX;
    const toolW=game?(w<360?36:w<390?43:w<560?48:68):(w<360?40:48),gap=w<360?3:5;
    const toolFont=w<360?12:13;
    // Keep the rightmost corners inside the curved end of the toolbar.
    const toolsX=barRight-(game||nav?10:9)-tools.length*toolW-(tools.length-1)*gap;
    const roomGap=w<360?4:6;
    const roomX=barX+46;
    const infoSpace=toolsX-roomX-roomGap;
    const roomWidth=game?infoSpace:Math.min(124,infoSpace);
    const roomTitle=web.practice?'幻境演练':'房号 '+room.code;
    const compactRoom=!web.practice&&(measureWebText('房号 ',11,'sans','700')+measureWebText(room.code,11,'mono','700'))>roomWidth-16;
    add('panel','table-toolbar-frame','',barX,barY,barRight-barX,barH,{fixed:true,skin:'table-toolbar-frame'});
    add('button',web.practice?'exitPractice':'leave','↶',barX+6,barY+(barH-32)/2,32,32,
      {fixed:true,badge:'table-toolbar',skin:'nav-back'});
    const seat=web.practice?room.members.find(m=>m.id===web.user?.id)?.seat:undefined;
    add(web.practice?'label':'button',web.practice?'practice-info':'copyRoom',roomTitle,roomX,barY+3,roomWidth,barH-6,{
      fixed:true,badge:web.practice?undefined:'table-toolbar',skin:game?'match-id':compactRoom?'table-compact-room':undefined,
      detail:room.members.length+'/'+count+'人'+(web.practice?(seat?' · '+seat+'号':''):' · 复制')
    });
    const toolH=game?(shortBar?26:30):24;
    tools.forEach(([id,title],i)=>add('button',id!,title!,toolsX+i*(toolW+gap),barY+(barH-toolH)/2,toolW,toolH,{
      fixed:true,badge:'table-toolbar',skin:game?'match-tool':undefined,fontSize:toolFont,count:id==='friends'?web.friendRequests:undefined
    }));
    y=barY+barH+(shortBar?(tableHeight<=528?0:2):game&&w<560?4:6);
    const tableContentTop=y,voice=web.practice?undefined:web.voice;
    const isOrderedMode=game?.phase==='discussion'&&game.discussion?.mode==='ordered';
    const limited=voice?.mode==='hold'||voice?.mode==='listen';
    const voiceActions:[string,string][]=!voice||count>10?[]:voice.joined
      ?[...(isOrderedMode?[]:[['voice:microphone',limited?(voice.mode==='hold'?'按住说':'静听'):voice.muted?'开麦':'静音'] as [string,string]]),['voice:speaker',voice.deafened?'恢复收听':'暂停收听'],['voice:leave','退出语音']]
      :[voice.connecting?['voice:leave','连接中 · 取消']:['voice:join',limited?'加入语音（静音）':'加入语音并开麦']];
    const headerVoice=game&&!game.result&&voiceActions.length>0;
    const voiceStyle=(id:string):Partial<WebNode>=>id==='voice:join'?{primary:true,tone:'green'}:id==='voice:microphone'?{tone:voice?.muted?'green':'gold'}:id==='voice:speaker'?{tone:voice?.deafened?'blue':'gold'}:id==='voice:leave'?{tone:'red'}:{};
    const drawVoiceFooter=()=>{
      if(!voice)return;
      if(!headerVoice){
        if(count>10)add('label','voice-limit','微信语音最多10人',16,y,w-32,24,{fontSize:11,skin:'waiting-summary'});
        else {
          const bw=voice.joined?(w-44)/3:w-32;
          voiceActions.forEach(([id,title],i)=>add('button',id,title,16+i*(bw+6),y,bw,36,{skin:'waiting-social',fontSize:voice.joined?12:13,...voiceStyle(id)}));
        }
        y+=42;
      }
      if(voice.message&&!/^(未加入|正在加入)/.test(voice.message)){const lines=wrapText(voice.message,w-40,t=>measureWebText(t,12)),height=lines.length*18+4;add('label','voice-status',voice.message,20,y,w-40,height,{skin:'text',fontSize:12,lines,lineHeight:18});y+=height+4;}
    };
    const boardX = 12, boardW = w - 24, questW = (boardW - 24) / 5;
    const questH = 67.3 + cssClamp(36, availableH * .055, 44);
    const drawQuests = (atY: number) => {
      (game?.missionSizes ?? missionSizesFor(count,room.settings.brawlModeEnabled)).forEach((size, index) => {
      const settled = game?.rounds.find(round => round.mission === index + 1 && round.result);
      add('quest', 'mission:' + (index + 1), WUYUE_MISSIONS[index]?.title ?? '', boardX + index * (questW + 6), atY, questW, questH,
        { count: settled?.team.length ?? size, passed: settled?.result?.passed, selected: game?.mission === index + 1 && !game.result, disabled: !game,
          detail: failuresRequiredFor(count, index + 1,room.settings.brawlModeEnabled,game?.rulesetVersion) >= 2 ? '需2败' : game?.mission === index + 1 ? '进行中' : '第' + (index + 1) + '难' });
    });
    };
    if(!game){
      const host=room.hostId===web.user?.id,me=room.members.find(m=>m.id===web.user?.id);
      add('button','settings',(room.settings.brawlModeEnabled?'仙魔乱斗':'经典模式')+' · '+count+'人 · '+(room.settings.anonymousTeamVote?'匿名表决':'公开表决')+' · '+(room.settings.voiceChatEnabled?'语音房':'线下房'),10,y,w-20,28,{skin:'waiting-summary',fontSize:11,fontFace:'sans',detail:'房间设置'});y+=32;
      add('label','ribbon',(room.acceptingNewMembers===false?'已暂停入房 ':'等待仙友入座 ')+room.members.length+'/'+count,10,y,w-20,30,{fontSize:17,fontFace:'calligraphy'});y+=34;
      const cols=count>=7?4:3,rows=Math.ceil(count/cols),gap=6,cellW=(w-24-(cols-1)*gap)/cols;
      const cellH=Math.min(96,Math.max(84,(availableH-176)/rows));
      const seatLeft=(i:number)=>12+i%cols*(cellW+gap)+(Math.floor(i/cols)===rows-1?(cols-(count%cols||cols))*(cellW+gap)/2:0);
      const avatarSize=Math.min(42,Math.max(30,cellH-48));
      for(let i=0;i<count;i++){
        const m=room.members.find(p=>p.seat===i+1);
        const sx=seatLeft(i),sy=y+Math.floor(i/cols)*cellH;
        const self=!!m && m.id===web.user?.id;
        add('seat',m?'member:'+m.id:'share',m?m.nickname:'邀请仙友',sx,sy,cellW,cellH,{
          skin:'waiting-seat',fontFace:'system',weight:'400',fontSize:12,avatarSize,
          micState:m?playerMicState(web,m.id):undefined,count:i+1,selected:!!m?.ready,selfPlayer:self,
          online:m?.online,badge:m?.id===room.hostId?'房主':undefined,
          detail:m?(m.online?m.ready?'✓ 已准备':'未准备':'暂时离线'):'分享邀请',
          image:m?(m.avatarUrl??m.wechatAvatarUrl??'emblems/'+(m.avatar??'cards')+'.png'):undefined,disabled:false,
        });
        if(m && self){
          // Name strip starts two pixels below the portrait. Extend its hit
          // area downward only, keeping the portrait and mic independently usable.
          add('hitbox','editMyProfile','修改我的昵称与头像',sx,sy+8+avatarSize,cellW,cellH-8-avatarSize,{skin:'waiting-name-edit'});
        }else if(m && host){
          add('button','memberKick:'+m.id,'−',sx+cellW-28,sy,28,28,{skin:'waiting-kick',fontSize:12});
        }
      }
      y+=rows*cellH+4;
      const canStart=host&&room.members.length===count&&room.members.every(m=>m.ready),dockY=y;
      add('panel','action-dock','',10,y,w-20,60,{skin:'setup-note'});
      const aw=(w-48)/2;
      add('button','ready',me?.ready?'取消准备':'准备取经',18,y+8,aw,44,{skin:'setup-submit',fontSize:14,fontFace:'sans',selected:!!me?.ready});
      add('button',canStart?'start':'practice',canStart?'敕令发牌 · 开始':'幻境试玩 · '+count+'人',26+aw,y+8,aw,44,{skin:canStart?'setup-submit':'waiting-secondary',fontSize:13,fontFace:'sans',primary:canStart});y+=66;
      const preferences=model.rows.find(row=>row.id==='rolePreferences');
      if(preferences){add('button',preferences.id,preferences.text,12,y,w-24,44,{skin:'waiting-secondary',fontSize:13,fontFace:'sans'});y+=52;}
      const chatW=web.practice?0:w<360?68:78;
      add('label','waiting-missions-heading','五难人数与本局配置',12,y,w-24-(chatW?chatW+6:0),28,{skin:'setup-caption',fontSize:15,fontFace:'sans'});
      if(chatW)add('button','chat','💬 传音',w-12-chatW,y,chatW,28,{skin:'chat-inline-trigger',fontSize:12,fontFace:'sans',weight:'700',count:web.unreadChatCount||undefined});
      y+=32;
      drawQuests(y);y+=questH+8;drawVoiceFooter();
      const maxScroll=Math.max(0,y-bottom),scroll=Math.min(model.scroll??0,maxScroll);
      for(const n of nodes)if(!n.fixed){n.y-=scroll;n.clipTop=tableContentTop;n.clipBottom=bottom;}
      appendBubbles();appendAlerts();return {nodes,maxScroll,contentTop:tableContentTop,contentBottom:bottom};
    }
    const ended=Boolean(game.result),wins=game.rounds.filter(r=>r.result?.passed).length,losses=game.rounds.filter(r=>r.result&&!r.result.passed).length;
    const blue=(game.brawl?BRAWL_BASE_ROLE_CONFIG[count]!:classicRolesFor(count,game.rulesetVersion)).filter(role=>teamOf(role)==='blue').length;
    const scoreParts=['护经 '+wins+':'+losses+' 群妖','◇','流局 '+game.rejectionCount+'/'+(game.brawl?2:5),'◇',count+'人','◇','仙'+blue+' 妖'+(count-blue)];
    const drawScore=(at:number)=>add('label','score',scoreParts.join('  '),12,at,w-24,28,{skin:'score-bar',fontSize:11,align:'center',lines:[scoreParts.join('  ')],detail:JSON.stringify({parts:scoreParts,widths:scoreParts.map(p=>measureWebText(p,11,'sans','600')),maxRejections:game.brawl?2:5,rejections:game.rejectionCount})});
    const stage=game.phase,proposing=stage==='proposing'||stage==='discussion',captain=game.players.find(p=>p.id===game.captainId);
    const selected=['discussion','team_vote','guanyin_window','mission'].includes(stage)?game.rounds.at(-1)?.team??[]:web.selectedIds??game.draftTeam?.playerIds??[];
    const sizeLabel=missionSizeLabel(game),validTeamSize=missionTeamRules(game).valid(selected);
    const assassin=stage==='assassination'?game.players.find(p=>p.id===game.assassinId):undefined;
    const orderedDiscussion = stage === 'discussion' && game.discussion?.mode === 'ordered';
    const currentSpeaker = orderedDiscussion ? game.players.find(p => p.id === game.discussion?.speakerId) : undefined;
    const speakerEndMs = game.discussion?.speakerEndsAt ? Date.parse(game.discussion.speakerEndsAt) : 0;
    const remSec = orderedDiscussion ? Math.max(0, Math.ceil((speakerEndMs - (web.serverNow??Date.now())) / 1000)) : 0;
    const stepLabel = game.discussion?.step === 'captain_intro' ? '领队初案陈述' : game.discussion?.step === 'member_speech' ? '仙友依次论道' : '领队总结陈述';
    const speakerLabel = currentSpeaker ? currentSpeaker.seat + '号 ' + currentSpeaker.nickname : '';
    const phaseText = orderedDiscussion
      ? (!speakerEndMs?'发言已结束 · 请领队补选阵容':'麦序论道 · ' + stepLabel + ' · ' + speakerLabel + ' · ' + remSec + 's')
      : proposing?(stage==='proposing'?'队长点将':'论道发言')+' · '+(captain?captain.seat+'号 '+captain.nickname:'')+' · '+selected.length+'/'+sizeLabel+'人':stage==='assassination'?(assassin?'红孩儿 · '+assassin.seat+'号 '+assassin.nickname+' 正在决定刺杀目标':'等待红孩儿决定刺杀目标'):stage==='mission'?'取经出征 · 已出牌 '+game.progress.missionVotes+'/'+(game.rounds.at(-1)?.team.length??0)+'人':model.rows.find(r=>r.id==='status')?.text??'等待仙友完成操作';
    // Keep the orbit independent of phase, badges, voice and the keyboard.
    // Spend extra screen height on spacing only after reserving the controls.
    const arenaW=w-24,opening=tableHeight-(y-barY);
    const stable=fitStableTableScene(count,{width:arenaW,compact:opening<447});
    if(!stable)throw new Error('Unable to place stable native player cards');
    const orbit=stable.scene,arenaH=orbit.height,nodeW=orbit.cardWidth,positions=orbit.positions;
    const narrowArena=w<360,phoneArena=w<560;
    const roomForControls=opening-arenaH;
    // In short rooms preserve the avatar footprint and allow a 44px tap target.
    const buttonH=roomForControls<112?44:actionStyle.height;
    const compact=roomForControls<(phoneArena?176:206);
    // Reserve exact space for header(40)+gap(8)+dockGap(2)+action(48)+utilGap(4)+utility(30)=132.
    const oneLine=roomForControls<(ended?94:132);
    const ultraCompact=compact&&roomForControls<142;
    const spare=roomForControls-(67.3+44)-244;
    const space=phoneArena?cssClamp(0,spare/84,1):0;
    const snug=phoneArena&&spare<0;
    const extra=(px:number)=>Math.round(px*space);
    const denseRound=oneLine&&(count>10||roomForControls<116);
    const roundHeight=oneLine?(denseRound?20:24):ultraCompact?18:phoneArena&&!headerVoice?Math.min(24,21+extra(3)):24;
    const roundGap=oneLine?0:ultraCompact?2:phoneArena?2+extra(4):4;
    const headerH=oneLine?roundHeight:ultraCompact?40:compact?46:phoneArena?54+extra(14):76;
    y+=extra(4);
    const modeWidth=headerVoice?(narrowArena?50:65):Math.min(110,Math.round(arenaW*.235)),roundLeft=12+modeWidth+4;
    add('label','table-mode',game.brawl?'仙魔乱斗':'经典推理',12,y,modeWidth,roundHeight,{skin:'badge',fontSize:headerVoice?10:11,tone:'gold'});
    let roundRight=w-12;
    if(headerVoice){
      const widths=voiceActions.length===1?[96]:voiceActions.length===2?(narrowArena?[50,50]:phoneArena?[58,58]:[72,72]):narrowArena?[28,44,44]:phoneArena?[36,52,52]:[56,72,72];
      const voiceWidth=widths.reduce((total,width)=>total+width,0)+gap*(widths.length-1);
      let x=roundRight-voiceWidth;
      roundRight=x-4;
      voiceActions.forEach(([id,title],i)=>{
        add('button',id,title,x,y,widths[i]!,roundHeight,{badge:'table-toolbar',...voiceStyle(id)});
        x+=widths[i]!+gap;
      });
    }
    const shortPhase=orderedDiscussion
      ? (!speakerEndMs?'等待领队补选阵容':'麦序 · ' + (currentSpeaker ? currentSpeaker.seat + '号' : '') + ' ' + remSec + 's')
      : proposing?(captain?.seat??'?')+'号'+(stage==='proposing'?'点将':'论道')+' '+selected.length+'/'+sizeLabel:stage==='assassination'?(assassin?'红孩儿 '+assassin.seat+'号 '+assassin.nickname+' 刺杀中':'等待红孩儿刺杀'):stage==='mission'?'已出牌 '+game.progress.missionVotes+'/'+(game.rounds.at(-1)?.team.length??0):(model.rows.find(r=>r.id==='status')?.text.split(' · ').at(-1)??'等待操作');
    const myRole=game.revealedRoles?.[web.user?.id??''];
    const ownTeam=myRole?teamOf(myRole):web.ownTeam;
    const outcome=game.result?.winner===null?'本局不计胜负':game.result?.winner===ownTeam?'本局胜利！':'本局失败';
    const compactPhase=ended?outcome:stage==='mission'&&web.warning?'蓝方只能出成功牌':shortPhase;
    const roundText='第'+game.mission+'难 · '+sizeLabel+(tightView?'人':' 人出征')+(game.failuresRequired>=2?' · 需2败':'')+' · '+(oneLine?wins+':'+losses+' · '+compactPhase:wins+':'+losses);
    const roundWidth=roundRight-roundLeft,compactRound=headerVoice&&measureWebText(roundText,12)>roundWidth-16;
    const compactText='第'+game.mission+'难'+(game.failuresRequired>=2?' 需2败':'')+' '+wins+':'+losses+(oneLine?'':' '+sizeLabel+'人');
    const guardian=ended&&game.revealedRoles?assignLoyalGuardians(game.id,game.players,game.revealedRoles,game.rulesetVersion):{},demons=ended&&game.revealedRoles?assignFemaleDemons(game.id,game.players,game.revealedRoles):{};
    const assassination=ended?assassinationResult(game,guardian,demons):undefined;
    const revealedName=(id:string)=>{const b=BRAWL_ROLE_REGISTRY[game.revealedBrawlRoles?.[id]??''],r=game.revealedRoles?.[id];return b?.name??(r?formatRoleName(r,guardian[id],demons[id]):'未知身份');};
    add('label','current-round',compactRound?compactText:roundText,roundLeft,y,roundWidth,roundHeight,{skin:compactRound?'waiting-summary':'current-summary',fontSize:narrowArena&&sizeLabel.length>1?10:11,...(ended&&oneLine?{assassination,team:game.result!.winner??undefined,detail:JSON.stringify({won:game.result!.winner===ownTeam,self:revealedName(web.user?.id??''),reason:reasons[game.result!.reason]??game.result!.reason,teams:game.players.map(p=>revealedName(p.id))})}:{})});y+=roundHeight+roundGap;
    const phaseTop=y,phaseHeight=headerH-roundHeight-roundGap;
    if(ended&&oneLine){
      add('button','ended:details','',roundLeft,y-roundHeight,roundWidth,roundHeight,{skin:'hitbox'});
    }else if(ended){const headline=outcome;
      const heroH=Math.min(phaseHeight,phoneArena?34:44);
      add('label','result-hero',headline,12,y,w-24,heroH,{skin:'compact-result',assassination,team:game.result!.winner??undefined,detail:JSON.stringify({won:game.result!.winner===ownTeam,self:revealedName(web.user?.id??''),reason:reasons[game.result!.reason]??game.result!.reason,teams:game.players.map(p=>revealedName(p.id))})});
      add('button','ended:details','',12,y,w-24,heroH,{skin:'hitbox'});y+=heroH+4;
    }else if(!oneLine){
    const phaseLine = stage==='discussion'&&web.discussionOrder ? phaseText+'（'+web.discussionOrder+'）' : phaseText;
      const phaseW=w-24,lines=wrapText(phaseLine,phaseW-8,t=>measureWebText(t,12,'sans','600'));
      const summaryH=phoneArena||compact?phaseHeight:40,lineHeight=ultraCompact?phaseHeight/Math.max(1,lines.length):phoneArena||compact?phaseHeight/2:18;
      if(stage==='mission'&&web.warning){
        const warningText='蓝方只能出成功牌，不可出失败牌',warningLines=wrapText(warningText,phaseW-8,t=>measureWebText(t,12,'sans','700'));
        add('label','mission-warning',warningText,12,phaseTop+(phoneArena||compact?0:4),phaseW,summaryH,{skin:'phase-summary',fontSize:12,fontFace:'sans',weight:'700',tone:'red',lines:warningLines,lineHeight});
      }else add('label','phase-summary',phaseLine,12,phaseTop+(phoneArena||compact?0:4),phaseW,summaryH,{skin:'phase-summary',fontSize:12,fontFace:'sans',weight:'600',lines,lineHeight});
    }
    y=phaseTop+phaseHeight+(compact?8:14+extra(16));
    const missionEligible=stage==='mission'&&model.rows.some(r=>r.id==='mission-choice:success');
    const wager=model.rows.find(r=>r.id==='brawl:wager:toggle');
    const missionStage=stage==='mission',missionControlHeight=w<=600?44:48;
    const actionInset=compact||snug?0:actionStyle.inset;
    const actionH=ended?44:missionStage?missionControlHeight:buttonH+actionInset*2+(proposing&&wager?34:0);
    const utilityH=ended?0:oneLine?Math.max(26,Math.min(30,roomForControls-headerH-8-2-actionH-4)):ultraCompact?30:compact?34:phoneArena?38+extra(6):44,arenaTop=y;
    const voteDetail=(id:string)=>{
      if(stage==='mission'&&web.missionSubmittedId===id)return '已出牌';
      if(stage!=='team_vote'&&stage!=='mission')return;
      const ballot=!room.settings.anonymousTeamVote?(stage==='team_vote'?game.teamVote?.ballots?.[id]:game.rounds.at(-1)?.vote?.ballots?.[id]):undefined;
      return ballot===true?'赞成':ballot===false?'反对':ballot==='abstain'?'弃权':stage==='team_vote'?(game.teamVote?.votedIds.includes(id)?'已投':'待投'):undefined;
    };
    const members=[...game.players].sort((a,b)=>a.seat-b.seat);
    const tableEntity={polygon:orbit.table.entityPolygon,orbitWidth:orbit.orbit.width,entityWidthRatio:orbit.table.entityWidthRatio,alphaThreshold:TABLE_ENTITY_FOOTPRINT.alphaThreshold,sourceSha256:TABLE_ENTITY_FOOTPRINT.sourceSha256};
    add('panel','arena-frame','',12,arenaTop,arenaW,arenaH,{skin:'orbit-canvas',detail:JSON.stringify({stable:true,gameId:game.id,layoutKey:count+':'+arenaW,orientation:orbit.orientation,orbitShape:orbit.orbitShape,orbit:orbit.orbit,ellipse:orbit.ellipse,originalHeight:arenaH,targetHeight:arenaH,overflow:orbit.overflow,adaptiveRotation:orbit.adaptiveRotation,tableEntity})});
    add('panel','pantao-table','',12+orbit.table.x,arenaTop+orbit.table.y,orbit.table.width,orbit.table.height,{skin:'pantao-table',image:'scenes/pantao-table-perspective.png',rotation:orbit.table.rotation,detail:JSON.stringify({entityPolygon:orbit.table.entityPolygon,coordinateSpace:'arena',...tableEntity})});
    members.forEach((member,index)=>{const nodeH=orbit.cardHeights[index]!,position=positions[index]!,cx=12+position.left/100*arenaW,py=arenaTop+position.top/100*arenaH-nodeH/2,roomMember=room.members.find(p=>p.id===member.id),m=member.id===web.user?.id?{...roomMember,...web.user}:roomMember;
      const revealed=game.revealedRoles?.[member.id],b=BRAWL_ROLE_REGISTRY[game.revealedBrawlRoles?.[member.id]??''],team=b?.camp??(revealed?teamOf(revealed):undefined);
      const criticalStatuses=!ended&&stage!=='assassination'?([[getActiveOrdealId(game.brawl?.ordeals,game.mission)==='selfless_captain'&&member.id===game.captainId&&proposing,'避嫌'],[game.brawl?.imprisonedTargetId===member.id,'镇压'],[game.brawl?.yishanTargetId===member.id,'禁投'],[game.humanBagBannedPlayerId===member.id,'禁选'],[game.brawl?.zhizhuBannedTargetId===member.id,'结茧'],[game.brawl?.qingshiTuntianTargetId===member.id,'吞天'],[game.brawl?.ordeals?.quicksandBannedPlayerId===member.id,'流沙'],[game.brawl?.wager?.bannedMission===game.mission&&game.brawl.wager.bannedPlayerId===member.id,'罚禁']] as const).filter(([active])=>active).map(([,text])=>text):[];
      const auxiliaryStatuses=!ended?[
        ...(web.seatAllyId===member.id?['护法']:[]),
        ...(stage!=='assassination'&&(game.brawl?.doubleVoteUserIds?.includes(member.id)||game.brawl?.doubleVoteUserId===member.id)?['×2']:[]),
        ...(stage==='assassination'&&web.targetId===member.id?['锁定']:[]),
      ]:[];
      add('seat','player:'+member.id,member.nickname,cx-nodeW/2,py,nodeW,nodeH,{skin:'orbit-seat',criticalStatuses,auxiliaryStatuses,count:member.seat,avatarSize:stable.avatarSize,statusHeight:0,collisionRegions:orbit.cardRegions?.[index],fontSize:12,roleFontSize:11,selected:!ended&&(selected.includes(member.id)||web.targetId===member.id),selfPlayer:member.id===web.user?.id,online:m?.online,micState:playerMicState(web,member.id),team,roleText:ended?revealedName(member.id):undefined,
        assassinationTarget:assassination?.targetId===member.id,
        badge:ended && !web.practice && room.hostId===member.id ? '房主'
          : !ended && stage!=='assassination' && member.id===game.captainId ? '👑 队长' : undefined,teamStatus:!ended&&selected.includes(member.id)?(['mission','guanyin_window'].includes(stage)?'出征':'已选'):undefined,
        disabled:proposing&&game.captainId===web.user?.id&&!canSelectGamePlayer(game,web.user!.id,member.id),detail:voteDetail(member.id),
        image:b?'roles/'+b.artPrefix+'-160.webp':revealed?'roles/'+getRoleGalleryItem(revealed,guardian[member.id],demons[member.id]).artPrefix+'-160.webp':m?.avatarUrl??m?.wechatAvatarUrl??'emblems/'+(m?.avatar??'cards')+'.png'});
    });
    for(const seat of nodes.filter(n=>n.skin==='orbit-seat')){
      const labels=orbitMetadataLabels(seat),key=game.id+'|'+JSON.stringify(labels.map(label=>label.text));
      seat.metadataKey=key;seat.metadataPage=0;seat.metadataWidth=seat.width;seat.metadataOffset=0;
      // A captain's avatar taps edit the roster. Keep the name separately tappable for moderation.
      if(!web.practice && room.hostId===web.user?.id && seat.id!=='player:'+room.hostId && room.phase==='playing'){
        add('hitbox','metadata:'+seat.id,'',seat.x,seat.y+stable.avatarSize,seat.width,22,{skin:'orbit-metadata-hitbox',metadataKey:key,metadataPage:0,metadataWidth:seat.width});
      }
      if(labels.length)add('hitbox','metadata:'+seat.id,'',seat.x,seat.y+stable.avatarSize+22,seat.width,stable.wellHeight,{skin:'orbit-metadata-hitbox',clipLeft:seat.x,clipRight:seat.x+seat.width,metadataKey:key,metadataPage:0,metadataWidth:seat.width});
    }
    const dockY=arenaTop+arenaH+(compact?2:4+extra(6));
    add('panel','action-dock','',12,dockY,w-24,actionH,{skin:'card'});
    const px=20,pw=w-40,py=ended||missionStage?dockY:dockY+actionInset;
    if(ended){const canRematch=web.practice||room.hostId===web.user?.id,items=[...(canRematch?[["rematch",web.practice?'再演练':'返回房间']]:[]),...(web.practice?[]:[['openReplay','完整复盘']]),['treasures','法宝'],['history','取经录'],[web.practice?'practiceSeats':'guide',web.practice?'视角':'识妖谱']];
      // Give longer actions their measured width instead of five equal slots
      // that truncate “返回房间” and “完整复盘” on a narrow screen.
      let menuFont=14;
      const widths=()=>items.map(([,title])=>Math.max(44,measureWebText(title!,menuFont,'display','700')+8,textGraphemes(title!).length*menuFont+8));
      while(menuFont>12&&widths().reduce((a,b)=>a+b,0)+4*(items.length-1)>pw)menuFont--;
      const desired=widths(),spare=Math.max(0,(pw-4*(items.length-1)-desired.reduce((a,b)=>a+b,0))/items.length);
      let menuX=px;
      items.forEach(([id,title],i)=>{const width=desired[i]!+spare;add('button',id!,title!,menuX,py,width,44,{skin:'core-utility',badge:'utility',fontSize:menuFont,primary:id==='rematch',disabled:id==='treasures'&&!game.brawl&&!treasureAccess(game,room.settings.treasuresEnabled).canOpen});menuX+=width+4;});
    }else if(missionEligible){
      const gap=6,cw=(pw-gap*2)/3.15,confirmW=pw-gap*2-cw*2,core={fontSize:14,fontFace:'sans' as const,weight:'700'};
      add('choice','mission-choice:success','任务成功',px,py,cw,missionControlHeight,{...core,skin:'mission-inline-card',selected:web.missionChoice===true,tone:'green'});
      add('choice','mission-choice:fail','任务失败',px+cw+gap,py,cw,missionControlHeight,{...core,skin:'mission-inline-card',selected:web.missionChoice===false,tone:'red'});
      add('button','submitMission','确认提交',px+(cw+gap)*2,py,confirmW,missionControlHeight,{...core,skin:'mission-inline-submit',primary:true,disabled:web.missionChoice===undefined});
    }else if(orderedDiscussion){
      const isCurrentSpeaker=game.discussion?.speakerId===web.user?.id;
      const core={skin:'core-action',fontFace:'sans' as const,fontSize:actionStyle.fontSize,weight:actionStyle.fontWeight};
      if(isCurrentSpeaker){
        const summary=game.discussion?.step==='captain_summary';
        const canTalk=voice?.joined&&voice.mode==='hold'&&remSec>0;
        const canJoin=voice&&!voice.joined&&!voice.connecting&&count<=10&&remSec>0&&voice.mode!=='listen';
        const passId=summary?'startTeamVote':'discussion:pass';
        const passLabel=summary?'锁定并开启投票':'提前过麦 · '+remSec+'s';
        const talkId=canJoin?'voice:join':canTalk?'ptt:talk':'speech:status';
        const talkLabel=web.practice?'按住发言（试玩）':!remSec?'发言已结束':canJoin?'加入语音':canTalk?(web.pttPressing?'松开闭麦':'按住 发言'):voice?.mode==='listen'?'已限制发言':'语音不可用';
        if(canTalk||web.practice){
          // Scheme C: Double-Bezel Jade Wave PTT Touch Bar (62% primary + 38% pass pill)
          const gap=8,talkW=Math.round((pw-gap)*0.62),passW=pw-gap-talkW;
          add('button',talkId,talkLabel,px,py,talkW,buttonH,{skin:'ptt-jade-c',fontFace:'sans',fontSize:14.5,weight:'700',primary:true,selected:!!web.pttPressing});
          add('button',passId,passLabel,px+talkW+gap,py,passW,buttonH,{...core,skin:'ptt-pass-pill',fontSize:13.5,primary:summary,disabled:summary&&!validTeamSize});
        }else{
          const contextW=(pw-actionStyle.gap)/2;
          add('button',talkId,talkLabel,px,py,contextW,buttonH,{...core,tone:'green',primary:false,disabled:!canJoin});
          add('button',passId,passLabel,px+contextW+actionStyle.gap,py,contextW,buttonH,{...core,skin:'ptt-pass-pill',fontSize:13.5,primary:summary,disabled:summary&&!validTeamSize});
        }
      }else{
        const listenText=!speakerEndMs?'发言结束 · 等待领队补选阵容':currentSpeaker?(currentSpeaker.seat+'号 '+currentSpeaker.nickname+' 正在发言 · 静听中 ('+remSec+'s)'):'静候仙友发言...';
        add('label','dock-waiting',listenText,px,py,pw,buttonH,{skin:'text',fontSize:13,align:'center',weight:'700'});
      }
    }else if(proposing&&captain?.id===web.user?.id){
      const contextW=(pw-actionStyle.gap)/2,core={skin:'core-action',fontFace:'sans' as const,fontSize:actionStyle.fontSize,weight:actionStyle.fontWeight};
      add('button','direction',(game.draftTeam?.direction==='counterclockwise'?'逆时针':'顺时针')+'发言',px,py,contextW,buttonH,{...core,disabled:teamDraftLocked(game)});
      add('button',stage==='proposing'?'propose':'startTeamVote',stage==='proposing'?'进入论道 ('+selected.length+'/'+sizeLabel+')':'锁定并开启投票',px+contextW+actionStyle.gap,py,contextW,buttonH,{...core,primary:true,disabled:!validTeamSize||model.rows.some(r=>r.id==='brawl-public:wagerCaptain')||(stage==='discussion'&&Boolean(web.discussionCooldown))});
      if(wager)add('button',wager.id,wager.text,px,py+buttonH+actionStyle.gap,pw,26,{skin:'wager-toggle',fontSize:11.5,weight:'700',selected:wager.text.startsWith('✓')});
    }else{const actions=model.rows.filter(r=>['confirmRole','openVote','openMission','inspect','confirmInspection','assassinate'].includes(r.id)).slice(0,2);
      const core={skin:'core-action',fontFace:'sans' as const,fontSize:actionStyle.fontSize,weight:actionStyle.fontWeight,primary:true};
      if(web.practice&&proposing&&captain)add('button','practiceCaptain','切换到领队 · 继续选人',px,py,pw,buttonH,core);
      else if(actions.length)actions.forEach((a,i)=>add('button',a.id,a.text,px+i*(pw+actionStyle.gap)/actions.length,py,(pw-actionStyle.gap*(actions.length-1))/actions.length,buttonH,core));
      else add('label','dock-waiting',proposing?'候任静观 · 等待领队点将':model.rows.find(r=>r.id==='submitted')?.text??'等待仙友完成当前操作',px,py,pw,missionStage?missionControlHeight:buttonH,{skin:'text',fontSize:12,align:'center'});
    }
    const utilityY=dockY+actionH+(ended?0:compact||snug?4:actionStyle.gap),utility=ended?[]:[['role','真身'],['treasures','法宝'],['history','取经录'],[web.practice?'practiceSeats':'guide',web.practice?'视角':'识妖谱'],[web.practice?'exitPractice':room.hostId===web.user?.id?'endGame':'requestAbort','结束']];
    const uw=(w-32-(utility.length-1)*4)/utility.length;
    utility.forEach(([id,title],i)=>add('button',id!,title!,16+i*(uw+4),utilityY,uw,utilityH,{skin:'core-utility',badge:'utility',fontSize:12,count:(id==='role'&&web.brawlRolePending)||(id==='treasures'&&web.brawlActionPending)?1:undefined,disabled:id==='treasures'&&!game.brawl&&!treasureAccess(game,room.settings.treasuresEnabled).canOpen}));
    // Continue real document flow: progress follows the menus immediately.
    // A viewport-sized spacer creates a conspicuous empty region after scroll.
    y=utilityY+utilityH+(snug?4:actionStyle.gap)+extra(10);
    const overviewH=28+extra(4),chatW=web.practice?58:w<360?68:78;
    add('label','mission-overview-heading',w<360?'五难进度':'五难进度 · 点击查看记录',12,y,w-24-(chatW?chatW+6:0),overviewH,{skin:'current-summary',fontSize:12});
    if(web.practice&&!ended)add('button','practiceRestart','↻ 重开',w-12-chatW,y,chatW,overviewH,{skin:'pill',fontSize:11,fontFace:'sans',weight:'700'});
    else if(!web.practice&&chatW)add('button','chat','💬 传音',w-12-chatW,y,chatW,overviewH,{skin:'chat-inline-trigger',fontSize:12,fontFace:'sans',weight:'700',count:web.unreadChatCount||undefined});
    y+=32+extra(10);drawQuests(y);y+=questH+(snug?4:8)+extra(4);drawScore(y);y+=28+extra(4);
    if(ended&&!web.practice&&room.hostId!==web.user?.id){add('label','result:waiting','等待房主返回房间',12,y,w-24,26,{skin:'waiting-summary',fontSize:11.5,fontFace:'sans',weight:'600'});y+=30;}
    if(!ended&&stage==='assassination'&&web.canAssassinate){
      const excluded=new Set(web.assassinExcludedIds??[]);
      const targets=members.filter(m=>!excluded.has(m.id));
      if(targets.length){
        add('label','assassin-pick-label','快速选择刺杀目标',16,y,w-32,18,{skin:'text',fontSize:11,tone:'red',weight:'700'});y+=20;
        const pcols=w>=360?3:2,pgap=6,pw2=(w-32-pgap*(pcols-1))/pcols;
        targets.forEach((t,ti)=>add('button','assassin-pick:'+t.id,t.seat+'号 '+t.nickname,16+(ti%pcols)*(pw2+pgap),y+Math.floor(ti/pcols)*34,pw2,28,{skin:'pill',fontSize:11.5,selected:web.targetId===t.id}));
        y+=Math.ceil(targets.length/pcols)*34+4;
      }
    }
    if(voice)y+=8;
    drawVoiceFooter();
    const publicRows=model.rows.filter(r=>r.id.startsWith('brawl-public:')&&r.id!=='brawl-public:treasure-status'||r.id==='brawl-private-prompt');
    if(ended&&publicRows.length){add('button','toggleGameRecords','对局记录 '+(web.recordsExpanded?'▾':'▸'),16,y,w-32,36,{skin:'core-utility',fontSize:14,weight:'700',align:'left'});y+=44;}
    for(const r of ended&&!web.recordsExpanded?[]:publicRows){
      const isPrompt=r.id==='brawl-private-prompt';
      const isOrdeal=r.id==='brawl-public:ordeal';
      const isAlert=['brawl-public:swap','brawl-public:bounty','brawl-public:force','brawl-public:prison','brawl-public:spider','brawl-public:lion','brawl-public:quicksand','brawl-public:wagerBan','brawl-public:abstain','brawl-public:wagerCaptain'].includes(r.id);
      const skin=isPrompt?'brawl-private-cta':isOrdeal?'brawl-banner-ordeal':isAlert?'brawl-banner-alert':'brawl-event-card';
      const padLeft=isPrompt?14:16,padRight=isPrompt?24:12,padY=isPrompt?8:7;
      const lines=wrapText(r.text,w-32-padLeft-padRight,t=>measureWebText(t,12,'sans',isOrdeal||isPrompt?'600':'400'));
      const h=lines.length*18+padY*2;
      add(isPrompt?'button':'label',r.id,r.text,16,y,w-32,h,{skin,fontSize:12,weight:isOrdeal||isPrompt?'600':'400',lines,lineHeight:18,align:'left',tone:isAlert?'red':isOrdeal||isPrompt?'gold':undefined});
      y+=h+6;
    }
    const bodyBottom=tableBottom,maxScroll=Math.max(0,y-bodyBottom),scroll=Math.min(model.scroll??0,maxScroll);
    for(const n of nodes)if(!n.fixed){n.y-=scroll;n.clipTop=tableContentTop;n.clipBottom=bodyBottom;}
    appendBubbles();appendAlerts();return {nodes,maxScroll,contentTop:tableContentTop,contentBottom:bodyBottom};
  }
  if (web.page === 'sheet' && web.sheet === 'dealing') {
    nodes.length = 0;
    const box = dealCardBox(w, v.height, nativeNavigation(v)?.bodyTop ?? v.top, v.bottom);
    add('panel', 'sheet-frame', '', box.x, box.y, box.width, box.height, { fixed: true, skin: 'deal-card' });
    return { nodes, maxScroll: 0, contentTop: top, contentBottom: bottom };
  }
  // Setup and secondary pages use the same lacquer sheet, tabs, fields and portrait cards as web.
  add('panel', 'sheet-frame', '', 8, top + 46, w - 16, bottom - top - 44, { fixed: true });
  y = top + 66;
  if (web.page === 'setup' && web.settings) {
    const settings = web.settings;
    label('setup-mode', '线下常规房 · 同桌聚会', y);
    y += 42;
    for (let count = 5; count <= 12; count++) add('choice', 'count:' + count, String(count), pad + (count - 5) * (full / 8), y, full / 8 - 4, 44, { selected: count === settings.playerCount });
    y += 66;
    for (const team of ['blue', 'red'] as const) {
      const roles = ROLE_CONFIG[settings.playerCount].filter(role => teamOf(role) === team);
      label('faction:' + team, (team === 'blue' ? '蓝方 · 取经正果' : '红方 · 群妖乱道') + '（' + roles.length + '人）', y, { team });
      y += 38;
      const unique = [...new Set(roles)], cardW = (full - 18) / 3;
      unique.forEach((role, index) => add('portrait', 'setupRole:' + role, roleNames[role] + (roles.filter(item => item === role).length > 1 ? ' ×' + roles.filter(item => item === role).length : ''), pad + index % 3 * (cardW + 9), y + Math.floor(index / 3) * 145, cardW, 118, { image: 'roles/' + defaultRoleArtPrefix(role) + '-160.webp', team }));
      y += Math.ceil(unique.length / 3) * 145 + 8;
    }
  } else if (model.portrait) {
    const width = Math.min(178, full * .55);
    add('portrait', 'identity-art', model.rows.find(row => row.id === 'role-name')?.text.split(' · ')[0] ?? model.title, (w - width) / 2, y, width, width, { image: 'roles/' + model.portrait });
    y += width + 52;
  }
  const tabs = model.rows.filter(row => row.id.startsWith('page:') && row.id !== 'page:account');
  if (tabs.length) {
    const columns = tabs.length <= 4 ? tabs.length : 3, tabW = (full - (columns - 1) * 6) / columns;
    tabs.forEach((row, index) => add('tab', row.id, row.text, pad + index % columns * (tabW + 6), y + Math.floor(index / columns) * 46, tabW, 38, { selected: row.id === web.activeTab }));
    y += Math.ceil(tabs.length / columns) * 46 + 10;
  }
  let choiceColumn = 0, choiceHeight = 110, galleryColumn = 0, metricColumn = 0;
  for (const row of model.rows) {
    if (['back', 'cancelSettings'].includes(row.id) || tabs.some(tab => tab.id === row.id) || web.page === 'setup' && ['playerCount', 'voiceChatEnabled'].includes(row.id)) continue;
    if (row.id.startsWith('metric:')) {
      add('metric', row.id, row.text, pad + metricColumn * (full + 6) / 4, y, (full - 18) / 4, 78);
      metricColumn++;
      if (metricColumn === 4) { metricColumn = 0; y += 92; }
      continue;
    }
    if (metricColumn) { metricColumn = 0; y += 92; }
    if (row.id.startsWith('guide-role:')) {
      const cardW = (full - 12) / 2;
      add('portrait', row.id, row.text, pad + galleryColumn * (cardW + 12), y, cardW, 152, { image: 'roles/' + row.id.slice(11) + '-160.webp' });
      galleryColumn++;
      if (galleryColumn === 2) { galleryColumn = 0; y += 195; }
      continue;
    }
    if (galleryColumn) { galleryColumn = 0; y += 195; }
    const choice = row.id.startsWith('vote-choice:') || row.id.startsWith('mission-choice:');
    const kind = choice ? 'choice' : row.id.startsWith('page:') ? 'tab'
      : /^(input:|nickname$|search$)/.test(row.id) ? 'input'
      : /^(stats:|replay:|guide:|role-|team$|status$|summary$|notice$|error$|empty$|submitted$|ballot:|result$|progress$|clue$|evil$|.*Candidates$|inspection:)/.test(row.id) ? 'label' : 'button';
    const lines = wrapText(row.text, full - 32);
    const height = Math.max(44, lines.length * 22 + 20);
    if (choice) {
      const columns = row.id.startsWith('mission-choice:') ? 2 : 3, height = columns === 2 ? 148 : 94;
      choiceHeight = height + 16;
      add('choice', row.id, row.text.replace(/^✓ /, ''), pad + choiceColumn * ((full + 8) / columns), y, (full - (columns - 1) * 8) / columns, height, { selected: row.text.startsWith('✓ ') });
      choiceColumn++;
    } else {
      if (choiceColumn) { y += choiceHeight; choiceColumn = 0; }
      add(kind, row.id, row.text, pad, y, full, height, { lines, disabled: ['submitVote', 'submitMission'].includes(row.id) && row.text.startsWith('请先'), primary: ['apply', 'createRoom', 'joinSubmit', 'submitVote', 'submitMission', 'confirmRole', 'confirm:yes', 'generate'].includes(row.id), selected: row.text.includes('：开') || row.text.includes('：顺时针') });
      y += height + 10;
    }
  }
  if (choiceColumn) y += choiceHeight;
  const maxScroll = Math.max(0, y - bottom);
  const scroll = Math.min(model.scroll ?? 0, maxScroll);
  for (const node of nodes) if (!node.fixed) { node.y -= scroll; node.clipTop = top + 54; node.clipBottom = bottom; }
  appendAlerts();
  return { nodes, maxScroll, contentTop: top + 54, contentBottom: bottom };

  function appendBubbles(){
    const toolbar=nodes.find(n=>n.id==='table-toolbar-frame');
    const voiceButton=nodes.find(n=>n.badge==='table-toolbar'&&n.id.startsWith('voice:'));
    const baseTop=toolbar?toolbar.y+toolbar.height+2:top+36;
    const bubbleTop=voiceButton?Math.max(baseTop,voiceButton.y+voiceButton.height+2):baseTop;
    for(const [id,message] of Object.entries(web.chatBubbles??{})){const seat=nodes.find(n=>n.kind==='seat'&&(n.id==='player:'+id||n.id==='member:'+id));if(!seat||seat.y<top||seat.y>bottom)continue;
      const lines=wrapText(message,148),height=lines.length*16.2+13,bw=Math.min(170,Math.max(54,...lines.map(t=>Array.from(t).length*12+22))),px=Math.max(4,Math.min(w-bw-4,seat.x+seat.width/2-bw/2)),py=Math.max(bubbleTop,seat.y-14-height);
      add('label','room-bubble:'+id,message,px,py,bw,height,{skin:'room-chat-bubble',fontSize:12,weight:'600',lines,lineHeight:16.2,fixed:true});
    }
  }
  function appendAlerts() {
    if (web.page === 'sheet' || web.page === 'setup') return;
    const alerts = model.rows.filter(row => !(web.page==='home'&&row.id==='invitation')&&!(web.page==='table'&&web.room?.game?.phase==='mission'&&row.id==='error'&&row.text===web.warning)&&['notice', 'error', 'announcement', 'invitation'].includes(row.id));
    const toolbar=nodes.find(n=>n.id==='table-toolbar-frame');
    const minTop=toolbar?toolbar.y+toolbar.height+4:v.top+48;
    const alertTop=Math.max(minTop,(nodes.find(n=>n.id==='current-round')?.y??0)+26);
    let ay=alertTop;
    alerts.slice(0, 2).forEach(row => {
      const image=row.id==='invitation'?web.inviteAvatar:undefined;
      const lines=wrapText(row.text, full - (row.id==='invitation'?88:44) - (image?36:0), t => measureWebText(t, 13, 'sans', '500')).slice(0, 2);
      const height=Math.max(40,lines.length*19+14);

      add('button', row.id, row.text, pad, ay, full, height, { fixed: true, skin: 'home-alert', fontSize: 13, lines, image, badge: row.id === 'invitation' ? '暂不加入' : undefined });
      if(row.id==='invitation')add('button','dismiss:invitation','×',pad+full-76,ay,76,height,{fixed:true,skin:'hitbox'});
      ay+=height+6;
    });
  }
}
