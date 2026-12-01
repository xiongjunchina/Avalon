import { treasureAccess } from '../../../web/src/treasure-access.js';
import { reasons } from '../../../web/src/game-presentation.js';
import type { WebDocument } from './web-document.js';
import { layoutDocument, measureWebText } from './web-document-layout.js';
import type { RoomView, Settings, User } from '@avalon/contracts';
import { missionSizesFor, BRAWL_ROLE_REGISTRY, BRAWL_BASE_ROLE_CONFIG, ROLE_CONFIG, failuresRequiredFor, teamOf, assignLoyalGuardians, assignFemaleDemons } from '@avalon/game-core';
import { canSelectGamePlayer, gameTeamSize } from '../screens/game.js';
import { teamDraftLocked } from '../screens/brawl.js';
import { defaultRoleArtPrefix, roleNames, roleMottos, WUYUE_MISSIONS, getRoleGalleryItem, formatRoleName } from '../../../web/src/roles.js';
import { wrapText, textGraphemes, type HitRegion, type SafeViewport } from './layout.js';
import { MINI_GAME_VOICE_ENABLED } from '../features.js';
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
  soundPreferences?:{music:boolean;effects:boolean};
  voice?:{players?:Record<string,'live'|'speaking'>;message?:string;joined:boolean;connecting:boolean;muted:boolean;deafened:boolean;members:number;speakers:number};
  chatBubbles?:Record<string,string>;
  page: 'home' | 'setup' | 'table' | 'sheet';
  background?: 'gate' | 'pavilion' | 'sword' | 'library' | 'mirror' | 'dawn';
  user?: User; room?: RoomView; settings?: Settings;
  authIntent?:'create'|'join';roleIndex?: number; selectedIds?: string[]; targetId?: string;
  guestHome?:boolean;
  setupAccessExpanded?:boolean;
  nickname?: string; authMode?: 'create' | 'switch'; switchCode?: string;
  waitingMissionsExpanded?:boolean;
  friendRequests?:number;freeAccess?: boolean; practice?: boolean; sheet?: string;
  backId?: string;
  activeTab?: string;
  document?: WebDocument;
  underlay?: ScreenModel;
  missionChoice?: boolean;
  ownTeam?: 'blue'|'red';
  warning?: string;
  knownAccounts?: { nickname: string; playerCode: string }[];
}
export interface WebNode extends HitRegion {
  kind: 'label' | 'button' | 'input' | 'portrait' | 'quest' | 'seat' | 'altar' | 'panel' | 'choice' | 'tab' | 'metric' | 'hitbox';
  fixed?: boolean; primary?: boolean; selected?: boolean; disabled?: boolean; muted?: boolean;
  skin?: string; emphasis?:{text:string;weight?:string;color?:string}[]; letterSpacing?:number; fontSize?: number; lineHeight?: number; fontFace?: 'sans'|'display'|'calligraphy'|'system'|'home'|'mono'; weight?: string; align?: 'left'|'center'|'right'; tone?: 'blue'|'red'|'gold'|'muted'|'green';
  textRightInset?: number; image?: string; detail?: string; badge?: string; selfPlayer?: boolean; online?: boolean; team?: 'blue' | 'red'; passed?: boolean; count?: number;
  micState?: 'live' | 'speaking' | 'muted' | 'unjoined';
  teamStatus?: '已选' | '出征';
}
export interface WebLayout { nodes: WebNode[]; maxScroll: number; contentTop: number; contentBottom: number }
const cssClamp = (min: number, value: number, max: number) => Math.max(min, Math.min(value, max));

export function playerMicState(web:WebSurface,id:string):WebNode['micState']{
 if(web.practice||!web.voice||!web.room||web.room.settings.playerCount>10)return;
 if(id===web.user?.id){if(!web.voice.joined)return 'unjoined';if(web.voice.muted)return 'muted';return web.voice.players?.[id]==='speaking'?'speaking':'live';}
 return web.voice.players?.[id]??'unjoined';
}

export function layoutWebScreen(model: ScreenModel, v: SafeViewport): WebLayout {
  if (model.web?.document) return layoutDocument(model,v);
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
    for(const [id,title,width] of (web.user?[['friends','👥 仙友',friendW],['sound',web.soundPreferences?.music||web.soundPreferences?.effects?'声音已开':'已静音',soundW],['switch','🚪 换号',switchW]]:[['sound',web.soundPreferences?.music||web.soundPreferences?.effects?'声音已开':'已静音',soundW]]) as [string,string,number][]){add('button',id,title,toolX,top,width,toolbarH,{fixed:true,fontSize:13,count:id==='friends'?web.friendRequests:undefined});toolX+=width+6;}
    const gameplayW=Math.min(homeW,288),gameplayX=(w-gameplayW)/2;
    for(const [i,mode] of ['classic','brawl'].entries())add('tab','gameMode:'+mode,i?'仙魔大乱斗':'经典推理',gameplayX+i*(gameplayW+6)/2,top+toolbarH+8,(gameplayW-6)/2,32,{fixed:true,selected:brawlMode===(mode==='brawl'),fontSize:13});
    const logoSize=compact?28:cssClamp(28,w*.088,36),logoH=logoSize*1.2,subSize=compact?11:cssClamp(11,w*.033,14);
    const hasInvitation=model.rows.some(r=>r.id==='invitation'),promotion=web.freeAccess!==false,inviteH=hasInvitation?16.8+fg:0,footerH=(compact?202:230)+inviteH+(promotion?0:-5),footer=v.height-v.bottom-(compact?8:14)-footerH;
    const brandY=footer-(compact?22:30)-logoH-(compact?8:12)-subSize*1.45;
    add('label','brand','嘻游 · 谁是真悟空',homePad,brandY,homeW,logoH,{fontSize:logoSize});
    add('label','home-subtitle',brawlMode?'三界神魔同局，法宝奇劫辨真身':'一念佛魔皆幻相，谁是修道取经人',homePad,brandY+logoH+(compact?8:12),homeW,subSize*1.45,{skin:'home-copy',fontSize:subSize});
    add('panel','mode-frame','',homePad,footer,homeW,52);
    const modeSize=cssClamp(12,w*.036,15);
    add('tab','mode:offline','🏛️ 线下常规房',homePad+4,footer+4,(homeW-14)/2,44,{selected:!web.settings?.voiceChatEnabled,fontSize:modeSize});
    add('tab','mode:voice','🎙️ 远端语音房',w/2+3,footer+4,(homeW-14)/2,44,{selected:!!web.settings?.voiceChatEnabled,fontSize:modeSize});
    if(hasInvitation)add('label','home-invite-hint','已收到朋友邀请，点击加入即可继续入座。',homePad,footer+52+fg,homeW,16.8,{skin:'home-copy',fontSize:12});
    const actionsY=footer+52+fg+inviteH,actionH=compact?46:52,actionSize=cssClamp(16,w*.045,19),practiceH=compact?34:40;
    add('button','create',web.settings?.voiceChatEnabled?'开语音房':'开常规房',homePad,actionsY,(homeW-10)/2,actionH,{primary:true,fontSize:actionSize,image:'emblems/mountain.png'});
    add('button',hasInvitation?'invitation':'join',hasInvitation?'加入邀请房间':'加入房间',homePad+(homeW+10)/2,actionsY,(homeW-10)/2,actionH,{fontSize:actionSize,image:'emblems/crown.png'});
    add('button','practice','🐒 幻境单人试玩 ›',w/2-72,actionsY+actionH+fg,144,practiceH,{fontSize:14});
    const linksY=actionsY+actionH+fg+practiceH+fg+1,linkSize=cssClamp(11,w*.0325,14),linkH=compact?34:38;
    const links=[['guide','玩法与角色'],[web.user?'account':'loginOpen','📜 功果簿'],[web.user?'logout':'loginOpen',web.user?'🚪 退出登录':'登录 / 注册']];
    const widths=links.map(([,t])=>measureWebText(t!,linkSize,'home','400')+10),linkW=widths.reduce((a,b)=>a+b,0)+40;
    let linkX=(w-linkW)/2;add('label','footer-rule','',homePad,linksY-1,homeW,1);
    links.forEach(([id,t],i)=>{add('button',id!,t!,linkX,linksY,widths[i]!,linkH,{muted:true,fontSize:linkSize});linkX+=widths[i]!;if(i<2){add('label','footer-dot:'+i,'·',linkX+4,linksY,12,linkH);linkX+=20;}});
    if(promotion)add('label','home-promotion','公测盛典 · 全特权限时免费畅玩中',homePad,linksY+linkH+4,homeW,13,{skin:'home-copy',fontSize:10});
    const last = nodes.filter(n=>n.id!=='home-duel').reduce((max, node) => Math.max(max, node.y + node.height), 0);
    const maxScroll = Math.max(0, last - (v.height - v.bottom));
    const scroll = Math.min(model.scroll ?? 0, maxScroll);
    for (const node of nodes) if (!node.fixed&&node.id!=='home-duel') { node.y -= scroll; node.clipTop = top + (web.user ? 42 : 0); node.clipBottom = bottom; }
    appendAlerts();
    return { nodes, maxScroll, contentTop: top, contentBottom: bottom };
  }
  add('button', web.backId ?? (web.page === 'table' ? web.practice ? 'exitPractice' : 'leave' : web.page === 'setup' ? 'cancelSettings' : 'back'), '‹', pad, top, 34, 36, { fixed: true });
  add('label', 'page-title', web.page === 'table' ? '嘻游 · 谁是真悟空' : model.title, 58, top, w - 120, 36, { fixed: true });
  if (web.page === 'table' && web.room) {
    nodes.length = 0;
    const room = web.room, game = room.game, count = room.settings.playerCount;
    const availableH = v.height - v.top - v.bottom;
    top = Math.max(6, v.top);
    add('panel','table-toolbar-frame','',10,top,w-20,32,{fixed:true,skin:'table-toolbar-frame'});
    add('button', web.practice ? 'exitPractice' : 'leave', '↶', 16, top + 3, 26, 26, { fixed: true });
    add('button', 'copyRoom', web.practice ? '幻境演练' : '房号 ' + room.code, 45, top + 3, 111.5625, 26, { fixed: true, detail: room.members.length + '/' + count + '人 · 复制' });
    const toolScale = 1;
    let tx = Math.max(130.2,w-210.8);
    nodes.find(n=>n.id==='copyRoom')!.width=Math.min(111.5625,tx-48);
    (web.practice ? [['bot','代操',26], ['practiceSeats','视角',51.6], ['practiceSettings','配置',51.6], ['guide','📖 规则',51.6]] : [['sound','sound',26], ['chat','💬 传音',51.6], ['more','⚙️ 设置',51.6], ['guide','📖 规则',51.6]]).forEach(([id,title,width]) => {
      add('button', String(id), String(title), tx, top + 3, Number(width) * toolScale, 26, { fixed: true }); tx += (Number(width) + 3) * toolScale;
    });
    for(const node of nodes){node.badge='table-toolbar';if(game)node.y-=2;}
    y = top + (game?34:48);
    const drawVoiceControls=()=>{if(!web.practice && web.voice){
      const voice=web.voice;
      if(count>10)add('label','voice-limit','微信语音最多10人',16,y,w-32,32,{fontSize:12});
      else if(!voice.joined){add('button',voice.connecting?'voice:leave':'voice:join',voice.connecting?'连接中… · 取消':'🎙 开启语音',16,y,w-32,32,{skin:'waiting-social',fontSize:13});}
      else {
        const gap=6,bw=(w-32-gap*2)/3;
        [['voice:microphone',voice.muted?'🔇 开麦':'🎙 静音'],['voice:speaker',voice.deafened?'恢复收听':'暂停收听'],['voice:leave','退出语音']].forEach(([id,text],i)=>add('button',id!,text!,16+i*(bw+gap),y,bw,32,{skin:'waiting-social',fontSize:12}));
        y+=35;add('label','voice-members','语音 '+voice.members+' 人 · 正在说话 '+voice.speakers+' 人',16,y,w-32,22,{fontSize:11});
      }
      y+=40;
      if(!voice.joined&&voice.message&&!/^(未加入|正在加入)/.test(voice.message)){const lines=wrapText(voice.message,w-32),height=lines.length*18+8;add('label','voice-status',voice.message,16,y,w-32,height,{fontSize:12,lines,lineHeight:18});y+=height;}
    }};
    if(game)drawVoiceControls();
    const boardX = 12, boardW = w - 24, questW = (boardW - 24) / 5;
    const questH = 67.3 + cssClamp(36, availableH * .055, 44);
    const drawQuests = (atY: number) => {
      (game?.missionSizes ?? missionSizesFor(count,room.settings.brawlModeEnabled)).forEach((size, index) => {
      const result = game?.rounds.find(round => round.mission === index + 1 && round.result)?.result;
      add('quest', 'mission:' + (index + 1), WUYUE_MISSIONS[index]?.title ?? '', boardX + index * (questW + 6), atY, questW, questH,
        { count: size, passed: result?.passed, selected: game?.mission === index + 1 && !game.result,
          detail: failuresRequiredFor(count, index + 1,room.settings.brawlModeEnabled) >= 2 ? '需2败' : game?.mission === index + 1 ? '进行中' : '第' + (index + 1) + '难' });
    });
    };
    if (!game) {
      const host=room.hostId===web.user?.id, me=room.members.find(m=>m.id===web.user?.id);
      y=top+34;
      add('button','settings',(room.settings.brawlModeEnabled?'乱斗 · ':'')+count+' 人局 · '+(room.settings.anonymousTeamVote?'匿名表决':'公开表决')+' · '+(count<=10?'微信语音':'语音限10人')+' · 房间设置',10,y,w-20,30,{skin:'pill',fontSize:12});y+=38;
      drawVoiceControls();
      add('label','ribbon','等待仙友入座 '+room.members.length+'/'+count,10,y-4,w-20,36);y+=32;
      const compact=count>=9,cols=count>=7?4:3,gap=compact?6:8,seatX=compact?12:14,cellW=(w-seatX*2-(cols-1)*gap)/cols,cellH=compact?120:133;if(compact)y-=2;
      const seatLeft=(i:number)=>seatX+(i%cols)*(cellW+gap)+(Math.floor(i/cols)===Math.floor((count-1)/cols)?(cols-(count%cols||cols))*(cellW+gap)/2:0);
      for(let i=0;i<count;i++){
        const m=room.members.find(p=>p.seat===i+1);
        add('seat',m?'member:'+m.id:'share',m?m.nickname+(m.id===web.user?.id?'（你）':''):'虚位以待',seatLeft(i),y+Math.floor(i/cols)*cellH,cellW,cellH,{skin:'waiting-seat',micState:m?playerMicState(web,m.id):undefined,disabled:!!m,count:i+1,selected:!!m?.ready,selfPlayer:m?.id===web.user?.id,online:m?.online,badge:m?.id===room.hostId?'房主':host&&m?'踢出':undefined,detail:m?(m.ready?'✓ 已准备':'未准备'):'邀请仙友',image:m?(m.avatarUrl??m.wechatAvatarUrl??'emblems/'+(m.avatar??'cards')+'.png'):undefined});
      }
      if(host)for(const m of room.members.filter(m=>m.id!==web.user?.id)){const i=m.seat-1;add('hitbox','member:'+m.id,'踢出',seatLeft(i)+cellW/2-24,y+Math.floor(i/cols)*cellH+7,48,17,{skin:'hitbox'});}
      y+=Math.ceil(count/cols)*cellH+(compact?0:4);
      const canStart=host&&room.members.length===count&&room.members.every(m=>m.ready);
      const naturalDockY=y+12,dockY=Math.min(naturalDockY,bottom-76),pinned=dockY<naturalDockY;
      add('panel','action-dock','',10,dockY,w-20,64,{fixed:pinned});
      const actions=[['ready',me?.ready?'取消取经':'✋ 出发取经'],[canStart?'start':'practice',canStart?'📜 仙友齐聚 · 敕令发牌':'🐒 幻化分身试玩 ('+count+'人局)']];
      const aw=(w-40-8*(actions.length-1))/actions.length;
      actions.forEach(([id,title],i)=>add('button',id!,title!,20+i*(aw+8),dockY+8,aw,48,{skin:'waiting-primary',fontSize:id==='ready'?cssClamp(14,w*.038,16):cssClamp(12,w*.034,14),selected:id==='ready'&&!!me?.ready,fixed:pinned}));
      y=naturalDockY+68;
      add('panel','waiting-tools','',10,y,w-20,44,{skin:'tabs'});
      const socialW=(w-46)/2;
      add('button','chat','💬 传音',19,y+6,socialW,32,{skin:'waiting-social',fontSize:12});add('button','friends','👥 仙友',27+socialW,y+6,socialW,32,{skin:'waiting-social',fontSize:12,count:web.friendRequests});y+=50;
      add('button','waiting:missions',(web.waitingMissionsExpanded?'▾':'▸')+' 五难人数与本局配置',10,y,w-20,70,{skin:'waiting-accordion',fontSize:13});y+=78;
      if(web.waitingMissionsExpanded){drawQuests(y);y+=questH+8;}
      const listBottom=pinned?dockY-8:bottom,maxScroll=Math.max(0,y-listBottom),offset=Math.min(model.scroll??0,maxScroll);
      for(const n of nodes)if(!n.fixed){n.y-=offset;n.clipTop=top+38;n.clipBottom=listBottom;}
      appendBubbles();appendAlerts();return {nodes,maxScroll,contentTop:top+38,contentBottom:listBottom};
    }
    const wins = game?.rounds.filter(round => round.result?.passed).length ?? 0;
    const losses = game?.rounds.filter(round => round.result && !round.result.passed).length ?? 0;
    const blue = (game.brawl?BRAWL_BASE_ROLE_CONFIG:ROLE_CONFIG)[count]!.filter(role => teamOf(role) === 'blue').length;
    const rejectionText=game.brawl?'♨ 流局 '+game.rejectionCount+'/2 · 两流必发':'♨ 流局 '+game.rejectionCount+'/5';
    const scoreParts=['⚔ 护经 '+wins+':'+losses+' 群妖','◇',rejectionText,'◇','👥 '+count+'人局','◇','仙'+blue+' 妖'+(count-blue)];
    const scoreWidths=scoreParts.map((text,i)=>i===6?measureWebText('仙'+blue+'妖'+(count-blue),11,'display')+6:i===2?measureWebText('♨',11,'system')+measureWebText(text.slice(1),11,'display'):measureWebText(text,11,i%2?'system':'display'));
    const scoreH=scoreWidths.reduce((a,b)=>a+b,0)+48>boardW-12?43:24;
    const drawScore = (scoreY: number) => add('label', 'score', scoreParts.join('  '), boardX, scoreY, boardW, scoreH,{detail:JSON.stringify({parts:scoreParts,widths:scoreWidths})});
    const selected = ['discussion','team_vote','guanyin_window','mission'].includes(game.phase) ? game.rounds.at(-1)?.team ?? [] : web.selectedIds ?? game.draftTeam?.playerIds ?? [];
    const captain = game?.players.find(player => player.id === game.captainId);
    const baseSize=game.missionSizes[game.mission-1]??0,size=gameTeamSize(game),sizeLabel=game.phase==='discussion'&&size>baseSize?baseSize+'–'+size:String(size);
    const validTeamSize=game.phase==='discussion'?selected.length>=baseSize&&selected.length<=size:selected.length===size;
    const stage = game?.phase;
    const proposing = stage === 'proposing' || stage === 'discussion';
    const phaseText = proposing ? (stage === 'proposing' ? '👑 队长【' : '🗣️ 论道中【') + (captain ? captain.seat + '号 ' + captain.nickname : '') + '】\n' + (stage === 'proposing' ? '正在点将' : '真假论道') + '（已选 ' + selected.length + '/' + size + '人）'
      : stage==='mission'?'⚔️ 取经出征中 · 已出牌 '+(game?.progress.missionVotes??0)+'/'+(game?.rounds.at(-1)?.team.length??0)+' 人':model.rows.find(row => row.id === 'status')?.text ?? '仙友齐聚，静候敕令发牌';
    add('label','current-round','第 '+game.mission+' 难 · '+sizeLabel+' 人出征'+(game.failuresRequired>=2?' · 需2败':'')+'    护经 '+wins+':'+losses+' 群妖',12,y,w-24,30,{skin:'current-summary',fontSize:12});
    const ribbonY = y + 34, ribbonH=proposing?Math.round(cssClamp(12.5,w*.034,15)*1.35*64)/32+12:36;
    const phaseSize=cssClamp(12.5,w*.034,15),ribbonW=stage==='mission'?Math.min(w-20,measureWebText(phaseText,phaseSize,'calligraphy')+textGraphemes(phaseText).length*.8+88):w-20;add('label','ribbon',phaseText,(w-ribbonW)/2,ribbonY,ribbonW,ribbonH,{fontSize:phaseSize,letterSpacing:stage==='mission'?.8:undefined});
    const ended=Boolean(game?.result);let resultHeroH=121;
    if(ended&&game){
      const role=game.revealedRoles?.[web.user?.id??''];const ownTeam=role?teamOf(role):web.ownTeam;
      const headline=game.result!.winner===null?'本局不计胜负':game.result!.winner===ownTeam?'本局胜利！':'本局失败';
      const guardian=game.revealedRoles?assignLoyalGuardians(game.id,game.players,game.revealedRoles,game.rulesetVersion):{};
      const demons=game.revealedRoles?assignFemaleDemons(game.id,game.players,game.revealedRoles):{};
      nodes.splice(nodes.findIndex(n=>n.id==='ribbon'),1);
      const revealedName=(id:string)=>{const brawlRole=BRAWL_ROLE_REGISTRY[game.revealedBrawlRoles?.[id]??''];const classic=game.revealedRoles?.[id];return brawlRole?.name??(classic?formatRoleName(classic,guardian[id],demons[id]):'未知身份');};
      const self=role?revealedName(web.user?.id??'')+'（'+(ownTeam==='blue'?'蓝方':'红方')+'）':'';
      resultHeroH=resultHeroGeometry(w-20,self,(reasons[game.result!.reason]??game.result!.reason)+'。').height;
      add('label','result-hero',headline,10,ribbonY,w-20,resultHeroH,{skin:'result-hero',team:game.result!.winner??undefined,
        detail:JSON.stringify({won:game.result!.winner===ownTeam,self,reason:reasons[game.result!.reason]??game.result!.reason,teams:['blue','red'].map(team=>({team,players:game.players.filter(p=>game.revealedRoles?.[p.id]&&teamOf(game.revealedRoles[p.id]!)===team).map(p=>{const bonus=BRAWL_ROLE_REGISTRY[game.brawl?.playerStates?.[p.id]?.bonusRoleId??''];return p.seat+'号 '+p.nickname+' · '+revealedName(p.id)+(bonus?' · 附带'+bonus.skill.skillName:'');})}))})});
    }
    const resultExtra=ended&&w<=380&&!web.practice&&room.hostId===web.user?.id?11.1875:0;
    const arenaTop = ended?ribbonY+resultHeroH+134.6875+resultExtra:ribbonY + ribbonH + 4;
    const flankRows = Math.ceil(count / 2), cellH = Math.floor(cssClamp(38,v.height*.05,46)*64)/64, gap = 10;
    const avatarSize = 40;
    const flankH = flankRows * cellH + (flankRows - 1) * gap;
    const arenaH = flankH + 24, arenaInset = 9;
    const altarW = w < 360 ? 36 : cssClamp(48,w*.15,72);
    const flankW = (w - 20 - 2 * arenaInset - altarW - 8) / 2;
    const seatW = Math.min(flankW,avatarSize+5+105);
    const rightEnd = w-10-arenaInset;
    add('panel', 'arena-frame', '', 10, arenaTop, w - 20, arenaH);
    for (let index = 0; index < count; index++) {
      const member = game?.players[index] ?? room.members.find(item => item.seat === index + 1);
      const left = index % 2 === 0, row = Math.floor(index / 2);
      const px = left ? 10 + arenaInset : rightEnd - seatW;
      const py = arenaTop + 15 + row * (cellH + gap);
      const roomMember = room.members.find(item => item.id === member?.id);
      const memberView = member?.id === web.user?.id ? { ...roomMember, ...web.user, online:roomMember?.online, ready:roomMember?.ready } : roomMember;
      const revealed = game?.revealedRoles?.[member?.id ?? ''];
      const revealedBrawl=BRAWL_ROLE_REGISTRY[game.revealedBrawlRoles?.[member?.id??'']??''];
      const ballot = game?.phase === 'team_vote' && !room.settings.anonymousTeamVote ? game.teamVote?.ballots?.[member?.id ?? ''] : undefined;
          const isWinnerSeat = ended && Boolean(game?.result?.winner && revealed && teamOf(revealed) === game.result.winner);
          const micState = member?playerMicState(web,member.id):undefined;
          add('seat', member ? (game ? 'player:' : 'member:') + member.id : 'share', member?.nickname ?? '虚位以待', px, py, seatW, cellH,
            { count: index + 1, selected: Boolean(member && (selected.includes(member.id) || web.targetId === member.id)), selfPlayer: member?.id === web.user?.id, online: memberView?.online,
              micState,lineHeight:cssClamp(26,v.height*.038,32),team:revealed?teamOf(revealed):undefined,
              teamStatus: !ended && member && selected.includes(member.id) && ['proposing','discussion','team_vote','guanyin_window','mission'].includes(stage) ? (['guanyin_window','mission'].includes(stage) ? '出征' : '已选') : undefined,
              badge: isWinnerSeat ? '🏆 胜' : (!ended && member?.id === game?.captainId ? '👑 队长' : (!game && member?.id === room.hostId ? '房主' : undefined)),
              disabled:proposing&&game.captainId===web.user?.id&&!!member&&!canSelectGamePlayer(game,web.user.id,member.id),
              detail: !game ? memberView?.ready ? '已就位' : '待出发' : ballot === true ? '✓' : ballot === false ? '×' : ballot === 'abstain' ? '−' : undefined,
              image: revealedBrawl?'roles/'+revealedBrawl.artPrefix+'-160.webp':revealed ? 'roles/' + getRoleGalleryItem(revealed,assignLoyalGuardians(game!.id,game!.players,game!.revealedRoles!,game!.rulesetVersion)[member!.id],assignFemaleDemons(game!.id,game!.players,game!.revealedRoles!)[member!.id]).artPrefix + '-160.webp' : memberView?.avatarUrl ?? memberView?.wechatAvatarUrl ?? (member ? 'emblems/' + (memberView?.avatar ?? 'cards') + '.png' : undefined) });
        }
        add('altar','altar','☯',(10+arenaInset+rightEnd-altarW)/2,arenaTop + 15 + (flankH - altarW)/2,altarW,altarW,{ detail: (game?.draftTeam?.direction === 'counterclockwise' ? '⟲ 逆时针' : '⟳ 顺时针'), count: ended ? undefined : (game?.mission ?? 1) });
    const missionEligible=game?.phase==='mission'&&model.rows.some(row=>row.id==='mission-choice:success');
    const brawlDockRows=!ended?model.rows.filter(r=>r.id==='brawl-private-prompt'||r.id==='brawl:wager:toggle'):[],brawlDockExtra=brawlDockRows.length*34;
    const missionRule='—◇ '+(game?.failuresRequired===2?'需至少 2 张失败牌，任务方告失败':'只要出现 1 张失败牌，任务即失败')+' ◇—',missionRuleLines=wrapText(missionRule,w-58,t=>measureWebText(t,13,'display')+Array.from(t).length-1),missionRuleExtra=missionEligible?(missionRuleLines.length-1)*16.890625:0;const utilityExtra=!ended&&w<=360?50:0;const dockY = arenaTop + arenaH + 4, dockH = (ended?70:missionEligible?220.890625+missionRuleExtra+(web.warning?44:0):w < 360 ? 171.78125 : 154.890625)+utilityExtra+brawlDockExtra;
    add('panel','action-dock','',10,dockY,w-20,dockH);
    const panelX = 20, panelW = w - 40, panelY = dockY + 8, panelH = dockH - 76 - utilityExtra;
    if(!ended)add('panel','dock-inner','',panelX,panelY,panelW,panelH);
    if(game?.result){
      const ry=ribbonY+resultHeroH+4;
      add('panel','result-actions','',10,ry,w-20,126.6875+resultExtra,{skin:'card'});
      add('label','result-summary',game.result.winner===null?'本局不计胜负':game.result.winner==='blue'?'蓝方获胜':'红方获胜',22,ry+12,w-44,25,{skin:'text',fontSize:18,fontFace:'display',tone:'gold',align:'left'});
      add('label','result-reason',reasons[game.result.reason]??'',22,ry+42,w-44,20,{skin:'text',fontSize:13,align:'left'});
      const replayW=w<=380?(w-54)/2:110;
      if(!web.practice)add('button','openReplay','查看完整复盘',23,ry+69.6875+resultExtra/2,replayW,44,{skin:'pill',fontSize:14,weight:'700'});
      if(web.practice||room.hostId===web.user?.id)add('button','rematch',web.practice?'再演练一局':'回到仙境等待区，再开一局',web.practice?23:31+replayW,ry+69.6875,web.practice?w-46:w<=380?replayW:194,44+resultExtra,{skin:'gold-button',fontSize:14,weight:'700',primary:true});
    } else if(missionEligible&&game){
      add('label','mission-hint',missionRule,panelX+9,panelY+8,panelW-18,16.890625+missionRuleExtra,{skin:'text',fontSize:13,fontFace:'display',tone:'gold',align:'center',lines:missionRuleLines,lineHeight:16.890625,letterSpacing:1});
      const cw=(panelW-28)/2,cardY=panelY+29.890625+missionRuleExtra;
      add('choice','mission-choice:success','任务成功',panelX+9,cardY,cw,54,{skin:'mission-card',selected:web.missionChoice===true,tone:'green',detail:'诚心助道 · 愿力圆满'});
      add('choice','mission-choice:fail','任务失败',panelX+19+cw,cardY,cw,54,{skin:'mission-card',selected:web.missionChoice===false,tone:'red',detail:web.ownTeam==='blue'?'蓝方阵营不可出失败牌':'妖魔作祟 · 破坏任务'});
      if(web.warning)add('label','mission-warning',web.warning,panelX+13,cardY+112,panelW-26,36,{skin:'warning',fontSize:11,tone:'red'});
      const submit=model.rows.find(row=>row.id==='submitMission');
      add('button','submitMission',submit?.text??'确认提交任务牌',panelX+9,cardY+60+(web.warning?44:0),panelW-18,48,{skin:'dragon-button',primary:true,fontFace:'calligraphy',fontSize:cssClamp(13,w*.038,17),letterSpacing:.5,disabled:web.missionChoice===undefined});
    } else if (proposing && captain?.id === web.user?.id) {
      add('label','dock-rule',stage === 'proposing' ? '—◇ 点击头像选人 · 预选阵容后进入论道 ◇—' : '—◇ 真假论道 · 听取陈述后发起表决 ◇—',panelX+9,panelY+7,panelW-18,w<360?33.78125:16.890625);
      const directionW=cssClamp(100,w*.28,118), controlsX=panelX+9, controlsW=panelW-18;
      add('button','direction',(game?.draftTeam?.direction === 'counterclockwise' ? '逆时针' : '顺时针')+'发言',controlsX,panelY+23.890625+(w<360?14.828125:0),directionW,48,{disabled:teamDraftLocked(game)});
      add('button',stage === 'proposing' ? 'propose' : 'startTeamVote',stage === 'proposing' ? (validTeamSize?'确认阵容':'待选队员')+' ('+selected.length+'/'+sizeLabel+')' : '锁定阵容 · 发起表决', controlsX+directionW+10,panelY+23.890625+(w<360?14.828125:0),controlsW-directionW-10,48,{ primary:true,disabled:!validTeamSize||model.rows.some(r=>r.id==='brawl-public:wagerCaptain') });
    } else if(web.practice&&proposing&&captain){
      add('label','practice-captain-hint','本轮领队：'+captain.nickname,panelX+10,panelY+7,panelW-20,24,{fontSize:13});
      add('button','practiceCaptain','切换到领队 · 继续选人',panelX+10,panelY+36,panelW-20,44,{primary:true});
    } else {
      const actions=model.rows.filter(row => (row.id!=='rematch'||ended)&&['confirmRole','openVote','openMission','inspect','confirmInspection','assassinate','rematch',...(!game?['ready',...(room.hostId===web.user?.id?['start']:['practice'])]:[])].includes(row.id)).slice(0,2);
      if (actions.length) actions.forEach((action,index)=>add('button',action.id,action.text,panelX+10+index*(panelW-14)/actions.length,panelY+21,(panelW-20)/actions.length-4,48,{primary:true}));
      else add('label','dock-waiting',proposing ? '⏳ 候任静观 · 正在点将\n等待领队 '+(captain?.nickname??'')+' 钦点同行人，方案实时同步' : model.rows.find(row=>row.id==='submitted')?.text??'静候仙友完成当前操作',panelX+8,panelY+10,panelW-16,panelH-20);
    }
    brawlDockRows.forEach((r,i)=>add('button',r.id,r.text,panelX+9,panelY+panelH-brawlDockExtra-4+i*34,panelW-18,30,{skin:'pill',fontSize:11.5,selected:r.text.startsWith('✓')}));
    const utilityY=dockY+dockH-53-utilityExtra;
    add('label','dock-divider','',26,utilityY-9,w-52,1);
    const utility=game ? [...(!ended?[['role','真身'],['treasures','法宝']]:[['treasures','法宝']]),['history','取经录'],['chat','传音'],[web.practice?'practiceSeats':'guide',web.practice?'切换视角':'识妖谱'],...(!ended?[[web.practice?'exitPractice':room.hostId===web.user?.id?'endGame':'requestAbort',web.practice?'结束演练':room.hostId===web.user?.id?'结束':'申请结束']]:[])]
      : [['settings','房间设置'],['share','邀请仙友'],['chat','传音'],['friends','仙友']];
    const utilityCols=utilityExtra?3:utility.length,uw=(w-40-(utilityCols-1)*6)/utilityCols;
    utility.forEach(([id,title],index)=>add('button',id!,title!,20+index%utilityCols*(uw+6),utilityY+Math.floor(index/utilityCols)*50,uw,44,{badge:'utility',disabled:id==='treasures'&&Boolean(game&&!game.brawl&&!treasureAccess(game,room.settings.treasuresEnabled).canOpen)}));
    let publicY=dockY+dockH+10;
    for(const r of model.rows.filter(r=>r.id.startsWith('brawl-public:'))){const lines=wrapText(r.text,w-48,t=>measureWebText(t,12)),height=lines.length*18+16;add('label',r.id,r.text,16,publicY,w-32,height,{skin:'text',fontSize:12,lines,lineHeight:18,align:'left'});publicY+=height+4;}
    const historyY=(game.brawl?publicY:dockY+dockH)+16.390625;
    add('label','mission-overview-heading','五难进度 · 点击任务查看记录',12,historyY,w-24,30,{skin:'current-summary',fontSize:12});
    drawQuests(historyY+41);
    drawScore(historyY+41+questH+8);
    const maxScroll=Math.max(0,historyY+41+questH+8+scoreH+51.6875-(v.height-v.bottom));
    const scroll=Math.min(model.scroll??0,maxScroll);
    for(const node of nodes){node.fixed=false;node.y-=scroll;node.clipTop=v.top;node.clipBottom=v.height-v.bottom;}
    contentBottom=v.height-v.bottom;
    appendAlerts();
    appendBubbles();return {nodes,maxScroll,contentTop:v.top,contentBottom};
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
    for(const [id,message] of Object.entries(web.chatBubbles??{})){const seat=nodes.find(n=>n.kind==='seat'&&(n.id==='player:'+id||n.id==='member:'+id));if(!seat||seat.y<top||seat.y>bottom)continue;
      const lines=wrapText(message,148),height=lines.length*16.2+13,bw=Math.min(170,Math.max(54,...lines.map(t=>Array.from(t).length*12+22))),px=Math.max(4,Math.min(w-bw-4,seat.x+seat.width/2-bw/2)),py=Math.max(top+36,seat.y-14-height);
      add('label','room-bubble:'+id,message,px,py,bw,height,{skin:'room-chat-bubble',fontSize:12,weight:'600',lines,lineHeight:16.2,fixed:true});
    }
  }
  function appendAlerts() {
    if (web.page === 'sheet' || web.page === 'setup') return;
    const alerts = model.rows.filter(row => !(web.page==='home'&&row.id==='invitation')&&['notice', 'error', 'announcement', 'invitation'].includes(row.id));
    alerts.slice(0, 2).forEach((row, index) => add('button', row.id, row.text, pad, v.top + 48 + index * 52, full, 48, { fixed: true, lines: wrapText(row.text, full - 24).slice(0, 2) }));
  }
}
