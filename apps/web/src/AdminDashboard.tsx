import {Minimum,SortHead,SortSelect,useOrder,orderParams} from './AdminOrder';
import {pct} from './AnalyticsUI';
import { roomFilters, roomTiming } from '../../../packages/contracts/src/room-monitor';
import type { AdminRoomFilter, AdminRoomPage } from '@avalon/contracts';
import { gameConfirm, gameInput, gameNotice } from './game-dialog';
import { BackButton } from './BackButton';
import { deployment } from './deployment';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cleanupRiskLabel, confirmCleanup, defaultCleanupExclusions } from '@avalon/contracts';
import type {
  AdminCleanupConfirmation,
  AdminCleanupPreview,
  AdminGameSummary,
  AdminOverview,
  AdminRoomSummary,
  AdminUserSummary,
  RedemptionCodeItem,
  Replay,
  SystemAnnouncement,
} from '@avalon/contracts';
import { ReplayView } from './AccountPanel';
import { AdminRoleAssignmentAudit } from './AdminRoleAssignmentAudit';
import { AdminContentSafety } from './AdminContentSafety';
import './admin.css';
import {AdminIcon,AdminMark} from './AdminIcon';
import {AdminAnalytics} from './AdminAnalytics';
import './admin-theme.css';

import { SpecialAdmin, PlayerCodeEditor } from './SpecialAdmin';
import { adminRoomPhaseLabel } from './admin-room-state';
import {AdminPassphraseReset} from './AdminPassphraseReset';
import { buildAdminUsersCsv, channelLabel, fetchAllAdminUsers, type AdminUserExportRow } from './admin-users-export';

type UserRow=AdminUserExportRow;
const userSorts={games:'对局场次',rate:'完赛胜率',friends:'好友数',last:'最近结算',registered:'注册时间',channel:'注册渠道',vip:'会员到期'};
const gameSorts={players:'人数',started:'开局时间',ended:'结束时间',duration:'对局时长'};
const roomSorts={created:'创建时间',online:'在线人数',members:'在席人数',capacity:'房间人数'};
function duration(g:AdminGameSummary){
  if(!g.endedAt)return '—';
  const seconds=Math.floor((Date.parse(g.endedAt)-Date.parse(g.createdAt))/1000);
  return seconds>=0?Math.floor(seconds/60)+'分'+seconds%60+'秒':'—';
}
const sections = [
 ['overview','运营看板','dash'], ['analytics','数据分析','analytic'], ['strategy','运营策略','gear'],
 ['users','仙友用户','people'], ['rooms','法坛对局','room'], ['codes','兑换码','ticket'],
 ['special','专属房与靓号','star'], ['content','内容审核','shield']
] as const;

function CleanupDialog({ preview, onCancel, onConfirm, busy }: {
  preview: AdminCleanupPreview;
  onCancel: () => void;
  onConfirm: (confirmation: AdminCleanupConfirmation) => void;
  busy: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [excluded, setExcluded] = useState(() => defaultCleanupExclusions(preview));
  const selectedCount = preview.candidates.length - excluded.size;
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} className="admin-cleanup" aria-labelledby="cleanup-title"
      onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
      <h2 id="cleanup-title">批量清理无战绩账号</h2>
      <p>全站共 <b>{preview.candidates.length}</b> 个候选账号。已设口令的账号和真实新玩家也可能在内。</p>
      <p className="admin-cleanup-risk">删除不可恢复，可能同时清除他人的关联记录。有标注的账号默认保留。</p>
      <div className="admin-cleanup-list">
        {preview.candidates.map(({ id, playerCode, nickname, risks }) => (
          <label key={id}>
            <input type="checkbox" checked={!excluded.has(id)} disabled={busy} onChange={() => setExcluded(old => {
              const next = new Set(old);
              if (next.has(id)) next.delete(id); else next.add(id);
              return next;
            })} />
            <strong>{playerCode}</strong>
            <bdi>{nickname}</bdi>
            {!!risks.length && <small>涉及{cleanupRiskLabel(risks)}</small>}
          </label>
        ))}
        {!preview.candidates.length && <p>当前没有可清理的账号。</p>}
      </div>
      {!!preview.candidates.length && <small>{preview.candidates.length > 4 ? '滚动核对名单' : '核对名单'}，取消勾选即可保留。</small>}
      <footer>
        <button type="button" disabled={busy} onClick={onCancel}>取消</button>
        <button type="button" disabled={busy || !selectedCount}
          onClick={() => onConfirm(confirmCleanup(preview, excluded))}>
          {busy ? '清理中…' : `确认删除 ${selectedCount} 个`}
        </button>
      </footer>
    </dialog>
  );
}

interface AdminDashboardProps {
  onBackToGame: () => void;
}

export function AdminDashboard({ onBackToGame }: AdminDashboardProps) {
  const [adminKey, setAdminKey] = useState<string>(() => sessionStorage.getItem('avalon_admin_key') || '');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => Boolean(sessionStorage.getItem('avalon_admin_key')));
  const [loginInput, setLoginInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cleanup, setCleanup] = useState<AdminCleanupPreview>();
  const [cleanupBusy, setCleanupBusy] = useState(false);

  const [activeTab,setActiveTab]=useState<typeof sections[number][0]>('overview');
  const [moreOpen,setMoreOpen]=useState(false);
  const [analyticsRefresh,setAnalyticsRefresh]=useState(0);
  const [specialRefresh,setSpecialRefresh]=useState(0);
  const [contentRefresh,setContentRefresh]=useState(0);

  // Overview Data
  const [overview, setOverview] = useState<AdminOverview | null>(null);

  // Strategy Data
  const [settings, setSettings] = useState<{
    freeAccessMode: boolean;
    adRewardHours: number;
    announcement: SystemAnnouncement;
  } | null>(null);
  const [announcementInput, setAnnouncementInput] = useState('');
  const [announcementEnabled, setAnnouncementEnabled] = useState(false);

  const [codeUser,setCodeUser]=useState<AdminUserSummary|null>(null);
  const [passphraseUser,setPassphraseUser]=useState<AdminUserSummary|null>(null);

  // Users Data
  const userOrder=useOrder(),gameOrder=useOrder(),roomOrder=useOrder(),codeOrder=useOrder();
  const [userMin,setUserMin]=useState(0);
  const [moreCodes,setMoreCodes]=useState(false);
  const [listError,setListError]=useState('');
  const userRequest=useRef(0),codeRequest=useRef(0);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [userTotal, setUserTotal] = useState(0);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const appliedUserQuery = useRef('');
  const [userFriendsModal, setUserFriendsModal] = useState<{ userName: string; friends: any[] } | null>(null);

  // Rooms & Games Data
  const [roomSubTab, setRoomSubTab] = useState<AdminRoomFilter | 'history'>('active');
  const [roomOffset, setRoomOffset] = useState(0);
  const [moreRooms, setMoreRooms] = useState(false);
  const [roomError, setRoomError] = useState('');
  const [roomNow, setRoomNow] = useState(Date.now);
  const roomClockOffset = useRef(0);
  const roomRequest = useRef(0);
  const [activeRooms, setActiveRooms] = useState<AdminRoomSummary[]>([]);
  const [gameHistory, setGameHistory] = useState<AdminGameSummary[]>([]);
  const [moreGames, setMoreGames] = useState(false);
  const [inspectingReplay, setInspectingReplay] = useState<Replay | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);

  // Redemption Codes Data
  const [codes, setCodes] = useState<RedemptionCodeItem[]>([]);
  const [selectedCode, setSelectedCode] = useState<RedemptionCodeItem | null>(null);
  const [codeGenCount, setCodeGenCount] = useState(5);
  const [codeGenDays, setCodeGenDays] = useState(30);
  const [codeGenNote, setCodeGenNote] = useState('');
  const [copyFeedback, setCopyFeedback] = useState('');

  // API Helper
  const adminApi = useCallback(async <T,>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> => {
    const res = await fetch(deployment.path(`api/admin${path}`), {
      method,
      headers: {
        'x-admin-key': adminKey,
        'x-avalon-request': '1',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      if (res.status === 401) {
        sessionStorage.removeItem('avalon_admin_key');
        setIsAuthenticated(false);
        setCleanup(undefined);
        throw new Error('口令失效，请重新登录');
      }
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || '请求异常');
    }
    return res.json();
  }, [adminKey]);

  const [showPassword, setShowPassword] = useState(false);

  // Login handler
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = loginInput.trim();
    if (!cleanKey) return;
    setBusy(true);
    setLoginError('');
    try {
      const res = await fetch(deployment.path('api/admin/verify'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-avalon-request': '1',
        },
        body: JSON.stringify({ key: cleanKey }),
      });
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error('后台管理接口未就绪，请确保服务端已同步更新并重启');
        }
        if (res.status === 401) {
          throw new Error('管理口令错误，请核对大小写及特殊符号后重试');
        }
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `验证失败 (${res.status})`);
      }
      sessionStorage.setItem('avalon_admin_key', cleanKey);
      setAdminKey(cleanKey);
      setIsAuthenticated(true);
    } catch (err: any) {
      setLoginError(err.message || '登录失败');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('avalon_admin_key');
    setAdminKey('');
    setCleanup(undefined);
    setIsAuthenticated(false);
  };

  // Load Overview Data
  const loadOverview = async () => {
    try {
      const data = await adminApi<AdminOverview>('/overview');
      setOverview(data);
    } catch {
      // silently handle or error
    }
  };

  // Load Settings
  const loadSettings = async () => {
    try {
      const data = await adminApi<{ freeAccessMode: boolean; adRewardHours: number; announcement: SystemAnnouncement }>('/settings');
      setSettings(data);
      setAnnouncementInput(data.announcement?.text || '');
      setAnnouncementEnabled(data.announcement?.enabled ?? false);
    } catch {
      // ignore
    }
  };

  // Load Users
  const loadUsers = async (query = appliedUserQuery.current, offset = 0) => {
    appliedUserQuery.current = query;
    const request=++userRequest.current;
    if(!offset){setUsers([]);setUserTotal(0)}
    setListError('');
    try {
      const data = await adminApi<{ users: UserRow[]; total: number }>(
        `/users?query=${encodeURIComponent(query)}&offset=${offset}&${orderParams(userOrder.order,userMin)}`);
      if(request!==userRequest.current)return;
      setUsers(prev => offset > 0 ? [...prev, ...data.users.filter(u => !prev.some(p => p.id === u.id))] : data.users);
      setUserTotal(data.total);
    } catch {
      if(request===userRequest.current)setListError('用户列表加载失败，请刷新重试。');
    }
  };

  const loadRooms = async (offset = roomSubTab === 'history' ? 0 : roomOffset) => {
    const request=++roomRequest.current;
    try {
      if (roomSubTab === 'history') {
        const data=await adminApi<{games:AdminGameSummary[];hasMore:boolean}>(`/games?offset=${offset}&${orderParams(gameOrder.order)}`);
        if(request!==roomRequest.current)return;
        setGameHistory(prev=>offset ? [...prev,...data.games.filter(g=>!prev.some(p=>p.id===g.id))] : data.games);
        setMoreGames(data.hasMore);
      } else {
        const data=await adminApi<AdminRoomPage>(`/rooms?filter=${roomSubTab}&offset=${offset}&${orderParams(roomOrder.order)}`);
        if(request!==roomRequest.current)return;
        if(offset && !data.rooms.length) { setRoomOffset(0); return; }
        roomClockOffset.current=Date.parse(data.serverTime)-Date.now();
        setRoomNow(Date.parse(data.serverTime));
        setActiveRooms(data.rooms);
        setMoreRooms(data.hasMore);
      }
      setRoomError('');
    } catch {
      if(request===roomRequest.current)setRoomError('刷新失败，请重新获取房间数据。');
    }
  };

  useEffect(()=>{
    if (!isAuthenticated || activeTab!=='rooms') return;
    setActiveRooms([]); setMoreRooms(false); setGameHistory([]); setMoreGames(false);
    void loadRooms();
    const refresh=roomSubTab==='history' ? undefined : window.setInterval(()=>{
      if(!document.hidden)void loadRooms();
    },15000);
    return ()=>{roomRequest.current++;window.clearInterval(refresh);};
  },[isAuthenticated,activeTab,roomSubTab,roomOffset,roomOrder.order,gameOrder.order]);

  useEffect(()=>{
    if(activeTab!=='rooms' || roomSubTab==='history' || !activeRooms.some(r=>r.recycleAt))return;
    const timer=window.setInterval(()=>setRoomNow(Date.now()+roomClockOffset.current),1000);
    return ()=>window.clearInterval(timer);
  },[activeTab,roomSubTab,activeRooms]);

  // Load Codes
  const loadCodes = async (offset=0) => {
    const request=++codeRequest.current;
    if(!offset){setCodes([]);setMoreCodes(false);setSelectedCode(null)}
    setListError('');
    try {
      const page = await adminApi<{ codes: RedemptionCodeItem[];hasMore:boolean }>(
        `/redemption-codes?offset=${offset}&${orderParams(codeOrder.order)}`);
      if(request!==codeRequest.current)return;
      setCodes(prev=>offset?[...prev,...page.codes.filter(c=>!prev.some(v=>v.code===c.code))]:page.codes);
      setMoreCodes(page.hasMore);
    } catch {
      if(request===codeRequest.current)setListError('兑换码加载失败，请刷新重试。');
    }
  };

  // Load initial tab data
  useEffect(() => {
    if (!isAuthenticated) return;
    if (activeTab === 'overview') {
      void loadOverview();
      void loadSettings();
    } else if (activeTab === 'strategy') {
      void loadSettings();
    } else if (activeTab === 'users') {
      void loadUsers();
    } else if (activeTab === 'codes') {
      void loadCodes();
    }
    return ()=>{userRequest.current++;codeRequest.current++};
  }, [isAuthenticated, activeTab,userOrder.order,userMin,codeOrder.order]);

  // Actions
  const toggleFreeAccessMode = async () => {
    if (!settings) return;
    const nextMode = !settings.freeAccessMode;
    if (!await gameConfirm(nextMode ? '确定恢复公测全员免费模式吗？' : '确定切换为商业化运营模式吗？')) return;
    try {
      await adminApi('/settings', { key: 'free_access_mode', value: nextMode });
      setSettings(s => s ? { ...s, freeAccessMode: nextMode } : s);
      if (overview) setOverview(o => o ? { ...o, freeAccessMode: nextMode } : o);
    } catch (err: any) {
      gameNotice(err.message);
    }
  };

  const handleBroadcastAnnouncement = async () => {
    try {
      await adminApi('/broadcast', { text: announcementInput.trim(), enabled: announcementEnabled });
      gameNotice('已向全服在线玩家推送最新广播！');
    } catch (err: any) {
      gameNotice(err.message);
    }
  };

  const handleBanUser = async (user: AdminUserSummary) => {
    const nextBan = !user.isBanned;
    let reason: string | null = null;
    if (nextBan) {
      reason = await gameInput(`请输入封禁玩家【${user.nickname}】的原因：`, '违规言论或通牌作弊');
      if (reason === null) return;
    }
    try {
      await adminApi(`/users/${user.id}/ban`, { isBanned: nextBan, reason });
      void loadUsers();
    } catch (err: any) {
      gameNotice(err.message);
    }
  };

  const handleGrantVip = async (user: AdminUserSummary) => {
    const daysStr = await gameInput(`为玩家【${user.nickname}】赠送多少天 VIP 会员？`, '30');
    if (!daysStr) return;
    const days = parseInt(daysStr, 10);
    if (isNaN(days) || days <= 0) return gameNotice('请输入有效的天数');
    try {
      await adminApi(`/users/${user.id}/vip`, { days });
      gameNotice(`成功为【${user.nickname}】延长 ${days} 天 VIP！`);
      void loadUsers();
    } catch (err: any) {
      gameNotice(err.message);
    }
  };

  const handleResetProfile = async (user: AdminUserSummary) => {
    if (!await gameConfirm(`确认重置【${user.nickname}】的昵称或头像为系统默认？`)) return;
    try {
      await adminApi(`/users/${user.id}/reset-profile`, { resetNickname: true, resetAvatar: true });
      gameNotice('玩家资料已重置为默认值！');
      void loadUsers();
    } catch (err: any) {
      gameNotice(err.message);
    }
  };

  const handleViewFriends = async (user: AdminUserSummary) => {
    try {
      const res = await adminApi<{ friends: any[] }>(`/users/${user.id}/friends`);
      setUserFriendsModal({ userName: user.nickname, friends: res.friends });
    } catch (err: any) {
      gameNotice(err.message);
    }
  };

  const handleDeleteUser = async (user: AdminUserSummary) => {
    if (user.gamesCount > 0) {
      gameNotice(`仙友【${user.nickname}】已有 ${user.gamesCount} 局历史对局战绩，为保证对局复盘与数据完整性，不可删除！如需限制其访问可使用【封禁】。`);
      return;
    }
    if (!await gameConfirm(`⚠️ 彻底删除确认：\n\n确定要永久删除仙友【${user.nickname}】（仙友码 #${user.playerCode}）吗？\n该用户无历史对局战绩，删除后该账号及仙友码将被彻底注销，不可恢复。`)) {
      return;
    }
    try {
      await adminApi(`/users/${user.id}`, undefined, 'DELETE');
      gameNotice(`仙友【${user.nickname}】已成功删除！`);
      void loadUsers();
      void loadOverview();
    } catch (err: any) {
      gameNotice(err.message || '删除失败，请稍后重试');
    }
  };

  const previewCleanup = async () => {
    setCleanupBusy(true);
    try {
      setCleanup(await adminApi<AdminCleanupPreview>('/users/batch-delete-empty/preview', {}));
    } catch (err) {
      gameNotice(err instanceof Error ? err.message : '无法获取清理名单');
    } finally {
      setCleanupBusy(false);
    }
  };

  const handleBatchDeleteEmptyUsers = async (confirmation: AdminCleanupConfirmation) => {
    setCleanupBusy(true);
    try {
      const res = await adminApi<{ deletedCount: number }>('/users/batch-delete-empty', confirmation);
      gameNotice(`已清理 ${res.deletedCount} 个无战绩账号。`);
      void loadUsers();
      void loadOverview();
    } catch (err) {
      gameNotice(err instanceof Error && err.message === 'CLEANUP_PREVIEW_STALE'
        ? '名单已过期或账号状态有变，本次未删除。请重新预览。'
        : '未能确认清理结果，请刷新用户列表后重新核对。');
    } finally {
      setCleanup(undefined);
      setCleanupBusy(false);
    }
  };

  const handleKillRoom = async (room: AdminRoomSummary) => {
    if (!await gameConfirm(`确认强制解散房间【${room.code}】？此操作将立即结束该房并将全员送回大厅。`)) return;
    try {
      await adminApi(`/rooms/${room.id}/kill`, {});
      gameNotice(`房间【${room.code}】已强制解散！`);
      void loadRooms();
      void loadOverview();
      setSpecialRefresh(v=>v+1);
    } catch (err: any) {
      gameNotice(err.message);
    }
  };

  const handleViewGameReplay = async (gameId: string) => {
    setReplayLoading(true);
    try {
      const replay = await adminApi<Replay>(`/games/${gameId}/replay`);
      setInspectingReplay(replay);
    } catch (err: any) {
      gameNotice('读取对局复盘失败：' + (err.message || '请重试'));
    } finally {
      setReplayLoading(false);
    }
  };

  const handleGenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await adminApi<{ codes: string[] }>('/redemption-codes/generate', {
        count: codeGenCount,
        days: codeGenDays,
        note: codeGenNote,
      });
      gameNotice(`已成功生成 ${res.codes.length} 个兑换码！`);
      void loadCodes();
    } catch (err: any) {
      gameNotice(err.message);
    }
  };

  const handleCopyUnusedCodes = async () => {
    const unused = codes.filter(c => !c.redeemedAt).map(c => `${c.code} (${c.days}天 - ${c.note || '无备注'})`).join('\n');
    if (!unused) return gameNotice('当前没有未使用的兑换码');
    try {
      await navigator.clipboard.writeText(unused);
      setCopyFeedback('已复制全部未核销兑换码！');
    } catch {
      setCopyFeedback('复制失败，请检查剪贴板权限。');
    }
    setTimeout(() => setCopyFeedback(''), 3000);
  };

  // If not authenticated, render Login Screen
  if (!isAuthenticated) {
    return (
      <div className="admin-viewport">
        <div className="admin-login-screen">
          <div className="admin-login-card">
            <BackButton label="返回前台游戏大厅" onClick={onBackToGame} />
            <div className="admin-login-emblem"><AdminMark size={42}/></div>
            <h2 className="admin-login-title">法坛中枢 · 管理后台</h2>
            <p className="admin-login-sub">运营管理 · 仅限管理员访问</p>

            <form onSubmit={handleLogin} className="admin-login-form">
              <div className="admin-input-group">
                <label htmlFor="admin-login-secret" className="admin-input-label">管理员访问口令</label>
                <div style={{ position: 'relative', width: '100%' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="admin-login-secret" value={loginInput}
                    onChange={e => setLoginInput(e.target.value)}
                    placeholder="请输入后台管理员访问口令"
                    className="admin-input"
                    style={{ paddingRight: '54px' }}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(s => !s)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 'none',
                      boxShadow: 'none',
                      cursor: 'pointer',
                      padding: '4px',
                      fontSize: '16px',
                      width: 'auto',
                      minHeight: 'auto',
                      marginTop: 0,
                      color: '#ffd875',
                    }}
                    title={showPassword ? '隐藏口令' : '显示口令'}
                    aria-label={showPassword ? '隐藏口令' : '显示口令'}
                  >
                    {showPassword ? '隐藏' : '显示'}
                  </button>
                </div>
              </div>

              {loginError && <div style={{ color: '#f87171', fontSize: '13px' }}>{loginError}</div>}

              <button type="submit" disabled={busy} className="admin-primary-btn">
                {busy ? '验证中…' : '登入法坛中枢 ›'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-viewport">
      {/* Top Header */}
      <header className="admin-header">
        <div className="admin-header-left">
          <BackButton label="返回大厅" onClick={onBackToGame} />
          <h1 className="admin-header-title">
            <span><AdminMark/> 法坛中枢</span>
            <span className="admin-header-sub">· 运营管理</span>
          </h1>
          <span className="admin-status-badge">● 系统正常</span>
        </div>

        <div className="admin-header-right">
          <button
            type="button"
            className="admin-tool-btn"
            onClick={() => {
              if (activeTab === 'overview') { void loadOverview(); void loadSettings(); }
              else if (activeTab === 'analytics') setAnalyticsRefresh(v=>v+1);
              else if (activeTab === 'strategy') { void loadSettings(); }
              else if (activeTab === 'users') { void loadUsers(); }
              else if (activeTab === 'rooms') { void loadRooms(); }
              else if (activeTab === 'codes') { void loadCodes(); }
              else if (activeTab === 'special') { setSpecialRefresh(v=>v+1); }
              else if (activeTab === 'content') { setContentRefresh(v=>v+1); }
            }}
          >
            <AdminIcon name="again"/>刷新数据
          </button>
          <button type="button" className="admin-tool-btn danger" onClick={handleLogout}>
            登出
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="admin-nav-bar" data-expanded={moreOpen} aria-label="管理后台">
        {sections.map(([id,title,icon],i)=><button type="button" key={id} className={'admin-nav-item'+(activeTab===id?' is-active':'')+(i>=3?' admin-more-item':'')}
          aria-current={activeTab===id?'page':undefined}
          onClick={()=>{
            if(id==='rooms'){setRoomSubTab('active');setRoomOffset(0)}
            setActiveTab(id);setMoreOpen(false);
          }}><AdminIcon name={icon} size={15}/>{title}</button>)}
        <button type="button" className="admin-nav-item admin-more-toggle" aria-expanded={moreOpen}
          onClick={()=>setMoreOpen(!moreOpen)}>{moreOpen?'收起 ▴':'更多 ▾'}</button>
      </nav>

      {/* Main Container */}
      <div className="admin-main-container">
        {activeTab==='analytics'?<AdminAnalytics request={adminApi} refreshToken={analyticsRefresh} replay={handleViewGameReplay} />:
         <div className="admin-page-heading"><h2>{sections.find(([id])=>id===activeTab)![1]}</h2></div>}
        {activeTab==='special'&&<SpecialAdmin request={adminApi} refreshToken={specialRefresh} onRoomsChanged={loadOverview}/>}
        {activeTab==='content'&&<AdminContentSafety request={adminApi} refreshToken={contentRefresh}/>}
        {codeUser&&<PlayerCodeEditor user={codeUser} request={adminApi} onClose={()=>setCodeUser(null)} onSaved={()=>void loadUsers()}/>}
        {passphraseUser&&<AdminPassphraseReset key={passphraseUser.id} user={passphraseUser} request={adminApi} onClose={()=>setPassphraseUser(null)}/>}
        {/* ================= Tab 1: Overview ================= */}
        {activeTab === 'overview' && (
          <div>
            {/* Free Access Mode Highlight Banner */}
            <div className="admin-banner-card">
              <div className="admin-banner-content">
                <h4>
                  <span>{!settings ? '正在读取运营策略…' : settings.freeAccessMode ? '公测全员畅玩模式生效中' : '商业化运营模式（广告+VIP）生效中'}</span>
                </h4>
                <p>
                  {!settings ? null : settings.freeAccessMode
                    ? '所有玩家均可免费使用战绩复盘、高级角色和房主管理功能。'
                    : `玩家观看激励视频可获得 ${settings?.adRewardHours ?? 24} 小时灵气特权，也可兑换 VIP 会员。`}
                </p>
              </div>
              <button
                type="button"
                className="admin-primary-btn"
                disabled={!settings} onClick={toggleFreeAccessMode}
                style={{ padding: '8px 16px', fontSize: '13px' }}
              >
                {settings?.freeAccessMode ? '切换为商业化模式' : '一键恢复全员免费模式'}
              </button>
            </div>

            {/* Metrics */}
            <div className="admin-metric-grid">
              <div className="admin-metric-card">
                <span className="admin-metric-label"><AdminIcon name="people"/>累计注册用户</span>
                <span className="admin-metric-value">{overview?.totalUsers ?? '…'}</span>
              </div>
              <div className="admin-metric-card">
                <span className="admin-metric-label"><AdminIcon name="up"/>今日新增用户</span>
                <span className="admin-metric-value">{overview?.todayNewUsers ?? '…'}</span>
              </div>
              <div className="admin-metric-card">
                <span className="admin-metric-label"><AdminIcon name="room"/>活跃房间</span>
                <span className="admin-metric-value">{overview?.activeRoomsCount ?? '…'}</span>
              </div>
              <div className="admin-metric-card">
                <span className="admin-metric-label"><AdminIcon name="again"/>在线连接</span>
                <span className="admin-metric-value">{overview?.onlineConnections ?? '…'}</span>
              </div>
              <div className="admin-metric-card">
                <span className="admin-metric-label"><AdminIcon name="duel"/>累计对局总数</span>
                <span className="admin-metric-value">{overview?.totalGames ?? '…'}</span>
              </div>
              <div className="admin-metric-card">
                <span className="admin-metric-label"><AdminIcon name="cal"/>今日对局场次</span>
                <span className="admin-metric-value">{overview?.todayGames ?? '…'}</span>
              </div>
            </div>

            {/* Quick Actions Panel */}
            <div className="admin-panel">
              <h3 className="admin-panel-title">常用操作</h3>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                <button type="button" className="admin-action-btn" onClick={() => setActiveTab('strategy')}>
                  发送全服实时公告
                </button>
                <button type="button" className="admin-action-btn" onClick={() => setActiveTab('users')}>
                  查询与管理仙友
                </button>
                <button type="button" className="admin-action-btn" onClick={() => {setRoomSubTab('active');setRoomOffset(0);setActiveTab('rooms');}}>
                  巡查法坛房间
                </button>
                <button type="button" className="admin-action-btn" onClick={() => setActiveTab('codes')}>
                  批量生成 VIP 兑换码
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= Tab 2: Strategy ================= */}
        {activeTab === 'strategy' && (
          <div>
            <div className="admin-panel">
              <h3 className="admin-panel-title">游戏访问与会员策略</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
                <div className="admin-strategy-mode">
                  <div>
                    <strong style={{ fontSize: '15px', color: '#f8fafc' }}>公测全员畅玩模式</strong>
                    <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#94a3b8' }}>
                      开启后，全体玩家无需看广告、无需开通 VIP，即可免费体验战绩复盘、高级阵营板子与房主管理特权。
                    </p>
                  </div>
                  <button
                    type="button"
                    className="admin-primary-btn"
                    disabled={!settings} onClick={toggleFreeAccessMode}
                  >
                    {settings?.freeAccessMode ? '已开启（全员免费）' : '已关闭（商业模式）'}
                  </button>
                </div>

                <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '16px' }}>
                  <strong style={{ fontSize: '15px', color: '#f8fafc' }}>激励视频广告特权奖励时长</strong>
                  <p style={{ margin: '4px 0 10px', fontSize: '13px', color: '#94a3b8' }}>
                    在商业化模式下，玩家观看 1 次激励视频所获得的地仙特权时长（单位：小时）。
                  </p>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <input
                      type="number"
                      value={settings?.adRewardHours ?? 24}
                      onChange={e => {
                        const val = parseInt(e.target.value, 10);
                        if (!isNaN(val)) setSettings(s => s ? { ...s, adRewardHours: val } : s);
                      }}
                      className="admin-input"
                      style={{ width: '120px' }}
                    />
                    <span style={{ fontSize: '13px', color: '#cbd5e1' }}>小时</span>
                    <button
                      type="button"
                      className="admin-tool-btn"
                      onClick={async () => {
                        if (!settings) return;
                        if (!Number.isInteger(settings.adRewardHours) || settings.adRewardHours < 1 || settings.adRewardHours > 720) {
                          gameNotice('特权时长须为 1–720 之间的整数小时');
                          return;
                        }
                        await adminApi('/settings', { key: 'ad_reward_hours', value: settings.adRewardHours });
                        gameNotice('已保存特权时长设置！');
                      }}
                    >
                      保存配置
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Broadcast Announcement */}
            <div className="admin-panel">
              <h3 className="admin-panel-title">全服公告</h3>
              <p style={{ fontSize: '13px', color: '#94a3b8', margin: '0 0 14px' }}>
                推送后，当前在线玩家将立即看到公告。
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <textarea
                  value={announcementInput}
                  onChange={e => setAnnouncementInput(e.target.value)}
                  rows={3}
                  className="admin-input admin-broadcast"
                  placeholder="请输入要向全服仙友广播的公告内容…"
                />
                <div className="admin-broadcast-actions">
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={announcementEnabled}
                      onChange={e => setAnnouncementEnabled(e.target.checked)}
                    />
                    <span>启用此广播横幅并在大厅循环展示</span>
                  </label>
                  <button type="button" className="admin-primary-btn" onClick={handleBroadcastAnnouncement}>
                    立即推送全服广播
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= Tab 3: Users ================= */}
        {activeTab === 'users' && (
          <div className="admin-panel">
            <h3 className="admin-panel-title">
              <span>仙友用户列表 ({userTotal})</span>
            </h3>

            {/* Search Bar & Batch Clean */}
            <div className="admin-form-row" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                placeholder="搜索仙友（输入6位仙友码 / 昵称 / UUID）…"
                value={userSearchQuery}
                onChange={e => setUserSearchQuery(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') void loadUsers(userSearchQuery); }}
                className="admin-input admin-search-input"
              />
              <button type="button" className="admin-primary-btn" onClick={() => void loadUsers(userSearchQuery)}>
                搜索
              </button>
              {(userSearchQuery || appliedUserQuery.current) && (
                <button type="button" className="admin-tool-btn" onClick={() => { setUserSearchQuery(''); void loadUsers(''); }}>
                  清空
                </button>
              )}
              <button
                type="button"
                className="admin-tool-btn"
                disabled={exportBusy}
                onClick={async () => {
                  setExportBusy(true);
                  try {
                    const rows = await fetchAllAdminUsers(adminApi, appliedUserQuery.current, userOrder.order, userMin);
                    const csv = buildAdminUsersCsv(rows, settings?.freeAccessMode);
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `avalon-users-${new Date().toISOString().slice(0, 10)}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                  } catch (err: any) {
                    gameNotice(err.message || '导出失败');
                  } finally {
                    setExportBusy(false);
                  }
                }}
                title="导出当前筛选条件下的全部仙友用户数据"
              >
                {exportBusy ? '导出中…' : '导出名单'}
              </button>
              <button
                type="button"
                className="admin-action-btn danger"
                style={{
                  marginLeft: 'auto',
                  background: 'rgba(239, 68, 68, 0.15)',
                  borderColor: 'rgba(239, 68, 68, 0.5)',
                  color: '#fca5a5',
                  padding: '6px 12px',
                  fontWeight: 600,
                  fontSize: '13px',
                }}
                disabled={cleanupBusy}
                onClick={previewCleanup}
                title="预览全站可清理的无战绩账号"
              >
                批量清理无战绩账号
              </button>
            </div>

            {cleanup && <CleanupDialog preview={cleanup} busy={cleanupBusy} onCancel={() => setCleanup(undefined)} onConfirm={handleBatchDeleteEmptyUsers} />}

            <div className="admin-order-tools">
              <Minimum value={userMin} onChange={setUserMin} basis="有效完赛局数"/>
              <SortSelect compact state={userOrder} options={userSorts}/>
            </div>
            {listError&&<p role="alert">{listError}</p>}
            {/* Desktop User Table */}
            <div className="admin-desktop-table admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>仙友</th>
                    <th>6位仙友码</th>
                    <SortHead state={userOrder} field="channel">注册渠道</SortHead>
                    <th>仙位/特权</th>
                    <SortHead state={userOrder} field="vip">会员到期</SortHead>
                    <th>状态</th>
                    <SortHead state={userOrder} field="games">对局场次</SortHead>
                    <SortHead state={userOrder} field="rate">完赛胜率</SortHead>
                    <SortHead state={userOrder} field="last">最近结算</SortHead>
                    <SortHead state={userOrder} field="friends">好友数</SortHead>
                    <SortHead state={userOrder} field="registered">注册时间</SortHead>
                    <th>管理操作</th>
                  </tr>
                </thead>
                <tbody>
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={12} style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                        暂未找到匹配的仙友
                      </td>
                    </tr>
                  ) : (
                    users.map(u => (
                      <tr key={u.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontWeight: 600, color: '#f8fafc' }}>{u.nickname}</span>
                          </div>
                        </td>
                        <td>
                          <code style={{ color: '#ffd875', fontSize: '13px' }}>{u.playerCode}</code>
                        </td>
                        <td>
                          <span className={u.registrationChannel === 'wechat' ? 'badge-free' : 'badge-normal'}>
                            {channelLabel(u.registrationChannel)}
                          </span>
                        </td>
                        <td>
                          {u.isVip ? (
                            <span className="badge-vip" title={`到期时间：${u.vipUntil}`}>
                              尊享会员
                            </span>
                          ) : settings?.freeAccessMode ? (
                            <span className="badge-free">公测全免</span>
                          ) : (
                            <span className="badge-normal">普通仙友</span>
                          )}
                        </td>
                        <td>{u.vipUntil?new Date(u.vipUntil).toLocaleDateString():'—'}</td>
                        <td>
                          {u.isBanned ? (
                            <span className="badge-banned" title={u.bannedReason || ''}>
                              已封禁
                            </span>
                          ) : (
                            <span style={{ color: '#4ade80', fontSize: '12px' }}>● 正常</span>
                          )}
                        </td>
                        <td>{u.gamesCount} 局</td>
                        <td>{pct(u.wins,u.completedCount)}<small> · {u.completedCount} 局</small></td>
                        <td>{u.lastGameAt?new Date(u.lastGameAt).toLocaleString():'—'}</td>
                        <td>{u.friendsCount} 人</td>
                        <td style={{ fontSize: '12px', color: '#94a3b8' }}>
                          {new Date(u.createdAt).toLocaleDateString()}
                        </td>
                        <td>
                          <button type="button" className="admin-action-btn" onClick={()=>setCodeUser(u)}>改仙友码</button>
                          <button type="button" className="admin-action-btn" onClick={()=>setPassphraseUser(u)}>重置口令</button>
                          <button type="button" className="admin-action-btn" onClick={() => handleGrantVip(u)} title="赠送VIP">
                            赠会员
                          </button>
                          <button
                            type="button"
                            className={`admin-action-btn ${u.isBanned ? '' : 'danger'}`}
                            onClick={() => handleBanUser(u)}
                          >
                            {u.isBanned ? '解封' : '封禁'}
                          </button>
                          <button type="button" className="admin-action-btn" onClick={() => handleViewFriends(u)} title="查看好友关系">
                            社交
                          </button>
                          <button type="button" className="admin-action-btn" onClick={() => handleResetProfile(u)} title="重置资料">
                            重置资料
                          </button>
                          <button
                            type="button"
                            className="admin-action-btn danger"
                            style={{
                              color: u.gamesCount > 0 ? '#64748b' : '#f87171',
                              borderColor: u.gamesCount > 0 ? 'rgba(255,255,255,0.08)' : 'rgba(239, 68, 68, 0.4)',
                              cursor: u.gamesCount > 0 ? 'not-allowed' : 'pointer',
                              opacity: u.gamesCount > 0 ? 0.45 : 1,
                            }}
                            onClick={() => handleDeleteUser(u)}
                            title={u.gamesCount > 0 ? `该仙友有 ${u.gamesCount} 局历史对局战绩，不可删除` : '彻底删除该无战绩账号'}
                            disabled={u.gamesCount > 0}
                          >
                            删除
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile User Cards */}
            <div className="admin-mobile-cards admin-user-cards">
              {users.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                  暂未找到匹配的仙友
                </div>
              ) : (
                users.map(u => (
                  <div key={u.id} className="admin-user-card">
                    <div className="admin-user-card-head">
                      <div className="admin-user-card-name">
                        <span>{u.nickname}</span>
                        <span className="admin-user-card-code">#{u.playerCode}</span>
                      </div>
                      <div className="admin-user-card-badges">
                        {u.isVip ? (
                          <span className="badge-vip" title={`到期时间：${u.vipUntil}`}>会员</span>
                        ) : settings?.freeAccessMode ? (
                          <span className="badge-free">公测全免</span>
                        ) : (
                          <span className="badge-normal">普通</span>
                        )}
                        {u.isBanned ? (
                          <span className="badge-banned" title={u.bannedReason || ''}>封禁</span>
                        ) : (
                          <span style={{ color: '#4ade80', fontSize: '11px', fontWeight: 600 }}>● 正常</span>
                        )}
                      </div>
                    </div>

                    <div className="admin-user-card-meta">
                      <span>渠道 {channelLabel(u.registrationChannel)}</span>
                      <span>{u.gamesCount} 局</span>
                      <span>完赛胜率 {pct(u.wins,u.completedCount)} · {u.completedCount} 局</span>
                      <span>最近结算 {u.lastGameAt?new Date(u.lastGameAt).toLocaleString():'—'}</span>
                      {u.vipUntil&&<span>会员到期 {new Date(u.vipUntil).toLocaleDateString()}</span>}
                      <span>{u.friendsCount} 位好友</span>
                      <span>{new Date(u.createdAt).toLocaleDateString()}</span>
                    </div>

                    <div className="admin-user-card-actions">
                      <button type="button" className="admin-action-btn" onClick={()=>setCodeUser(u)}>改仙友码</button>
                      <button type="button" className="admin-action-btn" onClick={()=>setPassphraseUser(u)}>重置口令</button>
                          <button type="button" className="admin-action-btn" onClick={() => handleGrantVip(u)} title="赠送VIP">
                        赠VIP
                      </button>
                      <button
                        type="button"
                        className={`admin-action-btn ${u.isBanned ? '' : 'danger'}`}
                        onClick={() => handleBanUser(u)}
                      >
                        {u.isBanned ? '解封' : '封禁'}
                      </button>
                      <button type="button" className="admin-action-btn" onClick={() => handleViewFriends(u)} title="查看社交圈">
                        社交
                      </button>
                      <button type="button" className="admin-action-btn" onClick={() => handleResetProfile(u)} title="重置资料">
                        重置资料
                      </button>
                      <button
                        type="button"
                        className="admin-action-btn danger"
                        style={{
                          color: u.gamesCount > 0 ? '#64748b' : '#f87171',
                          borderColor: u.gamesCount > 0 ? 'rgba(255,255,255,0.08)' : 'rgba(239, 68, 68, 0.4)',
                          cursor: u.gamesCount > 0 ? 'not-allowed' : 'pointer',
                          opacity: u.gamesCount > 0 ? 0.45 : 1,
                        }}
                        onClick={() => handleDeleteUser(u)}
                        title={u.gamesCount > 0 ? `该仙友有 ${u.gamesCount} 局历史对局战绩，不可删除` : '彻底删除该无战绩账号'}
                        disabled={u.gamesCount > 0}
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            {users.length < userTotal && (
              <div style={{ textAlign: 'center', marginTop: '12px' }}>
                <button type="button" className="admin-tool-btn" onClick={() => void loadUsers(appliedUserQuery.current, users.length)}>
                  加载更多用户（{users.length}/{userTotal}）
                </button>
              </div>
            )}

            {/* Friend Network Modal */}
            {userFriendsModal && (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  background: 'rgba(0,0,0,0.7)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 100,
                  padding: '20px',
                }}
              >
                <div className="admin-panel" style={{ maxWidth: '500px', width: '100%', maxHeight: '80vh', overflowY: 'auto' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <h3 style={{ margin: 0, color: '#ffd875' }}>【{userFriendsModal.userName}】的仙友圈子</h3>
                    <button type="button" className="admin-tool-btn" onClick={() => setUserFriendsModal(null)}>
                      关闭
                    </button>
                  </div>
                  {userFriendsModal.friends.length === 0 ? (
                    <p style={{ color: '#94a3b8' }}>暂无好友记录</p>
                  ) : (
                    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {userFriendsModal.friends.map(f => (
                        <li key={f.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'rgba(30,41,59,0.5)', borderRadius: '6px' }}>
                          <span>{f.nickname} ({f.player_code})</span>
                          <span style={{ fontSize: '12px', color: f.status === 'accepted' ? '#4ade80' : '#f59e0b' }}>
                            {f.status === 'accepted' ? '已互关好友' : '申请中'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= Tab 4: Rooms & Matches ================= */}
        {activeTab === 'rooms' && (
          <div className="admin-panel">
            <h3 className="admin-panel-title">法坛对局监控</h3>
            <div className="admin-room-filters">
              {([...Object.keys(roomFilters),'history'] as (AdminRoomFilter|'history')[]).map(filter=>
                <button type="button" key={filter} aria-pressed={roomSubTab===filter} className="admin-tool-btn"
                  onClick={()=>{setRoomOffset(0);roomOrder.set(undefined);setRoomSubTab(filter);}}>
                  {filter==='history'?'历史对局':roomFilters[filter]}
                </button>)}
              <button type="button" className="admin-tool-btn" onClick={()=>setActiveTab('special')}>专属房间</button>
            </div>
            {roomSubTab!=='history'&&<SortSelect state={{...roomOrder,set:next=>{setRoomOffset(0);roomOrder.set(next)}}}
              options={roomSubTab==='pending'?{...roomSorts,offline:'离线时间',recycle:'预计回收时间'}:roomSorts}/>}
            {roomError && <p role="alert">{roomError}</p>}
            {roomSubTab !== 'history' && (roomOffset>0 || moreRooms) && <div className="admin-room-pages">
              <button className="admin-tool-btn" disabled={!roomOffset} onClick={()=>setRoomOffset(roomOffset-20)}>上一页</button>
              第 {roomOffset/20+1} 页
              <button className="admin-tool-btn" disabled={!moreRooms} onClick={()=>setRoomOffset(roomOffset+20)}>下一页</button>
            </div>}
            {roomSubTab !== 'history' ? (
              activeRooms.length === 0 ? (
                <div style={{ textAlign: 'center', color: '#94a3b8', padding: '36px' }}>
                  当前没有符合条件的房间
                </div>
              ) : (
                <div className="admin-room-grid">
                  {activeRooms.map(r => (
                    <div key={r.id} className="admin-room-card">
                      <div className="admin-room-head">
                        <span className="admin-room-code">房间 #{r.code}</span>
                        <span className={r.phase === 'playing' ? 'badge-vip' : 'badge-free'}>
                          {adminRoomPhaseLabel(r.phase)}
                        </span>
                      </div>
                      <div style={{ fontSize: '13px', color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div>房主：<span className="admin-room-host">{r.hostNickname}</span></div>
                        <div>在线 {r.onlineCount} 人 · 在席 {r.memberCount} / {r.playerCount} 人</div>
                        {roomTiming(r,roomNow).map((line,i)=><div className="admin-room-time" key={i}>{line}</div>)}
                        <div>语音：{r.voiceChatEnabled ? '开启' : '无语音'}</div>
                        <div style={{ fontSize: '12px', color: '#94a3b8' }}>
                          创建于：{new Date(r.createdAt).toLocaleTimeString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="admin-action-btn danger"
                        onClick={() => handleKillRoom(r)}
                        style={{ alignSelf: 'flex-start', marginTop: '6px' }}
                      >
                        一键强制解散
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <div>
                <SortSelect compact options={gameSorts} state={gameOrder}/>
                {/* Desktop Match History Table */}
                <div className="admin-desktop-table admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>对局 ID</th>
                        <th>房号</th>
                        <SortHead state={gameOrder} field="players">人数</SortHead>
                        <th>胜利阵营</th>
                        <th>结束原因</th>
                        <SortHead state={gameOrder} field="started">开局时间</SortHead>
                        <SortHead state={gameOrder} field="ended">结束时间</SortHead>
                        <SortHead state={gameOrder} field="duration">对局时长</SortHead>
                        <th>管理操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gameHistory.length === 0 ? (
                        <tr>
                          <td colSpan={9} style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                            暂无历史对局数据
                          </td>
                        </tr>
                      ) : (
                        gameHistory.map(g => (
                          <tr key={g.id}>
                            <td>
                              <code style={{ fontSize: '11px', color: '#ffd875' }}>{g.id.slice(0, 8)}</code>
                            </td>
                            <td>{g.roomCode}</td>
                            <td>{g.playerCount} 人局</td>
                            <td>
                              {g.winner === 'blue' ? (
                                <span style={{ color: '#38bdf8', fontWeight: 600 }}>蓝方 · 取经正果</span>
                              ) : g.winner === 'red' ? (
                                <span style={{ color: '#f87171', fontWeight: 600 }}>红方 · 群妖乱道</span>
                              ) : (
                                <span style={{ color: '#94a3b8' }}>平局/中止</span>
                              )}
                            </td>
                            <td style={{ fontSize: '12px', color: '#cbd5e1' }}>{g.reason || '—'}</td>
                            <td style={{ fontSize: '12px', color: '#94a3b8' }}>
                              {new Date(g.createdAt).toLocaleString()}
                            </td>
                            <td style={{ fontSize: '12px', color: '#94a3b8' }}>
                              {g.endedAt ? new Date(g.endedAt).toLocaleString() : '—'}
                            </td>
                            <td>{duration(g)}</td>
                            <td>
                              <button
                                type="button"
                                className="admin-action-btn"
                                disabled={replayLoading}
                                onClick={() => handleViewGameReplay(g.id)}
                                title="点击调取本局完整复盘"
                              >
                                查看复盘
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Match History Cards */}
                <div className="admin-mobile-cards admin-game-cards">
                  {gameHistory.length === 0 ? (
                    <div style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                      暂无历史对局数据
                    </div>
                  ) : (
                    gameHistory.map(g => (
                      <div key={g.id} className="admin-game-card">
                        <div className="admin-game-card-head">
                          <span style={{ fontWeight: 700, color: '#f8fafc' }}>
                            房间 #{g.roomCode} <small style={{ color: '#94a3b8' }}>({g.playerCount}人局)</small>
                          </span>
                          <span className="admin-game-card-winner">
                            {g.winner === 'blue' ? (
                              <span style={{ color: '#38bdf8' }}>蓝方 · 取经正果</span>
                            ) : g.winner === 'red' ? (
                              <span style={{ color: '#f87171' }}>红方 · 群妖乱道</span>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>平局/中止</span>
                            )}
                          </span>
                        </div>
                        <div className="admin-game-card-meta">
                          <div>开局时间：{new Date(g.createdAt).toLocaleString()}</div>
                          <div>对局时长：{duration(g)}</div>
                          <div>结案原因：{g.reason || '—'}</div>
                          <div>结束时间：{g.endedAt ? new Date(g.endedAt).toLocaleString() : '—'}</div>
                          <div>对局ID：<code style={{ fontSize: '11px', color: '#ffd875' }}>{g.id}</code></div>
                        </div>
                        <button
                          type="button"
                          className="admin-primary-btn"
                          disabled={replayLoading}
                          onClick={() => handleViewGameReplay(g.id)}
                          style={{ width: '100% !important', padding: '8px 12px', fontSize: '13px' }}
                        >
                          {replayLoading ? '读取复盘中…' : '查看本局完整复盘'}
                        </button>
                      </div>
                    ))
                  )}
                </div>
                {moreGames && (
                  <div style={{ textAlign: 'center', marginTop: '12px' }}>
                    <button type="button" className="admin-tool-btn" onClick={() => void loadRooms(gameHistory.length)}>
                      加载更多历史对局
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= Tab 5: Redemption Codes ================= */}
        {activeTab === 'codes' && (
          <div>
            {/* Generator Form */}
            <div className="admin-panel">
              <h3 className="admin-panel-title">批量生成 VIP 兑换码</h3>
              <form onSubmit={handleGenerateCodes} className="admin-form-row">
                <div className="admin-input-group">
                  <label className="admin-input-label">生成数量</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={codeGenCount}
                    onChange={e => setCodeGenCount(parseInt(e.target.value, 10))}
                    className="admin-input"
                    style={{ width: '100px' }}
                  />
                </div>
                <div className="admin-input-group">
                  <label className="admin-input-label">VIP 有效天数</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={codeGenDays}
                    onChange={e => setCodeGenDays(parseInt(e.target.value, 10))}
                    className="admin-input"
                    style={{ width: '120px' }}
                  />
                </div>
                <div className="admin-input-group" style={{ flex: 1, minWidth: '200px' }}>
                  <label className="admin-input-label">备注说明（可选）</label>
                  <input
                    type="text"
                    placeholder="如：小红书公测抽奖福利 / 社群专属"
                    value={codeGenNote}
                    onChange={e => setCodeGenNote(e.target.value)}
                    className="admin-input"
                  />
                </div>
                <button type="submit" className="admin-primary-btn">
                  立即生成
                </button>
              </form>
            </div>

            {/* Codes List */}
            <div className="admin-panel">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                <h3 className="admin-panel-title" style={{ margin: 0 }}>
                  <span>兑换码库存与核销记录 ({codes.length})</span>
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  {copyFeedback && <span style={{ color: '#34d399', fontSize: '13px' }}>{copyFeedback}</span>}
                  <button type="button" className="admin-tool-btn" onClick={handleCopyUnusedCodes}>
                    {moreCodes?'复制已加载的可用码':'一键复制全部可用码'}
                  </button>
                </div>
              </div>

              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>兑换码</th>
                      <SortHead state={codeOrder} field="days">VIP 天数</SortHead>
                      <th>备注说明</th>
                      <th>核销状态</th>
                      <th>兑换玩家</th>
                      <SortHead state={codeOrder} field="redeemed">兑换时间</SortHead>
                      <SortHead state={codeOrder} field="created">创建时间</SortHead>
                    </tr>
                  </thead>
                  <tbody>
                    {codes.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', color: '#94a3b8', padding: '24px' }}>
                          暂无兑换码记录，请在上方批量生成
                        </td>
                      </tr>
                    ) : (
                      codes.map(c => (
                        <tr key={c.code} onClick={() => setSelectedCode(prev => prev?.code === c.code ? null : c)} style={{ cursor: 'pointer' }}>
                          <td>
                            <code style={{ fontSize: '14px', color: '#ffd875', fontWeight: 700, letterSpacing: '1px' }}>
                              {c.code}
                            </code>
                          </td>
                          <td>{c.days} 天</td>
                          <td style={{ color: '#cbd5e1' }}>{c.note || '—'}</td>
                          <td>
                            {c.redeemedAt ? (
                              <span style={{ color: '#94a3b8', fontSize: '12px' }}>已核销</span>
                            ) : (
                              <span style={{ color: '#4ade80', fontSize: '12px', fontWeight: 600 }}>● 可使用</span>
                            )}
                          </td>
                          <td>{c.redeemerNickname || '—'}</td>
                          <td style={{ fontSize: '12px', color: '#94a3b8' }}>
                            {c.redeemedAt ? new Date(c.redeemedAt).toLocaleString() : '—'}
                          </td>
                          <td style={{ fontSize: '12px', color: '#94a3b8' }}>
                            {new Date(c.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {listError&&<p role="alert">{listError}</p>}
              {moreCodes&&<button type="button" className="admin-tool-btn" onClick={()=>void loadCodes(codes.length)}>加载更多兑换码</button>}
              {selectedCode && (
                <div style={{ marginTop: '12px', padding: '10px 14px', borderRadius: '8px', background: 'rgba(255,216,117,0.08)', border: '1px solid rgba(255,216,117,0.28)', fontSize: '13px', color: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                  <span>
                    <code style={{ color: '#ffd875', fontWeight: 700 }}>{selectedCode.code}</code> · {selectedCode.days}天 · {selectedCode.note || '无备注'} · {selectedCode.redeemerNickname ? `已由 ${selectedCode.redeemerNickname} 兑换` : '未使用'}
                  </span>
                  <button type="button" className="admin-tool-btn" onClick={() => setSelectedCode(null)}>收起</button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Admin Replay Inspection Modal */}
      {inspectingReplay && (
        <div className="admin-replay-modal-backdrop" onClick={() => setInspectingReplay(null)}>
          <div className="admin-replay-modal" role="dialog" aria-label="法坛对局全景复盘" onClick={e => e.stopPropagation()}>
            <div className="admin-replay-modal-head">
              <h3 className="admin-replay-modal-title">
                <span>法坛对局全景复盘</span>
                <span style={{ fontSize: '12px', color: '#ffd875', fontWeight: 500, marginLeft: '6px' }}>
                  ({inspectingReplay.playerCount}人局 · 胜者：{inspectingReplay.result.winner === 'blue' ? '蓝方' : inspectingReplay.result.winner === 'red' ? '红方' : '中断'})
                </span>
              </h3>
              <button
                type="button"
                className="admin-tool-btn"
                onClick={() => setInspectingReplay(null)}
                style={{ padding: '4px 10px', fontSize: '13px' }}
              >
                ✕ 关闭
              </button>
            </div>
            <div className="admin-replay-modal-body">
              <ReplayView replay={inspectingReplay} />
              <AdminRoleAssignmentAudit replay={inspectingReplay} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
