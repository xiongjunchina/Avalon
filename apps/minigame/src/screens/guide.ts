import { brawlOrdealNote, guidePlayerConfig } from '../../../web/src/setup-roster.js';
import type { ScreenModel } from '../ui/widgets.js';
import { ALL_GALLERY_ROLES, roleNames, WUYUE_MISSIONS } from '../../../web/src/roles.js';
import { classicNineMinionNote, classicTreasureDescription, roleDescriptions, roleTreasures } from '../../../../packages/contracts/src/role-descriptions.js';
import { BRAWL_ROLE_REGISTRY, BRAWL_ORDEAL_REGISTRY } from '@avalon/game-core';
import { BRAWL_PHASE_NAMES, getBrawlTacticalTip } from '../../../web/src/brawl-roles.js';

export function guideGalleryRoleIds(brawlMode=false):string[]{return brawlMode?Object.keys(BRAWL_ROLE_REGISTRY).map(id=>'brawl:'+id):ALL_GALLERY_ROLES.map(role=>role.id);}

function playerConfigs(mode:'classic'|'brawl') {
  return Array.from({length:8},(_,i)=>{
    const count=i+5;
    const {blue,red,blueRoles,redRoles,missions,twoFailHint}=guidePlayerConfig(mode,count);
    const title=count+' 人局（'+blue+'蓝 '+red+'红）';
    const composition=mode==='classic'
      ? [ ...blueRoles,...redRoles ].map(role=>roleNames[role]).join('、')
      : '仙佛 '+blue+' 人 · 妖魔 '+red+' 人';
    return {id:'guide:config:'+count,text:[title,composition,'五难出征人数：'+missions.map(m=>m.size).join(' / '),twoFailHint].join('\n')};
  });
}

export function guideScreen(roleId?: string, section: 'rules'|'roles'|'config' = 'rules', art=false,guideChaptersOpen=false,galleryScroll=0,brawlMode=false,setupPlayerCount?:number): ScreenModel {
  if(brawlMode||roleId?.startsWith('brawl:'))return brawlGuideScreen(roleId,section,art,galleryScroll);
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
    { id: 'guide:mission', text: '任务牌局中匿名，终局公开。蓝方只能出成功牌。' },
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

function brawlGuideScreen(roleId:string|undefined,section:'rules'|'roles'|'config',art:boolean,galleryScroll:number):ScreenModel{
  const role=BRAWL_ROLE_REGISTRY[roleId?.replace(/^brawl:/,'')??''];
  if(role)return {title:role.fullName,portrait:role.artPrefix+'-160.webp',rows:[
    {id:'role-ability',text:'神魔法宝：'+role.skill.skillName+'\n'+role.skill.description},
    {id:'role-timing',text:'发动时机：'+(BRAWL_PHASE_NAMES[role.skill.triggerPhase]??role.skill.triggerPhase)+' · '+(role.skill.actionType==='passive'?'常驻被动':'整局限用 1 次')+'；具体可用目标以本局私密面板提示为准。'},
    {id:'role-tip',text:getBrawlTacticalTip(role.id)},
    {id:'guide:roles',text:'返回乱斗角色图鉴'},
  ],web:{page:'sheet',background:'library',backId:art?'guideArtClose':'guide:roles',underlay:art?{...brawlGuideScreen(undefined,'roles',false,0),scroll:galleryScroll}:undefined,document:{kind:art?'art':'guide-role',modal:art,brawlMode:true,brawlRoleId:role.id,activeTab:section}}};
  const rows:ScreenModel['rows']=section==='roles'?Object.values(BRAWL_ROLE_REGISTRY).map(item=>({id:'guide-role:brawl:'+item.id,text:item.name})):section==='config'?[
    {id:'guide:config:core',text:'每位神魔只使用本命技能。孙悟空、唐三藏、六耳猕猴和红孩儿固定登场，9–12 人再加入观音菩萨与黄眉老怪。其余席位随机抽取，5–6 人局不抽二郎神。'},
    ...playerConfigs('brawl'),
    {id:'guide:config:extra',text:'新开乱斗局白龙马为【化龙出渊】：论道或表决阶段（未入队且未被禁选）可请下 1 名非队长队员并由自己顶替，清空选票重新表决且不加流局。旧局沿用原【龙马负重】规则。'},
  ]:[
    {id:'guide:win',text:'仙魔大乱斗：5–12 位玩家，30 位西游神魔参与隐藏身份推理。蓝方完成三次取经任务，并护住孙悟空躲过红孩儿终局刺杀获胜；红方破坏三次任务或刺中孙悟空获胜。'},
    {id:'guide:role',text:'每人私下查看真身、开局线索及本命技能。技能的可用时机、合法目标和回执只在本人私密面板显示，讨论时请勿展示底牌。'},
    {id:'guide:preferences',text:'心仪选角开启后可私选最多 5 位神魔，不保证命中。好友欢乐局中志愿会影响阵营概率。认真推理局先随机分阵营并保留连色保护，再在同阵营内匹配志愿。'},
    {id:'guide:team',text:'队长按当前任务人数选人并进入论道，之后发起全员组队表决。准行票多于封驳票才通过；平票或全员旁观记一次流局。'},
    {id:'guide:force',text:'两流必发：每难累计两次流局后，第三次组队进入论道，领队确认后跳过组队表决直接出征。法宝造成的撤队按相应规则处理。'},
    {id:'guide:mission',text:'只有出征队员匿名提交任务牌。蓝方只能提交成功，红方可提交成功或失败。神魔法宝可能调整最终结果；混沌迷雾会隐藏本难具体牌数，终局复盘还原。'},
    {id:'guide:wager',text:'军令状：第 2–4 难队长可在提名时自愿亲征立状。成功后获私密阵营查验，整局最多兑现一次；失败则下难禁止入队。具体资格和目标以本局提示为准。'},
    {id:'guide:ordeals',text:'八十一难奇劫由房主开局前选择。开启后，5–6 人局'+brawlOrdealNote(5)+'7–12 人局'+brawlOrdealNote(7)+'当前奇劫公开，未来奇劫不提前展示。'},
    ...Object.values(BRAWL_ORDEAL_REGISTRY).map(ordeal=>({id:'guide:ordeal:'+ordeal.id,text:ordeal.name+'：'+ordeal.description})),
    {id:'guide:privacy',text:'实时公屏只展示规则允许的匿名宣告；法宝底牌、线索及查验结果仍保密。终局复盘公开真实身份、组队票、任务牌与完整斗法时间线。'},
  ];
  return {title:'仙魔大乱斗 · 识妖谱',rows,web:{page:'sheet',background:'library',backId:'back',document:{kind:'guide',brawlMode:true,activeTab:section}}};
}
