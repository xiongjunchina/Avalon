import { brawlOrdealNote, guidePlayerConfig } from '../../../web/src/setup-roster.js';
import type { ScreenModel } from '../ui/widgets.js';
import { ALL_GALLERY_ROLES, roleNames, WUYUE_MISSIONS } from '../../../web/src/roles.js';
import { classicNineMinionNote, classicTreasureDescription, roleDescriptions, roleTreasures } from '../../../../packages/contracts/src/role-descriptions.js';
import { BRAWL_ROLE_REGISTRY, BRAWL_ORDEAL_REGISTRY, BRAWL_PLAYER_CONFIG } from '@avalon/game-core';
import { BRAWL_PHASE_NAMES, getBrawlTacticalTip } from '../../../web/src/brawl-roles.js';

export function guideGalleryRoleIds(brawlMode=false):string[]{return brawlMode?Object.keys(BRAWL_ROLE_REGISTRY).map(id=>'brawl:'+id):ALL_GALLERY_ROLES.map(role=>role.id);}

// Both the text fallback and the five-mission cards use the same public configuration.
export function brawlPlayerConfig(count:number) {
  const {blue,red,missions,twoFailHint}=guidePlayerConfig('brawl',count);
  const cfg=BRAWL_PLAYER_CONFIG[count];
  const coreBlue=count>=9?'孙悟空、唐三藏、观音菩萨':'孙悟空、唐三藏';
  const coreRed=count>=9?'红孩儿、六耳猕猴、黄眉老怪':'红孩儿、六耳猕猴';
  const drawBlue='仙佛抽 '+cfg.blueDrawCount+' 位'+(count<=6?'（不抽二郎神）':'');
  const drawRed=cfg.redDrawCount?'妖魔抽 '+cfg.redDrawCount+' 位':'妖魔无额外盲盒';
  return {
    title:count+' 人局（'+blue+'蓝 '+red+'红）',
    core:'固定出场：'+coreBlue+' ｜ '+coreRed,
    draws:'随机名额：'+drawBlue+' ｜ '+drawRed,
    missions, twoFailHint,
  };
}

function playerConfigs(mode:'classic'|'brawl') {
  return Array.from({length:8},(_,i)=>{
    const count=i+5;
    const {blue,red,blueRoles,redRoles,missions,twoFailHint}=guidePlayerConfig(mode,count);
    const title=count+' 人局（'+blue+'蓝 '+red+'红）';
    if(mode==='classic'){
      const composition=[ ...blueRoles,...redRoles ].map(role=>roleNames[role]).join('、');
      return {id:'guide:config:'+count,text:[title,composition,'五难出征人数：'+missions.map(m=>m.size).join(' / '),twoFailHint].join('\n')};
    }
    const {core,draws}=brawlPlayerConfig(count);
    return {id:'guide:config:'+count,text:[title,core,draws,'五难出征人数：'+missions.map(m=>m.size).join(' / '),twoFailHint].join('\n')};
  });
}

export function guideScreen(roleId?: string, section: 'rules'|'roles'|'config' = 'rules', art=false,guideChaptersOpen=false,galleryScroll=0,brawlMode=false,setupPlayerCount?:number): ScreenModel {
  if(brawlMode||roleId?.startsWith('brawl:'))return brawlGuideScreen(roleId,section,art,galleryScroll,guideChaptersOpen);
  const role = ALL_GALLERY_ROLES.find(item => item.id === roleId);
  if(art&&role)return {title:role.fullName,rows:[],web:{page:'sheet',background:'library',backId:'guideArtClose',underlay:{...guideScreen(undefined,section),scroll:galleryScroll},document:{kind:'art',modal:true,roleItem:role}}};
  if (role) return { title: role.fullName, portrait: role.artPrefix + '-160.webp', web: { page: 'sheet', background: 'library', backId: 'guide:roles', document:{kind:'guide-role',roleItem:role,activeTab:section} }, subtitle: role.team === 'blue' ? '取经阵营' : '妖魔阵营', rows: [
    { id: 'role-title', text: role.title }, { id: 'role-motto', text: role.motto },
    { id: 'role-story', text: role.story },
    { id: 'role-ability', text: '身份能力：' + roleDescriptions[role.role].ability },
    { id: 'role-visibility', text: '身份关联：' + roleDescriptions[role.role].visibility },
    { id: 'role-tip', text: '取经锦囊：' + roleDescriptions[role.role].tip },
    { id: 'role-treasure', text: '专属法宝：' + (setupPlayerCount ? classicTreasureDescription(role.role,setupPlayerCount) : roleTreasures[role.role]) },
    { id: 'guide:roles', text: '返回角色图鉴' },
  ] };
  return { title: '嘻游识妖谱', web: { page: 'sheet', background: 'library',document:{kind:'guide',activeTab:section,guideChaptersOpen} }, subtitle: '嘻游 · 谁是真悟空', rows: [
    { id: 'guide:win', text: '五轮取经任务，蓝方完成三次后还须躲过刺杀' },
    { id: 'guide:loss', text: '红方破坏三次任务、累计五次流局或刺中孙悟空获胜' },
    { id: 'guide:role', text: '每人私下查看身份，讨论时不要展示底牌' },
    { id: 'guide:team', text: '队长选出任务队伍，按顺时针或逆时针发言' },
    { id: 'guide:vote', text: '全员赞成、反对或弃权；赞成多于反对才通过' },
    { id: 'guide:mission', text: '任务牌局中匿名，终局公开。蓝方只能出成功；红方可出成功或失败。' },
    { id: 'guide:assassin', text: '三次成功后由红孩儿刺杀孙悟空' },
    { id: 'guide:lady', text: '房主开启提前刺杀后，完成两次实际任务，红孩儿可在点将或论道时发起。' },
    { id: 'guide:treasure', text: '8–12人法宝需房主开启，具体可用时机以本局提示为准' },
    { id: 'guide:treasureBalance', text: '8–12人局开启法宝模式时双方按角色各持专属法宝。' + classicNineMinionNote },
    { id: 'guide:treasureBlue', text: '九环锡杖查验阵营，紫竹灵签更换队长，紧箍佛印向圣僧自证' },
    { id: 'guide:treasureRed', text: '人种袋禁选队员，芭蕉扇干预任务' },
    ...WUYUE_MISSIONS.map(mission => ({ id: `mission:${mission.num}`, text: `第${mission.num}轮 · ${mission.mountain} · ${mission.title}` })),
    ...playerConfigs('classic'),
    ...ALL_GALLERY_ROLES.map(item => ({ id: `guide-role:${item.id}`, text: `${item.team === 'blue' ? '取经' : '妖魔'} · ${item.fullName}` })),
    { id: 'back', text: '返回' },
  ] };
}

function brawlGuideScreen(roleId:string|undefined,section:'rules'|'roles'|'config',art:boolean,galleryScroll:number,guideChaptersOpen=false):ScreenModel{
  const role=BRAWL_ROLE_REGISTRY[roleId?.replace(/^brawl:/,'')??''];
  if(role)return {title:role.fullName,portrait:role.artPrefix+'-160.webp',rows:[
    {id:'role-ability',text:'神魔法宝：'+role.skill.skillName+'\n'+role.skill.description},
    {id:'role-timing',text:'发动时机：'+(BRAWL_PHASE_NAMES[role.skill.triggerPhase]??role.skill.triggerPhase)+' · '+(role.skill.actionType==='passive'?'常驻被动':'整局限用 1 次')+'；具体可用目标以本局私密面板提示为准。'},
    {id:'role-tip',text:getBrawlTacticalTip(role.id)},
    {id:'guide:roles',text:'返回乱斗角色图鉴'},
  ],web:{page:'sheet',background:'library',backId:art?'guideArtClose':'guide:roles',underlay:art?{...brawlGuideScreen(undefined,'roles',false,0),scroll:galleryScroll}:undefined,document:{kind:art?'art':'guide-role',modal:art,brawlMode:true,brawlRoleId:role.id,activeTab:section}}};
  const configs = [
    {id:'guide:config:core',text:'每名神魔只用本命技能。悟空、唐僧、六耳、红孩儿必出，9–12人加观音与黄眉；其余随机抽，5–6人不抽二郎神。'},
    ...playerConfigs('brawl'),
  ];
  const rows:ScreenModel['rows']=section==='roles'?Object.values(BRAWL_ROLE_REGISTRY).map(item=>({id:'guide-role:brawl:'+item.id,text:item.name})):section==='config'?configs:[
    {id:'guide:win',text:'5–12 人、30 位神魔推理。'},
    {id:'guide:win:blue',text:'完成 3 次任务，并在终局刺杀中护住孙悟空。'},
    {id:'guide:win:red',text:'破坏 3 次任务，或由红孩儿刺中孙悟空。'},
    {id:'guide:role',text:'私下查看真身、线索与本命技能；讨论时别亮底牌。'},
    {id:'guide:design',text:'30 位神魔围绕弱技能博弈设计：主动技整局限用 1 次，不影响基本胜负规则（蓝方只出成功，红方可出成功或失败）。'},
    {id:'guide:host',text:'房主建房可开关八十一难奇劫、提前刺杀与匿名投票；开局后规则锁定。'},
    ...configs,
    {id:'guide:team',text:'队长选人论道后全员表决。赞成多于反对才通过；平票或全员弃权计 1 次流局。'},
    {id:'guide:force',text:'两流必发：每难流局 2 次后，第 3 次组队免表决直接出征。'},
    {id:'guide:mission',text:'队员匿名出牌：蓝方只能成功，红方可成功或失败。迷雾隐藏牌数，终局复盘公开。'},
    {id:'guide:wager',text:'军令状：第 2–4 难队长可亲征立状；成获私密查验，败则下难禁入队。'},
    {id:'guide:ordeals',text:'八十一难奇劫：5–6人局'+brawlOrdealNote(5)+'7–12人局'+brawlOrdealNote(7)+'仅公开当前奇劫。'},
    ...Object.values(BRAWL_ORDEAL_REGISTRY).map(ordeal=>({id:'guide:ordeal:'+ordeal.id,text:ordeal.name+'：'+ordeal.description})),
    {id:'guide:privacy',text:'局内仅公开允许的匿名战报；终局复盘解密身份、票型与出牌。'},
  ];
  return {title:'仙魔大乱斗 · 识妖谱',rows,web:{page:'sheet',background:'library',backId:'back',document:{kind:'guide',brawlMode:true,activeTab:section,guideChaptersOpen}}};
}
