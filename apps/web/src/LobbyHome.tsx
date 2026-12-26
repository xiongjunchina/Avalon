import {webVersion} from '../../../packages/contracts/src/build-version';
import type { ReactNode } from 'react';
import type { User } from '@avalon/contracts';
import { Emblem, PlayerAvatar } from './Heraldry';
import { assetUrl } from './deployment';

export function LobbyHero({ gameMode = 'classic' }: { gameMode?: 'classic' | 'brawl' }) {
  if (gameMode === 'brawl') {
    return <>
      <div className="mp-logo-block">
        <h1 className="mp-avalon-logo">
          <span className="logo-word">嘻游</span>
          <span className="logo-dot">·</span>
          <span className="logo-word">仙魔大乱斗</span>
        </h1>
        <p className="mp-avalon-sub">经典推理 · 仙魔大乱斗 · 一念佛魔皆幻相，谁是修道取经人</p>
      </div>
      <figure className="lobby-duel-art lobby-duel-art--brawl">
        <picture>
          <source media="(max-width: 899px)" srcSet={assetUrl('/art/home/brawl-duel-mobile.webp?v=brawl-v1')} />
          <img src={assetUrl('/art/home/brawl-duel-desktop.webp?v=brawl-v1')} width={1280} height={901}
            alt="三界众仙魔对决" loading="eager" fetchPriority="high" decoding="async" />
        </picture>
      </figure>
      <section className="lobby-duel-copy" aria-label="游戏介绍">
        <h2><span>三界众仙魔，</span><span>谁能定乾坤？</span></h2>
        <p>30位神魔全明星对决，弱技能奇策，盲盒博弈定三界。</p>
      </section>
    </>;
  }

  return <>
    <div className="mp-logo-block">
      <h1 className="mp-avalon-logo">
        <span className="logo-word">嘻游</span>
        <span className="logo-dot">·</span>
        <span className="logo-word">谁是真悟空</span>
      </h1>
      <p className="mp-avalon-sub">经典推理 · 仙魔大乱斗 · 一念佛魔皆幻相，谁是修道取经人</p>
    </div>
    <figure className="lobby-duel-art">
      <picture>
        <source media="(max-width: 899px)" srcSet={assetUrl('/art/home/duel-mobile.webp?v=wukong-duel-v5')} />
        <img src={assetUrl('/art/home/duel-desktop.webp?v=wukong-duel-v5')} width={1280} height={901}
          alt="孙悟空与六耳猕猴相对而立" loading="eager" fetchPriority="high" decoding="async" />
      </picture>
    </figure>
    <section className="lobby-duel-copy" aria-label="游戏介绍">
      <h2><span>两个悟空，</span><span>你信哪一个？</span></h2>
      <p>组队、表决、暗中试探，找出取经路上的妖。</p>
    </section>
  </>;
}

/** Visitors and returning players share the same public artwork and room entry points. */
export function LobbyHome({
  user, freeAccess, busy, voiceEnabled, hasInvitation, friendRequests, soundControl,
  gameMode = 'classic', onGameModeChange,
  onVoiceChange, onAccount, onSignIn, onLogout, onFriends, onGuide, onCreate, onJoin,
}: {
  user: User | null; freeAccess: boolean; busy: boolean; voiceEnabled: boolean;
  hasInvitation: boolean; friendRequests: number; soundControl: ReactNode;
  gameMode?: 'classic' | 'brawl';
  onGameModeChange?: (mode: 'classic' | 'brawl') => void;
  onVoiceChange: (enabled: boolean) => void;
  onAccount: () => void; onSignIn: () => void; onLogout: () => void; onFriends: () => void;
  onGuide: () => void; onCreate: () => void; onJoin: () => void;
}) {
  return <div className={`mp-home-screen home-duel-screen ${gameMode === 'brawl' ? 'is-brawl-home' : ''}`}>
    <header className="mp-home-topbar">
      <button type="button" className="mp-avatar-btn" aria-label={user ? '个人中心' : '登录或注册'}
        title={user ? `${user.nickname} · 点击进入个人中心` : '设置身份，保留取经战绩'}
        onClick={user ? onAccount : onSignIn}>
        <span className="mp-avatar-ring">
          <PlayerAvatar avatar={user?.avatar} avatarUrl={user?.avatarUrl}
            wechatAvatarUrl={user?.wechatAvatarUrl} fallbackKind="crown" />
        </span>
        <span className="mp-avatar-name">{user?.nickname ?? '游客浏览'}</span>
      </button>
      <div className="home-tools">
        {user && <button type="button" className="secondary tool-pill friends-pill-btn"
          onClick={onFriends} title="仙友录 · 召集与好友">
          👥 仙友
          {friendRequests > 0 && <span className="friends-badge-dot">{friendRequests}</span>}
        </button>}
        {soundControl}
        {user && <button type="button" className="secondary tool-pill home-logout-btn"
          onClick={onLogout} title="退出当前登录，保留账号和战绩">🚪 换号</button>}
      </div>
    </header>

    <LobbyHero gameMode={gameMode} />

    <footer className={`mp-home-footer${freeAccess ? ' has-promotion' : ''}`}>
      <div className="lobby-game-mode-switch" aria-label="游戏模式选择">
        <button
          type="button"
          className={`lobby-game-mode-pill ${gameMode === 'classic' ? 'is-active' : ''}`}
          aria-pressed={gameMode === 'classic'}
          onClick={() => onGameModeChange?.('classic')}
        >
          📜 经典模式
        </button>
        <button
          type="button"
          className={`lobby-game-mode-pill is-brawl ${gameMode === 'brawl' ? 'is-active' : ''}`}
          aria-pressed={gameMode === 'brawl'}
          onClick={() => onGameModeChange?.('brawl')}
        >
          ⚔️ 仙魔大乱斗
          <span className="mode-pill-badge">30神魔</span>
        </button>
      </div>

      <div className="lobby-mode-switch" role="radiogroup" aria-label="建房模式">
        <button type="button" role="radio" aria-checked={!voiceEnabled}
          className={`lobby-mode-pill ${!voiceEnabled ? 'is-active' : ''}`}
          onClick={() => onVoiceChange(false)} title="5–12 人，同桌交流或自行通话，两端均可入房">🏛️ 线下常规房</button>
        <button type="button" role="radio" aria-checked={voiceEnabled}
          className={`lobby-mode-pill ${voiceEnabled ? 'is-active' : ''}`}
          onClick={() => onVoiceChange(true)} title="5–12 人，使用声网通话时请全员使用网页版">🎙️ 远端语音房</button>
      </div>
      {hasInvitation && <p className="lobby-invite-hint" role="status">已收到朋友邀请，点击加入即可继续入座。</p>}
      <div className="lobby-primary-actions">
        <button type="button" className="mp-cyan-pill" disabled={busy} onClick={onCreate}>
          <Emblem kind="mountain" />{voiceEnabled ? '开语音房' : '开常规房'}
        </button>
        <button type="button" className="secondary lobby-join" disabled={busy} onClick={onJoin}>
          <Emblem kind="crown" />{hasInvitation ? '加入邀请房间' : '加入房间'}
        </button>
      </div>
      <nav className="lobby-compact-links" aria-label="快捷导航">
        <button type="button" className="lobby-link-btn" onClick={onGuide}>玩法与角色</button>
        <span className="lobby-link-sep" aria-hidden="true">·</span>
        <button type="button" className="lobby-link-btn" onClick={onAccount} title="功果簿（战绩与个人资料）">📜 功果簿</button>
        <span className="lobby-link-sep" aria-hidden="true">·</span>
        <button type="button" className={`lobby-link-btn ${user ? 'is-logout' : ''}`}
          onClick={user ? onLogout : onSignIn}>{user ? '🚪 退出登录' : '登录 / 注册'}</button>
      </nav>
      {freeAccess && <p className="lobby-free-access-note">公测盛典 · 全特权限时免费畅玩中</p>}
      <small className="home-version">{webVersion}</small>
    </footer>
  </div>;
}
