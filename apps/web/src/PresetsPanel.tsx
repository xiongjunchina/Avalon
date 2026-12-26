import { PreferenceModeField } from './PreferenceModeField';
import { useEffect, useState } from 'react';
import { defaultSettings, defaultBrawlSettings, defaultAnonymousTeamVote, type Settings, type SettingPreset } from '@avalon/contracts';
import { settingsText } from './settings-summary';
import { brawlOrdealNote } from './setup-roster';
import { classicNineMinionNote } from '../../../packages/contracts/src/role-descriptions.js';
export { settingsText } from './settings-summary';
import { api, describe } from './api';
import { Modal } from './Modal';
import { RoomVoiceHint } from './RoomVoiceHint';

export function SettingsFields({settings,onChange,prefix='room',setupDetails=false,gameStarted=false}:{settings:Settings;onChange:(patch:Partial<Settings>)=>void;prefix?:string;setupDetails?:boolean;gameStarted?:boolean}) {
  const isBrawl = Boolean(settings.brawlModeEnabled);
  return <>
    {!setupDetails && <>
    <fieldset className="game-mode-field" style={{ marginBottom: '12px' }}>
      <legend style={{ fontWeight: 600 }}>玩法模式</legend>
      <div className="mode-toggle-group">
        <button
          type="button"
          className={!isBrawl ? 'primary' : 'secondary'}
          onClick={() => onChange({
            brawlModeEnabled: false,
            brawlOrdealsEnabled: false,
            brawlPhantomVisionEnabled: false,
            rolePreferenceEnabled: false,
            guardianPerksEnabled: false,
          })}
        >
          📜 经典模式
        </button>
        <button
          type="button"
          className={isBrawl ? 'primary' : 'secondary'}
          onClick={() => onChange({
            brawlModeEnabled: true,
            brawlOrdealsEnabled: true,
            brawlPhantomVisionEnabled: false,
            treasuresEnabled: false,
            guardianPerksEnabled: false,
          })}
        >
          ⚔️ 仙魔大乱斗
        </button>
      </div>
    </fieldset>

    <fieldset className="player-count-field"><legend>对局人数</legend><div className="count-medallions">{[5,6,7,8,9,10,11,12].map(n=><label key={n}><input type="radio" name={`${prefix}-count`} value={n} checked={settings.playerCount===n} onChange={()=>onChange({playerCount:n,anonymousTeamVote:defaultAnonymousTeamVote(n)})}/><span>{n}<small className="sr-only">人</small></span></label>)}</div></fieldset>
    <label htmlFor={`${prefix}-voice`}>房间类型</label><select id={`${prefix}-voice`} value={settings.voiceChatEnabled ? 'voice' : 'regular'} onChange={e=>onChange({voiceChatEnabled: e.target.value === 'voice',discussionMode:'free'})}><option value="regular">普通房（线下或自行通话）</option><option value="voice">语音房（同端互通）</option></select>
    </>}
    <RoomVoiceHint enabled={settings.voiceChatEnabled} />
    {settings.voiceChatEnabled && (
      <>
        <label htmlFor={`${prefix}-discussion`}>论道交流</label>
        <select
          id={`${prefix}-discussion`}
          value={settings.discussionMode}
          onChange={e => onChange({ discussionMode: e.target.value as Settings['discussionMode'] })}
        >
          <option value="free">全员自由讨论</option>
          <option value="ordered">麦序论道（按队长方向依次发言）</option>
        </select>
      </>
    )}
    <label htmlFor={`${prefix}-captain`}>队长分配</label><select id={`${prefix}-captain`} value={settings.captainMode} onChange={e=>onChange({captainMode:e.target.value as Settings['captainMode']})}><option value="seat_order">按座位循环</option><option value="random_order">开局打乱一次，整局循环</option></select>

    {!isBrawl ? (
      <>
        <label htmlFor={`${prefix}-rejections`}>流局计数</label><select id={`${prefix}-rejections`} value={settings.rejectionScope} onChange={e=>onChange({rejectionScope:e.target.value as Settings['rejectionScope']})}><option value="game">全局累计，5 次判负</option><option value="mission">单次任务累计，5 次判负</option></select>
        {([['anonymousTeamVote','匿名组队投票'],['earlyAssassinationEnabled','提前刺杀'],['autoRevealRoleEnabled','倒计时后亮明真身'],['treasuresEnabled','专属法宝（8-12人专属）']] as const).map(([key,label])=><div className="check" key={key}><label htmlFor={`${prefix}-${key}`}>{label}</label><input id={`${prefix}-${key}`} type="checkbox" checked={Boolean(settings[key])} onChange={e=>onChange({[key]:e.target.checked})}/></div>)}
        {settings.treasuresEnabled && <p className="hint">{settings.playerCount < 8 ? '专属法宝仅在 8–12 人局生效。' : settings.playerCount===9 && !gameStarted ? classicNineMinionNote : '8–12 人局中双方按角色保留专属法宝。'}</p>}
      </>
    ) : (
      <>
        {([
          ['anonymousTeamVote', '匿名组队投票'],
          ['earlyAssassinationEnabled', '提前刺杀'],
          ['autoRevealRoleEnabled', '倒计时后亮明真身'],
          ['brawlOrdealsEnabled', '八十一难奇劫'],
        ] as const).map(([key,label])=><div className="check" key={key}><label htmlFor={`${prefix}-${key}`}>{label}</label><input id={`${prefix}-${key}`} type="checkbox" checked={Boolean(settings[key])} onChange={e=>onChange({[key]:e.target.checked})}/></div>)}
        <PreferenceModeField id={prefix+'-preference'} settings={settings} onChange={onChange}/>
        <p className="hint" style={{ color: '#92400e', fontWeight: 600 }}>每难两流必发，流局 2 次后第 3 轮跳过表决，强制发车。第 2~4 难队长亲征可立军令状。5–8 人局固定 4 位核心，9–12 人局固定 6 位核心。
          {!gameStarted && <>每位角色只使用自己的本命技能。{settings.playerCount<=6&&'5–6 人局不抽二郎神。'}{settings.brawlOrdealsEnabled&&brawlOrdealNote(settings.playerCount)}</>}
        </p>
      </>
    )}
  </>;
}

export function PresetsPanel({currentSettings,disabled=false,canApply=false,onApply}:{currentSettings?:Settings;disabled?:boolean;canApply?:boolean;onApply?:(s:Settings)=>void}) {
  const [presets,setPresets]=useState<SettingPreset[]>([]),[settings,setSettings]=useState<Settings>(defaultSettings);
  const [name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [loading,setLoading]=useState(true),[retry,setRetry]=useState(0);
  const [editorOpen,setEditorOpen]=useState(false);
  useEffect(()=>{let active=true;setLoading(true);api<{presets:SettingPreset[]}>('/me/presets').then(r=>{if(active){setPresets(r.presets);setError('');}}).catch(e=>{if(active)setError(describe(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[retry]);
  const locked=busy||disabled||loading;
  const inAccount=!currentSettings;
  async function run(action:()=>Promise<void>) {setBusy(true);setError('');setNotice('');try{await action();}catch(e){setError(describe(e));}finally{setBusy(false);}}
  return <div className="presets">
    {inAccount&&<div className="account-section-heading"><h2>常用设置</h2><p>把喜欢的玩法存好，下次开房直接应用。</p></div>}
    <p className="hint">最多 10 个；同名保存会更新原预设。只保存玩法，不包含房间、成员或接纳开关。</p>
    {error&&!editorOpen&&<p role="alert" className="error">{error}<button className="secondary" onClick={()=>setRetry(n=>n+1)}>重新读取预设</button></p>}
    {notice&&<p className="notice" role="status">{notice}</p>}
    <button type="button" className="secondary preset-new-button" disabled={locked} onClick={()=>{setName('');setSettings(defaultSettings);setError('');setEditorOpen(true);}}>{currentSettings?'保存当前房间为预设':'新建常用设置'}</button>
    {loading?(inAccount?<div className="history-loading" role="status" aria-label="正在读取预设"><span/><span/></div>:<p role="status">正在读取预设…</p>):presets.length===0?(inAccount?<p className="empty-state">还没有常用设置。点击上方按钮，保存你喜欢的人数和玩法。</p>:<p className="muted">还没有常用设置。</p>):<ul className="preset-list">{presets.map(p=><li key={p.id}><h3>{p.name}</h3><p className="hint">{settingsText(p.settings)}</p><div className="action-pair">
      {currentSettings?<button className="secondary" disabled={locked||!canApply} onClick={()=>onApply?.(p.settings)}><span>应用 {p.name}</span></button>:<button className="secondary" disabled={locked} onClick={()=>{setName(p.name);setSettings(p.settings);setError('');setEditorOpen(true);}}><span>编辑 {p.name}</span></button>}
      <button className="text-button" disabled={locked} onClick={()=>void run(async()=>{await api(`/me/presets/${p.id}`,undefined,'DELETE');setPresets(list=>list.filter(x=>x.id!==p.id));setNotice(`已删除“${p.name}”，房间设置不受影响。`);})}><span>删除 {p.name}</span></button>
    </div></li>)}</ul>}
    <p className="hint">应用预设需要房主在等待区操作，并会清除全员准备；人数不足以容纳现有座位时不能应用。</p>
    {editorOpen&&<Modal label="编辑常用设置" scene="library" onClose={()=>{if(!busy)setEditorOpen(false);}}>
      <section className={`table-modal-sheet flow-editor-sheet${inAccount?' account-editor':''}`}>
        <header className="table-modal-head"><strong>{currentSettings?'保存房间预设':'编辑常用设置'}</strong><button type="button" className="secondary tool-pill" disabled={busy} onClick={()=>setEditorOpen(false)}>取消</button></header>
        <form id="preset-editor-form" className="preset-form flow-scroll-body" onSubmit={e=>{e.preventDefault();if(locked||!name.trim())return;void run(async()=>{const {preset}=await api<{preset:SettingPreset}>('/me/presets',{name:name.trim(),settings:currentSettings??settings});setPresets(p=>[preset,...p.filter(x=>x.id!==preset.id)]);setName('');setNotice(`已保存“${preset.name}”。`);setEditorOpen(false);});}}>
          <fieldset disabled={locked}><legend className="sr-only">保存常用设置</legend>
            <label htmlFor="preset-name">预设名称</label><input id="preset-name" value={name} onChange={e=>setName(e.target.value)} maxLength={24} required placeholder="例如：八人法宝局 / 十人乱斗局"/>
            {currentSettings?<p className="hint">将保存：{settingsText(currentSettings)}</p>:<SettingsFields prefix="preset" settings={settings} onChange={patch=>setSettings(s=>({...s,...patch}))}/>}
          </fieldset>
        </form>
        <footer className="flow-fixed-actions">{error&&<p className="error" role="alert">{error}</p>}<button type="submit" form="preset-editor-form" disabled={locked||!name.trim()}>{busy?'正在保存…':currentSettings?'保存当前房间设置':'保存预设'}</button></footer>
      </section>
    </Modal>}
  </div>;
}
