import { Rejudge } from './Rejudge';
import { PreferenceModeField } from './PreferenceModeField';
import {useState,type CSSProperties,type ReactNode} from 'react';
import {defaultAnonymousTeamVote,type Settings} from '@avalon/contracts';
import {BRAWL_ROLE_REGISTRY} from '@avalon/game-core';
import {assetUrl} from './deployment';
import {Modal} from './Modal';
import {RoomCreationAccess,type CreationAccess} from './RoomAccess';
import {brawlOrdealNote,buildSetupRoster,type SetupRosterItem} from './setup-roster';
import {classicNineMinionNote,classicTreasureDescription,roleDescriptions} from '../../../packages/contracts/src/role-descriptions.js';

export type SetupTab='rules'|'roster';
export interface SetupPageProps {
  settings:Settings;busy:boolean;access:CreationAccess;tab:SetupTab;soundControl:ReactNode;
  onTabChange:(tab:SetupTab)=>void;onChange:(patch:Partial<Settings>)=>void;onReplaceSettings:(settings:Settings)=>void;
  onAccessChange:(access:CreationAccess)=>void;onCreate:()=>void;onPractice:()=>void;onBack:()=>void;onGuide:()=>void;
}
function SetupRoleDetail({item,playerCount,onClose}:{item:SetupRosterItem;playerCount:number;onClose:()=>void}){
  const brawl=item.brawlRoleId?BRAWL_ROLE_REGISTRY[item.brawlRoleId]:undefined;
  const classic=item.role?roleDescriptions[item.role]:undefined;
  return <Modal label={`${item.name}技能说明`} scene="library" onClose={onClose}>
    <section className="table-modal-sheet setup-c-role-detail">
      <header><h2>{item.name}</h2><button type="button" className="secondary" onClick={onClose}>关闭</button></header>
      {item.artPrefix&&<img src={assetUrl(`/art/roles/${item.artPrefix}-640.webp?v=brawl-art-v3`)} alt={item.name} width={640} height={640}/>}
      {brawl?<><h3>{brawl.skill.skillName}</h3><p>{brawl.skill.description}</p></>:classic?<><h3>角色能力</h3><p>{classic.ability}</p><h3>身份视野</h3><p>{classic.visibility}</p><h3>心法建议</h3><p>{classic.tip}</p><h3>专属法宝</h3><p>{classicTreasureDescription(item.role!,playerCount)}</p></>:null}
    </section>
  </Modal>;
}
export function SetupPage({settings,busy,access,tab,soundControl,onTabChange,onChange,onReplaceSettings,onAccessChange,onCreate,onPractice,onBack,onGuide}:SetupPageProps){
  const [drilling,setDrilling]=useState(false);
  const [inspected,setInspected]=useState<SetupRosterItem|null>(null);
  const roster=buildSetupRoster(settings),brawl=Boolean(settings.brawlModeEnabled);
  const invalidPassword=typeof access.password==='string'&&(access.password.length<4||access.password.length>8);
  const controls:ReadonlyArray<{key:keyof Settings;label:string;short?:string;note?:string;available?:boolean;critical?:boolean}>=brawl?[
    {key:'anonymousTeamVote',label:'匿名组队投票',critical:true},{key:'earlyAssassinationEnabled',label:'提前刺杀',critical:true},
    {key:'autoRevealRoleEnabled',label:'倒计时后亮明真身',short:'倒计时亮真身'},
    {key:'brawlOrdealsEnabled',label:'八十一难奇劫'},
  ]:[
    {key:'anonymousTeamVote',label:'匿名组队投票',critical:true},{key:'earlyAssassinationEnabled',label:'提前刺杀',critical:true},
    {key:'autoRevealRoleEnabled',label:'倒计时后亮明真身',short:'倒计时亮真身'},
    {key:'treasuresEnabled',label:'专属法宝',note:'8–12人可用',available:settings.playerCount>=8},
  ];
  function mode(enabled:boolean){onChange(enabled?{brawlModeEnabled:true,brawlOrdealsEnabled:true,treasuresEnabled:false,guardianPerksEnabled:false,rolePreferenceEnabled:false,brawlPhantomVisionEnabled:false}:{brawlModeEnabled:false,brawlOrdealsEnabled:false,brawlPhantomVisionEnabled:false,rolePreferenceEnabled:false,guardianPerksEnabled:false});}
  return <section className="setup-c" aria-label="创建房间">
    <header className="setup-c-nav"><button type="button" className="setup-c-back" aria-label="返回首页" onClick={onBack}>‹</button><h1>开启{brawl?'乱斗':''}{settings.voiceChatEnabled?'语音房':'常规房'}</h1><div className="setup-c-tools">{soundControl}<button type="button" onClick={onGuide}>规则</button></div></header>
    <div className="setup-c-segments" role="radiogroup" aria-label="玩法模式选择"><button type="button" role="radio" aria-checked={!brawl} onClick={()=>mode(false)}>经典模式</button><button type="button" role="radio" aria-checked={brawl} onClick={()=>mode(true)}>仙魔大乱斗</button></div>
    <div className="setup-c-segments" role="radiogroup" aria-label="房间类型选择"><button type="button" role="radio" aria-checked={!settings.voiceChatEnabled} onClick={()=>onChange({voiceChatEnabled:false})}>线下常规房</button><button type="button" role="radio" aria-checked={settings.voiceChatEnabled} onClick={()=>onChange({voiceChatEnabled:true})}>远端语音房</button></div>
    <section className="setup-c-count"><div><h2>玩家人数</h2><span className="setup-c-team-counts" aria-label={`蓝方 ${roster.blue.total} 人，红方 ${roster.red.total} 人`}><span className="setup-c-team-blue">蓝方 <strong>{roster.blue.total}</strong></span><span className="setup-c-team-separator" aria-hidden="true">·</span><span className="setup-c-team-red">红方 <strong>{roster.red.total}</strong></span></span></div><div role="radiogroup" aria-label="选择游戏人数">{[5,6,7,8,9,10,11,12].map(n=><button key={n} type="button" role="radio" aria-checked={settings.playerCount===n} onClick={()=>onChange({playerCount:n,anonymousTeamVote:defaultAnonymousTeamVote(n)})}>{n}</button>)}</div></section>
    <div className="setup-c-actions"><button type="button" className="setup-c-create" disabled={busy||invalidPassword} onClick={onCreate}>{busy?'正在开启…':'开启'+(brawl?'乱斗':'')+(settings.voiceChatEnabled?'语音房':'常规房')}</button><button type="button" className="setup-c-practice" disabled={busy} onClick={onPractice}>单人试玩</button></div>
    {invalidPassword&&<p role="alert" className="setup-c-password-hint">房间密码需4–8位，请在“房号与密码”中补全后开房。</p>}
    <div className="setup-c-tabs" role="tablist" aria-label="建房配置"><button type="button" role="tab" id="setup-c-rules-tab" aria-controls="setup-c-rules" aria-selected={tab==='rules'} onClick={()=>onTabChange('rules')}>规则设置</button><button type="button" role="tab" id="setup-c-roster-tab" aria-controls="setup-c-roster" aria-selected={tab==='roster'} onClick={()=>onTabChange('roster')}>阵容配置 · {settings.playerCount}人</button></div>
    <div className="setup-c-tabpanel" id="setup-c-rules" role="tabpanel" aria-labelledby="setup-c-rules-tab" hidden={tab!=='rules'}>
      <section className="setup-c-card setup-c-rule-card"><header><h2>对局规则</h2><span>常用设置直接调整</span></header>
        <div className="setup-c-select"><label htmlFor="setup-c-captain">队长分配</label><span className="setup-c-select-field"><select id="setup-c-captain" value={settings.captainMode} onChange={e=>onChange({captainMode:e.target.value as Settings['captainMode']})}><option value="seat_order">按座位循环</option><option value="random_order">开局打乱一次，整局循环</option></select></span></div>
        {!brawl&&<div className="setup-c-select"><label htmlFor="setup-c-rejections">流局计数</label><span className="setup-c-select-field"><select id="setup-c-rejections" value={settings.rejectionScope} onChange={e=>onChange({rejectionScope:e.target.value as Settings['rejectionScope']})}><option value="game">全局累计，5次判负</option><option value="mission">单次任务累计，5次判负</option></select></span></div>}
        {settings.voiceChatEnabled&&<div className="setup-c-select"><label htmlFor="setup-c-discussion">论道交流</label><span className="setup-c-select-field"><select id="setup-c-discussion" value={settings.discussionMode} onChange={e=>onChange({discussionMode:e.target.value as Settings['discussionMode']})}><option value="free">全员自由讨论</option><option value="ordered">麦序论道（按队长方向依次发言）</option></select></span></div>}
        <div className="setup-c-switches">{controls.map(c=><label className="setup-c-toggle" key={c.key}><span style={c.critical?{color:'#b91c1c',fontWeight:700}:undefined}>{c.short??c.label}{c.note&&<small>{c.note}</small>}</span><input type="checkbox" role="switch" aria-label={c.label} checked={c.available!==false&&Boolean(settings[c.key])} disabled={c.available===false} onChange={e=>onChange({[c.key]:e.target.checked})}/></label>)}</div>
        <PreferenceModeField compact id="setup-c-preference" settings={settings} onChange={onChange}/>
        {!brawl&&settings.playerCount===9&&settings.treasuresEnabled&&<p className="setup-c-rule-note">{classicNineMinionNote}</p>}
        {brawl&&<p className="setup-c-rule-note">每难两流必发，第2–4难队长亲征可立军令状。{settings.brawlOrdealsEnabled&&brawlOrdealNote(settings.playerCount)}</p>}
      </section>
      <RoomCreationAccess compact value={access} onChange={onAccessChange} onSettings={onReplaceSettings}/>
      <button type="button" className="setup-c-guide" onClick={()=>setDrilling(true)}>重判这一难 · 3 道推理题 <span>›</span></button>
      <p className="setup-c-voice-note">{settings.voiceChatEnabled?'网页语音需全员使用网页版，与微信语音不互通。':'普通房不启用内置语音，可同桌交流或自行通话。'}</p>
    </div>
    {tab==='roster'&&<section className="setup-c-tabpanel setup-c-roster" id="setup-c-roster" role="tabpanel" aria-labelledby="setup-c-roster-tab">
      {([roster.blue,roster.red] as const).map(group=><section className={`setup-c-card setup-c-faction is-${group.camp}`} key={group.camp}><header><h2>{group.camp==='blue'?'蓝方 · 取经正果':'红方 · 群妖乱道'}</h2><span>{group.total}人</span></header><div className="setup-c-role-grid" style={{'--role-count':group.items.length} as CSSProperties}>{group.items.map(item=>item.pending?<div className="setup-c-role-item is-pending" key={item.key}><span className="setup-c-mystery">?</span><strong>待分配 ×{item.count}</strong></div>:<button type="button" className="setup-c-role-item" key={item.key} aria-label={`${item.name}，查看技能`} onClick={()=>setInspected(item)}>{item.artPrefix&&<img src={assetUrl(`/art/roles/${item.artPrefix}-160.webp?v=audit1`)} alt="" width={160} height={160}/>}<strong>{item.name}{item.count>1&&<span> ×{item.count}</span>}</strong></button>)}</div></section>)}
      <div className="setup-c-roster-notes"><p className="setup-c-roster-note">{roster.note}</p></div>
      <button type="button" className="setup-c-guide" onClick={onGuide}>{brawl?'查看30位仙魔图鉴与规则':'查看角色图鉴与规则'} <span>›</span></button>
    </section>}
    {drilling&&<Rejudge onClose={()=>setDrilling(false)}/>}
    {inspected&&<SetupRoleDetail item={inspected} playerCount={settings.playerCount} onClose={()=>setInspected(null)}/>}
  </section>;
}
