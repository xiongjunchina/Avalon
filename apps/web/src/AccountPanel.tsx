import {webVersion} from '../../../packages/contracts/src/build-version';
import { BackButton } from './BackButton';
import {ADMIN_QQ} from './account-support';
import { assetUrl } from './deployment';
import { BattleHistory } from './BattleRound';
import { BrawlReplayTimeline } from './BrawlReplayTimeline';
import { brawlActionLabel, brawlReplaySkills } from './brawl-replay-labels';
import { Modal } from './Modal';
import { useEffect, useRef, useState } from 'react';
import type { Avatar, User, Statistics, Score, HistoryPage, GameSummary, Replay, GameResult } from '@avalon/contracts';
import { assignFemaleDemons, assignLoyalGuardians, BRAWL_ROLE_REGISTRY } from '@avalon/game-core';
import { formatRoleName, getRoleGalleryItem, roleNames } from './roles';
import { RolePortrait } from './RolePortrait';
import { api, describe } from './api';
import { PROFILE_CONTENT_SAFETY_NOTICE } from './content-safety-copy';
import { PresetsPanel, settingsText } from './PresetsPanel';
import { Emblem, PlayerAvatar, roleTeam } from './Heraldry';
import { AVATAR_CATEGORIES, BUILTIN_AVATARS, builtinAvatarFor, findBuiltinAvatar, type AvatarCategoryId } from './avatar-catalog';
import { SoundControls } from './SoundSettings';
import { usePageSound } from './audio-interactions';
import {AccountRecovery} from './AccountRecovery';
import {AccountPrivacy} from './AccountPrivacy';

const reasons:Record<GameResult['reason'],string>={three_failures:'三次取经任务失败',five_rejections:'五次组队未通过',merlin_found:'红孩儿刺中孙悟空',merlin_survived:'孙悟空躲过刺杀',early_merlin_found:'提前刺杀命中孙悟空',early_merlin_survived:'提前刺杀未命中孙悟空',unanimous_abort:'在线成员一致同意中断',host_ended:'房主结束游戏',offline_timeout:'全员离线超过 24 小时'};
const date=(s:string)=>new Date(s).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
export const rate=(s:Score)=>s.winRate===null?'—':`${Math.round(s.winRate*100)}%`;
const outcome=(g:GameSummary)=>g.result.winner===null?'中断':g.result.winner===g.self.team?'胜利':'失败';
const outcomeKind=(g:GameSummary)=>g.result.winner===null?'aborted':g.result.winner===g.self.team?'victory':'defeat';

export function HistoryRoster({replay:g}:{replay:Replay}) {
  const isBrawl = Boolean(g.brawlRoles && Object.keys(g.brawlRoles).length > 0);
  const guardians = isBrawl ? {} : assignLoyalGuardians(g.id,g.players,g.roles,g.rulesetVersion);
  const demons = isBrawl ? {} : assignFemaleDemons(g.id,g.players,g.roles);
  return <ul className="history-roster" aria-label="本局全员角色">{[...g.players].sort((a,b)=>a.seat-b.seat).map(p=>{
    const role=g.roles[p.id],team=roleTeam(role),self=p.seat===g.self.seat;
    const brawlRoleId = g.brawlRoles?.[p.id];
    const brawlRoleDef = brawlRoleId ? BRAWL_ROLE_REGISTRY[brawlRoleId] : undefined;
    const skills = brawlReplaySkills(brawlRoleId, g.brawlBonusRoles?.[p.id]);
    const roleTitle = brawlRoleDef ? brawlRoleDef.name : formatRoleName(role,guardians[p.id],demons[p.id]);
    const roleDisplayName = brawlRoleDef ? brawlRoleDef.name : getRoleGalleryItem(role,guardians[p.id],demons[p.id]).name;
    const roleCamp = brawlRoleDef ? (brawlRoleDef.camp === 'blue' ? '蓝方' : '红方') : (team==='blue'?'蓝方':'红方');
    const roleCampClass = brawlRoleDef ? (brawlRoleDef.camp === 'blue' ? 'team-blue' : 'team-red') : `team-${team}`;
    return <li key={p.id} className={self?'is-self':undefined} data-with-skills={skills.length > 0 || undefined}>
      {brawlRoleDef ? (
        <img src={assetUrl(`/art/roles/${brawlRoleDef.artPrefix}-160.webp?v=brawl-art-v3`)} alt={brawlRoleDef.name} className="role-portrait portrait-mini" style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover' }} />
      ) : (
        <RolePortrait role={role} loyalGuardian={guardians[p.id]} femaleDemon={demons[p.id]} size="mini"/>
      )}
      <div><span className="roster-player"><b>{p.seat}</b><span title={p.nickname}>{p.nickname}</span>{self&&<small>我</small>}</span>
        <strong className={`roster-role ${roleCampClass}`} title={roleTitle}>{roleDisplayName}<span> · {roleCamp}</span></strong>
        </div>
      {skills.length > 0 && <div className="roster-skills">{skills.map(line=><small key={line}>{line}</small>)}</div>}
    </li>;
  })}</ul>;
}

function HistoryPlayers({id,requested}:{id:string;requested:boolean}) {
  const [replay,setReplay]=useState<Replay|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!requested)return;
    let active=true;setError('');
    api<Replay>(`/games/${id}/replay`).then(r=>{if(active)setReplay(r);}).catch(e=>{if(active)setError(describe(e));});
    return()=>{active=false;};
  },[id,requested,retry]);
  return error?<div className="roster-error" role="alert"><p>{error}</p><button type="button" className="secondary" onClick={()=>setRetry(n=>n+1)}>重新读取角色</button></div>
    :replay?<HistoryRoster replay={replay}/>:<div className="roster-skeleton" role="status" aria-label="正在读取全员角色"><span/><span/><span/><span/></div>;
}

export function HistoryGameCard({game:g,onReplay}:{game:GameSummary;onReplay:(id:string)=>void}) {
  const [requested,setRequested]=useState(false);
  const roleName = g.self.brawlRoleName || roleNames[g.self.role];
  return <article className={`history-card result-${outcomeKind(g)}`} aria-label={`${outcome(g)}，${g.playerCount} 人局`}>
    <div className="history-card-heading"><h3 className="history-outcome">{outcomeKind(g)==='victory'&&<Emblem kind="crown"/>}{outcome(g)}</h3><span className="history-table-size">{g.playerCount} 人局</span><time dateTime={g.endedAt}>{date(g.endedAt)}</time></div>
    <p className="history-card-role"><strong>{roleName}</strong><span>{g.self.team==='blue'?'蓝方':'红方'}{g.favorite?' · 已收藏':''}</span></p>
    <p className="history-card-reason">{reasons[g.result.reason]}</p>
    <div className="history-card-actions"><button type="button" className="secondary history-replay-button" aria-label={`查看${date(g.endedAt)}的对局复盘`} onClick={()=>onReplay(g.id)}>查看复盘 <span aria-hidden="true">→</span></button>
      <details className="history-game-details" onToggle={e=>{if(e.currentTarget.open)setRequested(true);}}><summary>全员角色 <span>{g.playerCount} 人</span></summary><HistoryPlayers id={g.id} requested={requested}/></details>
    </div>
  </article>;
}

async function cropImageToSquareDataUrl(file: File, size = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('解析图片格式失败'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('浏览器不支持画布裁剪'));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = Math.floor((img.width - side) / 2);
        const sy = Math.floor((img.height - side) / 2);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        let dataUrl = canvas.toDataURL('image/webp', 0.82);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function StatisticsView({stats}:{stats:Statistics}) {
  return <>
    <div className="stat-grid" aria-label="我的战绩"><div><strong>{stats.completed}</strong><span>完成对局</span></div><div><strong>{stats.wins}</strong><span>胜利</span></div><div><strong>{stats.losses}</strong><span>失败</span></div><div><strong>{rate(stats)}</strong><span>总胜率</span></div></div>
    <p className="hint">另 {stats.aborted} 局中断不计胜负；提前刺杀按终局胜方统计。</p>
    <section className="stats-section" aria-labelledby="faction-stats-title">
      <div className="ornament-heading"><div><h2 id="faction-stats-title">阵营战绩</h2></div></div>
      <div className="faction-grid">{(['blue','red'] as const).map(team=>{const s=stats.byTeam[team];return <article className={`faction-card allegiance-${team}`} key={team} aria-label={`${team==='blue'?'蓝方':'红方'}战绩`}>
        <Emblem kind={team}/><p className="faction-motto">{team==='blue'?'取经正果':'群妖乱道'}</p><h3>{team==='blue'?'蓝方阵营':'红方阵营'}</h3>
        <div className="faction-rate"><strong>{rate(s)}</strong><span>胜率</span></div>
        <dl className="score-pair"><div><dt>胜利</dt><dd>{s.wins}</dd></div><div><dt>失败</dt><dd>{s.losses}</dd></div></dl>
        <p className="card-foot">{s.completed} 局完成 · {s.aborted} 局中断</p>
      </article>;})}</div>
    </section>
    {Object.keys(stats.byBrawlRole??{}).length>0&&<section className="stats-section" aria-labelledby="brawl-role-stats-title">
      <div className="ornament-heading"><div><h2 id="brawl-role-stats-title">乱斗角色战绩</h2></div></div>
      <div className="role-grid">{Object.entries(stats.byBrawlRole!).map(([id,s])=>{const role=BRAWL_ROLE_REGISTRY[id],label=role?.name??'未知乱斗角色',team=role?.camp;return <article key={id} className={`role-card${team?' allegiance-'+team:''}`} aria-label={`${label}战绩`}>
        {team&&<span className="role-team">{team==='blue'?'蓝方':'红方'}</span>}
        {role&&<span className={`role-portrait portrait-tile allegiance-${team}`}><img src={assetUrl(`/art/roles/${role.artPrefix}-160.webp?v=brawl-art-v3`)} width="160" height="160" alt={label} loading="lazy" decoding="async"/></span>}
        <h3>{label}</h3><p className="role-rate"><strong>{rate(s)}</strong><span>胜率</span></p>
        <p className="role-record"><span>{s.wins} 胜</span><span>{s.losses} 负</span></p><p className="card-foot">{s.completed} 局完成 · {s.aborted} 局中断</p>
      </article>;})}</div>
    </section>}
    <section className="stats-section" aria-labelledby="role-stats-title">
      <div className="ornament-heading"><div><h2 id="role-stats-title">{stats.byBrawlRole?'经典角色战绩':'角色战绩'}</h2></div></div>
      <div className="role-grid">{Object.entries(roleNames).map(([key,label])=>{const role=key as keyof typeof roleNames,s=stats.byRole[role],team=roleTeam(role);return <article key={role} className={`role-card allegiance-${team}`} aria-label={`${label}战绩`}>
        <span className="role-team">{team==='blue'?'蓝方':'红方'}</span><RolePortrait role={role}/><h3>{label}</h3>
        <p className="role-rate"><strong>{rate(s)}</strong><span>胜率</span></p>
        <p className="role-record"><span>{s.wins} 胜</span><span>{s.losses} 负</span></p><p className="card-foot">{s.completed} 局完成 · {s.aborted} 局中断</p>
      </article>;})}</div>
    </section>
  </>;
}
function StatisticsPanel() {
  const [stats,setStats]=useState<Statistics|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{let active=true;setError('');api<Statistics>('/me/stats').then(r=>{if(active)setStats(r);}).catch(e=>{if(active)setError(describe(e));});return()=>{active=false;};},[retry]);
  return error?<p role="alert" className="error">{error}<button className="secondary" onClick={()=>setRetry(n=>n+1)}>重新读取战绩</button></p>:stats?<StatisticsView stats={stats}/>:<p role="status">正在统计战绩…</p>;
}
export function ProfileEditor({user,onUser,onClose}:{user:User;onUser:(u:User)=>void;onClose:()=>void}) {
  const [nickname,setNickname]=useState(user.nickname);
  const avatar:Avatar=user.avatar??'leaf';
  const [avatarUrl,setAvatarUrl]=useState<string|null>(user.avatarUrl??findBuiltinAvatar(user.wechatAvatarUrl)?.src??null);
  const [wechatAvatarUrl,setWechatAvatarUrl]=useState<string|null>(user.wechatAvatarUrl??null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
  const fileInputRef=useRef<HTMLInputElement|null>(null);

  const activeImage=avatarUrl||wechatAvatarUrl;
  const selectedPreset=findBuiltinAvatar(activeImage)??(!activeImage?builtinAvatarFor(avatar):undefined);
  const activeSource=selectedPreset?`${selectedPreset.categoryLabel}（${selectedPreset.name}）`:avatarUrl?'自定义上传头像':'已有头像';
  const [activeCategory, setActiveCategory] = useState<AvatarCategoryId>(() => {
    return findBuiltinAvatar(avatarUrl)?.category ?? 'chibi';
  });

  function selectPreset(src:string) {
    setError('');
    setSaved(false);
    setAvatarUrl(src);
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setError('请选择 8MB 以内的头像图片。');
      return;
    }
    try {
      setError('');
      setSaved(false);
      const cropped = await cropImageToSquareDataUrl(file, 160);
      setAvatarUrl(cropped);
    } catch (err) {
      setError(describe(err));
    }
  }

  const [redeemCode, setRedeemCode] = useState('');
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemMsg, setRedeemMsg] = useState('');

  async function handleRedeem(e: React.FormEvent) {
    e.preventDefault();
    if (!redeemCode.trim()) return;
    setRedeemBusy(true);
    setRedeemMsg('');
    try {
      const res = await api<{ ok: boolean; days: number; vipUntil: string }>('/me/redeem', { code: redeemCode.trim() });
      setRedeemMsg(`🎉 成功兑换 ${res.days} 天 VIP！有效期至：${new Date(res.vipUntil).toLocaleDateString()}`);
      onUser({ ...user, isVip: true, vipUntil: res.vipUntil });
      setRedeemCode('');
    } catch (err: any) {
      setRedeemMsg(err.message === 'CODE_ALREADY_REDEEMED' ? '该兑换码已被使用' : '兑换码无效或不存在');
    } finally {
      setRedeemBusy(false);
    }
  }

  return <Modal label="修改昵称与头像" scene="dawn" onClose={()=>{if(!busy)onClose();}}><section className="table-modal-sheet flow-editor-sheet profile-editor account-editor">
    <header className="table-modal-head"><strong>修改昵称与头像</strong><button type="button" className="secondary tool-pill" disabled={busy} onClick={onClose}>关闭</button></header>
    <div className="flow-scroll-body">
    <form id="profile-editor-form" onSubmit={e=>{e.preventDefault();setBusy(true);setError('');setSaved(false);void api<{user:User}>('/me',{nickname,avatar,avatarUrl,wechatAvatarUrl},'PATCH',{timeoutMs:20_000}).then(r=>{onUser(r.user);setNickname(r.user.nickname);setAvatarUrl(r.user.avatarUrl??null);setWechatAvatarUrl(r.user.wechatAvatarUrl??null);setSaved(true);}).catch(e=>setError(describe(e))).finally(()=>setBusy(false));}}>
    <fieldset disabled={busy}><legend className="sr-only">编辑资料</legend>
      <div className="profile-avatar-manager">
        <div className="profile-avatar-preview-box">
          <span className="avatar profile-avatar-large">
            <PlayerAvatar avatar={avatar} avatarUrl={avatarUrl} wechatAvatarUrl={wechatAvatarUrl} fallbackKind="leaf" />
          </span>
          <div className="profile-avatar-meta">
            <span className="avatar-source-tag">头像预览：{activeSource}</span>
            <small className="hint">选择预置头像或上传照片；昵称和头像通过内容检测后才会展示给其他玩家。</small>
          </div>
        </div>
        <div className="profile-avatar-actions">
          <button type="button" className="secondary compact-button upload-avatar-btn" onClick={()=>fileInputRef.current?.click()}>
            上传自定义头像
          </button>
          {avatarUrl && wechatAvatarUrl && !findBuiltinAvatar(wechatAvatarUrl) && (
            <button type="button" className="secondary compact-button" onClick={()=>{setAvatarUrl(null);setSaved(false);}}>
              恢复原有头像
            </button>
          )}
          <input ref={fileInputRef} type="file" accept="image/*" className="sr-only" aria-label="上传自定义头像文件" onChange={e=>void handleFileChange(e)} />
        </div>
      </div>
      <p className="hint">{PROFILE_CONTENT_SAFETY_NOTICE}</p>
      <label htmlFor="profile-nickname">昵称</label><input id="profile-nickname" maxLength={20} required value={nickname} onChange={e=>{setNickname(e.target.value);setSaved(false);}}/>
      <fieldset className="profile-preset-fieldset"><legend>预置头像</legend>
        <p className="hint">三大主题共 30 款国风头像，点击切换分类并选择：</p>
        <div className="profile-category-tabs" role="tablist" aria-label="头像分类">
          {AVATAR_CATEGORIES.map(cat => (
            <button
              type="button"
              key={cat.id}
              role="tab"
              aria-selected={activeCategory === cat.id}
              className={`profile-category-tab ${activeCategory === cat.id ? 'active' : ''}`}
              onClick={() => setActiveCategory(cat.id)}
            >
              <span className="cat-icon">{cat.icon}</span>
              <span className="cat-label">{cat.label}</span>
            </button>
          ))}
        </div>
        <p className="hint profile-category-hint">
          {AVATAR_CATEGORIES.find(c => c.id === activeCategory)?.hint}
        </p>
        <div className="profile-avatar-options">
          {BUILTIN_AVATARS.filter(item => item.category === activeCategory).map(item => <label className="profile-avatar-option" key={item.src}>
            <input type="radio" className="sr-only" name="profile-preset-avatar" value={item.src} checked={selectedPreset?.src === item.src} onChange={() => selectPreset(item.src)} />
            <span className="profile-avatar-option-card"><img src={assetUrl(item.src)} alt="" loading="lazy" decoding="async" /><span>{item.name}</span></span>
          </label>)}
        </div>
      </fieldset>
    </fieldset>
    <p className="hint">改名后，旧对局保留当时的昵称。可在「隐私与注销」中删除个人资料并重置历史昵称。换设备登录需要玩家 ID 和账号口令。</p>
  </form><details className="profile-vip-details flow-details"><summary>VIP 兑换与权益</summary>
    <div style={{ margin: '10px 0 14px', padding: '12px 14px', background: 'rgba(212,163,89,0.08)', border: '1px solid rgba(212,163,89,0.3)', borderRadius: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <strong style={{ color: '#ffd875', fontSize: '14px' }}>
            {user.isVip ? '⭐ 尊享 VIP 仙友' : '🎉 公测全员畅玩阶段'}
          </strong>
          <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#cbd5e1' }}>
            {user.isVip
              ? `VIP 到期时间：${new Date(user.vipUntil!).toLocaleDateString()}`
              : '当前处于公测体验期，全员零门槛免费畅享战绩复盘与高级板子！'}
          </p>
        </div>
      </div>
      <form onSubmit={handleRedeem} className="account-redeem-form">
        <input
          placeholder="输入 8 位 VIP 授权兑换码…"
          value={redeemCode}
          onChange={e => setRedeemCode(e.target.value.toUpperCase())}
          maxLength={16}
          className="account-redeem-input"
        />
        <button
          type="submit"
          disabled={redeemBusy || !redeemCode.trim()}
          className="account-redeem-btn"
        >
          {redeemBusy ? '核销中…' : '核销兑换'}
        </button>
      </form>
      {redeemMsg && <p style={{ fontSize: '12px', color: '#34d399', margin: '6px 0 0' }}>{redeemMsg}</p>}
    </div>

    </details></div><footer className="flow-fixed-actions">{error&&<p role="alert" className="error">{error}</p>}{saved&&<p role="status" className="notice">资料已保存，旧局记录保持原样。</p>}<button form="profile-editor-form" type="submit" disabled={busy||!nickname.trim()}>{busy?'正在保存…':'保存资料'}</button></footer></section></Modal>;
}
function HistoryPanel({favorites,onReplay}:{favorites:boolean;onReplay:(id:string)=>void}) {
  const [page,setPage]=useState<HistoryPage|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{let active=true;setBusy(true);setError('');api<HistoryPage>(`/me/games?favorites=${favorites}`).then(r=>{if(active)setPage(r);}).catch(e=>{if(active)setError(describe(e));}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[favorites,retry]);
  async function more(){if(!page?.nextCursor||busy)return;setBusy(true);setError('');try{const r=await api<HistoryPage>(`/me/games?favorites=${favorites}&cursor=${encodeURIComponent(page.nextCursor)}`);setPage(p=>({games:[...(p?.games??[]),...r.games.filter(g=>!p?.games.some(x=>x.id===g.id))],nextCursor:r.nextCursor}));}catch(e){setError(describe(e));}finally{setBusy(false);}}
  return <>
    <div className="account-section-heading"><h2>{favorites?'珍藏对局':'对局足迹'}</h2><p>{favorites?'留住精彩，随时回看。取消收藏仍保留历史。':'按时间倒序，展开查看全员角色。'}</p></div>
    {error&&<p role="alert" className="error">{error}<button className="secondary" disabled={busy} onClick={()=>setRetry(n=>n+1)}>重新读取记录</button></p>}
    {!page&&busy&&<div className="history-loading" role="status" aria-label="正在读取记录"><span/><span/><span/></div>}
    {page?.games.length===0&&<p className="empty-state">{favorites?'还没有收藏。在一局复盘中点击“收藏这局”，方便下次再看。':'还没有结束的对局。和朋友玩完一局后，战绩会出现在这里。'}</p>}
    <div className="history-list">{page?.games.map(g=><HistoryGameCard key={g.id} game={g} onReplay={onReplay}/>)}</div>
    {page?.nextCursor&&<button className="secondary" disabled={busy} onClick={()=>void more()}>{busy?'正在读取…':'加载更多'}</button>}
  </>;
}

function useCopyReplayId(id?:string) {
  const [feedback,setFeedback]=useState('');
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  const copy=async()=>{
    if(!id)return;
    try {await navigator.clipboard.writeText(id);setFeedback('已复制');}
    catch {setFeedback('复制失败，请重试');}
    clearTimeout(timer.current);
    timer.current=setTimeout(()=>setFeedback(''),3000);
  };
  return [feedback,copy] as const;
}
export function ReplayView({replay:g}:{replay:Replay}) {
  const name=(id:string)=>{const p=g.players.find(p=>p.id===id);return p?`${p.seat} 号 ${p.nickname}`:'未知成员';};
  const actions = g.brawlReplayTimeline?.map(action => ({
    ...action, ...brawlActionLabel(action, g.brawlRoles?.[action.actorId], g.brawlBonusRoles?.[action.actorId]),
  }));
  const selfId=g.players.find(p=>p.seat===g.self.seat)?.id;
  const roleName = g.self.brawlRoleName || roleNames[g.self.role];
  const [copiedId,handleCopyId]=useCopyReplayId(g.id);
  return <>
    <div className={`replay-result result-${outcomeKind(g)}`}><div className="replay-result-heading"><h2>{outcome(g)}</h2><span>{g.playerCount} 人局 · {g.result.winner===null?'本局中断':`${g.result.winner==='blue'?'蓝方':'红方'}获胜`}</span><time dateTime={g.endedAt}>{date(g.endedAt)}</time></div><p><strong>{roleName}</strong> · {g.self.team==='blue'?'蓝方':'红方'} · {g.self.seat} 号位</p><p className="replay-result-reason">{reasons[g.result.reason]}{g.result.targetId?` · 刺杀目标：${name(g.result.targetId)}`:''}</p></div>
    <details className="replay-identities chronicle-details" open><summary>全员最终身份 <span>{g.players.length} 人</span></summary><HistoryRoster replay={g}/></details>
    <details className="replay-metadata chronicle-details"><summary>时间、编号与规则配置</summary><p className="hint">开始 {date(g.startedAt)}<br/>结束 {date(g.endedAt)} · 你的结果：{outcome(g)}</p><button type="button" className="game-uid-line replay-copy" onClick={handleCopyId}>
      <b>对局编号</b><strong aria-live="polite">{copiedId || '复制编号'}</strong>
      <span>{g.id}</span>
    </button>
    <p className="hint">{settingsText(g.settings,g.rulesetVersion)}<br/>规则版本：{g.rulesetVersion}</p>
    <p className="notice">仅本局参与者可看。复盘已解密展示真实组队投票与各队员任务出牌。</p>
</details>
    {actions && actions.length > 0 && (
      <BrawlReplayTimeline actions={actions.filter(action=>action.roundNumber===0||action.phase==='assassination'||!g.rounds.some(round=>round.number===action.roundNumber))} />
    )}
    <div className="chronicle-section-heading"><h3>逐轮记录</h3><span>{g.rounds.length} 次提案</span></div>{!g.rounds.length&&<p className="muted">本局在第一次组队前结束。</p>}
    <BattleHistory rounds={g.rounds} players={g.players} anonymous={false} userId={selfId} replay={true} brawlActions={actions}/>
    {!!g.inspections?.length&&<details className="chronicle-details"><summary>宝镜查验记录</summary>{g.inspections.map(i=><p key={i.afterMission} className="hint">第{i.afterMission}难：{name(i.inspectorId)} 查验 {name(i.targetId)}，随后交接给被查验者。</p>)}</details>}
    {!!g.earlyWindows.length&&<details className="chronicle-details"><summary>轮间确认记录</summary>{g.earlyWindows.map((w,i)=><p key={i} className="hint">第{w.afterProposal}次提案后：{w.decision==='skip'?'跳过提前刺杀':'发起提前刺杀'}（完成任务 {w.afterMission} 后）</p>)}</details>}
  </>;
}
function ReplayPanel({id,onBack}:{id:string;onBack:()=>void}) {
  const [replay,setReplay]=useState<Replay|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
  const [copiedNotice,handleCopy]=useCopyReplayId(replay?.id);
  useEffect(()=>{let active=true;setError('');api<Replay>(`/games/${id}/replay`).then(r=>{if(active)setReplay(r);}).catch(e=>{if(active)setError(describe(e));});return()=>{active=false;};},[id,retry]);
  return <section className="panel replay account-replay chronicle-surface"><div className="section-head replay-heading"><BackButton label="返回对局记录" onClick={onBack} /><h1>对局复盘</h1><div className="replay-heading-actions">{replay&&<button type="button" className="secondary compact-button" aria-live="polite" onClick={handleCopy} title="复制对局编号 ID 发给好友或 AI">{copiedNotice || <span>复制<span className="copy-id-context">对局</span>编号</span>}</button>}{replay&&<button className="secondary compact-button" disabled={busy} aria-pressed={replay.favorite} onClick={()=>{setBusy(true);setError('');void api<{favorite:boolean}>(`/me/favorites/${id}`,undefined,replay.favorite?'DELETE':'PUT').then(r=>setReplay(g=>g?{...g,favorite:r.favorite}:g)).catch(e=>setError(describe(e))).finally(()=>setBusy(false));}}>{replay.favorite?'取消收藏':'收藏这局'}</button>}</div></div>
    <div className="replay-body">
    {error&&<p className="error" role="alert">{error}<button className="secondary" onClick={()=>setRetry(n=>n+1)}>重新读取复盘</button></p>}
    {!replay&&!error?<div className="history-loading" role="status" aria-label="正在读取复盘"><span/><span/></div>:replay&&<><ReplayView replay={replay}/><p className="hint replay-footnote">收藏仅自己可见，取消收藏仍保留历史对局。</p></>}
    </div>
  </section>;
}
export function AccountPanel({user,onUser,initialReplay,onBack,onLogout,onPrivacySuccess}:{user:User;onUser:(u:User)=>void;initialReplay:string|null;onBack:()=>void;onLogout?:()=>void;onPrivacySuccess:(notice:string)=>void}) {
  const [tab,setTab]=useState<'stats'|'history'|'favorites'|'presets'>('stats'),[replay,setReplay]=useState(initialReplay);
  const [profileOpen,setProfileOpen]=useState(false),[soundOpen,setSoundOpen]=useState(false);
  const [privacyOpen,setPrivacyOpen]=useState(false);
  const recoveryRef=useRef<HTMLDetailsElement>(null);
  const [copyNotice,setCopyNotice]=useState('');
  useEffect(()=>{
    if(!copyNotice)return;
    const timer=setTimeout(()=>setCopyNotice(''),2500);
    return ()=>clearTimeout(timer);
  },[copyNotice]);
  async function copyVersion() {
    try {
      await navigator.clipboard.writeText('嘻游 · 谁是真悟空 '+webVersion);
      setCopyNotice('版本信息已复制');
    } catch { setCopyNotice('复制失败，请手动记录 '+webVersion); }
  }
  usePageSound(`${tab}:${replay ?? ''}`);
  if(replay)return <ReplayPanel key={replay} id={replay} onBack={()=>{setReplay(null);if(initialReplay)setTab('history');}}/>;
  return <section className="panel account account-flow" aria-label="个人中心"><div className="account-topline"><BackButton label="返回原页面" onClick={onBack} /><span>我的取经手记</span>
    <button type="button" className="account-version" onClick={copyVersion} aria-label={'复制版本信息 '+webVersion}>{webVersion}</button>
  </div><div className="profile-bar"><div className="profile-heading"><span className="avatar" aria-label={`${user.nickname}的头像`}><PlayerAvatar avatar={user.avatar??'leaf'} avatarUrl={user.avatarUrl} wechatAvatarUrl={user.wechatAvatarUrl} fallbackKind="leaf"/></span><div><p className="eyebrow">嘻游 · 谁是真悟空 / 个人中心</p><h1>{user.nickname}</h1>{user.playerCode&&<button type="button" className="account-player-code" onClick={async()=>{try{await navigator.clipboard.writeText(user.playerCode!);setCopyNotice('玩家 ID 已复制；换设备登录还需要自己的账号口令。');}catch{setCopyNotice('复制失败，请长按仙友码复制。');}}}>玩家 ID {user.playerCode} · 复制</button>}</div></div>{onLogout&&<button type="button" className="secondary compact-button account-switch" onClick={onLogout}>更换身份</button>}{copyNotice&&<p className="account-copy-notice" role="status">{copyNotice}</p>}</div>
    <div className="account-quick-tools">
      <button type="button" className="secondary" onClick={()=>setProfileOpen(true)}>修改昵称与头像</button>
      <button type="button" className="secondary" onClick={()=>setSoundOpen(true)}>声音设置</button>
      <button type="button" className="secondary" onClick={()=>setPrivacyOpen(true)}>隐私与注销</button>
    </div>
    <div className="account-help-contact">
      <button type="button" aria-label={`复制管理员 QQ ${ADMIN_QQ}`} title="复制管理员 QQ" onClick={async()=>{
        try{await navigator.clipboard.writeText(ADMIN_QQ);setCopyNotice('管理员 QQ 已复制');}
        catch{setCopyNotice('复制失败，请手动复制管理员 QQ。');}
      }}>
        <span>忘记口令？联系管理员</span>
        <b>QQ {ADMIN_QQ}</b>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
          <rect x="7" y="7" width="10" height="11" rx="2"/><path d="M12 4V3a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v8a1 1 0 0 0 1 1h1"/>
        </svg>
      </button>
    </div>
    <AccountRecovery key={user.id} ref={recoveryRef} user={user} onUser={onUser}/>
    {privacyOpen&&<AccountPrivacy user={user} onClose={()=>setPrivacyOpen(false)} onSuccess={onPrivacySuccess}
      onSetup={()=>{
        setPrivacyOpen(false);
        if(recoveryRef.current)recoveryRef.current.open=true;
        requestAnimationFrame(()=>recoveryRef.current?.querySelector('input')?.focus());
      }}/>}
    {profileOpen&&<ProfileEditor user={user} onUser={onUser} onClose={()=>setProfileOpen(false)}/>}
    {soundOpen&&<Modal label="声音设置" scene="dawn" onClose={()=>setSoundOpen(false)}><section className="table-modal-sheet flow-editor-sheet account-editor"><header className="table-modal-head"><strong>声音设置</strong><button type="button" className="secondary tool-pill" onClick={()=>setSoundOpen(false)}>关闭</button></header><div className="flow-scroll-body"><SoundControls /></div></section></Modal>}
    <nav className="account-tabs" aria-label="个人中心栏目">{([['stats','我的战绩'],['history','历史对局'],['favorites','我的收藏'],['presets','常用设置']] as const).map(([id,label])=><button className="secondary" key={id} aria-current={id===tab?'page':undefined} onClick={()=>setTab(id)}>{label}</button>)}</nav>
    <div className="account-content">{tab==='stats'?<><div className="account-section-heading"><h2>我的战绩</h2><p>每一场取经，都留下你的印记。</p></div><StatisticsPanel/></>:tab==='presets'?<PresetsPanel/>:<HistoryPanel key={tab} favorites={tab==='favorites'} onReplay={setReplay}/>}</div>
  </section>;
}
