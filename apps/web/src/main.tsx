import './array-at-compat';
import { deployment } from './deployment';
import { QuestMedallion } from './QuestMedallion';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as Label from '@radix-ui/react-label';
import {
  defaultSettings,
  defaultBrawlSettings,
  normalizeBrawlSettings,
  defaultAnonymousTeamVote,
  type Command,
  type Member,
  type Player,
  type Role,
  type RoomView,
  type Settings,
  type User,
} from '@avalon/contracts';
import {
  BRAWL_PLAYER_CONFIG,
  MISSION_SIZES,
  ROLE_CONFIG,
  captain as getCaptainId,
  createGame,
  failuresRequiredFor,
  missionSizesFor,
  isEnded,
  projectGame,
  roleHistoryAfterDeal,
  teamOf,
  transition,
  type GameState,
} from '@avalon/game-core';
import './style.css';
import './scenes.css';
import './player-flow.css';
import './home-duel.css';
import './sound.css';
import './account.css';
import { ReadyReminder } from './ReadyReminder';
import './feedback.css';
import './chronicle.css';
import './layout-guardrails.css';
import './mobile-core.css';
import { Modal } from './Modal';
import { GamePanel } from './GamePanel';
import { PracticeSeatPicker } from './PracticeSeatPicker';
import { RoomConnection } from './room-connection';
import { api, describe, setExpectedAccountUserId } from './api';
import { AccountIdentityCheck, announceAccountSessionChange, subscribeAccountSessionChanges } from './account-session-sync';
import { GameErrorBoundary } from './GameErrorBoundary';
import './account-session-sync.css';
import { AccountPanel, ProfileEditor } from './AccountPanel';
import { ForcedPassphraseScreen } from './AccountRecovery';
import { PresetsPanel, SettingsFields, settingsText } from './PresetsPanel';
import { Emblem, PlayerAvatar, WECHAT_SAMPLE_AVATARS, roleTeam } from './Heraldry';
import { GuidePanel } from './GuidePanel';
import { RolePortrait } from './RolePortrait';
import { WUYUE_MISSIONS, roleNames, roleTitles } from './roles';
import { knownAccountsList, rememberAccount } from './known-accounts';
import { RoomCreationAccess, RoomPasswordSettings, type CreationAccess } from './RoomAccess';
import { LobbyHome } from './LobbyHome';
import { EntryDialog, type EntryIntent, type KnownAccount } from './EntryDialog';
import { SoundProvider, SoundButton, useSound, useGameSound, useNavigationSound } from './SoundSettings';
import { VoiceControls } from './VoiceControls';
import {VoiceSession} from './voice-session';
import {useVoiceWakeLock} from './use-voice-wake-lock';
import { SeatMicBadge } from './SeatMicBadge';
import { FriendsModal, RoomInvitationToast, DirectChatToast } from './FriendsModal';
import { voiceManager, type VoiceState } from './agora-voice';
import { uuidToRtcUid, type VoiceTokenResponse, type FriendSummary, type RoomChatMessage } from '@avalon/contracts';
import { AdminDashboard } from './AdminDashboard';
import { ChatDrawer } from './ChatDrawer';
import { RolePreferenceModal } from './RolePreferenceModal';
import { WebHandoffEntry } from './WebHandoffGate';
import { readWebHandoff } from './web-handoff';
import { RoomVoiceHint } from './RoomVoiceHint';

const BOT_NAMES = ['仙友2号', '仙友3号', '仙友4号', '仙友5号', '仙友6号', '仙友7号', '仙友8号', '仙友9号', '仙友10号', '仙友11号', '仙友12号'];

function groupRoles(roles: Role[]): Array<{ role: Role; count: number }> {
  const counts = new Map<Role, number>();
  for (const r of roles) counts.set(r, (counts.get(r) ?? 0) + 1);
  return [...counts.entries()].map(([role, count]) => ({ role, count }));
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function App() {
  const [page, setPage] = useState<'table' | 'account' | 'guide' | 'admin'>(() => {
    if (typeof window !== 'undefined') {
      const search = new URLSearchParams(window.location.search);
      if (search.has('admin') || search.get('page') === 'admin' || window.location.hash.includes('admin') || deployment.isAdmin(window.location.pathname)) {
        return 'admin';
      }
      if (search.get('page') === 'guide' || window.location.hash.includes('guide')) {
        return 'guide';
      }
    }
    return 'table';
  });
  const guideReturn = useRef<'table' | 'account'>('table');
  const [replayId, setReplayId] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const currentUserRef = useRef<User | null>(null);
  const identityGeneration = useRef(0);
  const identityCheck = useRef(new AccountIdentityCheck(() => api<{user:User;roomId:string|null}>('/me')));
  const [accountConflict, setAccountConflict] = useState('');
  const [identityEpoch, setIdentityEpoch] = useState(0);
  const [checkingIdentity, setCheckingIdentity] = useState(false);
  const checkingIdentityRef = useRef(false);
  useLayoutEffect(() => {
    currentUserRef.current = user;
    setExpectedAccountUserId(user?.id);
  }, [user?.id]);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [announcement, setAnnouncement] = useState<{ text: string; enabled: boolean } | null>(null);
  const [freeAccessMode, setFreeAccessMode] = useState<boolean>(false);
  const [entryIntent, setEntryIntent] = useState<EntryIntent | null>(null);
  const [inviteKey, setInviteKey] = useState(() => new URLSearchParams(window.location.search).get('invite') ?? '');
  const [knownAccounts, setKnownAccounts] = useState<KnownAccount[]>(knownAccountsList);
  const saveKnownAccount = (u: User) => setKnownAccounts(rememberAccount(u));
  useEffect(()=>{if(user)setKnownAccounts(rememberAccount(user));},[user?.id,user?.playerCode]);
  const [creationAccess,setCreationAccess]=useState<CreationAccess>({});
  const [joinPassword,setJoinPassword]=useState('');
  const [joinNeedsPassword,setJoinNeedsPassword]=useState(false);
  // Manual room-code entry starts empty; an explicit invitation is retained separately until joining.
  const [key, setKey] = useState('');
  const [joinOpen, setJoinOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [selectedMode, setSelectedMode] = useState<'classic' | 'brawl'>(() => {
    if (typeof window !== 'undefined') {
      const search = new URLSearchParams(window.location.search);
      if (search.get('mode') === 'brawl') return 'brawl';
    }
    return 'classic';
  });
  const [setupSettings, setSetupSettings] = useState<Settings>(() => ({
    ...defaultSettings,
    playerCount: 6,
    captainMode: 'random_order',
    anonymousTeamVote: true,
    earlyAssassinationEnabled: true,
  }));
  const pendingSettingsRef = useRef<Settings | null>(null);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [rolePrefModalOpen, setRolePrefModalOpen] = useState(false);
  const [kickTarget, setKickTarget] = useState<Member | null>(null);
  const [invite, setInvite] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [connection, setConnection] = useState('连接中');
  const transportRef = useRef<RoomConnection | null>(null);
  const [bootRetry, setBootRetry] = useState(0);

  // Agora Voice & Friends State
  const [voiceState, setVoiceState] = useState<VoiceState>(() => voiceManager.getState());
  const voiceSessionRef=useRef<VoiceSession|null>(null);
  if(!voiceSessionRef.current)voiceSessionRef.current=new VoiceSession(voiceManager,
    roomId=>api<VoiceTokenResponse>(`/rooms/${roomId}/voice-token`),
    err=>setError('无法恢复语音：'+(err instanceof Error?err.message:'请检查网络或麦克风权限')));
  const voiceWakeLock=useVoiceWakeLock(voiceState.status!=='disconnected');
  const [friendsModalOpen, setFriendsModalOpen] = useState(false);
  const [pendingInvitation, setPendingInvitation] = useState<{
    fromUser: User;
    roomId: string;
    roomCode: string;
  } | null>(null);
  const [incomingFriendRequestsCount, setIncomingFriendRequestsCount] = useState(0);

  // Room Chat & Direct Messages State
  const [roomChatMessages, setRoomChatMessages] = useState<RoomChatMessage[]>([]);
  const [chatBubbles, setChatBubbles] = useState<Record<string, { text: string; expiresAt: number }>>({});
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [pendingDirectChat, setPendingDirectChat] = useState<{
    messageId: string;
    fromUser: User;
    text: string;
    timestamp: string;
  } | null>(null);
  const [chatFriendToOpen, setChatFriendToOpen] = useState<User | null>(null);

  const handleOpenChatDrawer = () => {
    setChatDrawerOpen(true);
    setUnreadChatCount(0);
  };

  // Auto expire floating bubbles
  useEffect(() => {
    const entries = Object.entries(chatBubbles);
    if (entries.length === 0) return;
    const now = Date.now();
    const nextExpiry = Math.min(...entries.map(([, b]) => b.expiresAt)) - now;
    if (nextExpiry <= 0) {
      setChatBubbles(prev => {
        const next = { ...prev };
        for (const [id, b] of Object.entries(next)) {
          if (b.expiresAt <= Date.now()) delete next[id];
        }
        return next;
      });
      return;
    }
    const timer = setTimeout(() => {
      setChatBubbles(prev => {
        const next = { ...prev };
        for (const [id, b] of Object.entries(next)) {
          if (b.expiresAt <= Date.now()) delete next[id];
        }
        return next;
      });
    }, nextExpiry + 50);
    return () => clearTimeout(timer);
  }, [chatBubbles]);


  useEffect(() => {
    return voiceManager.subscribe(setVoiceState);
  }, []);

  // Check admin url parameter and load system status
  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    if (search.has('admin') || search.get('page') === 'admin' || window.location.hash.includes('admin') || deployment.isAdmin(window.location.pathname)) {
      setPage('admin');
    }
    let active = true;
    void api<{ announcement: { text: string; enabled: boolean }; freeAccessMode: boolean }>('/system/announcement')
      .then(res => {
        if (!active || !res) return;
        setFreeAccessMode(res.freeAccessMode);
        if (res.announcement && res.announcement.enabled && res.announcement.text && !res.announcement.text.includes('欢迎光临')) {
          const dismissed = sessionStorage.getItem('dismissed_announcement');
          if (dismissed !== res.announcement.text) {
            setAnnouncement(res.announcement);
          }
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Check incoming friend requests
  useEffect(() => {
    if (!user||user.mustChangePassphrase) return;
    let active = true;
    const checkFriends = async () => {
      try {
        const res = await api<{ friends: FriendSummary[] }>('/friends');
        if (!active) return;
        const incoming = res.friends.filter(f => f.status === 'pending' && !f.isSender);
        setIncomingFriendRequestsCount(incoming.length);
      } catch {
        // Silently ignore if offline
      }
    };
    void checkFriends();
    const interval = setInterval(() => void checkFriends(), 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [user?.id,user?.mustChangePassphrase, friendsModalOpen]);

  // Clean up voice when leaving room or when room settings disable voice
  useEffect(() => {
    if (!roomId || !user || (room && !room.settings.voiceChatEnabled)) {
      void voiceSessionRef.current!.leave();
    }
    return () => {
      void voiceSessionRef.current!.leave();
    };
  }, [roomId, user?.id, room?.settings.voiceChatEnabled]);

  useEffect(()=>{
    const resume=()=>{if(document.visibilityState==='visible')void voiceSessionRef.current!.resume();};
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('pageshow',resume);
    window.addEventListener('online',resume);
    return()=>{document.removeEventListener('visibilitychange',resume);window.removeEventListener('pageshow',resume);window.removeEventListener('online',resume);};
  },[]);

  const handleJoinVoice = async () => {
    if (!roomId || !room?.settings.voiceChatEnabled) return;
    await voiceSessionRef.current!.start(roomId);
  };

  const handleLeaveVoice = async () => {
    await voiceSessionRef.current!.leave();
  };

  const handleToggleMute = () => {
    void voiceManager.toggleMute();
  };

  const handleToggleDeafen = () => {
    void voiceManager.toggleDeafen();
  };

  const handleReconnectVoice = () => {
    void voiceSessionRef.current!.resume(true);
  };

  const handleJoinByCode = async (code: string) => {
    try {
      await joinRoom(code);
      setPage('table');
    } catch (err) {
      setError(describe(err));
    }
  };

  // Single-player interactive practice game state
  const [practiceGame, setPracticeGame] = useState<GameState | null>(null);
  const practiceGameRef = useRef<GameState | null>(null);
  practiceGameRef.current = practiceGame;
  const [practiceUserId, setPracticeUserId] = useState<string>('p1');
  const sound = useSound();
  useGameSound(practiceGame ? projectGame(practiceGame, practiceUserId) : room?.game ?? null,
    page === 'table' && !loading && !!user, !!practiceGame || !roomId || connection === '已连接');
  useNavigationSound(`${page}:${!!user}:${roomId ?? ''}:${practiceGame?.id ?? ''}:${setupOpen}:${joinOpen}`, !loading);

  function clearPrivateAccountView() {
    identityGeneration.current++;
    identityCheck.current.invalidate();
    currentUserRef.current = null;
    checkingIdentityRef.current = false; setCheckingIdentity(false);
    setExpectedAccountUserId(undefined);
    transportRef.current?.stop();
    transportRef.current = null;
    void voiceSessionRef.current?.leave();
    pendingSettingsRef.current = null;
    practiceGameRef.current = null;
    setUser(null); setRoom(null); setRoomId(null); setPracticeGame(null);
    setReplayId(null); setPage('table'); setInvite(''); setBusy(false);
    setSettingsModalOpen(false); setProfileEditorOpen(false); setRolePrefModalOpen(false);
    setKickTarget(null); setSetupOpen(false); setJoinOpen(false); setEntryIntent(null);
    setFriendsModalOpen(false); setPendingInvitation(null); setIncomingFriendRequestsCount(0);
    setRoomChatMessages([]); setChatBubbles({}); setChatDrawerOpen(false); setUnreadChatCount(0);
    setPendingDirectChat(null); setChatFriendToOpen(null);
    setIdentityEpoch(value => value + 1);
  }

  function acceptIdentity(authenticatedUser:User, existingRoomId:string|null) {
    identityGeneration.current++;
    identityCheck.current.invalidate();
    currentUserRef.current = authenticatedUser;
    setExpectedAccountUserId(authenticatedUser.id);
    setAccountConflict(''); setCheckingIdentity(false); checkingIdentityRef.current = false;
    setUser(authenticatedUser); saveKnownAccount(authenticatedUser); setRoomId(authenticatedUser.mustChangePassphrase?null:existingRoomId);
    if(authenticatedUser.mustChangePassphrase){
      transportRef.current?.stop();transportRef.current=null;void voiceSessionRef.current?.leave();
      setRoom(null);setPracticeGame(null);setReplayId(null);setPage('table');
      setSetupOpen(false);setJoinOpen(false);setProfileEditorOpen(false);setSettingsModalOpen(false);
      setFriendsModalOpen(false);setChatDrawerOpen(false);setPendingInvitation(null);setPendingDirectChat(null);
    }
    setIdentityEpoch(value => value + 1);
  }

  function updateCurrentProfile(updated:User) {
    if (currentUserRef.current?.id !== updated.id) return;
    currentUserRef.current = updated;
    setUser(updated); saveKnownAccount(updated);
  }

  function pauseForAccountConflict(message = '登录状态已在其他页面改变。已停止旧连接，请确认当前账号后继续。') {
    clearPrivateAccountView();
    setAccountConflict(message);
    setConnection('账号已改变');
  }

  async function verifyCurrentAccount(manualReconnect = false) {
    const expected = currentUserRef.current?.id;
    if (!expected) return;
    const generation = identityGeneration.current;
    checkingIdentityRef.current = true; setCheckingIdentity(true);
    try {
      const data = await identityCheck.current.check(expected);
      if (!data || generation !== identityGeneration.current || currentUserRef.current?.id !== expected) return;
      if(data.user.mustChangePassphrase){acceptIdentity(data.user,null);return;}
      setUser(data.user); saveKnownAccount(data.user);
      if (data.roomId !== roomId) setRoomId(data.roomId);
      else if (manualReconnect) transportRef.current?.reconnect();
      else transportRef.current?.resume();
    } catch (err) {
      if (generation !== identityGeneration.current) return;
      if (err instanceof Error && ['ACCOUNT_IDENTITY_CHANGED','SESSION_IDENTITY_CHANGED'].includes(err.message)) pauseForAccountConflict();
      else if (err instanceof Error && err.message === 'UNAUTHENTICATED') pauseForAccountConflict('登录已失效，旧房间和私密信息已关闭，请重新登录。');
      else setError(describe(err));
    } finally {
      if (generation === identityGeneration.current) { checkingIdentityRef.current = false; setCheckingIdentity(false); }
    }
  }

  async function confirmCurrentAccount() {
    const generation = ++identityGeneration.current;
    checkingIdentityRef.current = true; setCheckingIdentity(true);
    try {
      const data = await api<{user:User;roomId:string|null}>('/me');
      if (generation === identityGeneration.current) acceptIdentity(data.user,data.roomId);
    } catch (err) {
      if (generation === identityGeneration.current) setAccountConflict(err instanceof Error && err.message === 'UNAUTHENTICATED' ? '当前没有有效登录，请重新登录。' : describe(err));
    } finally {
      if (generation === identityGeneration.current) { checkingIdentityRef.current = false; setCheckingIdentity(false); }
    }
  }

  useEffect(() => subscribeAccountSessionChanges(() => {
    if (!currentUserRef.current && !checkingIdentityRef.current) {
      // Also invalidate an in-flight initial /me before EntrySession changes the cookie.
      identityGeneration.current++;
      identityCheck.current.invalidate();
      return;
    }
    pauseForAccountConflict();
    // Read the new cookie identity only after removing the old private projection.
    // Resuming it still requires the explicit confirmation above.
    void api('/me').catch(() => {});
  }), []);

  // Auto-dismiss notice toast after 2 seconds
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(''), 2000);
    return () => clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    let active = true;
    const generation = identityGeneration.current;
    api<{ user: User; roomId: string | null }>('/me')
      .then(data => {
        if (active && generation === identityGeneration.current) acceptIdentity(data.user,data.roomId);
      })
      .catch(err => {
        if (active && generation === identityGeneration.current && err.message !== 'UNAUTHENTICATED') setError(describe(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bootRetry]);

  useEffect(() => {
    if (!user) return;
    const resume = () => {
      if (document.visibilityState === 'visible') void verifyCurrentAccount();
    };
    const interval = setInterval(resume, 15 * 60 * 1000);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [user?.id,roomId]);

  useEffect(() => {
    if (!roomId || !user||user.mustChangePassphrase) return;
    setRoom(current=>current?.id===roomId&&current.viewerId===user.id?current:null);
    const transport = new RoomConnection({
      userId:user.id,
      fetchRoom: () => api(`/rooms/${roomId}`,undefined,'GET',{expectedUserId:user.id}),
      socket: () =>
        new WebSocket(
          deployment.socket(location.origin, roomId, user.id)
        ),
      handlers: {
        snapshot: snap => {
          if (currentUserRef.current?.id !== user.id) return;
          setRoom(snap);
          if(snap.inviteKey)setInvite(snap.inviteKey);
        },
        invite: setInvite,
        playerCode: code => {if(currentUserRef.current?.id!==user.id)return;updateCurrentProfile({...currentUserRef.current,playerCode:code});setNotice('管理员已更新你的仙友码，可在功果簿查看。');},
        status: setConnection,
        busy: setBusy,
        error: code => setError(describe(new Error(code))),
        invitation: msg => {
          setPendingInvitation(msg);
        },
        announcement: msg => {
          if (msg && msg.enabled && msg.text && !msg.text.includes('欢迎光临')) {
            const dismissed = sessionStorage.getItem('dismissed_announcement');
            if (dismissed !== msg.text) {
              setAnnouncement(msg);
            }
          } else {
            setAnnouncement(null);
          }
        },
        roomChat: msg => {
          setRoomChatMessages(prev => [...prev.slice(-49), msg]);
          setChatBubbles(prev => ({
            ...prev,
            [msg.fromUserId]: { text: msg.text, expiresAt: Date.now() + 3800 },
          }));
          setUnreadChatCount(prev => prev + 1);
        },
        directChat: msg => {
          setPendingDirectChat(msg);
        },
        ended: reason => {
          if (reason === 'identity') { pauseForAccountConflict(); return; }
          setRoomId(null);
          setRoom(null);
          setPage('table');
          setSettingsModalOpen(false);
          setProfileEditorOpen(false);
          setKickTarget(null);
          setSetupOpen(false);
          setJoinOpen(false);
          setInvite('');
          setBusy(false);
          setRoomChatMessages([]);
          setChatBubbles({});
          setChatDrawerOpen(false);
          setUnreadChatCount(0);
          if (reason === 'expired') {
            pauseForAccountConflict('登录已失效，旧房间和私密信息已关闭，请重新登录。');
          } else if (reason === 'closed') { setError(''); setNotice('房间已关闭，已返回游戏大厅。'); }
        },
      },
    });
    transportRef.current = transport;
    transport.start();
    return () => {
      transport.stop();
      if (transportRef.current === transport) transportRef.current = null;
    };
  }, [roomId,user?.id,user?.mustChangePassphrase,identityEpoch]);

  // Apply pre-room setup settings once connected as host
  useEffect(() => {
    if (
      room &&
      connection === '已连接' &&
      !busy &&
      room.phase === 'waiting' &&
      room.hostId === user?.id &&
      pendingSettingsRef.current
    ) {
      const target = pendingSettingsRef.current;
      pendingSettingsRef.current = null;
      const needsSync =
        room.settings.playerCount !== target.playerCount ||
        room.settings.earlyAssassinationEnabled !== target.earlyAssassinationEnabled ||
        room.settings.guardianPerksEnabled !== target.guardianPerksEnabled ||
        room.settings.autoRevealRoleEnabled !== target.autoRevealRoleEnabled ||
        room.settings.treasuresEnabled !== target.treasuresEnabled ||
        room.settings.anonymousTeamVote !== target.anonymousTeamVote ||
        room.settings.captainMode !== target.captainMode ||
        room.settings.rejectionScope !== target.rejectionScope;
      if (needsSync) {
        transportRef.current?.send({
          type: 'updateSettings',
          payload: target,
          commandId: crypto.randomUUID(),
          expectedVersion: room.version,
        });
      }
    }
  }, [room, connection, busy, user?.id]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await run(async () => {
      await api('/sessions', {}, 'DELETE');
      clearPrivateAccountView();
      setAccountConflict('');
      announceAccountSessionChange();
      setKnownAccounts(knownAccountsList());
      setNotice('已注销当前身份，请重新输入尊号入局');
    });
  }

  function openEntry(intent: EntryIntent) {
    if (busy) return;
    setKnownAccounts(knownAccountsList());
    if (!user) setEntryIntent(intent);
    else resumeEntry(intent);
  }

  function resumeEntry(intent: EntryIntent, authenticatedUser = user) {
    setPage('table');
    if(authenticatedUser?.mustChangePassphrase)return;
    if (intent.type === 'create') {
      setCreationAccess({});
      setSetupSettings(s => ({
        ...s,
        brawlModeEnabled: selectedMode === 'brawl',
        brawlOrdealsEnabled: selectedMode === 'brawl',
      }));
      setSetupOpen(true);
    }
    else if (intent.type === 'account') { setReplayId(null); setPage('account'); }
    else if (intent.type === 'practice') startPracticeGame(setupSettings, authenticatedUser);
    else if (intent.type === 'join') {
      setJoinNeedsPassword(false);setJoinPassword('');
      setKey(intent.inviteKey ?? '');
      setJoinOpen(true);
      if (intent.inviteKey) void run(() => joinRoom(intent.inviteKey!));
    }
  }

  async function joinRoom(value: string, password?: string) {
    const expected = currentUserRef.current?.id;
    if (!expected || checkingIdentityRef.current) return;
    let data:{room:RoomView};
    try { data=await api<{room:RoomView}>('/rooms/join',{key:value,...(password?{password}:{})}); }
    catch(err){if(err instanceof Error && ['ROOM_PASSWORD_REQUIRED','ROOM_PASSWORD_INVALID'].includes(err.message)){setKey(value);setJoinNeedsPassword(true);setJoinOpen(true);setError(err.message==='ROOM_PASSWORD_INVALID'?'房间密码不正确，请重新输入。':'请输入房间密码。');return;}throw err;}
    if (currentUserRef.current?.id !== expected) return;
    if (data.room.viewerId !== expected) { pauseForAccountConflict(); return; }
    setRoom(data.room);
    setRoomId(data.room.id);
    setKey('');
    setJoinPassword('');setJoinNeedsPassword(false);
    setInviteKey('');
    setJoinOpen(false);
    const url = new URL(location.href);
    url.searchParams.delete('invite');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  function command(action: Pick<Command, 'type' | 'payload'>) {
    if (!room || busy || checkingIdentityRef.current || !user || currentUserRef.current?.id !== user.id || room.viewerId !== user.id) return;
    setError('');
    transportRef.current?.send({
      ...action,
      commandId: crypto.randomUUID(),
      expectedVersion: room.version,
    } as Command);
  }

  function startPracticeGame(customSettings?: Settings, identity = user) {
    const s = customSettings ?? setupSettings;
    const players: Player[] = Array.from({ length: s.playerCount }, (_, i) => ({
      id: `p${i + 1}`,
      seat: i + 1,
      nickname: i === 0 ? identity?.nickname ?? '我' : BOT_NAMES[i - 1],
    }));
    const previous = practiceGameRef.current;
    const recentRoles = previous?.players.length === s.playerCount ? roleHistoryAfterDeal(previous) : undefined;
    const g = createGame(`practice-game-${Date.now()}`, players, s, shuffleArray, { recentRoles });
    setPracticeUserId('p1');
    practiceGameRef.current = g;
    setPracticeGame(g);
    setSetupOpen(false);
  }

  function handlePracticeCommand(action: Pick<Command, 'type' | 'payload'>) {
    const currentGame = practiceGameRef.current;
    if (!currentGame) return;
    if (action.type === 'returnToLobby') {
      startPracticeGame(currentGame.settings);
      return;
    }
    try {
      const onlineIds = currentGame.players.map(p => p.id);
      let next = transition(currentGame, practiceUserId, action, onlineIds);
      // Automatically let other seats submit votes when in team_vote or mission
      if (next.phase === 'role_reveal') {
        for (const p of next.players) {
          if (!next.confirmed.includes(p.id)) {
            next = transition(next, p.id, { type: 'confirmRole', payload: {} }, onlineIds);
          }
        }
      }
      if (next.phase === 'team_vote') {
        for (const p of next.players) {
          if (next.phase !== 'team_vote') break;
          if (p.id !== practiceUserId && !(p.id in next.teamVotes)) {
            next = transition(next, p.id, { type: 'teamVote', payload: { approve: true } }, onlineIds);
          }
        }
      }
      if (next.phase === 'guanyin_window') {
        const guanyin = next.players.find(p => next.roles[p.id] === 'guinevere');
        if (guanyin && guanyin.id !== practiceUserId) {
          const round = next.rounds.at(-1);
          const target = round?.team.find(id => id !== guanyin.id);
          if (target) {
            next = transition(next, guanyin.id, { type: 'useTreasure', payload: { action: 'guanyinMirror', targetId: target } }, onlineIds);
          } else {
            next = transition(next, guanyin.id, { type: 'useTreasure', payload: { action: 'guanyinMirror', skip: true } }, onlineIds);
          }
        }
      }
      // Let the human try the bell before practice bots immediately play their cards.
      // This is local practice pacing only; multiplayer never waits for a treasure.
      const tryingHeartBell = projectGame(next, practiceUserId).self?.treasures?.heartBell?.available ||
        (action.type === 'useTreasure' && 'action' in action.payload && action.payload.action === 'heartBell');
      if (next.phase === 'mission' && !tryingHeartBell) {
        const round = next.rounds.at(-1)!;
        for (const pid of round.team) {
          if (next.phase !== 'mission') break;
          if (pid !== practiceUserId && !(pid in next.missionVotes)) {
            const isEvil = teamOf(next.roles[pid]) === 'red';
            next = transition(
              next,
              pid,
              { type: 'missionVote', payload: { success: !isEvil || next.mission === 1 } },
              onlineIds
            );
          }
        }
      }
      const finalGame = next.result?.reason === 'host_ended' ? null : next;
      practiceGameRef.current = finalGame;
      setPracticeGame(finalGame);
      setError('');
    } catch (err) {
      setError(describe(err));
    }
  }

  function stepPracticeBot() {
    if (!practiceGame || isEnded(practiceGame)) return;
    const onlineIds = practiceGame.players.map(p => p.id);
    let next = structuredClone(practiceGame);
    try {
      if (next.phase === 'role_reveal') {
        for (const p of next.players) {
          if (!next.confirmed.includes(p.id)) {
            next = transition(next, p.id, { type: 'confirmRole', payload: {} }, onlineIds);
          }
        }
      } else if (next.phase === 'proposing') {
        const cap = getCaptainId(next);
        const size = MISSION_SIZES[next.players.length][next.mission - 1];
        const teamIds = next.players.slice(0, size).map(p => p.id);
        next = transition(
          next,
          cap,
          { type: 'proposeTeam', payload: { playerIds: teamIds, direction: 'clockwise' } },
          onlineIds
        );
      } else if (next.phase === 'discussion') {
        const cap = getCaptainId(next);
        next = transition(next, cap, { type: 'startTeamVote', payload: {} }, onlineIds);
      } else if (next.phase === 'team_vote') {
        for (const p of next.players) {
          if (next.phase !== 'team_vote') break;
          if (!(p.id in next.teamVotes)) {
            next = transition(next, p.id, { type: 'teamVote', payload: { approve: true } }, onlineIds);
          }
        }
      } else if (next.phase === 'guanyin_window') {
        const guanyin = next.players.find(p => next.roles[p.id] === 'guinevere');
        if (guanyin) {
          const round = next.rounds.at(-1);
          const target = round?.team.find(id => id !== guanyin.id);
          if (target) {
            next = transition(next, guanyin.id, { type: 'useTreasure', payload: { action: 'guanyinMirror', targetId: target } }, onlineIds);
          } else {
            next = transition(next, guanyin.id, { type: 'useTreasure', payload: { action: 'guanyinMirror', skip: true } }, onlineIds);
          }
        }
      } else if (next.phase === 'mission') {
        const round = next.rounds.at(-1)!;
        for (const pid of round.team) {
          if (next.phase !== 'mission') break;
          if (!(pid in next.missionVotes)) {
            const isEvil = teamOf(next.roles[pid]) === 'red';
            next = transition(
              next,
              pid,
              { type: 'missionVote', payload: { success: !isEvil } },
              onlineIds
            );
          }
        }
      } else if (next.phase === 'early_window') {
        const assassin = next.players.find(p => next.roles[p.id] === 'assassin')!.id;
        next = transition(
          next,
          assassin,
          { type: 'earlyAssassinationDecision', payload: { attempt: false } },
          onlineIds
        );
      } else if (next.phase === 'assassination') {
        const assassin = next.players.find(p => next.roles[p.id] === 'assassin')!.id;
        const target = next.players.find(p => p.id !== assassin)!;
        next = transition(next, assassin, { type: 'assassinate', payload: { targetId: target.id } }, onlineIds);
      }
      setPracticeGame(next);
    } catch (err) {
      setError(describe(err));
    }
  }

  function copyInviteLink() {
    if (!invite) {
      setNotice(`房间号：${room?.code ?? ''}（可告知朋友直接输入房间号加入）`);
      return;
    }
    void run(async () => {
      const link = deployment.invite(location.origin, invite);
      try {
        await navigator.clipboard.writeText(link);
        setNotice(`已复制房间 ${room?.code} 邀请链接，快发给朋友入座吧！`);
      } catch {
        setNotice(`房间码 ${room?.code} · 邀请链接：${link}`);
      }
    });
  }

  const me = room?.members.find(m => m.id === user?.id);
  const host = room?.hostId === user?.id;
  const disabled = busy || checkingIdentity || !!accountConflict || connection !== '已连接';
  const settings = room?.settings;

  function updateSettings(patch: Partial<Settings>) {
    if (settings) command({ type: 'updateSettings', payload: { ...settings, ...patch } });
  }

  const setupRoles = ROLE_CONFIG[setupSettings.playerCount] ?? ROLE_CONFIG[6];
  const setupBlueRoles = setupRoles.filter(r => roleTeam(r) === 'blue');
  const setupRedRoles = setupRoles.filter(r => roleTeam(r) === 'red');
  const groupedBlue = groupRoles(setupBlueRoles);
  const groupedRed = groupRoles(setupRedRoles);

  const inTableViewport = Boolean((roomId || practiceGame) && page === 'table');
  const inHomeViewport = page === 'table' && !roomId && !practiceGame && !setupOpen;
  const activeGame = practiceGame ?? room?.game;
  const scene = page === 'guide' || setupOpen ? 'library' : page === 'account' ? 'dawn' : activeGame ? (activeGame.result ? 'dawn' : 'sword') : roomId ? 'pavilion' : 'gate';
  const activeMode = setupOpen ? (setupSettings.brawlModeEnabled ? 'brawl' : 'classic')
    : activeGame ? (activeGame.brawl ? 'brawl' : 'classic')
    : room ? (room.settings.brawlModeEnabled ? 'brawl' : 'classic') : selectedMode;

  if(user?.mustChangePassphrase)return <ForcedPassphraseScreen user={user} error={error} busy={busy} onLogout={()=>void handleLogout()} onSaved={updated=>{acceptIdentity(updated,null);void verifyCurrentAccount();}}/>;

  return (
    <main data-scene={scene} data-game-mode={activeMode} data-view={setupOpen ? 'setup' : page} data-sound="tap" className={`app-shell ${inTableViewport ? 'is-table-viewport is-live-table' : ''} ${inHomeViewport ? 'is-home-viewport' : ''}`}>
      {accountConflict && <Modal label="确认当前登录账号" onClose={() => {}} sound={false}>
        <section className="account-sync-panel" role="alert">
          <h2>账号连接已暂停</h2><p>{accountConflict}</p>
          <div className="account-sync-actions">
            <button type="button" disabled={checkingIdentity} onClick={() => void confirmCurrentAccount()}>{checkingIdentity ? '正在核对…' : '确认当前账号继续'}</button>
            <button type="button" className="secondary" disabled={checkingIdentity} onClick={() => {setAccountConflict('');setEntryIntent({type:'home'});}}>重新登录</button>
          </div>
        </section>
      </Modal>}
          {roomId && !practiceGame && connection === '其他页面已接管' && <section className="account-sync-panel account-sync-takeover" role="alert">
            <strong>其他页面已接管此账号</strong><p>本页已暂停同步和操作。请只保留一个游戏页面；确认要在本页继续后再恢复连接。</p>
            <button type="button" disabled={checkingIdentity} onClick={() => void verifyCurrentAccount(true)}>{checkingIdentity ? '正在核对…' : '在本页恢复连接'}</button>
          </section>}
      {/* Global Announcement Marquee */}
      {announcement?.enabled && announcement.text && !announcement.text.includes('欢迎光临') && page !== 'admin' && (
        <div className="global-announcement-marquee" role="alert">
          <div className="global-announcement-text">
            <span>📢</span>
            <span>{announcement.text}</span>
          </div>
          <button
            type="button"
            className="global-announcement-close"
            onClick={() => {
              if (announcement?.text) {
                sessionStorage.setItem('dismissed_announcement', announcement.text);
              }
              setAnnouncement(null);
            }}
            aria-label="关闭广播"
          >
            ✕
          </button>
        </div>
      )}

      {/* Toast Alerts */}
      {room?.phase === 'waiting' && user && <ReadyReminder room={room} userId={user.id} disabled={busy || connection !== '已连接'} onReady={() => command({type:'setReady',payload:{ready:true}})} />}
      {((error && !joinOpen) || notice) && (
        <div className="toast-stack">
          {error && !joinOpen && (
            <p className="error" role="alert" onClick={() => setError('')}>
              {error}
            </p>
          )}
          {notice && (
            <p className="notice" role="status" onClick={() => setNotice('')}>
              {notice}
            </p>
          )}
        </div>
      )}

      {page === 'admin' ? (
        <AdminDashboard onBackToGame={() => setPage(user ? 'table' : 'table')} />
      ) : page === 'guide' ? (
        <GuidePanel
          onBack={() => setPage(user ? guideReturn.current : 'table')}
          initialMode={room ? (room.settings.brawlModeEnabled ? 'brawl' : 'classic') : selectedMode}
        />
      ) : loading ? (
        <div className="skeleton" aria-label="正在恢复访客身份" />
      ) : page === 'account' && user ? (
        <AccountPanel
          key={user.id}
          user={user}
          onUser={updateCurrentProfile}
          initialReplay={replayId}
          onBack={() => setPage('table')}
          onLogout={handleLogout}
        />
      ) : practiceGame && user ? (
        /* Single-Player Interactive Sandbox Game Table */
        <div className="room-table-screen">

          <header className="room-top-bar is-practice-top-bar">
            <div className="room-top-left">
              <button
                type="button"
                className="a2-exit-circle-btn"
                aria-label="退出试玩"
                title="退出试玩"
                onClick={() => setPracticeGame(null)}
              >
                <svg viewBox="0 0 24 24" className="a2-exit-arrow-svg" aria-hidden="true">
                  <path d="M9 14l-4-4 4-4" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M5 10h11a4 4 0 1 1 0 8h-1" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <PracticeSeatPicker gameId={practiceGame.id} rulesetVersion={practiceGame.rulesetVersion} players={practiceGame.players} roles={practiceGame.roles}
                value={practiceUserId} onChange={setPracticeUserId} />
            </div>
            <h1 className="table-top-title">{practiceGame.settings.brawlModeEnabled ? '嘻游 · 仙魔大乱斗' : '嘻游 · 谁是真悟空'}</h1>
            <div className="room-top-right">
              <SoundButton />
              {!isEnded(practiceGame) && (
                <button
                  type="button"
                  className="secondary tool-pill pulse-action"
                  aria-label="⚡ 电脑代操下一步"
                  onClick={stepPracticeBot}
                >
                  ⚡ 代操
                </button>
              )}
              <button
                type="button"
                className="secondary tool-pill"
                onClick={() => startPracticeGame(practiceGame.settings)}
              >
                重开
              </button>
            </div>
          </header>

          <GamePanel
            key={`${practiceGame.id}:${practiceUserId}`}
            room={{
              id: 'practice-room',
              code: '演练桌',
              hostId: practiceGame.players[0].id,
              version: 1,
              phase: isEnded(practiceGame) ? 'finished' : 'playing',
              settings: practiceGame.settings,
              acceptingNewMembers: false,
              members: practiceGame.players.map((p, idx) => ({
                ...p,
                avatar: idx === 0 ? user.avatar : undefined,
                avatarUrl: idx === 0 ? user.avatarUrl ?? null : null,
                wechatAvatarUrl:
                  idx === 0
                    ? user.wechatAvatarUrl ?? WECHAT_SAMPLE_AVATARS[0]
                    : WECHAT_SAMPLE_AVATARS[idx % WECHAT_SAMPLE_AVATARS.length],
                ready: true,
                online: true,
              })),
              game: projectGame(practiceGame, practiceUserId),
            }}
            userId={practiceUserId}
            disabled={false}
            connected={true}
            onSound={cue => void sound.engine.effect(cue)}
            send={handlePracticeCommand}
            onOpenGuide={() => {
              guideReturn.current = 'table';
              setPage('guide');
            }}
          />
        </div>
      ) : !roomId ? (
        setupOpen && user ? (
          /* Pre-Room Setup View (Exact Screenshot 4 Layout: Shield Selector + Grouped Blue/Red Portrait Cards) */
          <div className="mp-setup-screen">
            <header className="mp-setup-topbar">
              <button
                type="button"
                className="mp-back-chevron"
                aria-label="返回首页"
                onClick={() => setSetupOpen(false)}
              >
                ‹
              </button>
              <span className="mp-setup-title">
                {setupSettings.brawlModeEnabled
                  ? (setupSettings.voiceChatEnabled ? '⚔️ 开启大乱斗语音房' : '⚔️ 开启大乱斗常规房')
                  : (setupSettings.voiceChatEnabled ? '🎙️ 开启语音房' : '🏛️ 开启常规房')}
              </span>
              <div className="home-tools"><SoundButton /><button
                type="button"
                className="secondary tool-pill"
                onClick={() => {
                  guideReturn.current = 'table';
                  setPage('guide');
                }}
              >
                规则
              </button></div>
            </header>

            {/* Step 1: 玩法模式选择 (经典模式 vs 仙魔大乱斗) */}
            <div className="mp-setup-mode-row mp-setup-game-mode-row" role="radiogroup" aria-label="玩法模式选择">
              <button
                type="button"
                role="radio"
                aria-checked={!setupSettings.brawlModeEnabled}
                className={`mp-setup-mode-btn ${!setupSettings.brawlModeEnabled ? 'is-active' : ''}`}
                onClick={() => {
                  setSelectedMode('classic');
                  setSetupSettings(s => ({ ...s, brawlModeEnabled: false, brawlOrdealsEnabled: false,
                    brawlPhantomVisionEnabled: false, rolePreferenceEnabled: false, guardianPerksEnabled: false }));
                }}
              >
                <span className="mode-btn-info">
                  <strong>经典模式</strong>
                </span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={Boolean(setupSettings.brawlModeEnabled)}
                className={`mp-setup-mode-btn is-brawl ${setupSettings.brawlModeEnabled ? 'is-active' : ''}`}
                onClick={() => {
                  setSelectedMode('brawl');
                  setSetupSettings(s => ({
                    ...s,
                    brawlModeEnabled: true,
                    brawlOrdealsEnabled: true,
                  }));
                }}
              >
                <span className="mode-btn-info">
                  <strong>仙魔大乱斗</strong>
                </span>
              </button>
            </div>

            {/* Room Type Selector in Setup Screen */}
            <div className="mp-setup-mode-row" role="radiogroup" aria-label="房间类型选择">
              <button
                type="button"
                role="radio"
                aria-checked={!setupSettings.voiceChatEnabled}
                className={`mp-setup-mode-btn ${!setupSettings.voiceChatEnabled ? 'is-active' : ''}`}
                onClick={() => setSetupSettings(s => ({ ...s, voiceChatEnabled: false }))}
              >
                <span className="mode-btn-info">
                  <strong>线下常规房</strong>
                </span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={setupSettings.voiceChatEnabled}
                className={`mp-setup-mode-btn ${setupSettings.voiceChatEnabled ? 'is-active' : ''}`}
                onClick={() => setSetupSettings(s => ({ ...s, voiceChatEnabled: true }))}
              >
                <span className="mode-btn-info">
                  <strong>远端语音房</strong>
                </span>
              </button>
            </div>

            <div className="mp-shield-row" role="radiogroup" aria-label="选择游戏人数">
              {[5, 6, 7, 8, 9, 10, 11, 12].map(count => (
                <button
                  key={count}
                  type="button"
                  role="radio"
                  aria-checked={setupSettings.playerCount === count}
                  className={`mp-shield-btn ${setupSettings.playerCount === count ? 'is-active' : ''}`}
                  onClick={() => setSetupSettings(s => ({ ...s, playerCount: count, anonymousTeamVote: defaultAnonymousTeamVote(count) }))}
                >
                  <span>{count}</span>
                </button>
              ))}
            </div>

            <footer className="mp-setup-footer">
              <button
                type="button"
                className="mp-cyan-pill"
                disabled={busy || (typeof creationAccess.password==='string' && (creationAccess.password.length<4||creationAccess.password.length>8))}
                onClick={() =>
                  void run(async () => {
                    const expected = currentUserRef.current?.id;
                    if (!expected || checkingIdentityRef.current) return;
                    pendingSettingsRef.current = setupSettings;
                    const data = await api<{ room: RoomView }>('/rooms', { settings: setupSettings,...creationAccess });
                    if (currentUserRef.current?.id !== expected) return;
                    if (data.room.viewerId !== expected) { pauseForAccountConflict(); return; }
                    setRoom(data.room);
                    setRoomId(data.room.id);
                    setSetupOpen(false);
                  })
                }
              >
                {busy
                  ? '正在开启法坛…'
                  : setupSettings.brawlModeEnabled
                    ? (setupSettings.voiceChatEnabled ? '⚔️ 开启大乱斗语音房' : '⚔️ 开启大乱斗常规房')
                    : (setupSettings.voiceChatEnabled ? '开启远端语音房' : '开启线下常规房')}
              </button>
              <button
                type="button"
                className="mp-subtle-link setup-practice-entry"
                disabled={busy}
                onClick={() => startPracticeGame(setupSettings)}
              >
                单人试玩 · 熟悉玩法 <span aria-hidden="true">→</span>
              </button>
            </footer>
            <RoomCreationAccess onChange={setCreationAccess} onSettings={setSetupSettings}/>
            {setupSettings.voiceChatEnabled && <p className="setup-voice-constraint">网页语音需全员使用网页版；与微信语音不互通。</p>}
            <details className="setup-more-options">
              <summary>更多设置与角色配置</summary>
              <div className="setup-more-body">
                <SettingsFields settings={setupSettings} prefix="setup-details" setupDetails onChange={patch => {
                  if (patch.brawlModeEnabled !== undefined) setSelectedMode(patch.brawlModeEnabled ? 'brawl' : 'classic');
                  setSetupSettings(s => ({ ...s, ...patch }));
                }} />
            <section className="setup-role-preview" aria-labelledby="setup-role-heading">
              <h2 id="setup-role-heading">本局角色配置（{setupSettings.playerCount} 人）</h2>
              {setupSettings.brawlModeEnabled ? (
                (() => {
                  const brawlCfg = BRAWL_PLAYER_CONFIG[setupSettings.playerCount] ?? { blueTotal: 4, redTotal: 2, blueDrawCount: 2, redDrawCount: 0 };
                  const isNinePlus = setupSettings.playerCount >= 9;
                  return (
                    <div className="brawl-setup-grid">
                      <div className="brawl-setup-card is-blue">
                        <h4>
                          <span>蓝方 · 取经仙佛 ({brawlCfg.blueTotal}人)</span>
                          <span className="mp-count-tag">天命取经</span>
                        </h4>
                        <p className="brawl-setup-desc">固定领军神佛率队出征，其余席位从三界仙佛全明星卡池盲盒指派。</p>
                        <div className="brawl-core-leaders">
                          <span className="brawl-leader-chip">👑 孙悟空 (真齐天大圣)</span>
                          <span className="brawl-leader-chip">📜 唐三藏 (大唐圣僧)</span>
                          {isNinePlus && <span className="brawl-leader-chip">🌸 观音菩萨 (南海尊者)</span>}
                          {brawlCfg.blueDrawCount > 0 && <span className="brawl-leader-chip">+ {brawlCfg.blueDrawCount}位 随机三界神佛</span>}
                        </div>
                      </div>

                      <div className="brawl-setup-card is-red">
                        <h4>
                          <span>红方 · 混世妖魔 ({brawlCfg.redTotal}人)</span>
                          <span className="mp-count-tag">群妖作祟</span>
                        </h4>
                        <p className="brawl-setup-desc">固定核心妖王暗中乱道，其余席位从混世妖魔卡池盲盒指派。</p>
                        <div className="brawl-core-leaders">
                          <span className="brawl-leader-chip">🔥 红孩儿 (圣婴大王)</span>
                          <span className="brawl-leader-chip">🐒 六耳猕猴 (混世假猴)</span>
                          {isNinePlus && <span className="brawl-leader-chip">🔔 黄眉老怪 (极乐妖王)</span>}
                          {brawlCfg.redDrawCount > 0 && <span className="brawl-leader-chip">+ {brawlCfg.redDrawCount}位 随机混世妖魔</span>}
                        </div>
                      </div>

                      <button
                        type="button"
                        className="brawl-guide-link-btn"
                        onClick={() => {
                          guideReturn.current = 'table';
                          setPage('guide');
                        }}
                      >
                        📖 查看大乱斗 30 位仙魔全明星技能图鉴与劫难规则 →
                      </button>
                    </div>
                  );
                })()
              ) : (
                <div className="mp-factions-stack">
                  <section className="mp-faction-panel is-blue">
                    <h3>蓝方 · 取经正果 ({setupBlueRoles.length}人)</h3>
                    <div className="mp-role-card-row">
                      {groupedBlue.map(({ role, count }) => (
                        <div key={role} className="mp-portrait-card is-blue">
                          <div className="mp-portrait-img">
                            <RolePortrait role={role} size="tile" />
                          </div>
                          <div className="mp-portrait-label">
                            <strong>
                              {roleNames[role]}
                              {count > 1 && <span className="mp-count-tag">x{count}</span>}
                            </strong>
                            <small>{roleTitles[role]}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="mp-faction-panel is-red">
                    <h3>红方 · 群妖乱道 ({setupRedRoles.length}人)</h3>
                    <div className="mp-role-card-row">
                      {groupedRed.map(({ role, count }) => (
                        <div key={role} className="mp-portrait-card is-red">
                          <div className="mp-portrait-img">
                            <RolePortrait role={role} size="tile" />
                          </div>
                          <div className="mp-portrait-label">
                            <strong>
                              {roleNames[role]}
                              {count > 1 && <span className="mp-count-tag">x{count}</span>}
                            </strong>
                            <small>{roleTitles[role]}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </section>
              </div>
            </details>

          </div>
        ) : (
          <>
            <LobbyHome user={user} freeAccess={freeAccessMode} busy={busy}
              voiceEnabled={setupSettings.voiceChatEnabled} hasInvitation={Boolean(inviteKey)}
              friendRequests={incomingFriendRequestsCount} soundControl={<SoundButton showLabel />}
              gameMode={selectedMode}
              onGameModeChange={mode => {
                setSelectedMode(mode);
                setSetupSettings(s => ({
                  ...s,
                  brawlModeEnabled: mode === 'brawl',
                  brawlOrdealsEnabled: mode === 'brawl',
                }));
              }}
              onVoiceChange={enabled => setSetupSettings(s => ({ ...s, voiceChatEnabled: enabled }))}
              onAccount={() => openEntry({ type: 'account' })}
              onSignIn={() => openEntry({ type: 'home' })}
              onLogout={() => void handleLogout()}
              onFriends={() => setFriendsModalOpen(true)}
              onGuide={() => { guideReturn.current = 'table'; setPage('guide'); }}
              onCreate={() => openEntry({ type: 'create' })}
              onJoin={() => openEntry({ type: 'join', inviteKey: inviteKey || undefined })}
            />

            {/* Join Room Modal */}
            {joinOpen && (
              <Modal
                label="加入朋友房间"
                scene="gate"
                onClose={() => {
                  setKey('');
                  setJoinOpen(false);
                }}
              >
                <div className="table-modal-sheet">
                  <div className="table-modal-head">
                    <strong>加入朋友的房间</strong>
                    <button
                      type="button"
                      className="secondary tool-pill"
                      onClick={() => {
                        setKey('');
                        setJoinOpen(false);
                      }}
                    >
                      关闭
                    </button>
                  </div>
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      void run(async () => {
                        let value = key.trim();
                        try {
                          value = new URL(value).searchParams.get('invite') ?? value;
                        } catch {
                          /* room code */
                        }
                        await joinRoom(value,joinPassword);
                      });
                    }}
                  >
                    <Label.Root htmlFor="room-key">输入 6 位数字房号或粘贴邀请链接</Label.Root>
                    <div className="join-room-input-wrap">
                      <input
                        id="room-key"
                        value={key}
                        required
                        placeholder="例如：6位数字房号（如 382910）或完整邀请链接"
                        onChange={e => {setKey(e.target.value);setJoinNeedsPassword(false);setJoinPassword('');}}
                        autoComplete="off"
                        autoFocus
                      />
                      {Boolean(key) && (
                        <button
                          type="button"
                          className="join-room-clear-btn"
                          onClick={() => setKey('')}
                          title="清空输入"
                          aria-label="清空输入内容"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                    {joinNeedsPassword && <><Label.Root htmlFor="room-password">房间密码</Label.Root><input id="room-password" type="password" autoComplete="current-password" required value={joinPassword} maxLength={64} onChange={e=>setJoinPassword(e.target.value)}/></>}
                    {error && <p className="error" role="alert">{error}</p>}
                    <button className="mp-cyan-pill" disabled={busy || !key.trim()} type="submit">
                      {busy ? '正在入座…' : '立即入座'}
                    </button>
                  </form>
                </div>
              </Modal>
            )}
          </>
        )
      ) : !room || !user ? (
        <div className="skeleton" aria-label="正在恢复房间" />
      ) : (
        /* Single-Screen Room & Game Table Viewport */
        <div className="room-table-screen">
          {/* Compact Top Header Bar */}
          <header className="room-top-bar is-room-top-bar">
            <div className="room-top-left">
              <button
                type="button"
                className="a2-exit-circle-btn"
                disabled={disabled}
                aria-label={room.phase === 'playing' ? (room.hostId === user.id ? '结束游戏' : '退出房间') : '退出房间'}
                title={room.phase === 'playing' ? (room.hostId === user.id ? '结束游戏' : '退出房间') : '退出房间'}
                onClick={() => {
                  if (room.phase === 'playing') {
                    if (window.confirm(room.hostId === user.id ? '确定要结束本局游戏吗？' : '确定要退出当前房间吗？')) {
                      command(room.hostId === user.id ? { type: 'endGame', payload: {} } : { type: 'leaveRoom', payload: {} });
                    }
                  } else {
                    command({ type: 'leaveRoom', payload: {} });
                  }
                }}
              >
                <svg viewBox="0 0 24 24" className="a2-exit-arrow-svg" aria-hidden="true">
                  <path d="M9 14l-4-4 4-4" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M5 10h11a4 4 0 1 1 0 8h-1" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <button
                type="button"
                className="room-code-badge"
                onClick={copyInviteLink}
                title="点击复制房间邀请链接"
              >
                <span className="room-code-line">
                  <i
                    className={`conn-inline-dot ${connection === '已连接' ? 'is-online' : 'is-offline'}`}
                    aria-hidden="true"
                  />
                  房号 {room.code}
                </span>
                <small>
                  {room.members.length}/{room.settings.playerCount}人 · 复制
                </small>
              </button>
            </div>
            <h1 className="table-top-title">{room.settings.brawlModeEnabled ? '嘻游 · 仙魔大乱斗' : '嘻游 · 谁是真悟空'}</h1>
            <div className="room-top-right">
              <SoundButton />
              {connection !== '已连接' && (
                <button
                  type="button"
                  className="secondary tool-pill pulse-action"
                  disabled={checkingIdentity}
                  onClick={() => void verifyCurrentAccount(true)}
                >
                  重连
                </button>
              )}
              <button
                type="button"
                className="secondary tool-pill"
                onClick={handleOpenChatDrawer}
                aria-label="法坛传音"
                style={{ position: 'relative' }}
              >
                💬 传音
                {unreadChatCount > 0 && <span className="chat-unread-dot" />}
              </button>
              <button type="button" className="secondary tool-pill room-friends-tool"
                aria-label="仙友录" onClick={() => setFriendsModalOpen(true)}>
                👥 仙友
              </button>
              <button
                type="button"
                className="secondary tool-pill"
                aria-label="房间设置"
                onClick={() => setSettingsModalOpen(true)}
              >
                ⚙️ 设置
              </button>
              <button
                type="button"
                className="secondary tool-pill"
                aria-label="规则说明"
                onClick={() => {
                  guideReturn.current = 'table';
                  setPage('guide');
                }}
              >
                📖 规则
              </button>
            </div>
          </header>

          {/* Main Table Body: Either Waiting Room Table or Active GamePanel Table */}
          {room.game ? (
            <>
              <GamePanel
                key={room.game.id}
                room={room}
                userId={user.id}
                disabled={disabled}
                connected={connection === '已连接'}
                onSound={cue => void sound.engine.effect(cue)}
                send={command}
                onOpenGuide={() => {
                  guideReturn.current = 'table';
                  setPage('guide');
                }}
                onOpenReplay={gameId => {
                  setReplayId(gameId);
                  setPage('account');
                }}
                speakingUids={voiceState.speakingUids}
                voiceState={voiceState}
                onToggleMute={handleToggleMute}
                chatBubbles={chatBubbles}
                onOpenChat={handleOpenChatDrawer}
                hasUnreadChat={unreadChatCount > 0}
              />
              {room.settings.voiceChatEnabled && (
                <div className="game-floating-voice-hud" aria-label="实时语音控制">
                  <VoiceControls
                    voiceState={voiceState}
                    wakeLock={voiceWakeLock}
                    onJoin={handleJoinVoice}
                    onLeave={handleLeaveVoice}
                    onToggleMute={handleToggleMute}
                    onToggleDeafen={handleToggleDeafen}
                    onReconnect={handleReconnectVoice}
                  />
                </div>
              )}
            </>
          ) : (
            /* Waiting room: readiness and current actions before optional mission details */
            <div className="waiting-table-body waiting-play-priority">
              <button type="button" className="secondary waiting-settings-summary" onClick={() => setSettingsModalOpen(true)} aria-label={host ? '点击修改房间规则与人数配置' : '点击查看房间详细规则配置'}>
                <span className={`game-mode-corner-badge ${room.settings.brawlModeEnabled ? 'is-brawl' : 'is-classic'}`}>
                  {room.settings.brawlModeEnabled ? '仙魔乱斗' : '经典模式'}
                </span>
                <span className="waiting-summary-token">{room.settings.playerCount} 人局</span>
                <span className="waiting-summary-token">{room.settings.anonymousTeamVote ? '匿名表决' : '公开表决'}</span>
                <span className="waiting-summary-token">{room.settings.voiceChatEnabled ? '语音房' : '线下房'}</span>
                <span className="waiting-summary-settings" aria-hidden="true">⚙</span>
              </button>
              {/* Phase & Host Hint Banner */}
              <div className="scheme3-middle-zone">
                <div className="scheme3-ink-ribbon">
                  <span className="ink-ribbon-ornament" aria-hidden="true">〰</span>
                  <p className="ink-ribbon-text">
                    等待仙友入座 <strong>{room.members.length}/{room.settings.playerCount}</strong>
                  </p>
                  <span className="ink-ribbon-ornament" aria-hidden="true">〰</span>
                </div>
              </div>

              {/* 5–12 Player Compact Seat Grid */}
              <div
                className={`table-seats-grid ${
                  room.settings.playerCount > 10
                    ? 'grid-12'
                    : room.settings.playerCount > 8
                      ? 'grid-10'
                      : 'grid-8'
                }`}
                data-player-count={room.settings.playerCount}
                aria-label="房间座位"
              >
                {Array.from({ length: room.settings.playerCount }, (_, i) => {
                  const m = room.members.find(member => member.seat === i + 1);
                  const isRoomHost = m && m.id === room.hostId;
                  const isMemberSpeaking = m ? voiceState.speakingUids.has(uuidToRtcUid(m.id)) : false;
                  return (
                    <div
                      key={i}
                      role={!m ? 'button' : undefined}
                      tabIndex={!m ? 0 : undefined}
                      aria-label={!m ? `${i + 1}号空位，复制邀请链接` : undefined}
                      onKeyDown={e => {
                        if (!m && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          copyInviteLink();
                        }
                      }}
                      onClick={() => {
                        if (!m) copyInviteLink();
                      }}
                      className={[
                        'table-seat-card',
                        m ? 'occupied' : 'is-empty',
                        m?.id === user.id ? 'is-me' : '',
                        isRoomHost ? 'is-captain' : '',
                        m?.ready ? 'is-ready' : '',
                        isMemberSpeaking ? 'seat-is-speaking' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    >
                      {/* Floating Chat Bubble */}
                      {m && chatBubbles[m.id] && (
                        <div className="seat-chat-bubble-anchor">
                          <div className="seat-chat-bubble">{chatBubbles[m.id].text}</div>
                        </div>
                      )}
                      <div className="seat-card-top">
                        <div className="seat-top-badges">
                          {isRoomHost && <span className="seat-badge badge-captain">👑 房主</span>}
                          {host && m && m.id !== user.id && (
                            <button
                              type="button"
                              className="seat-kick-btn"
                              disabled={disabled}
                              title={`将 ${m.nickname} 移出房间`}
                              aria-label={`踢出 ${m.nickname}`}
                              onClick={e => {
                                e.stopPropagation();
                                setKickTarget(m);
                              }}
                            >
                              踢出
                            </button>
                          )}
                        </div>
                      </div>
                      <div className={`seat-card-avatar-wrap ${isMemberSpeaking ? 'is-speaking' : ''}`}>
                        {isMemberSpeaking && (
                          <span className="seat-speaking-ring" aria-hidden="true" />
                        )}
                        {isRoomHost && (
                          <span className="seat-aura-ring aura-gold" aria-hidden="true" />
                        )}
                        <div className={`seat-card-avatar ${isMemberSpeaking ? 'speaking-avatar' : ''}`}>
                          <PlayerAvatar
                            avatar={m?.avatar}
                            avatarUrl={m?.avatarUrl}
                            wechatAvatarUrl={m?.wechatAvatarUrl}
                            fallbackKind="cards"
                          />
                        </div>
                        {m?.id === user.id && (
                          <button type="button" className="seat-avatar-edit-badge"
                            aria-label="修改我的昵称与头像" title="修改昵称与头像"
                            onClick={() => setProfileEditorOpen(true)}>
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="m15 4 5 5M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15l-1 6Z" />
                            </svg>
                          </button>
                        )}
                        {m && (
                          <SeatMicBadge
                            playerId={m.id}
                            userId={user.id}
                            voiceChatEnabled={room.settings.voiceChatEnabled}
                            voiceState={voiceState}
                            onToggleMute={m.id === user.id ? handleToggleMute : undefined}
                          />
                        )}
                        <span className="seat-num-badge">{i + 1}</span>
                      </div>
                      <strong className="seat-card-name" title={m ? `${i + 1}号 ${m.nickname}${m.id === user.id ? '（你）' : ''}` : '邀请好友'}>
                        {m
                          ? `${m.nickname}${
                              room.members.filter(x => x.nickname === m.nickname).length > 1
                                ? ` #${m.playerCode ? m.playerCode.slice(-4) : m.id.slice(0, 4)}`
                                : ''
                            }${m.id === user.id ? '（你）' : ''}`
                          : '邀请好友'}
                      </strong>
                      <div className="seat-card-bottom">
                        {m ? (
                          <>
                            <span className={`seat-chip ${m.ready ? 'chip-approve' : 'chip-status'}`}>
                              {m.online ? (m.ready ? '✓ 已准备' : '未准备') : '暂时离线'}
                            </span>
                          </>
                        ) : (
                          <span className="seat-chip chip-hint">点击复制链接</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>


              {/* Bottom Waiting Action Dock */}
              <div className="table-action-dock waiting-dock">
                <div className="dock-inline-controls waiting-dock-controls">
                  <button
                    type="button"
                    className={`mp-cyan-pill waiting-ready-btn ${me?.ready ? 'is-ready-state' : ''}`}
                    disabled={disabled}
                    onClick={() => command({ type: 'setReady', payload: { ready: !me?.ready } })}
                  >
                    <span className="waiting-btn-text">{me?.ready ? '取消取经' : '✋ 出发取经'}</span>
                  </button>
                  {host &&
                  room.members.length === room.settings.playerCount &&
                  room.members.every(m => m.ready) ? (
                    <button
                      type="button"
                      className="mp-cyan-pill waiting-start-btn"
                      disabled={disabled}
                      onClick={() => command({ type: 'startGame', payload: {} })}
                    >
                      <span className="waiting-btn-text">📜 敕令发牌 · 开始</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="secondary tool-pill pulse-action waiting-practice-btn"
                      onClick={() => startPracticeGame(room.settings)}
                    >
                      <span className="waiting-btn-text">🐒 幻境试玩（{room.settings.playerCount}人）</span>
                    </button>
                  )}
                  {room.settings.brawlModeEnabled && room.settings.rolePreferenceEnabled && (
                    <button
                      type="button"
                      className="secondary tool-pill waiting-role-pref-btn"
                      onClick={() => setRolePrefModalOpen(true)}
                      title={room.settings.brawlModeEnabled ? "设置心仪出战角色（最多可预选 5 位神魔）" : "设置心仪出战角色（第1/2/3志愿）"}
                    >
                      <span className="waiting-btn-text">
                        🎭 心仪角色 {room.selfRolePreferences && room.selfRolePreferences.length > 0 ? `(${room.selfRolePreferences.length}/${room.settings.brawlModeEnabled ? 5 : 3})` : '(未设)'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
              {/* Bottom Waiting Voice & Social Action Bar */}
              <div className="waiting-voice-social-row">
                {room.settings.voiceChatEnabled ? (
                  <div className="waiting-voice-capsule">
                    <VoiceControls
                      voiceState={voiceState}
                      wakeLock={voiceWakeLock}
                      onJoin={handleJoinVoice}
                      onLeave={handleLeaveVoice}
                      onToggleMute={handleToggleMute}
                      onToggleDeafen={handleToggleDeafen}
                      onReconnect={handleReconnectVoice}
                    />
                  </div>
                ) : (
                  <div className="waiting-offline-badge" title="本房间为线下常规聚会房，无语音干扰">
                    <span>🏛️ 线下房</span>
                  </div>
                )}
                <button
                  type="button"
                  className="secondary tool-pill waiting-friends-pill-btn"
                  onClick={handleOpenChatDrawer}
                  title="法坛传音"
                  style={{ position: 'relative' }}
                >
                  <span className="friends-btn-icon">💬</span>
                  <span className="friends-btn-label">传音</span>
                  {unreadChatCount > 0 && <span className="chat-unread-dot" />}
                </button>
                <button
                  type="button"
                  className="secondary tool-pill waiting-friends-pill-btn"
                  onClick={() => setFriendsModalOpen(true)}
                  title="仙友录 · 召集与好友"
                >
                  <span className="friends-btn-icon">👥</span>
                  <span className="friends-btn-label">仙友</span>
                  {incomingFriendRequestsCount > 0 && (
                    <span className="friends-badge-dot">{incomingFriendRequestsCount}</span>
                  )}
                </button>
              </div>

              {room.settings.voiceChatEnabled && <RoomVoiceHint enabled />}
              <div className="waiting-mission-preview is-direct-display">
                <div className="waiting-mission-summary-bar">五难人数与本局配置</div>
              {/* Optional five-mission preview for the current player count */}
              <div className="avalon-quest-board">
                <div className="game-score quest-circles-row" aria-label="本局五轮任务配置">
                  {missionSizesFor(room.settings.playerCount, room.settings.brawlModeEnabled).map((count, i) => {
                    const twoFailsRequired = failuresRequiredFor(room.settings.playerCount, i + 1, room.settings.brawlModeEnabled) === 2;
                    return (
                      <QuestMedallion key={i} mission={i + 1} count={count} twoFailsRequired={twoFailsRequired} />
                    );
                  })}
                </div>

                <div
                  className="quest-vote-track-zone is-clickable"
                  onClick={() => setSettingsModalOpen(true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSettingsModalOpen(true);
                    }
                  }}
                  title={host ? '点击修改房间规则与人数配置' : '点击查看房间详细规则配置'}
                  aria-label="查看完整房间配置"
                >
                  <div className="quest-vote-track-left">
                    <div className="quest-track-head">
                      <span className="quest-track-sub">
                        {settingsText(room.settings)}
                        <span className="quest-track-edit-cue" aria-hidden="true">
                          {host ? ' ⚙️修改' : ' ⚙️'}
                        </span>
                      </span>
                    </div>

                  </div>

                  <div className="quest-faction-plaque">
                    <strong>{room.settings.playerCount}位玩家</strong>
                    <span>
                      {room.settings.brawlModeEnabled
                        ? BRAWL_PLAYER_CONFIG[room.settings.playerCount]?.redTotal
                        : (ROLE_CONFIG[room.settings.playerCount] ?? []).filter(r => roleTeam(r) === 'red').length}
                      名群妖乱道
                    </span>
                  </div>
                </div>
              </div>

              </div>
            </div>
          )}

          {/* Host Kick Confirmation Modal */}
          {kickTarget && (
            <Modal label="确认踢出玩家" scene="pavilion" onClose={() => setKickTarget(null)}>
              <div className="table-modal-sheet">
                <div className="table-modal-head">
                  <strong>移出房间成员</strong>
                  <button
                    type="button"
                    className="secondary tool-pill"
                    onClick={() => setKickTarget(null)}
                  >
                    取消
                  </button>
                </div>
                <p>
                  确认将 <strong>{String(kickTarget.seat).padStart(2, '0')}号 · {kickTarget.nickname}{room.members.filter(x => x.nickname === kickTarget.nickname).length > 1 && kickTarget.playerCode ? ` #${kickTarget.playerCode.slice(-4)}` : ''}</strong> 移出当前房间吗？移出后该座位将立即空出。
                </p>
                <div className="dock-inline-controls" style={{ marginTop: 14 }}>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setKickTarget(null)}
                  >
                    保留座位
                  </button>
                  <button
                    type="button"
                    className="assassin-execute-btn"
                    disabled={disabled}
                    onClick={() => {
                      const target = kickTarget;
                      setKickTarget(null);
                      command({ type: 'kickMember', payload: { userId: target.id } });
                      setNotice(`已将 ${target.nickname} 移出房间`);
                    }}
                  >
                    确认踢出
                  </button>
                </div>
              </div>
            </Modal>
          )}

          {profileEditorOpen && <ProfileEditor user={user} onUser={updateCurrentProfile} onClose={() => setProfileEditorOpen(false)} />}

          {/* Room Settings Modal */}
          {settingsModalOpen && (
            <Modal label="房间设置" scene="library" onClose={() => setSettingsModalOpen(false)}>
              <div className="table-modal-sheet settings-sheet dedicated-settings-sheet">
                <div className="table-modal-head">
                  <strong>本局房间设置</strong>
                  <button
                    type="button"
                    className="secondary tool-pill"
                    onClick={() => setSettingsModalOpen(false)}
                  >
                    关闭
                  </button>
                </div>
                <div className="settings-body">

                  {room.phase === 'waiting' && (
                    <details className="preset-details">
                      <summary>常用设置 · 保存与应用</summary>
                      <PresetsPanel
                        currentSettings={settings!}
                        disabled={disabled}
                        canApply={!!host}
                        onApply={s => command({ type: 'updateSettings', payload: normalizeBrawlSettings(s) })}
                      />
                    </details>
                  )}
                  <p className="hint settings-hint">
                    {room.phase !== 'waiting'
                      ? '对局进行中设置已锁定，结束后返回等待区可调整。'
                      : host
                        ? '修改玩法设置会清除准备状态，接纳开关不会。'
                        : '由房主调整，所有玩家实时同步。'}
                  </p>
                  <div className="check">
                    <Label.Root htmlFor="admission">允许新成员加入</Label.Root>
                    <input
                      id="admission"
                      type="checkbox"
                      disabled={!host || disabled || room.phase !== 'waiting'}
                      checked={room.acceptingNewMembers}
                      onChange={e =>
                        command({
                          type: 'setAdmission',
                          payload: { acceptingNewMembers: e.target.checked },
                        })
                      }
                    />
                  </div>
                  <fieldset disabled={!host || disabled || room.phase !== 'waiting'}>
                    <legend className="sr-only">房间规则设置</legend>
                    <SettingsFields settings={settings!} onChange={updateSettings} />
                  </fieldset>
                  {host && room.phase !== 'playing' && room.members.some(m => m.id !== user.id) && (
                    <details className="settings-member-list flow-details">
                      <summary>房间成员管理</summary>
                      <div className="settings-member-rows">
                        {room.members
                          .filter(m => m.id !== user.id)
                          .map(m => (
                            <div key={m.id} className="settings-member-row">
                              <span>
                                {String(m.seat).padStart(2, '0')}号 · {m.nickname}
                                {room.members.filter(x => x.nickname === m.nickname).length > 1 && m.playerCode ? ` #${m.playerCode.slice(-4)}` : ''}{' '}
                                <small className="hint">({m.online ? '在线' : '离线'})</small>
                              </span>
                              <button
                                type="button"
                                className="seat-kick-btn"
                                disabled={disabled}
                                onClick={() => {
                                  setSettingsModalOpen(false);
                                  setKickTarget(m);
                                }}
                              >
                                踢出房间
                              </button>
                            </div>
                          ))}
                      </div>
                    </details>
                  )}
                  {host && <details className="flow-details room-password-details"><summary>房间密码 · {room.hasPassword ? '已设置' : '未设置'}</summary><RoomPasswordSettings room={room} onSaved={next=>{if(next.viewerId!==currentUserRef.current?.id||next.id!==roomId)return;setRoom(next);if(next.inviteKey)setInvite(next.inviteKey);}}/></details>}

                </div>
                <button type="button" className="return-table-btn" onClick={() => setSettingsModalOpen(false)}>返回法坛</button>
              </div>
            </Modal>
          )}

          {/* Role Preference Matching Modal */}
          {room && room.settings.brawlModeEnabled && (
            <RolePreferenceModal
              key={room.id}
              open={rolePrefModalOpen}
              onClose={() => setRolePrefModalOpen(false)}
              currentPreferences={room.selfRolePreferences ?? []}
              playerCount={room.settings.playerCount}
              brawlMode={Boolean(room.settings.brawlModeEnabled)}
              disabled={disabled || room.phase !== 'waiting' || !room.settings.rolePreferenceEnabled}
              disabledReason={room.phase !== 'waiting' ? '本局已开始，不能再修改心仪角色。'
                : !room.settings.rolePreferenceEnabled ? '房主已关闭心仪选角。'
                : connection !== '已连接' ? '连接恢复后可保存，当前志愿会保留。'
                : '上一项操作正在确认，请稍候保存。'}
              onSave={async prefs => {
                try {
                  const transport = transportRef.current;
                  if (!transport) throw new Error('NETWORK');
                  setError('');
                  await transport.sendConfirmed({
                    type: 'setRolePreferences',
                    payload: { preferences: prefs },
                    commandId: crypto.randomUUID(),
                    expectedVersion: room.version,
                  });
                } catch (err) {
                  throw new Error(err instanceof Error && err.message === 'VERSION_CONFLICT'
                    ? '房间刚刚更新，志愿已保留，请再次点击保存。'
                    : describe(err));
                }
              }}
            />
          )}

          {/* Room In-game / Waiting Floating Chat Drawer */}
          {chatDrawerOpen && room && (
            <ChatDrawer
              roomId={room.id}
              messages={roomChatMessages}
              onClose={() => setChatDrawerOpen(false)}
            />
          )}
        </div>
      )}
      {user && <>
          {/* Friends & Invitation Modal */}
          <FriendsModal
            open={friendsModalOpen}
            onClose={() => {
              setFriendsModalOpen(false);
              setChatFriendToOpen(null);
            }}
            currentUser={user}
            currentRoom={room}
            onJoinRoom={handleJoinByCode}
            incomingDirectChat={pendingDirectChat}
            initialChatFriend={chatFriendToOpen}
          />

          {/* Floating Room Invitation Toast */}
          <RoomInvitationToast
            invitation={pendingInvitation}
            onAccept={handleJoinByCode}
            onDismiss={() => setPendingInvitation(null)}
          />

          {/* Floating Direct Chat Notification Toast */}
          <DirectChatToast
            message={pendingDirectChat}
            onOpenChat={fromUser => {
              setChatFriendToOpen(fromUser);
              setFriendsModalOpen(true);
              setPendingDirectChat(null);
            }}
            onDismiss={() => setPendingDirectChat(null)}
          />

      </>}
      {!user && entryIntent && <EntryDialog intent={entryIntent} knownAccounts={knownAccounts}
        onClose={() => setEntryIntent(null)}
        onAuthenticated={(authenticatedUser, existingRoomId, destination) => {
          acceptIdentity(authenticatedUser,existingRoomId);
          setEntryIntent(null);
          if(authenticatedUser.mustChangePassphrase)return;
          if (existingRoomId) {
            setPage('table');
            setNotice('已返回当前账号所在的房间。');
          } else resumeEntry(destination, authenticatedUser);
        }}
      />}

    </main>
  );
}

const webHandoff = readWebHandoff(window.location.href);
// Remove even an invalid credential before rendering or starting any API requests.
if (webHandoff) window.history.replaceState(window.history.state, '', webHandoff.cleanUrl);
createRoot(document.getElementById('root')!).render(
  <GameErrorBoundary><WebHandoffEntry initialIntent={webHandoff}><SoundProvider><App /></SoundProvider></WebHandoffEntry></GameErrorBoundary>
);
