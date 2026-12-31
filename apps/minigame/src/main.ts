import { canTransferHost, hostChangeNotice, transferPrompt } from '../../../packages/contracts/src/host-transfer.js';
import { friendRoomKey, invitationKey, shareRoomKey } from '../../../packages/contracts/src/room-join.js';
import { SOUND_OPTIONS } from '../../web/src/audio-catalog.js';
import {ADMIN_QQ} from '../../web/src/account-support.js';
import './platform/runtime-compat.js';
import { TeamVoteTracker } from '../../web/src/team-vote-feedback.js';
import { enableSharing, inviteCard } from './platform/sharing.js';
import {brawlReplaySkills} from '../../web/src/brawl-replay-labels.js';
import { reasons } from '../../web/src/game-presentation.js';
import {BRAWL_ROLE_REGISTRY, startDrill, chooseDrill, drillView} from '@avalon/game-core';
import {FrameDiagnostics} from './ui/frame-diagnostics.js';
import {createRenderQueue} from './ui/render-queue.js';
import {createScrollLayoutCache} from './ui/scroll-layout-cache.js';
import {webFontRevision} from './ui/web-render.js';
import { chooseWechatProfile, WechatProfileButton } from './platform/wechat-profile.js';
import { authorizeWechatLogin, installPrivacyAuthorization, showLoginDocument } from './platform/privacy.js';
import {ServerClock} from './net/server-clock.js';
import {TimedNotice} from './screens/timed-notice.js';
import {abortConfirmation} from './screens/abort-confirm.js';
import {RoomBubbles} from './screens/room-bubbles.js';
import {clearPlayerRenderCache,configureDocumentMetrics,setBackdropCanvasFactory} from './ui/web-render.js';
import {invitationUrl} from './net/urls.js';
import type {Role} from '@avalon/contracts';
import { attachTouchNavigation } from './ui/touch.js';
import { micModeFor, normalizeRoomSettings, defaultSettings, defaultAnonymousTeamVote, type Command, type RoomView, type Settings, type User, type DedicatedRoom } from '@avalon/contracts';
import { desktopInput, WechatPlatform, type WxRuntime } from './platform/wechat.js';
import { MiniGameApi } from './net/api.js';
import { MiniGameRoomConnection } from './net/socket.js';
import { drawShell, resizeCanvas } from './ui/canvas.js';
import { hideSensitiveView, clampScroll, type HitRegion } from './ui/layout.js';
import { askText, cancelTextInput, editingLayout, editingText, maskInput, tapTextInput } from './ui/input.js';
import { hitTest, renderScreen, type ScreenModel } from './ui/widgets.js';
import { entryScreen } from './screens/entry.js';
import { LoginProfile } from './screens/login-profile.js';
import { joinScreen } from './screens/join.js';
import { canChooseRoles, commandId, LobbyController, lobbyScreen, needsReadyReminder, preferenceList, READY_REMINDER_DELAY_MS, readyReminder, rolePreferenceScreen } from './screens/lobby.js';
import { settingsScreen, toggleSetting, SettingsChoice } from './screens/settings.js';
import { normalizedModeSettings, selectGameMode } from './screens/modes.js';
import { canSelectGamePlayer, filterTeamSelection, gameAction, gameScreen, gameUnderlay, gameTeamSize, handleGameOverlay, syncGameUi, type GameUiState } from './screens/game.js';
import { layoutWebScreen,orbitMetadataLabels } from './ui/web-layout.js';
import {describePublicStatus,publicPlayerCardScreen,publicPlayerStatusScreen} from './ui/orbit-metadata.js';
import { formatRoleName,getRoleGalleryItem,roleNames } from '../../web/src/roles.js';
import { AdminApi } from './screens/admin/auth.js';
import { AdminPanel } from './screens/admin/panel.js';
import { PlayerExtras } from './screens/player-extras.js';
import { PlayerPanel, playerPanelScroll } from './screens/player-panel.js';
import {PassphraseForm,newAccountPassphraseReminder} from './screens/passphrase.js';
import {AccountPrivacy} from './screens/account-privacy.js';
import { PracticeSession } from './screens/practice.js';
import { guideGalleryRoleIds, guideScreen } from './screens/guide.js';
import { InviteInbox } from './screens/invites.js';
import { chooseAvatar } from './platform/avatar.js';
import { createArtwork } from './ui/assets.js';
import { describeMiniGameError } from './ui/messages.js';
import { MiniGameSound } from './platform/sound.js';
import { installWebFonts } from './platform/fonts.js';
import { NativeVoice, type VoiceTicket } from './platform/native-voice.js';
import { MINI_GAME_VOICE_ENABLED, miniGameVersion } from './features.js';
import { KnownAccounts } from './net/known-accounts.js';
import { copyWebEntry, webHandoffScreen } from './screens/web-handoff.js';

declare const wx: WxRuntime;
declare const __MINIGAME_API_BASE_URL__: string;
declare const __MINIGAME_PERF_HUD__: boolean;

try{wx.setPreferredFramesPerSecond?.(60);}catch{/* Older runtimes retain their default frame rate. */}
installPrivacyAuthorization(wx);
const baseUrl = __MINIGAME_API_BASE_URL__;
const clientVersion = miniGameVersion(wx);
const retryWebFonts=installWebFonts(wx,()=>{setTimeout(render,0);});
const platform = new WechatPlatform(wx);
let viewport = platform.viewport();
const canvas = drawShell(platform, viewport);
setBackdropCanvasFactory(()=>wx.createCanvas() as unknown as HTMLCanvasElement);
const artwork = createArtwork(wx, () => render(), baseUrl);
const api = new MiniGameApi(platform, baseUrl);
const nativeVoice = new NativeVoice(wx, async roomId => api.request<VoiceTicket>(`/rooms/${roomId}/wechat-voice-ticket`, { code: await platform.login() }), () => render(), MINI_GAME_VOICE_ENABLED,async (roomId, body) => (await api.request<{playerIds:(string|null)[]}>(`/rooms/${roomId}/wechat-voice-members`, body)).playerIds);
const knownAccounts = new KnownAccounts(platform);
const sound = new MiniGameSound(platform, baseUrl, text => showNotice(text));
const invites = new InviteInbox();
const timedInviteBanner=new TimedNotice(()=>invites.bannerVisible?'1':'',value=>{if(!value)invites.dismissBanner();},()=>render(),undefined,undefined,8000);
function receiveInvite(raw:string|undefined,sender?:string,senderAvatar?:string){
  const ok=invites.receive(raw,sender,senderAvatar);
  if(ok){try{timedInviteBanner.show('1',8000);}catch{/* safe redraw guard */}}
  return ok;
}
// Only an explicit WeChat card launch is auto-consumed. A pushed friend invitation
// remains a banner until tapped. Cold launch and onShow can report the same card.
let queuedCard:string|undefined, joiningCard:string|undefined;
function queueCard(raw?:string) {
  if (!raw) return;
  let decoded=raw;
  try { decoded=decodeURIComponent(raw); } catch { /* Inbox handles malformed encoding. */ }
  if (!invitationKey(decoded)) {
    showNotice('旧邀请已失效，请好友重新分享。');
    return;
  }
  if (!receiveInvite(raw)) return;
  queuedCard=invites.code===joiningCard?undefined:invites.code;
}
function clearInvite(code:string) {
  if (queuedCard===code) queuedCard=undefined;
  if (invites.code===code) { timedInviteBanner.clear(); invites.take(); }
}
function processQueuedCard(){
  if(!queuedCard || busy || suspended || !lobby || !user || user.mustChangePassphrase || newAccountReminder || practice) return;
  if(queuedCard!==invites.code){queuedCard=undefined;return;}
  void run(()=>tryJoinPendingInvite(room));
}
async function tryJoinPendingInvite(from=room, confirmed=false, reconciled=false):Promise<void>{
  const code=invites.code, owner=lobby;
  if(!code||!owner)return;
  joiningCard=code;
  clearInvite(code);
  try{
    if(from && (friendRoomKey(from.code,from.id)===code || from.inviteKey===code)){
      if(room?.id!==from.id)connect(from);
      else navigate(from.game?'game':'lobby');
      showNotice('已在邀请房间 '+from.code);
      return;
    }
    const joined=await joinWithPassword(code,from?{id:from.id,confirmed}:undefined);
    if(lobby!==owner || user?.id!==owner.user.id)return;
    connect(joined);
    showNotice('已加入房间 '+joined.code);
  }catch(cause){
    if(lobby!==owner || user?.id!==owner.user.id)return;
    const message=cause instanceof Error?cause.message:'';
    // A foreground reconnect may still refer to the previous seat. A lost
    // response may also hide a committed switch. Read authoritative membership
    // once and never transfer an earlier confirmation to another room.
    if(!reconciled && !queuedCard && ['ALREADY_IN_ROOM','NETWORK_TIMEOUT','NETWORK'].includes(message)){
      const current=await owner.resume().catch(()=>undefined);
      if(lobby!==owner || user?.id!==owner.user.id || queuedCard)return;
      if(current && (friendRoomKey(current.code,current.id)===code || current.inviteKey===code)){
        connect(current);
        showNotice('已加入房间 '+current.code);
        return;
      }
      if(message==='ALREADY_IN_ROOM' && current && current.id!==from?.id){
        connect(current);
        invites.receive(code);
        return await tryJoinPendingInvite(current,false,true);
      }
    }
    if(from && !room)connect(from);
    if(queuedCard)return;
    if(message==='ROOM_SWITCH_CONFIRM' && from && !confirmed){
      auxiliary=undefined;
      pendingConfirm={
        label:'离开房间 '+from.code+'，加入好友邀请的房间？'+(from.hostId===user?.id && from.members.length>1?'房主将转交给其他玩家。':''),
        confirmText:'换房加入',
        execute:()=>{
          if(lobby!==owner || room?.id!==from.id)return;
          invites.receive(code);
          void run(()=>tryJoinPendingInvite(from,true));
        },
      };
      return;
    }
    if(message==='ROOM_NOT_FOUND'||message==='ROOM_CLOSED')throw Error('邀请已失效，请让房主重新分享。');
    throw cause;
  }finally{
    joiningCard=undefined;
    if(!suspended && !queuedCard && room?.id===from?.id)connection?.resume();
    if(invites.code===code)clearInvite(code);
  }
}
const copyText=(text:string)=>new Promise<void>((resolve,reject)=>{
  if(!wx.setClipboardData){reject(Error('当前设备不支持复制'));return;}
  wx.setClipboardData({data:text,success:resolve,fail:reject});
});
function copyIdentifier(value:string,label:string){
  return run(async()=>{
    notice='';timedNotice.clear();copiedNotice.clear();
    try {await copyText(value);showNotice(label+'已复制',2500);}
    catch {timedError.show('复制失败，请重试或手动记录'+label+'。');}
  },true);
}
const adminPanel = new AdminPanel(new AdminApi(platform, baseUrl, () => api.session.get()), text => new Promise<void>((resolve, reject) => {
  if (!wx.setClipboardData) { reject(new Error('当前设备不支持复制')); return; }
  wx.setClipboardData({ data: text, success: resolve, fail: reject });
}));
const extras = new PlayerExtras(api);

let user: User | undefined;
let room: RoomView | undefined;
let lobby: LobbyController | undefined;
let playerPanel: PlayerPanel | undefined;
let practice: PracticeSession | undefined;
let guideRoleId: string | undefined;
let guideSection: 'rules'|'roles'|'config' = 'rules';
let guideArt = false;
let guideGalleryScroll = 0;
let guideChaptersOpen=false;
const overlayScrolls: Record<string,number> = {};
let connection: MiniGameRoomConnection | undefined;
let view: 'entry' | 'lobby' | 'game' | 'settings' | 'admin' | 'player' | 'practice' | 'guide' = 'entry';
let previousView: 'entry' | 'lobby' | 'game' = 'entry';
let status = '';
let connectionStatus = '';
let error = '';
let notice = '';
const copiedNotice=new TimedNotice(()=>notice,value=>{notice=value;},()=>render());
const timedNotice=new TimedNotice(()=>notice,value=>{notice=value;},()=>render(),undefined,undefined,4000);
const timedError=new TimedNotice(()=>error,value=>{error=value;},()=>render(),undefined,undefined,5000);
let announcement = '';
const READ_KEYS_STORAGE = 'avalon_minigame_read_keys';
const readPersistedState = () => {
  try {
    const raw = platform.get(READ_KEYS_STORAGE);
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {};
  } catch { return {}; }
};
const initialReadState = readPersistedState();
let dismissedAnnouncement = initialReadState.dismissedAnnouncement ?? '';
const persistReadState = () => {
  try {
    platform.set(READ_KEYS_STORAGE, JSON.stringify({
      dismissedAnnouncement,
      guanyinResultReadKey: gameUi.guanyinResultReadKey ?? '',
      heartBellReadKey: gameUi.heartBellReadKey ?? '',
      jinguReadKey: gameUi.jinguReadKey ?? '',
    }));
  } catch { /* Non-fatal if storage quota is unavailable. */ }
};
let unreadRoomChatCount = 0;
let directToastFriendId = '';
let seenAbortPollKey = '';
let lastCountdownSecond = -1;
let discussionPhaseKey = '';
let discussionCooldownActive = false;
let discussionCooldownTimer: ReturnType<typeof setTimeout> | undefined;
let voteLatePhaseKey = '';
let voteLateDue = false;
let voteLateTimer: ReturnType<typeof setTimeout> | undefined;
let guanyinSubmitting = false;
let guideModeOverride: boolean | undefined;
const timedAnnouncement=new TimedNotice(()=>announcement,value=>{announcement=value;},()=>render(),undefined,undefined,6000);
function showNotice(text:string,delay=4000,fromDirectFriendId=''){directToastFriendId=fromDirectFriendId;copiedNotice.clear();timedNotice.show(text,delay);}
function showError(text:string,delay=5000){
  // Keep login/form errors readable until the user edits or closes; auto-dismiss in-room/game alerts.
  if(view==='lobby'||view==='game'||view==='practice')timedError.show(text,delay);
  else{timedError.clear();error=text;render();}
}
function showAnnouncement(text:string){
  if(!text||text.includes('欢迎光临')||text===dismissedAnnouncement){timedAnnouncement.clear();announcement='';render();return;}
  if(view==='lobby'||view==='game'||view==='practice')timedAnnouncement.show(text,6000);
  else{timedAnnouncement.clear();announcement=text;render();}
}
let pendingConfirm: { label: string; title?: string; validFor?: (snapshot: RoomView) => boolean; confirmText?:string; execute: () => void; cancelExecute?:()=>void; screen?:ScreenModel; underlay?:ScreenModel } | undefined;
let rows: HitRegion[] = [];
let scroll = 0;
let countdownTimer: ReturnType<typeof setTimeout> | undefined;
let pttPressing = false;
let heldTurn:string|undefined;
function voiceError(cause:unknown){
  showError(cause instanceof Error?cause.message:'语音操作失败，请重新加入');
}
function releaseTalk(){
  if(!pttPressing)return;
  pttPressing=false;
  void nativeVoice.setMicrophoneMuted(true).catch(voiceError);
  scheduleRender(false);
}
function syncVoice(roomView:RoomView){
  nativeVoice.syncRoom(roomView.id,roomView.settings.playerCount);
  const turn=roomView.game?.discussion;
  const key=turn?.speakerEndsAt;
  if(key!==heldTurn)releaseTalk();
  heldTurn=key;
  const mode=connectionStatus!=='已连接'||!user||suspended?'listen':micModeFor(roomView.game,user.id,serverClock.now());
  if(mode!=='hold')releaseTalk();
  void nativeVoice.setMicMode(mode).catch(voiceError);
}
let suspended = false;
let busy = false;
let commandBusy = false;
let roleIndex = 0;
let horizontalScroll=0, horizontalContext="", roomChatScrollKey="";
let publicStatus:ScreenModel|undefined;
let publicStatusTargetId:string|undefined;
let publicStatusLabels:string[]=[];
let publicStatusFeedback='';
let activeRound:number|undefined;
let setupTab:'rules'|'roster'='rules';
let nickname = '';
let loginProfile = new LoginProfile();
function clearLoginProfile() {
  if (loginProfile.draft || loginProfile.editor) artwork.clearPlayerImages?.();
  loginProfile = new LoginProfile();
  nickname = '';
}
function checkProfilePrivacy() {
  const current = loginProfile;
  // Reading the privacy state never requests a profile or opens a permission dialog.
  try {
    wx.getPrivacySetting?.({
      success: result => {
        if (current !== loginProfile || result.needAuthorization !== false || current.privacyReady) return;
        current.privacyReady = true;
        render();
      },
      fail: () => {}, // The row can still request privacy consent on tap.
    });
  } catch { /* Older clients can request consent on tap instead. */ }
}
let switchCode = '';
let recoveryCode = '';
let passphraseForm:PassphraseForm|undefined;
let privacyForm:AccountPrivacy|undefined;
let newAccountReminder:{userId:string;resume:()=>Promise<void>;avatarWarning?:string}|undefined;
let guestHomeVisible = true;
let loginAccepted = false;
let authIntent: 'create' | 'join' | undefined;
function openLogin(intent?: 'create' | 'join') {
  clearLoginProfile();
  guestHomeVisible = false;
  loginAccepted = false;
  authMode = 'create';
  authIntent = intent;
  error = ''; notice = ''; copiedNotice.clear(); timedNotice.clear(); timedError.clear(); scroll = 0;
  render();
  checkProfilePrivacy();
}
let authMode: 'create' | 'switch' = 'create';
let waitingMissionsExpanded=false;
const practiceSeatOffsets:Record<string,number>={};
let practiceSeatDrag:{id:string;max:number}|undefined,practiceSeatInfoId:string|undefined,practiceSeatListScroll=0;
let preferenceDraft:string[]=[];
let drill=startDrill();
let auxiliary: 'rejudge' | 'rolePreferences' | 'practiceSeatInfo' | 'publicStatus' | 'setupAccess' | 'dedicated' | 'roomTools' | 'practiceSeats' | 'sound' | 'switchAccount' | 'passphrase' | 'join' | 'webHandoff' | undefined;
let joinKey = '';
let joinSubmitting = false;
let dedicatedRooms: DedicatedRoom[] = [];
let creationAccess: {dedicatedRoomId?:string;password?:string|null} = {};
let selectedDedicated: DedicatedRoom | undefined;
let reminderDismissed = '';
let readyReminderRoomId = '';
let readyReminderDue = false;
let readyReminderTimer: ReturnType<typeof setTimeout> | undefined;
function clearReadyTimer() { if (readyReminderTimer) { clearTimeout(readyReminderTimer); readyReminderTimer = undefined; } }
function syncReadyReminder() {
  const waitingUnready = Boolean(room && user && needsReadyReminder(room, user.id));
  if (!room || !user || !waitingUnready) {
    clearReadyTimer();
    readyReminderRoomId = '';
    readyReminderDue = false;
    return;
  }
  if (readyReminderRoomId !== room.id) {
    clearReadyTimer();
    readyReminderRoomId = room.id;
    readyReminderDue = false;
    if (reminderDismissed !== room.id) {
      const targetRoomId = room.id;
      readyReminderTimer = setTimeout(() => {
        readyReminderTimer = undefined;
        if (room?.id === targetRoomId && user && needsReadyReminder(room, user.id) && reminderDismissed !== targetRoomId) {
          readyReminderDue = true;
          if (view === 'lobby' && !auxiliary && !pendingConfirm) render();
        }
      }, READY_REMINDER_DELAY_MS);
    }
  }
}
let dedicatedReturn:'setupAccess'|undefined;
let guideReturn: 'entry' | 'lobby' | 'game' | 'practice' | 'settings' = 'entry';
let freeAccess = true;
let setupIntent: 'create' | 'room' | 'practice' = 'create';
let entrySettings: Settings = { ...defaultSettings, captainMode: 'random_order', anonymousTeamVote: true, earlyAssassinationEnabled: true };
let editableSettings = entrySettings;
const serverClock=new ServerClock();
const gameUi: GameUiState = {
  privateRoleVisible: false, ballotVisible: false, selectedIds: [], direction: 'clockwise',
  guanyinResultReadKey: initialReadState.guanyinResultReadKey || undefined,
  heartBellReadKey: initialReadState.heartBellReadKey || undefined,
  jinguReadKey: initialReadState.jinguReadKey || undefined,
};

function updateEditableSettings(settings: Settings) {
  settings=normalizeRoomSettings(settings);
  editableSettings = settings;
  if (setupIntent === 'create' && !selectedDedicated) entrySettings = settings;
}

function guideBrawlMode() {
  if (guideModeOverride !== undefined) return guideModeOverride;
  const settings = guideReturn === 'practice' ? practice?.settings
    : guideReturn === 'game' || guideReturn === 'lobby' ? room?.settings
    : guideReturn === 'settings' ? editableSettings : entrySettings;
  return Boolean(settings?.brawlModeEnabled);
}
function syncGameTimers() {
  const activeGame = view === 'practice' ? practice?.view().game : view === 'game' ? room?.game : undefined;
  const nextDiscussionKey = activeGame?.phase === 'discussion' ? `${activeGame.id}:${activeGame.rounds.length}` : '';
  if (nextDiscussionKey !== discussionPhaseKey) {
    if (discussionCooldownTimer) { clearTimeout(discussionCooldownTimer); discussionCooldownTimer = undefined; }
    discussionPhaseKey = nextDiscussionKey;
    if (nextDiscussionKey) {
      discussionCooldownActive = true;
      discussionCooldownTimer = setTimeout(() => { discussionCooldownTimer = undefined; discussionCooldownActive = false; if (view === 'game' || view === 'practice') render(); }, 900);
    } else discussionCooldownActive = false;
  }
  const nextVoteKey = activeGame?.phase === 'team_vote' ? `${activeGame.id}:${activeGame.rounds.length}` : '';
  if (nextVoteKey !== voteLatePhaseKey) {
    if (voteLateTimer) { clearTimeout(voteLateTimer); voteLateTimer = undefined; }
    voteLatePhaseKey = nextVoteKey;
    voteLateDue = false;
    if (nextVoteKey) {
      voteLateTimer = setTimeout(() => { voteLateTimer = undefined; voteLateDue = true; if (view === 'game' || view === 'practice') render(); }, 3000);
    }
  }
  if (activeGame?.phase !== 'guanyin_window') guanyinSubmitting = false;
}

function setupSettingsModel():ScreenModel {
  const result=settingsScreen(editableSettings),roomSettings=setupIntent==='room';
  const settingsLocked=roomSettings&&(!room||room.hostId!==user?.id||room.phase!=='waiting');
  result.web={...result.web!,background:'library',backId:'cancelSettings',
    document:{...result.web!.document!,activeTab:roomSettings?'room':'setup',setupTab,modal:roomSettings,settingsLocked},
    underlay:roomSettings&&room&&user?(room.game?gameUnderlay(room,user):lobbyScreen(room,user)):undefined};
  if(setupIntent==='create')result.rows.unshift(...creationAccessRows());
  if(!roomSettings)result.rows=result.rows.filter(row=>row.id!=='apply').concat([...(setupIntent==='create'?[{id:'createRoom',text:'敕令开坛 · 创建房间'}]:[]),{id:'startPractice',text:'幻化分身试玩此板子'}]);
  return result;
}
function creationAccessRows():ScreenModel['rows'] {
  return [{id:'chooseDedicated',text:selectedDedicated?selectedDedicated.code+' · '+selectedDedicated.name:'普通房 · 随机房号'},
    {id:'creationPassword',text:creationAccess.password===null?'入房密码：不设置':typeof creationAccess.password==='string'?'入房密码：已设置':selectedDedicated?'入房密码：沿用已保存设置':'入房密码：不设置'}];
}

function feedback(result: ScreenModel): ScreenModel {
  result = { ...result, rows: [...result.rows], scroll };
  if (error) result.rows.unshift({ id: 'error', text: error });
  if (busy && status) result.rows.unshift({ id: 'status', text: status });
  if (notice) result.rows.unshift({ id: 'notice', text: notice });
  if (announcement) result.rows.unshift({ id: 'announcement', text: announcement });
  if (view==='entry' ? invites.code : invites.bannerVisible) result.rows.unshift({ id: 'invitation', text: invites.label()! });
  return result;
}

const settingsChoice = new SettingsChoice();
const roomBubbles = new RoomBubbles();
function requirePassphraseChange():boolean {
  if(!user?.mustChangePassphrase)return false;
  privacyForm=undefined;
  newAccountReminder=undefined;
  if(passphraseForm?.forced&&passphraseForm.target.id===user.id&&view==='entry'&&!auxiliary&&!pendingConfirm&&!room&&!connection&&!practice)return true;
  connection?.stop();connection=undefined;room=undefined;lobby=undefined;playerPanel=undefined;
  nativeVoice.syncRoom(undefined,0);void nativeVoice.leave();practice=undefined;pendingConfirm=undefined;auxiliary=undefined;view='entry';
  if(!passphraseForm?.forced||passphraseForm.target.id!==user.id)passphraseForm=new PassphraseForm(user,'self',true);
  return true;
}
function accountShortcuts(){return knownAccounts.list().map(({id,nickname,playerCode})=>({id,nickname,playerCode}));}
async function continueAccountLogin(newlyCreated=false,avatarWarning?:string){
  if(requirePassphraseChange())return;
  const resume=async()=>{
    if(!user)return;
    lobby=new LobbyController(api,user);playerPanel=new PlayerPanel(extras,user,()=>chooseAvatar(wx),()=>chooseWechatProfile(wx));refreshHomeFriends();
    const existing=await lobby.resume();
    if(invites.code){authIntent=undefined;await tryJoinPendingInvite(existing);}
    else if(existing){authIntent=undefined;connect(existing);}
    else if(authIntent==='create'){authIntent=undefined;openRoomSetup();}
    else if(authIntent==='join'){authIntent=undefined;joinKey='';auxiliary='join';render();}
    else render();
  };
  if(newlyCreated&&user&&!user.hasPassphrase){newAccountReminder={userId:user.id,resume,avatarWarning};scroll=0;render();return;}
  await resume();
}
async function finishNewAccountReminder(){
  const reminder=newAccountReminder;newAccountReminder=undefined;
  if(reminder&&user?.id===reminder.userId)await reminder.resume();
}
function model(): ScreenModel {
  if(user?.mustChangePassphrase){requirePassphraseChange();return feedback(passphraseForm!.model());}
  if(privacyForm&&playerPanel&&user?.id===privacyForm.owner.id)return feedback(privacyForm.model(playerPanel.model()));
  if(auxiliary==='passphrase'&&passphraseForm)return feedback(passphraseForm.model(view==='player'&&playerPanel?playerPanel.model():entryScreen(user)));
  if(newAccountReminder&&user){
    const reminder=newAccountPassphraseReminder(user,view==='practice'&&practice?gameUnderlay(practice.view(),practice.user):entryScreen(user));
    if(newAccountReminder.avatarWarning)reminder.rows.push({id:'newAccount:avatarWarning',text:newAccountReminder.avatarWarning});
    return feedback(reminder);
  }
  if(auxiliary==='rolePreferences' && view==='lobby' && room && user)return feedback(rolePreferenceScreen(room,user,preferenceDraft));
  if(auxiliary==='publicStatus'&&publicStatus)return feedback(publicStatus);
  if(pendingConfirm?.screen)return feedback(pendingConfirm.screen);
  if (pendingConfirm) return feedback({ title: pendingConfirm.title ?? '确认操作',
    rows: [{ id: 'notice', text: pendingConfirm.label }, { id: 'confirm:yes', text: pendingConfirm.confirmText??'确认执行' }, { id: 'confirm:no', text: '取消' }], web: { page: 'sheet', background:'sword',backId:'confirm:no',document:{kind:'confirm',modal:true},underlay:pendingConfirm.underlay } });
  let result: ScreenModel;
  const isLastUnready = room && user ? readyReminder(room, user.id) : false;
  if (view === 'lobby' && room && user && !auxiliary && reminderDismissed !== room.id && needsReadyReminder(room, user.id) && (isLastUnready || readyReminderDue)) return feedback({
    title: isLastUnready ? '大家都在等你' : '入席后，请点击准备',
    rows: [
      { id: 'guide:ready', text: isLastUnready ? '其他玩家均已准备，只差你一位。' : '确认房间玩法后，请准备好开始本局。' },
      { id: 'ready', text: '我已准备' },
      { id: 'readyLater', text: '稍后准备' },
    ],
    web: { page: 'sheet', sheet: 'ready', background: 'pavilion', backId: 'readyLater',document:{kind:'tools',modal:true},underlay:lobbyScreen(room,user) },
  });
  if (auxiliary === 'join') return feedback(joinScreen(user, joinKey, joinSubmitting));
  if(auxiliary==='rejudge')return feedback({title:'重判这一难',rows:[],web:{
    page:'sheet',background:'library',backId:'auxiliaryClose',underlay:setupSettingsModel(),
    document:{kind:'rejudge',modal:true,drill:drillView(drill)}
  }});
  if(auxiliary==='setupAccess')return feedback({title:'房号与密码',rows:creationAccessRows(),web:{page:'sheet',background:'library',backId:'auxiliaryClose',underlay:setupSettingsModel(),document:{kind:'setup-access',modal:true,settings:editableSettings,dedicatedSelected:Boolean(selectedDedicated),creationPasswordMode:creationAccess.password===null?'none':typeof creationAccess.password==='string'?'set':selectedDedicated?'keep':'none'}}});
  if(auxiliary==='dedicated')return feedback({title:'选择开桌方式',rows:[{id:'dedicated:normal',text:'普通房 · 随机房号'},...dedicatedRooms.map(r=>({id:'dedicated:'+r.id,text:r.code+' · '+r.name+(r.activeRoomId?'（已开桌）':''),disabled:!!r.activeRoomId}))],web:{page:'sheet',background:'library',backId:'auxiliaryClose',document:{kind:'tools',modal:true}}});
  if (auxiliary === 'switchAccount') {
    const dialog=entryScreen(undefined,undefined,true);
    dialog.web!.document!.switchingAccount=true;
    Object.assign(dialog.web!,{authMode,loginAccepted,nickname,switchCode,recoveryCode:maskInput(recoveryCode),knownAccounts:accountShortcuts(),backId:'auxiliaryClose'});
    return feedback(dialog);
  }
  if (auxiliary === 'webHandoff' && room && user) return feedback(webHandoffScreen(room, user));
  if (auxiliary === 'sound') return feedback({ title: '声音设置', rows: [
    ...SOUND_OPTIONS.map(({ key, label }) => ({ id: 'sound:' + key, text: label + '：' + (sound.preferences[key] ? '开' : '关') })),
    ...nativeVoice.rows(),
  ], web: { page: 'sheet', background: 'library', backId: 'auxiliaryClose',document:{kind:'sound',modal:true,soundPreferences:sound.preferences},underlay:view==='practice'&&practice?gameUnderlay(practice.view(),practice.user):room&&user?(room.game?gameUnderlay(room,user):lobbyScreen(room,user)):entryScreen(user,'',false) } });
  if (view==='practice'&&auxiliary === 'practiceSeats' && practice) return feedback({title:'选择演练视角',rows:[],web:{page:'sheet',background:'sword',backId:'auxiliaryClose',document:{kind:'practice-seats',modal:true,practiceSeatOffsets,practiceSeats:practice.perspectives().map(p=>({id:p.id,seat:p.seat,nickname:p.nickname,roleName:p.roleName??formatRoleName(p.role),bonusRoleName:p.bonusRoleName,current:p.id===practice!.user.id}))},underlay:gameUnderlay(practice.view(),practice.user)}});
  if(view==='practice'&&auxiliary==='practiceSeatInfo'&&practice){const p=practice.perspectives().find(p=>p.id===practiceSeatInfoId);if(p)return feedback({title:'演练身份与法宝',rows:[{id:'summary:player',text:p.seat+'号 '+p.nickname},{id:'notice:role',text:'本局人物：'+p.roleName},{id:'guide:bonus',text:'附加法宝人物：'+(p.bonusRoleName??'无')}],web:{page:'sheet',background:'sword',backId:'practiceSeatsBack',document:{kind:'public-status',modal:true},underlay:gameUnderlay(practice.view(),practice.user)}});}

  if (auxiliary === 'roomTools' && room && user) return feedback({ ...lobbyScreen(room, user), title: '房间工具', web: { page: 'sheet', backId: 'auxiliaryClose', background: 'pavilion',document:{kind:'tools',modal:true},underlay:lobbyScreen(room,user) } });
  if (view === 'admin') result = adminPanel.model();
  else if (view === 'guide') {
    const category=guideReturn==='settings'&&!guideBrawlMode()&&(guideRoleId==='loyal'||guideRoleId==='minion')?guideRoleId:undefined;
    result=guideScreen(category?getRoleGalleryItem(category).id:guideRoleId,guideSection,guideArt,guideChaptersOpen,guideGalleryScroll,guideBrawlMode(),guideReturn==='settings'?editableSettings.playerCount:undefined);
    if(guideReturn==='settings'&&guideRoleId&&result.web)result.web.backId='back';
    if(category&&result.web?.document?.roleItem){
      result.title=roleNames[category];result.web.document.roleItem={...result.web.document.roleItem,name:roleNames[category],fullName:roleNames[category],title:'角色类别',motto:'具体法相在开局时随机分配'};
      result.rows=result.rows.filter(row=>!['role-story','role-title','role-motto'].includes(row.id));
    }
  }
  else if (view === 'player' && playerPanel) {result = playerPanel.model();if(result.web?.document?.modal&&!result.web.underlay&&room&&user)result.web.underlay=room.game?gameUnderlay(room,user):lobbyScreen(room,user);}
  else if (view === 'practice' && practice) {
    const local = practice.view();
    result = gameScreen(local, practice.user, gameUi);
    result.rows = result.rows.filter(row => row.id !== 'chat');
    result.rows.push({ id: 'bot', text: '电脑代操下一步' }, ...(['finished','aborted'].includes(local.game?.phase??'')?[{id:'rematch',text:'重新演练'}]:[]), { id: 'exitPractice', text: '退出练习' });
    if (result.web) result.web.practice = true;
  }
  else if (view === 'settings') result = setupSettingsModel();
  else if (room?.game && view === 'game' && user) result = gameScreen(room, user, gameUi,serverClock.now());
  else if (room && user && view === 'lobby') result = lobbyScreen(room, user, connectionStatus);
  else {result = entryScreen(user, error,!guestHomeVisible);if(!user&&guestHomeVisible)result.web={page:'home',guestHome:true};}
  if (result.web?.document?.kind==='auth' && authMode==='create') {
    const {editor, draft, category, selection, awaitTap} = loginProfile;
    Object.assign(result.web.document, {profileEditing:!!editor, profileDraft:editor??draft,
      profileAvatarCategory:category, loginSelection:selection, loginAwaitTap:awaitTap});
    if(editor) result.web.backId='registration:cancel';
  }
  if (result.web?.page === 'home') Object.assign(result.web, { roleIndex, nickname, switchCode, recoveryCode:maskInput(recoveryCode), authMode, authIntent, loginAccepted, settings:normalizedModeSettings(entrySettings), freeAccess, friendRequests:playerPanel?.incomingFriendRequests??0, knownAccounts:accountShortcuts() });
  result.web ??= { page: 'sheet', background: view === 'player' ? 'dawn' : 'library' };
  if(result.web.document)result.web.document.settingChoice=settingsChoice.current;
  result.web.soundPreferences=sound.preferences;
  result.web.friendRequests=playerPanel?.incomingFriendRequests??0;
  if(view==='game'||view==='lobby'){result.web.unreadChatCount=unreadRoomChatCount;result.web.chatBubbles=roomBubbles.snapshot();if(MINI_GAME_VOICE_ENABLED)result.web.voice={mode:nativeVoice.micMode,players:nativeVoice.playerStates,message:nativeVoice.message,joined:nativeVoice.joined,connecting:nativeVoice.connecting,muted:nativeVoice.microphoneMuted,deafened:nativeVoice.speakerMuted,members:nativeVoice.members,speakers:nativeVoice.speakers};}
  const liveGame = view === 'practice' ? practice?.view().game : view === 'game' ? room?.game : undefined;
  if (liveGame && (view === 'game' || view === 'practice')) {
    result.web.discussionCooldown = discussionCooldownActive;
    if (liveGame.phase === 'discussion') {
      const roundDir = liveGame.rounds.at(-1)?.direction ?? 'clockwise';
      const sorted = [...liveGame.players].sort((a, b) => a.seat - b.seat);
      const startIdx = Math.max(0, sorted.findIndex(p => p.id === liveGame.captainId));
      const order: string[] = [];
      for (let step = 0; step < sorted.length; step++) {
        const idx = (startIdx + (roundDir === 'counterclockwise' ? -step : step) + sorted.length) % sorted.length;
        order.push(String(sorted[idx]!.seat));
      }
      result.web.discussionOrder = order.join(' → ');
    }
    if (result.web.document?.kind === 'vote' && voteLateDue && liveGame.phase === 'team_vote') {
      const voted = new Set(liveGame.teamVote?.votedIds ?? []);
      result.web.document.voteLateAwaiting = liveGame.players.filter(p => !voted.has(p.id)).map(p => p.seat + '号 ' + p.nickname);
    }
    if (result.web.document?.kind === 'guanyin-window') result.web.document.guanyinSubmitting = guanyinSubmitting;
  }
  result.web.clientVersion=clientVersion;
  result.web.inviteAvatar=invites.senderAvatar;
  result.web.serverNow=view==='practice'?Date.now():serverClock.now();
  result.web.pttPressing = pttPressing;
  result.web.freeAccess=freeAccess;
  result.web.waitingMissionsExpanded=waitingMissionsExpanded;
  result = feedback(result);
  const privateGame = gameUi.privateRoleVisible
    ? view === 'game' ? room?.game : view === 'practice' ? practice?.view().game : undefined
    : undefined;
  const privateSelf = privateGame?.brawl?.enabled ? undefined : privateGame?.self;
  const portraitRole = privateSelf?.loyalGuardian ? `${privateSelf.loyalGuardian}-loyal`
    : privateSelf?.femaleDemon ? `minion-${privateSelf.femaleDemon}` : privateSelf?.role;
  const nextHorizontalContext=[view,auxiliary,result.web?.document?.kind,result.web?.document?.activeTab,result.web?.document?.replay?.id].join('|');
  if(nextHorizontalContext!==horizontalContext){horizontalContext=nextHorizontalContext;horizontalScroll=0;activeRound=undefined;}
  const chatDoc=result.web?.document,chatKey=chatDoc?.kind==='chat'?nextHorizontalContext+'|'+(chatDoc.chatFriend?.id??'room')+'|'+(chatDoc.messages?.at(-1)?.id??'empty'):'';
  if(chatKey!==roomChatScrollKey){roomChatScrollKey=chatKey;if(chatKey)scroll=Number.MAX_SAFE_INTEGER;}
  return { ...result, scroll, horizontalScroll, activeRound, scene: view === 'entry' ? 'entry' : view === 'game' || view === 'practice' || view === 'lobby' ? 'game' : view === 'admin' ? 'admin' : 'standard',
    ...(portraitRole ? { portrait: `${portraitRole}-160.webp` } : {}) };
}
const wechatProfileButton=new WechatProfileButton(wx,profile=>{playerPanel?.applyWechatProfile(profile);render();},message=>{error=message;render();});
const registrationButton=new WechatProfileButton(wx,profile=>{
  loginProfile.useWechat(profile);
  error=profile.nickname.length>20?'微信昵称超过20个字符，请点自定义修改。':'';
  render();
},message=>{loginProfile.awaitTap=false;error=message;render();});
let cachedWebLayout=createScrollLayoutCache();
const motionEpoch=Date.now();
let motionGeneration=0;
const teamVotes = new TeamVoteTracker();
let voteTimer: ReturnType<typeof setTimeout> | undefined;
const visualRaf=wx.requestAnimationFrame?.bind(wx)??(typeof requestAnimationFrame==='function'?requestAnimationFrame:undefined);
const frameDiagnostics=__MINIGAME_PERF_HUD__?new FrameDiagnostics():undefined;
const frameNow=()=>typeof performance!=='undefined'?performance.now():Date.now();
let lastInputAt:number|undefined;
if(frameDiagnostics&&visualRaf){const sample=()=>{if(!suspended)frameDiagnostics.tick(frameNow());visualRaf(sample);};visualRaf(sample);}
function paintFrame(current:ScreenModel,layout?:ReturnType<typeof layoutWebScreen>){const start=frameNow();const hits=renderScreen(current,canvas,viewport,artwork,layout);frameDiagnostics?.paint(start,frameNow(),lastInputAt);lastInputAt=undefined;const ctx=canvas.getContext('2d');if(ctx)frameDiagnostics?.draw(ctx,viewport.width,viewport.height-viewport.bottom);return hits;}
let lastPaintModel:ScreenModel|undefined,lastPaintLayout:ReturnType<typeof layoutWebScreen>|undefined,scrollingUntil=0,maxPaintScroll=0;
let cancelQueuedPaint=()=>{};
function render(scrollOnly=false) {
  cancelQueuedPaint();
  if(!scrollOnly)retryWebFonts();
  const generation=++motionGeneration;
  clearTimeout(countdownTimer);
  sound.voiceActive(nativeVoice.connecting||nativeVoice.joined);
  clearTimeout(voteTimer);
  if (!scrollOnly) {
    const activeRoom = view === 'practice' ? practice?.view() : view === 'game' ? room : undefined;
    const active = !suspended && (view === 'practice' || view === 'game' && connectionStatus === '已连接');
    const musicGame = view === 'guide' && guideReturn === 'practice' ? practice?.view().game : activeRoom?.game ?? room?.game;
    sound.update(activeRoom?.game, active, musicGame);
    teamVotes.update(activeRoom?.game, active, activeRoom?.settings.rejectionScope ?? 'mission', Date.now());
  }
  configureDocumentMetrics(canvas);
  const current = scrollOnly&&lastPaintModel?{...lastPaintModel,scroll}:model();
  lastPaintModel=current;
  const layout = current.web ? editingLayout(cachedWebLayout(current,viewport,webFontRevision(),scrollOnly),viewport) : undefined;
  lastPaintLayout=layout;
  maxPaintScroll = layout?.maxScroll ?? clampScroll(current.rows, viewport, Infinity, current.scene);
  scroll = Math.max(0, Math.min(scroll, maxPaintScroll));
  const onTable = current.web?.page === 'table' && !current.web.document?.modal && !suspended;
  const paint = () => {
    const now = Date.now();
    const stamp = onTable ? teamVotes.visible(now) : undefined;
    return paintFrame({ ...current, scroll, web: current.web ? {
      ...current.web, animationTime: now - motionEpoch,
      voteFrame: stamp ? { stamp, age: now - stamp.started } : undefined,
    } : undefined }, layout);
  };
  rows = paint();
  const authRegion=layout?.nodes.find(n=>n.id==='profile:wechat');
  wechatProfileButton.sync(!suspended&&!busy&&authRegion&&authRegion.y>=(authRegion.clipTop??0)&&authRegion.y+authRegion.height<=(authRegion.clipBottom??viewport.height)?authRegion:undefined);
  const registration=current.web?.document?.kind==='auth'?layout?.nodes.find(n=>n.id==='registration:wechat'):undefined;
  const active=!suspended&&!busy&&loginProfile.privacyReady&&wx.requirePrivacyAuthorize&&registration&&
    registration.y>=(registration.clipTop??0)&&registration.y+registration.height<=(registration.clipBottom??viewport.height);
  try { registrationButton.sync(active?registration:undefined); }
  catch {
    loginProfile.privacyReady=false;
    loginProfile.awaitTap=false;
    error='微信资料授权暂不可用，可自定义或暂不设置。';
    render();
  }
  // A transient stamp shares the visual clock, never the command or turn timers.
  const altar = !suspended && !current.web?.document?.modal && layout?.nodes.some(n =>
    n.kind === 'altar' && n.y + n.height > viewport.top && n.y < viewport.height - viewport.bottom);
  if (altar || (onTable && teamVotes.visible(Date.now()))) {
    let lastVisual = frameNow();
    const frame = () => {
      if (suspended || generation !== motionGeneration) return;
      const now = frameNow(), voting = onTable && teamVotes.visible(Date.now());
      if (!voting && !altar) { paint(); return; }
      if (Date.now() >= scrollingUntil && now - lastVisual >= 1000 / 30) {
        lastVisual = now;
        paint();
      }
      if (visualRaf) visualRaf(frame);
      else if (voting) voteTimer = setTimeout(frame, 80);
    };
    if (visualRaf) visualRaf(frame);
    else if (onTable) voteTimer = setTimeout(frame, 80);
  }
  // Countdown updates remain separate from visual animation.

  const local=view==='practice'?practice:undefined;
  const game=local?.view().game??room?.game;
  const speech=game?.phase==='discussion'?game.discussion?.speakerEndsAt:undefined;
  const end=speech??(game?.phase==='dealing'?game.dealEndsAt:game?.phase==='guanyin_window'?game.guanyinEndsAt:undefined);
  if(!suspended && view==='admin' && current.web?.document?.roomMonitor){
    countdownTimer=setTimeout(()=>{
      if(suspended||view!=='admin')return;
      if(busy){render();return;}
      void adminPanel.refreshRoomList().then(()=>render()).catch(cause=>{
        if(view==='admin'&&!suspended){
          if(cause instanceof Error && cause.message==='ADMIN_UNAUTHORIZED'){adminPanel.onHide();navigate('entry');return;}
          showNotice('刷新失败，请重新获取房间数据。');render();
        }
      });
    },1000);
  }else if(!suspended && end){
    const remaining=Date.parse(end)-(local?Date.now():serverClock.now());
    const seconds=Math.max(0,Math.ceil(remaining/1000));
    if(seconds!==lastCountdownSecond&&seconds>=1&&seconds<=3)sound.effect('tick');
    lastCountdownSecond=seconds;
    if(speech&&remaining<=0){
      if(local)countdownTimer=setTimeout(()=>applyPracticeAction(p=>p.expireSpeech()),0);
      else if(room)syncVoice(room); // Only the server advances online turns.
    }else if(remaining>0)countdownTimer=setTimeout(render,Math.min(remaining,250));
  }else lastCountdownSecond=-1;
}
function refreshHomeFriends(){if(user?.mustChangePassphrase)return;const panel=playerPanel;if(panel)void panel.refreshFriends().then(()=>{if(playerPanel===panel)render();}).catch(()=>{});}
function navigate(next: typeof view) { publicStatus=undefined;publicStatusTargetId=undefined;publicStatusLabels=[];publicStatusFeedback='';practiceSeatDrag=undefined;practiceSeatInfoId=undefined;settingsChoice.close();view = next;if(next==='entry')refreshHomeFriends(); auxiliary = undefined; scroll = 0; error = ''; notice = ''; copiedNotice.clear(); timedNotice.clear(); timedError.clear(); pendingConfirm = undefined; syncReadyReminder(); render(); }

function finishPrivacyAction(userId:string, message:string) {
  // The server has already revoked all sessions. Never resume or register here.
  let storageFailed=false;
  try { knownAccounts.forget(userId); } catch { storageFailed=true; }
  if(user && user.id!==userId)return;
  try { api.clearSession(); } catch {
    try { api.session.set(''); } catch { storageFailed=true; }
  }
  privacyForm=undefined;passphraseForm=undefined;newAccountReminder=undefined;
  user=undefined;playerPanel=undefined;lobby=undefined;practice=undefined;
  room=undefined;connection?.stop();connection=undefined;
  clearLoginProfile();switchCode='';recoveryCode='';loginAccepted=false;
  guestHomeVisible=true;authMode='create';authIntent=undefined;previousView='entry';
  dedicatedRooms=[];selectedDedicated=undefined;creationAccess={};joinKey='';editableSettings=entrySettings;
  timedInviteBanner.clear();invites.take();roomBubbles.clear();hideGameSensitiveView();
  artwork.clearPlayerImages?.();clearPlayerRenderCache(canvas);cachedWebLayout=createScrollLayoutCache();
  nativeVoice.syncRoom(undefined,0);void nativeVoice.leave();
  navigate('entry');
  notice=message+(storageFailed?' 本机缓存清除失败，请清理小游戏缓存。':'');
}

function clearBrawlTargets() {
  gameUi.brawlSkillTargetId = undefined;
  gameUi.brawlWagerTargetId = undefined;
  gameUi.targetId = undefined;
}

function hideGameSensitiveView() {
  if(auxiliary==='rolePreferences'){auxiliary=undefined;scroll=0;}
  preferenceDraft=[];
  publicStatus=undefined;if(auxiliary==='publicStatus')auxiliary=undefined;
  hideSensitiveView(gameUi);
  if(view==='game'||view==='practice'){error='';notice='';}
}

function resetGamePerspective(targetRoom: RoomView, userId?: string, allowAutoReveal = true) {
  hideGameSensitiveView();
  gameUi.snapshotKey = undefined;
  gameUi.completedCount = undefined;
  syncGameUi(gameUi, targetRoom, allowAutoReveal, userId);
}

function startPractice(settings: Settings, previous?: PracticeSession) {
  practice = new PracticeSession(settings, user?.nickname ?? '我', previous, user);
  resetGamePerspective(practice.view(), practice.user.id);
  navigate('practice');
}

function openRoomSetup() {
  creationAccess = {};
  selectedDedicated = undefined;
  setupIntent = 'create';
  setupTab='rules';
  editableSettings = entrySettings;
  navigate('settings');
}

function draftEdit(table: RoomView, actor: User, targetId?: string): Command | undefined {
  const game = table.game;
  if (!game || gameUi.overlay || game.captainId !== actor.id) return;
  if (!game.brawl?.enabled && targetId && !['proposing', 'discussion'].includes(game.phase)) return;
  let selectedIds = filterTeamSelection(game,gameUi.selectedIds ?? []);
  let direction = gameUi.direction;
  if (targetId) {
    if (!canSelectGamePlayer(game, actor.id, targetId)) return;
    if (selectedIds.includes(targetId)) selectedIds = selectedIds.filter(id => id !== targetId);
    else if (selectedIds.length < gameTeamSize(game)) selectedIds = [...selectedIds, targetId];
    else return;
  } else direction = direction === 'clockwise' ? 'counterclockwise' : 'clockwise';
  const draft = gameAction(table, actor, 'draft', { ...gameUi, selectedIds, direction });
  if (draft) {
    gameUi.selectedIds = selectedIds;
    gameUi.direction = direction;
  }
  return draft;
}

function selectGameTarget(table: RoomView, actor: User, targetId: string): Command | undefined {
  const game = table.game;
  if (!game?.players.some(player => player.id === targetId)) return;
  if (gameUi.overlay === 'treasures' && gameUi.privateRoleVisible && !game.brawl?.enabled) {
    gameUi.targetId = targetId;
    return;
  }
  return draftEdit(table, actor, targetId);
}

function applyPracticeAction(action: (local: PracticeSession) => void) {
  if (!practice) return;
  try {
    action(practice);
    error = '';
    syncGameUi(gameUi, practice.view(), true, practice.user.id);
  } catch (cause) {
    error = cause instanceof Error ? cause.message : '练习操作失败';
  }
  render();
}

function connect(next: RoomView) {
  roomBubbles.sync(next.id);
  if (room?.id !== next.id) { unreadRoomChatCount = 0; seenAbortPollKey = ''; }
  connection?.stop();
  connectionStatus='连接中';
  practice = undefined;
  room = next;serverClock.accept(next.serverTime);syncVoice(next);
  playerPanel?.setChatRoom(next.id,next.code);
  resetGamePerspective(next, user?.id, !suspended);
  lobby?.setRoom(next);
  syncReadyReminder();
  connection = new MiniGameRoomConnection({ api, platform, roomId: next.id, userId:user?.id, baseUrl, handlers: {
    snapshot: snapshot => {
      const changedGame = snapshot.game?.id !== room?.game?.id;
      const hostNotice = user && hostChangeNotice(room, snapshot, user.id);
      const invalidTransfer = pendingConfirm?.validFor && !pendingConfirm.validFor(snapshot);
      if (invalidTransfer) pendingConfirm = undefined;

      if(auxiliary==='rolePreferences' && (!user || !canChooseRoles(snapshot,user.id) || snapshot.id!==room?.id)) hideGameSensitiveView();
      if(auxiliary==='rolePreferences')preferenceDraft=preferenceList(preferenceDraft,snapshot.settings.playerCount);
      room = snapshot;serverClock.accept(snapshot.serverTime);syncVoice(snapshot);
      sound.update(snapshot.game, connectionStatus === '已连接');
      lobby?.setRoom(snapshot);
      if (!practice) {
        if (changedGame) resetGamePerspective(snapshot, user?.id, !suspended);
        else syncGameUi(gameUi, snapshot, !suspended, user?.id);
        persistReadState();
        if (suspended) hideGameSensitiveView();
      }
      syncGameTimers();
      if (view === 'entry' || view === 'lobby' || view === 'game') {
        if (snapshot.game && snapshot.phase !== 'waiting') view = 'game';
        else view = 'lobby';
      }
      if(auxiliary==='publicStatus'&&publicStatusTargetId){
        const current=buildMemberCard(publicStatusTargetId,publicStatusLabels,publicStatusFeedback);
        if(current)publicStatus=current;
        else {auxiliary=undefined;publicStatus=undefined;publicStatusTargetId=undefined;}
      }
      const abortPoll = snapshot.game?.abortPoll;
      const nextAbortKey = abortPoll && !['finished', 'aborted'].includes(snapshot.game!.phase)
        ? `${snapshot.game!.id}:${abortPoll.requestedBy}:${abortPoll.approvals}` : '';
      if (!nextAbortKey) seenAbortPollKey = '';
      else if (
        nextAbortKey !== seenAbortPollKey &&
        !practice &&
        user &&
        snapshot.hostId === user.id &&
        abortPoll!.requestedBy !== user.id &&
        !pendingConfirm &&
        view === 'game'
      ) {
        seenAbortPollKey = nextAbortKey;
        const underlay = gameUnderlay(snapshot, user);
        pendingConfirm = {
          screen: abortConfirmation(snapshot, user, underlay),
          underlay,
          label: '确认处理结束申请？',
          cancelExecute: () => {
            if (room && user && room.game?.abortPoll) {
              const decline = gameAction(room, user, 'rejectAbort', gameUi);
              if (decline) connection?.send(decline);
            }
          },
          execute: () => {
            if (room && user && room.game?.abortPoll) {
              const approve = gameAction(room, user, 'approveAbort', gameUi);
              if (approve && !connection?.send(approve)) showError('正在等待上一操作确认');
            }
          },
        };
      }
      syncReadyReminder();
      if (!practice && hostNotice) showNotice(hostNotice);
      else if (invalidTransfer) showNotice('房间状态已变化，请重新选择。');
      else render();
    },
    status: value => { connectionStatus = value; if(room)syncVoice(room); if (value !== '已连接' && !practice) hideGameSensitiveView(); render(); },
    busy: value => { commandBusy = value; render(); },
    error: value => showError(describeMiniGameError(new Error(value))),
    message: message => {
      if(message.type==='playerCodeChanged'&&user){user={...user,playerCode:message.playerCode};knownAccounts.remember(user);if(playerPanel)playerPanel.user=user;showNotice('管理员已更新你的仙友码');}
      if (message.type === 'roomChat') {
        playerPanel?.onRoomChat(message);
        if (!(view === 'player' && playerPanel?.isRoomChatOpen) && message.fromUserId !== user?.id) unreadRoomChatCount += 1;
        roomBubbles.receive(message.fromUserId,message.text);render();setTimeout(()=>{if(!suspended)render();},3950);
      }
      if (message.type === 'directChat') { playerPanel?.onDirectChat(message); showNotice(`${message.fromUser.nickname}：${message.text}`, 5000, message.fromUser.id); }
      if (message.type === 'roomInvitation' && !queuedCard && !joiningCard) { receiveInvite(friendRoomKey(message.roomCode,message.roomId), message.fromUser.nickname, message.fromUser.avatarUrl ?? message.fromUser.wechatAvatarUrl ?? 'emblems/'+(message.fromUser.avatar??'cards')+'.png'); render(); }
      if (message.type === 'systemAnnouncement') { if(message.enabled)showAnnouncement(message.text); else { timedAnnouncement.clear(); announcement = ''; render(); } }
    },
    ended: reason => { nativeVoice.syncRoom(undefined, 0); connection = undefined; room = undefined; syncReadyReminder(); if(reason==='expired'){user=undefined;lobby=undefined;playerPanel=undefined;api.clearSession();hideGameSensitiveView();} if (practice) render(); else navigate('entry'); },
  } });
  lobby?.setConnection(connection);
  navigate(next.game ? 'game' : 'lobby');
  connection.start();
}

async function joinWithPassword(key:string,switchFrom?:{id:string;confirmed:boolean}):Promise<RoomView>{
  try{return await lobby!.join(key,undefined,switchFrom);}catch(cause){if(!(cause instanceof Error)||!['ROOM_PASSWORD_REQUIRED','ROOM_PASSWORD_INVALID'].includes(cause.message))throw cause;const password=await edit('joinPassword','请输入房间密码');if(password===undefined)throw Error('已取消入房');return lobby!.join(key,password,switchFrom);}
}

let afterEdit:string|undefined;
function edit(id:string,label:string,value='',limit=64,secret=false){
  status='';
  const send=id==='chat:input'?lastPaintLayout?.nodes.find(row=>row.id==='chat:send'||row.id==='chat:sendroom')?.id:undefined;
  const mismatch=id==='passphrase:confirm'?(draft:string)=>
    passphraseForm?.confirmationMismatch(draft)??adminPanel.confirmationMismatch(draft):undefined;
  return askText(wx,value,limit,{id,label,secret,render,send,mismatch,follow:key=>{afterEdit=key;}});
}

async function run(action: () => Promise<void>, silent = false) {
  if (busy) return;
  busy = true;
  error = '';
  status = silent ? '' : '请稍候…';
  render();
  try { await action(); }
  catch (cause) { afterEdit=undefined; if(cause instanceof Error&&cause.message==='PASSPHRASE_CHANGE_REQUIRED'&&user){user={...user,mustChangePassphrase:true};requirePassphraseChange();} if (!(cause instanceof Error && cause.message === 'AVATAR_CANCELLED')) error = describeMiniGameError(cause); }
  finally {
    const next=afterEdit;afterEdit=undefined;
    busy = false; status = ''; render();
    if(queuedCard)processQueuedCard();
    else if(next&&!suspended&&rows.some(row=>row.id===next))void select(next);
  }
}

const buildMemberCard=(targetId:string,labels:string[]=[],cardFeedback='')=>{
  if(!room||!user)return undefined;
  const member=room.members.find(m=>m.id===targetId);
  if(!member)return undefined;
  const friend=playerPanel?.friendsList.find(f=>f.id===targetId);
  const inGame=Boolean(room.game&&view==='game');
  const ended=Boolean(room.game&&['finished','aborted'].includes(room.game.phase));
  const isMuted=Boolean(room.game?.mutedPlayerIds?.includes(targetId));
  const canToggleMute=Boolean(inGame&&!ended&&room.hostId===user.id&&targetId!==user.id);
  const brawlSkills=ended&&room.game?.brawl?.enabled?brawlReplaySkills(room.game.revealedBrawlRoles?.[targetId],room.game.brawl.playerStates?.[targetId]?.bonusRoleId):[];
  const underlay=inGame?gameUnderlay(room,user):lobbyScreen(room,user);
  return publicPlayerCardScreen({member,selfId:user.id,isHost:room.hostId===member.id,canKick:!inGame&&room.hostId===user.id,canTransfer:canTransferHost(room,user.id,member.id),inGame,isMuted,canToggleMute,labels,brawlSkills,friend,feedback:cardFeedback||undefined},underlay);
};

async function select(id: string) {
  if(editingText()){tapTextInput(id);return;}
  if(id==='noop')return;
  if(id==='profile:wechat'){if(!wx.createUserInfoButton){error='当前微信版本不支持资料授权，请使用上传头像';render();}return;}
  if(id==='voice:leave'&&nativeVoice.connecting){void nativeVoice.leave();return;}
  if (busy || commandBusy) return;
  if(newAccountReminder&&!user?.mustChangePassphrase&&auxiliary!=='passphrase'){
    if(id==='newAccount:now'&&user){passphraseForm=new PassphraseForm(user);auxiliary='passphrase';scroll=0;render();}
    else if(id==='newAccount:later')return run(finishNewAccountReminder);
    return;
  }
  if(user?.mustChangePassphrase||auxiliary==='passphrase')return run(async()=>{
    if(!user)return;
    if(user.mustChangePassphrase)requirePassphraseChange();
    const form=passphraseForm;if(!form)return;
    const outcome=await form.handle(id,(label,max,options)=>edit(id,label,'',max,options?.secret),async phrase=>{
      const owner=user!,result=await extras.setPassphrase(owner.id,phrase);
      if(result.user.id!==owner.id||user?.id!==owner.id)throw Error('SESSION_IDENTITY_CHANGED');
      user=result.user;knownAccounts.clearRecovery(user);if(playerPanel)playerPanel.user=user;
    });
    if(outcome==='logout'){passphraseForm=undefined;await nativeVoice.leave();connection?.stop();connection=undefined;room=undefined;user=undefined;lobby=undefined;playerPanel=undefined;auxiliary=undefined;await api.logout();navigate('entry');}
    else if(outcome==='cancel'){passphraseForm=undefined;auxiliary=undefined;scroll=0;if(newAccountReminder)await finishNewAccountReminder();}
    else if(outcome==='saved'){
      passphraseForm=undefined;auxiliary=undefined;scroll=0;notice='私密口令已保存，其他设备已退出。';
      if(newAccountReminder)await finishNewAccountReminder();
      else if(form.forced&&user){lobby=new LobbyController(api,user);playerPanel=new PlayerPanel(extras,user,()=>chooseAvatar(wx),()=>chooseWechatProfile(wx));refreshHomeFriends();const existing=await lobby.resume();if(existing)connect(existing);else navigate('entry');}
    }
  });
  if(privacyForm){
    const form=privacyForm;
    if(user?.id!==form.owner.id || !playerPanel){privacyForm=undefined;render();return;}
    scroll=0;error='';notice='';
    if(id==='privacy:close'||id==='back'){privacyForm=undefined;render();return;}
    if(id==='privacy:contract')return run(()=>showLoginDocument(wx,true),true);
    if(id==='privacy:verify')return run(()=>form.verify(()=>edit(id,'验证当前账号口令')),true);
    if(id==='privacy:submit')return run(async()=>{
      const message=await form.submit(()=>platform.login(),request=>{
        if(user?.id!==request.expectedUserId || privacyForm!==form)throw Error('SESSION_IDENTITY_CHANGED');
        return extras.deletePersonalData(request);
      });
      if(message)finishPrivacyAction(form.owner.id,message);
    });
    form.choose(id);render();return;
  }
  if(id==='privacy:open' && view==='player' && user && playerPanel){
    if(room){showError('请先离开当前房间后再进行隐私与注销操作');return;}
    privacyForm=new AccountPrivacy(user);scroll=0;error='';notice='';render();return;
  }
  if (id === 'web:open' && room && user) { auxiliary = 'webHandoff'; scroll = 0; render(); return; }
  if ((id === 'web:copyPersonal' || id === 'web:copyInvite') && room && user) return run(async () => {
    await copyWebEntry(id === 'web:copyPersonal' ? 'personal' : 'invite', api, wx, baseUrl, room!);
    copiedNotice.show(id === 'web:copyPersonal' ? '本人接续链接已复制，5分钟内在系统浏览器打开；请勿群发。' : '房间邀请链接已复制，可发给朋友。');
  });
  if(id==='rolePreferences' || id.startsWith('wish:')){
    if(view!=='lobby' || !room || !user || !canChooseRoles(room,user.id))return;
    if(id==='rolePreferences'){
      preferenceDraft=preferenceList(room.selfRolePreferences,room.settings.playerCount);
      auxiliary='rolePreferences';scroll=0;error='';notice='';
    }else if(auxiliary!=='rolePreferences')return;
    else if(id==='wish:save'){
      const channel=connection, version=room.version, preferences=preferenceList(preferenceDraft,room.settings.playerCount);
      if(!channel){error='连接恢复后请重试';render();return;}
      return run(async()=>{
        await channel.sendConfirmed({type:'setRolePreferences',payload:{preferences},commandId:commandId(),expectedVersion:version});
        if(channel===connection && auxiliary==='rolePreferences'){
          preferenceDraft=[];auxiliary=undefined;scroll=0;notice='心仪选角已保存';
        }
      },true);
    }else if(id==='wish:clear')preferenceDraft=[];
    else if(id.startsWith('wish:role:')){
      const role=id.slice('wish:role:'.length);
      preferenceDraft=preferenceDraft.includes(role)?preferenceDraft.filter(value=>value!==role):preferenceList([...preferenceDraft,role],room.settings.playerCount);
    }
    render();return;
  }
  if(id==='settingChoice:close'){settingsChoice.close();render();return;}
  if(id.startsWith('settingChoice:value:')){const selected=settingsChoice.choose(id.slice(20));if(!selected){render();return;}id=selected;}
  else {const settings=model().web?.document?.settings;if(settings&&settingsChoice.open(id,settings)){render();return;}settingsChoice.close();}
  if (id === 'readyLater') { clearReadyTimer(); readyReminderDue = false; reminderDismissed = room?.id ?? ''; render(); return; }
  if (id === 'editMyProfile' && view === 'lobby' && room && user && playerPanel) return run(async () => {
    auxiliary = undefined; publicStatus = undefined; publicStatusTargetId = undefined; publicStatusLabels = []; publicStatusFeedback = '';
    previousView = 'lobby';
    await playerPanel!.open('account');
    if (!playerPanel!.model().web?.document?.profileEditing) {
      await playerPanel!.handle('profileToggle', (label, maxLength) => edit('profile:nickname', label, '', maxLength ?? 20));
    }
    navigate('player');
  });
  if (id === 'leave' && view === 'game' && ['finished', 'aborted'].includes(room?.game?.phase ?? '')) { lobby?.leave(); return; }
  if (id === 'leave' && view === 'game') id = room?.hostId === user?.id ? 'endGame' : 'requestAbort';
  if (id === 'admin') return run(async () => { const key = await edit(id,'管理员口令','',256,true); if (!key) return; await adminPanel.open(key); navigate('admin'); });
  if(id==='openReplay'&&room?.game&&playerPanel)return run(async()=>{previousView='game';await playerPanel!.openReplay(room!.game!.id,'back');navigate('player');});
  if(id==='switch'&&view==='player'){authMode='switch';switchCode='';recoveryCode='';navigate('entry');auxiliary='switchAccount';render();return;}
  if(id==='roomPassword'&&room&&room.hostId===user?.id&&room.phase==='waiting')return run(async()=>{const password=await edit(id,'输入新密码（4–8位字符），留空则关闭密码','',8);if(password===undefined)return;if(password&&(password.length<4||password.length>8))throw Error('密码需为4–8位字符');const r=await api.request<{room:RoomView}>(`/rooms/${room!.id}/password`,{password:password||null,expectedVersion:room!.version});room=r.room;lobby?.setRoom(room);showNotice('密码已更新，旧邀请链接已失效，请重新分享');});
  if(id==='chooseDedicated')return run(async()=>{dedicatedRooms=(await api.request<{rooms:DedicatedRoom[]}>('/me/dedicated-rooms')).rooms;dedicatedReturn=auxiliary==='setupAccess'?'setupAccess':undefined;auxiliary='dedicated';scroll=0;});
  if(id.startsWith('dedicated:')){const selected=dedicatedRooms.find(r=>r.id===id.slice(10));if(selected?.activeRoomId)return;selectedDedicated=selected;creationAccess=selected?{dedicatedRoomId:selected.id}:{};editableSettings={...(selected?.settings??entrySettings)};auxiliary=dedicatedReturn;dedicatedReturn=undefined;render();return;}
  if(id==='creationPassword'){return run(async()=>{const password=await edit(id,'输入入房密码（4–8位字符），留空则不设置','',8);if(password===undefined)return;if(password&&(password.length<4||password.length>8))throw Error('密码需为4–8位字符');creationAccess={...creationAccess,password:password||null};});}
  if(id==='passwordMode:keep'){const next={...creationAccess};delete next.password;creationAccess=next;render();return;}
  if(id==='passwordMode:none'){creationAccess={...creationAccess,password:null};render();return;}
  if(id==='passwordMode:set')return run(async()=>{const password=await edit('creationPassword','输入入房密码（4–8位字符）','',8);if(password===undefined)return;if(password.length<4||password.length>8)throw Error('密码需为4–8位字符');creationAccess={...creationAccess,password};});
  if(id.startsWith('forgetAccount:')){const targetId=id.slice('forgetAccount:'.length);try{knownAccounts.forget(targetId);showNotice('已移除本机快捷账号');}catch{showError('移除失败，请重试');}render();return;}
  if(id==='setPassphrase'&&user){passphraseForm=new PassphraseForm(user);auxiliary='passphrase';scroll=0;render();return;}
  if (id === 'copyVersion') return copyIdentifier('嘻游 · 谁是真悟空 微信小游戏 '+clientVersion,'版本信息');
  if (id === 'copyAdminQQ') return copyIdentifier(ADMIN_QQ,'管理员 QQ');
  if ((id==='copyCode'||id.startsWith('memberCode:copy:'))&&!wx.setClipboardData){showError('当前设备不支持复制，请手动记录');return;}
  if (id === 'copyCode' && user?.playerCode && wx.setClipboardData) { wx.setClipboardData({ data: user.playerCode, success: () => { copiedNotice.show('玩家 ID 已复制；换设备登录还需要自己的账号口令。'); }, fail: () => { error = '复制失败，请重试'; render(); } }); return; }
  if (id.startsWith('copyReplayId:') || id === 'replay-uid') {
    const replayId = id === 'replay-uid' ? model().web?.document?.replay?.id : id.slice('copyReplayId:'.length);
    if(!replayId){showError('未找到对局编号，请重新打开复盘。');return;}
    return copyIdentifier(replayId,'对局编号');
  }
  sound.activate(); sound.effect('tap'); platform.vibrate('light');
  if (id === 'share' && room) {
    const card = inviteCard(room);
    if (!card) showNotice(room.phase !== 'waiting' ? '本局已开始，暂时无法邀请' : room.acceptingNewMembers ? '房间已满' : '当前房间暂停加入');
    else if (wx.shareAppMessage) wx.shareAppMessage(card);
    else showNotice(`请告知好友房间号 ${room.code}`);
    return;
  }
  if((id==='copyRoomCode'||id==='copyRoom')&&room)return copyIdentifier(room.code,'房间号');
  if(id==='copyRoomLink'&&room)return copyIdentifier(invitationUrl(baseUrl,shareRoomKey(room)),'房间邀请链接');
  if(view==='entry'&&(id==='mode:offline'||id==='mode:voice')){entrySettings=normalizeRoomSettings({...entrySettings,voiceChatEnabled:id==='mode:voice'});render();return;}
  if (id === 'gameMode:classic' || id === 'gameMode:brawl') {
    if (view === 'entry' && !auxiliary) entrySettings = selectGameMode(entrySettings, id === 'gameMode:brawl');
    if (view === 'settings') updateEditableSettings(selectGameMode(editableSettings, id === 'gameMode:brawl'));
    render(); return;
  }
  if (id.startsWith('voice:') && MINI_GAME_VOICE_ENABLED) return run(async () => {
    if(id==='voice:join'&&room) await nativeVoice.join();
    else if(id==='voice:leave') await nativeVoice.leave();
    else if(id==='voice:microphone') await nativeVoice.toggleMicrophone();
    else if(id==='voice:speaker') await nativeVoice.toggleSpeaker();
  }, true);
  if(id==='waiting:missions'){waitingMissionsExpanded=!waitingMissionsExpanded;render();return;}
  if (id === 'sound') { auxiliary = 'sound'; scroll = 0; render(); return; }
  if (id.startsWith('sound:')) { const key = id.slice(6) as 'music' | 'effects'; sound.configure(key, !sound.preferences[key]); render(); return; }
  if (id.startsWith('known:')) {
    const account=knownAccounts.list().find(a=>a.playerCode===id.slice(6));if(!account)return;
    clearLoginProfile();loginAccepted=false;
    if(!account.recoveryCode&&account.id!==user?.id){authMode='switch';switchCode=account.playerCode;recoveryCode='';auxiliary='switchAccount';view='entry';scroll=0;render();return;}
    return run(async()=>{await nativeVoice.leave();connection?.stop();connection=undefined;room=undefined;user=undefined;lobby=undefined;playerPanel=undefined;navigate('entry');if(!api.session.get())await api.login();user=await api.switchAccount(account.playerCode,account.id,account.recoveryCode);knownAccounts.remember(user);if(requirePassphraseChange())return;lobby=new LobbyController(api,user);playerPanel=new PlayerPanel(extras,user,()=>chooseAvatar(wx),()=>chooseWechatProfile(wx));refreshHomeFriends();const existing=await lobby.resume();if(existing)connect(existing);else navigate('entry');});
  }
  if (id === 'notice') {
    const targetFriendId = directToastFriendId;
    directToastFriendId = '';
    copiedNotice.clear(); timedNotice.clear(); notice = '';
    if (targetFriendId && playerPanel) return run(async () => {
      if (view === 'entry' || view === 'lobby' || view === 'game') previousView = view;
      await playerPanel!.open('friends', { roomId: room?.id, roomMemberIds: room?.members.map(m => m.id) });
      await playerPanel!.handle('friend:' + targetFriendId, (label, maxLength) => edit('chat:input', label, '', maxLength ?? 200));
      navigate('player');
    });
    render(); return;
  }
  if (id === 'error') { timedError.clear(); error = ''; render(); return; }
  if (id === 'announcement') { if(announcement){dismissedAnnouncement=announcement;persistReadState();} timedAnnouncement.clear(); announcement = ''; render(); return; }
  if (id === 'dismiss:invitation') { queuedCard=undefined; timedInviteBanner.clear(); invites.take(); render(); return; }
  if (id === 'auxiliaryClose') {
    if(auxiliary==='switchAccount'){loginAccepted=false;clearLoginProfile();recoveryCode='';error='';}
    preferenceDraft=[];publicStatus=undefined;publicStatusTargetId=undefined;publicStatusLabels=[];publicStatusFeedback='';auxiliary = auxiliary==='dedicated'?dedicatedReturn:undefined;dedicatedReturn=undefined; scroll = 0; render(); return;
  }
  if (id === 'input:join') return run(async () => { const value = await edit(id,'房间号或邀请链接',joinKey,200); if (value !== undefined) joinKey = value; }, true);
  if (id === 'joinSubmit' && lobby) return run(async () => {
    const encoded = /(?:\?|&)invite=([^&#]+)/.exec(joinKey)?.[1];
    const key = encoded ? invitationKey(decodeURIComponent(encoded)) : joinKey.trim();
    if (encoded && !key) throw new Error('旧邀请已失效，请好友重新分享。');
    if (!key) throw new Error('请输入房间号或邀请链接');
    joinSubmitting = true; render();
    try { connect(await joinWithPassword(key)); }
    finally { joinSubmitting = false; }
  }, true);
  if(id==='practiceCaptain'&&practice){const id=practice.view().game?.captainId;if(id){practice.switchSeat(id);resetGamePerspective(practice.view(),practice.user.id,false);scroll=0;render();}return;}
  if (id === 'practiceSeats' && view==='practice'&&practice) { for(const key of Object.keys(practiceSeatOffsets))delete practiceSeatOffsets[key];auxiliary = 'practiceSeats';practiceSeatInfoId=undefined;scroll = 0; render(); return; }
  if(id==='practiceSeatsBack'&&view==='practice'&&practice){auxiliary='practiceSeats';practiceSeatInfoId=undefined;scroll=practiceSeatListScroll;render();return;}
  if(id.startsWith('practiceSeatInfo:')&&view==='practice'&&auxiliary==='practiceSeats'&&practice){const idValue=id.slice('practiceSeatInfo:'.length);if(practice.perspectives().some(p=>p.id===idValue&&p.bonusRoleName)){practiceSeatListScroll=scroll;practiceSeatInfoId=idValue;auxiliary='practiceSeatInfo';scroll=0;render();}return;}

  if (id.startsWith('practiceSeat:') && view==='practice'&&practice) { practice.switchSeat(id.slice(13)); resetGamePerspective(practice.view(), practice.user.id, false); auxiliary = undefined; scroll = 0; render(); return; }
  if ((view === 'game' || view === 'practice' || view === 'lobby' || view === 'settings') && id === 'guide') { guideReturn = view; navigate('guide'); return; }
  if(id.startsWith('round-jump:')&&['replay','history'].includes(model().web?.document?.kind??'')){const l=layoutWebScreen({...model(),scroll:0},viewport),n=l.nodes.find(n=>n.id==='round:'+id.slice(11));if(n){activeRound=Number(id.slice(11));scroll=Math.min(l.maxScroll,Math.max(0,n.y-l.contentTop-(model().web?.document?.kind==='replay'&&!model().web?.document?.adminReplay?136:62)));}render();return;}
  const openMemberCard=(targetId:string,labels:string[]=[])=>{
    const card=buildMemberCard(targetId,labels);
    if(!card)return false;
    publicStatusTargetId=targetId;publicStatusLabels=labels;publicStatusFeedback='';publicStatus=card;auxiliary='publicStatus';scroll=0;render();
    const panel=playerPanel;
    if(panel&&room&&targetId!==user?.id)void panel.refreshFriends().then(()=>{
      if(playerPanel===panel&&auxiliary==='publicStatus'&&publicStatusTargetId===targetId){
        const refreshed=buildMemberCard(targetId,publicStatusLabels,publicStatusFeedback);
        if(refreshed){publicStatus=refreshed;render();}
      }
    }).catch(()=>{});
    return true;
  };
  if(id.startsWith('memberCode:copy:')&&wx.setClipboardData){
    const code=id.slice('memberCode:copy:'.length);
    wx.setClipboardData({data:code,success:()=>{copiedNotice.show('仙友 ID 已复制');if(auxiliary==='publicStatus'&&publicStatusTargetId){publicStatusFeedback='仙友 ID #'+code+' 已复制';publicStatus=buildMemberCard(publicStatusTargetId,publicStatusLabels,publicStatusFeedback);render();}},fail:()=>{showError('复制失败，请重试');}});
    return;
  }
  if(id.startsWith('memberFriend:add:')&&room&&user&&playerPanel)return run(async()=>{
    const targetId=id.slice('memberFriend:add:'.length),member=room!.members.find(m=>m.id===targetId);
    if(!member?.playerCode)throw Error('未获取到对方仙友 ID');
    const result=await extras.requestFriend(member.playerCode) as {status?:'pending'|'accepted'};
    await playerPanel!.refreshFriends().catch(()=>{});
    const text=result?.status==='accepted'?'已互为仙友！':'已发送仙友申请，等待对方确认';
    publicStatusFeedback=text;
    if(auxiliary==='publicStatus'&&publicStatusTargetId===targetId)publicStatus=buildMemberCard(targetId,publicStatusLabels,text);
    showNotice(text);
  },true);
  if(id.startsWith('memberFriend:accept:')&&room&&user&&playerPanel)return run(async()=>{
    const targetId=id.slice('memberFriend:accept:'.length);
    await extras.acceptFriend(targetId);
    await playerPanel!.refreshFriends().catch(()=>{});
    const text='已同意仙友申请！';
    publicStatusFeedback=text;
    if(auxiliary==='publicStatus'&&publicStatusTargetId===targetId)publicStatus=buildMemberCard(targetId,publicStatusLabels,text);
    showNotice(text);
  },true);
  if (id.startsWith('memberTransfer:') && room && user && !practice) {
    const targetId = id.slice('memberTransfer:'.length);
    const member = room.members.find(m => m.id === targetId);
    if (!member || !canTransferHost(room, user.id, targetId)) return;
    const { id: roomId, phase } = room;
    const actor = user.id, labels = publicStatusLabels;
    const validFor = (snapshot: RoomView) => snapshot.id === roomId && snapshot.phase === phase &&
      user?.id === actor && canTransferHost(snapshot, actor, targetId) &&
      snapshot.members.some(m => m.id === targetId && m.seat === member.seat);
    auxiliary = undefined;
    publicStatus = undefined;
    publicStatusTargetId = undefined;
    publicStatusLabels = [];
    publicStatusFeedback = '';
    scroll = 0;
    pendingConfirm = {
      title: '转交房主', confirmText: '确认转交',
      label: transferPrompt(member, phase === 'finished'),
      underlay: phase === 'finished' ? gameUnderlay(room, user) : lobbyScreen(room, user),
      validFor,
      cancelExecute: () => { if (room && validFor(room)) openMemberCard(targetId, labels); },
      execute: () => {
        if (!room || !validFor(room)) return showError('房间状态已变化，请重新选择。');
        if (!lobby?.transferHost(targetId)) showError(describeMiniGameError(new Error(connection?.sendBlockedReason ?? 'NETWORK')));
      },
    };
    render();
    return;
  }
  if(id.startsWith('memberKick:')&&room&&user&&room.hostId===user.id){
    const targetId=id.slice('memberKick:'.length),member=room.members.find(item=>item.id===targetId);
    if(member&&targetId!==user.id){auxiliary=undefined;publicStatus=undefined;publicStatusTargetId=undefined;publicStatusLabels=[];publicStatusFeedback='';pendingConfirm={underlay:lobbyScreen(room,user),label:`移除 ${member.nickname}？`,execute:()=>{if(room?.hostId===user?.id)lobby?.kick(targetId);}};render();}
    return;
  }
  if(id.startsWith('playerMute:toggle:')&&room&&user&&room.hostId===user.id&&room.game){
    const targetId=id.slice('playerMute:toggle:'.length);
    const isCurrentlyMuted=room.game.mutedPlayerIds?.includes(targetId);
    const muteCmd = gameAction(room, user, 'togglePlayerMute:' + targetId, gameUi);
    const channel=connection;
    if(!muteCmd||!channel){showError('连接恢复后请重试');return;}
    const name=room.members.find(item=>item.id===targetId)?.nickname??'仙友';
    return run(async()=>{
      await channel.sendConfirmed(muteCmd);
      if(channel!==connection)return;
      const text=isCurrentlyMuted?'已解除 '+name+' 的闭麦限制':'已将 '+name+' 临时闭麦';
      if(auxiliary==='publicStatus'&&publicStatusTargetId===targetId){
        publicStatusFeedback=text;
        publicStatus=buildMemberCard(targetId,publicStatusLabels,text);
      }
      showNotice(text);
    },true);
  }
  const activeRoom = view === 'practice' ? practice?.view() : view === 'game' ? room : undefined;
  if(id.startsWith('metadata:')&&activeRoom&&!auxiliary&&!gameUi.overlay){
    const seat=lastPaintLayout?.nodes.find(node=>node.id===id.slice('metadata:'.length)&&node.skin==='orbit-seat'),actor=view==='practice'?practice?.user:user;
    if(seat&&actor){
      const labels=orbitMetadataLabels(seat).map(label=>describePublicStatus(label.text));
      if(view==='game'&&seat.id.startsWith('player:')&&openMemberCard(seat.id.slice('player:'.length),labels))return;
      publicStatus=publicPlayerStatusScreen({count:seat.count,text:seat.text,labels},gameUnderlay(activeRoom,actor));auxiliary='publicStatus';scroll=0;render();
    }
    return;
  }
  const priorOverlay=gameUi.overlay;
  if (activeRoom && handleGameOverlay(gameUi, activeRoom, id, view === 'practice' ? practice?.user.id : user?.id)) { overlayScrolls[priorOverlay??'table']=scroll;scroll=priorOverlay===gameUi.overlay?scroll:overlayScrolls[gameUi.overlay??'table']??0;render();return; }
  if (id === 'back' && (view === 'practice' || view === 'game')) { hideGameSensitiveView(); render(); return; }
  if (pendingConfirm) {
    const pending = pendingConfirm;
    pendingConfirm = undefined;
    if (id === 'confirm:yes') pending.execute();
    else if(id==='confirm:no')pending.cancelExecute?.();
    render(); return;
  }
  if (id === 'invitation') {
    if (!lobby) return openLogin('join');
    return run(tryJoinPendingInvite);
  }
  if (view === 'practice' && practice && activeRoom) {
    if (id === 'exitPractice') {
      practice = undefined;
      if (room) resetGamePerspective(room, user?.id, false);
      else hideGameSensitiveView();
      navigate(room ? room.game ? 'game' : 'lobby' : 'entry'); return;
    }
    if (id === 'practiceSettings') { setupIntent = 'practice'; setupTab='rules'; editableSettings = { ...practice.settings }; navigate('settings'); return; }
    if (id === 'practiceRestart') { startPractice(practice.settings, practice); return; }
    if (id.startsWith('assassin-pick:')) { gameUi.targetId = id.slice(14); render(); return; }
    if (id === 'ended:details' && activeRoom.game?.result) {
      const g = activeRoom.game, res = g.result!;
      const myRole = g.revealedRoles?.[practice.user.id];
      const selfLabel = practice.perspectives().find(p=>p.id===practice!.user.id)?.roleName ?? (myRole?formatRoleName(myRole):'未知');
      const seat = activeRoom.members.find(m => m.id === practice!.user.id)?.seat ?? 1;
      publicStatus = publicPlayerStatusScreen({ count: seat, text: practice.user.nickname, labels: ['结果：' + (res.winner === null ? '中断不计胜负' : res.winner === 'blue' ? '蓝方获胜' : '红方获胜'), '原因：' + (reasons[res.reason]??'对局已结束'), '我的底牌：' + selfLabel] }, gameUnderlay(activeRoom, practice.user));
      auxiliary = 'publicStatus'; scroll = 0; render(); return;
    }
    if (id === 'bot') { applyPracticeAction(local => local.stepBot(true)); return; }
    if (id === 'direction' || id.startsWith('player:')) {
      const draft = id === 'direction' ? draftEdit(activeRoom, practice.user) : selectGameTarget(activeRoom, practice.user, id.slice(7));
      if (draft) applyPracticeAction(local => local.act(draft)); else render();
      return;
    }
    if (id === 'rematch' && (activeRoom.phase === 'finished' || activeRoom.game?.phase === 'aborted')) { startPractice(practice.settings, practice); return; }
    const command = gameAction(activeRoom, practice.user, id, gameUi);
    if (command) applyPracticeAction(local => {
      local.act(command);
      if (command.type === 'brawlCommand') clearBrawlTargets();
      else if (command.type === 'useTreasure') gameUi.targetId = undefined;
    });
    else if (['treasure:heartProtect','treasure:heartSabotage','treasure:guanyinSkip','treasure:tinStaff', 'treasure:guanyinMirror','treasure:bambooLots','treasure:savingHair', 'treasure:humanBag', 'treasure:jinguSeal', 'treasure:bananaFan'].includes(id)) { error = '当前法宝不可用，或所选目标不符合条件'; render(); }
    return;
  }
  if (view === 'player' && playerPanel) return run(async () => {
    const before = playerPanel!.model();
    const outcome = await playerPanel!.handle(id, (label, maxLength) => edit(id,label,playerPanel!.inputValue(id),maxLength??200));
    scroll = playerPanelScroll(before,playerPanel!.model(),scroll);
    user = playerPanel!.user;
    const applied = playerPanel!.takeAppliedSettings();
    if (applied && room?.hostId === user.id) {
      lobby?.updateSettings(normalizedModeSettings(applied));
      navigate('lobby');
      showNotice('预设已应用');
      return;
    }
    if (outcome === 'back') navigate(previousView);
    else if(outcome&&typeof outcome==='object')connect(await joinWithPassword(outcome.joinCode));
  }, id.startsWith('page:') || id.startsWith('friendTab:') || id === 'profileToggle' || id.startsWith('profile:') && id !== 'profile:save' || id === 'uploadAvatar');
  if (view === 'admin') return run(async () => {
    try {
      const title = adminPanel.model().title;
      const outcome = await adminPanel.handle(id, (label,maxLength,options)=>edit(id,label,options?.secret||id==='special:password'?'':adminPanel.inputValue(id),maxLength??200,options?.secret));
      if (title !== adminPanel.model().title || id==='roomsNext' || id==='roomsPrev') scroll = 0;
      if (outcome === 'back') { adminPanel.onHide(); navigate('entry'); }
    } catch (cause) {
      if (cause instanceof Error && cause.message === 'ADMIN_UNAUTHORIZED') { adminPanel.onHide(); navigate('entry'); }
      throw cause;
    }
  });
  if (view === 'guide') {
    if (id === 'back') { guideModeOverride=undefined;guideRoleId=undefined;guideArt=false;guideChaptersOpen=false;navigate(guideReturn); }
    else if (id === 'guide:mode:classic' || id === 'guide:mode:brawl') { guideModeOverride = id === 'guide:mode:brawl'; guideRoleId = undefined; guideArt = false; guideChaptersOpen = false; scroll = 0; render(); }
    else if(id==='guide:chapters'){guideChaptersOpen=!guideChaptersOpen;render();}
    else if(id==='guide:directory'||id.startsWith('guide-jump:')){guideChaptersOpen=false;const target=id==='guide:directory'?'guide-directory':id.slice('guide-jump:'.length);const layout=layoutWebScreen({...model(),scroll:0},viewport),node=layout.nodes.find(n=>n.id===target);if(node){
      const top=Math.max(layout.contentTop,viewport.top+58);
      scroll=Math.min(layout.maxScroll,Math.max(0,node.y-top-4));
    }render();}
    else if (id==='guideArt'){guideGalleryScroll=scroll;guideArt=true;scroll=0;render();}
    else if(id==='guideArtClose'){guideArt=false;guideRoleId=undefined;scroll=guideGalleryScroll;render();}
    else if(id==='guide:rules'||id==='guide:config'){guideChaptersOpen=false;guideSection=id==='guide:rules'?'rules':'config';guideRoleId=undefined;scroll=0;render();}
    else if (id === 'guide:roles') { guideChaptersOpen=false;guideRoleId=undefined;guideArt=false;guideSection='roles';scroll=0;render(); }
    else if (id.startsWith('guide-role:')) { guideGalleryScroll=scroll;guideRoleId = id.slice('guide-role:'.length);guideArt=true;scroll = 0; render(); }
    else if(id==='guideArtPrev'||id==='guideArtNext'){const roles=guideGalleryRoleIds(guideBrawlMode()),i=roles.indexOf(guideRoleId??'');guideRoleId=roles[(i+(id==='guideArtNext'?1:-1)+roles.length)%roles.length];scroll=0;render();}
    return;
  }
  if (view === 'entry') {
    if(loginProfile.editor){
      const draft=loginProfile.editor;
      error='';
      if(id==='registration:cancel') {loginProfile.editor=undefined;scroll=0;}
      else if(id==='registration:confirm'){
        if(draft.nickname.trim().length>20){error='昵称最多20个字符，请修改后再试。';scroll=0;}
        else {loginProfile.confirm();scroll=0;}
      }else if(id==='input:nickname')return run(async()=>{
        const name=await edit(id,'玩家昵称',draft.nickname,20);
        if(name!==undefined)draft.nickname=name;
      },true);
      else if(id==='registration:upload')return run(async()=>{
        scroll=0;
        loginProfile.setAvatar(await chooseAvatar(wx));
      },true);
      else loginProfile.choose(id);
      render();return;
    }
    if(id.startsWith('registration:') && !guestHomeVisible && authMode==='create'){
      error='';scroll=0;
      if(id==='registration:wechat'){
        if(!wx.createUserInfoButton || !wx.requirePrivacyAuthorize){
          error='当前微信版本不支持资料授权，可自定义或暂不设置。';
        }else if(!loginProfile.privacyReady){
          // On first use WeChat needs privacy consent before the native profile button can be mounted.
          return run(async()=>{
            await new Promise<void>((resolve,reject)=>wx.requirePrivacyAuthorize!({
              success:resolve,fail:()=>reject(Error('已取消资料授权，可自定义或暂不设置。')),
            }));
            loginProfile.privacyReady=true;
            loginProfile.awaitTap=true;
          },true);
        }
      }else if(id==='registration:custom')loginProfile.edit();
      else if(id==='registration:skip'){loginProfile.reset();artwork.clearPlayerImages?.();}
      render();return;
    }
    if (id==='authClose') {
      clearLoginProfile();
      guestHomeVisible=true; loginAccepted=false; authIntent=undefined; recoveryCode=''; error=''; scroll=0; render(); return;
    }
    if (!lobby && ['create','join','loginOpen'].includes(id)) return openLogin(id==='create'||id==='join'?id:undefined);
    if (id==='consent:toggle') { loginAccepted=!loginAccepted; error=''; render(); return; }
    if (id==='consent:privacy' || id==='consent:terms') return run(()=>showLoginDocument(wx,id==='consent:privacy'),true);
    if (id === 'guide') { guideReturn = 'entry'; navigate('guide'); return; }
    if (id.startsWith('auth:')) {
      if(id==='auth:switch')clearLoginProfile();
      else if(authMode==='switch'&&!auxiliary)checkProfilePrivacy();
      authMode = id === 'auth:switch' ? 'switch' : 'create';
      loginAccepted=false; recoveryCode=''; error=''; scroll=0; render(); return;
    }
    if(id==='input:recovery')return run(async()=>{const value=await edit(id,'账号口令','',128);if(value!==undefined)recoveryCode=value;});
    if (id === 'input:nickname' || id === 'input:switch') return run(async () => { const text = await edit(id,id==='input:nickname'?'玩家昵称':'玩家 ID', id === 'input:nickname' ? nickname : switchCode, id === 'input:nickname' ? 20 : 6); if (text !== undefined) { if (id === 'input:nickname') nickname = text; else switchCode = text.replace(/\D/g, '').slice(0, 6); } });
    if (id === 'practice') { startPractice(entrySettings); return; }
    if (id === 'login') return run(async () => {
      const name=loginProfile.draft?.nickname.trim()||nickname.trim()||undefined;
      if(authMode==='create'&&name&&name.length>20)throw Error('昵称超过20个字符，请点自定义修改。');
      if(authMode==='switch'&&!/^\d{6}$/.test(switchCode))throw Error('INVALID_PLAYER_CODE');
      if(authMode==='switch'&&(!recoveryCode||recoveryCode.length>128))throw Error('PASSPHRASE_INVALID');
      if (authMode==='create') {
        try { await authorizeWechatLogin(wx,loginAccepted); }
        catch (cause) { loginAccepted=false; throw cause; }
      }
      await nativeVoice.leave();connection?.stop();connection=undefined;room=undefined;
      let newlyCreated=false,avatarWarning:string|undefined;
      if (authMode==='switch') {
        user=await api.loginWithPassphrase(switchCode,recoveryCode);
      } else {
        const result=await api.loginAfterConsent(name);
        user=result.user; newlyCreated=result.newlyCreated===true;
        try { user=await loginProfile.saveAvatar(result,extras); }
        catch {
          // The account and nickname already exist. Never repeat registration or lose a pending invitation.
          avatarWarning='头像未能保存，可稍后在个人中心重新设置。';
        }
      }
      guestHomeVisible=true; loginAccepted=false; clearLoginProfile(); scroll=0;
      knownAccounts.clearRecovery(user);recoveryCode='';auxiliary=undefined;await continueAccountLogin(newlyCreated,avatarWarning);
    });
    if (id === 'create' && lobby) { openRoomSetup(); return; }
    if (id === 'join' && lobby) { joinKey = ''; error = ''; notice = ''; auxiliary = 'join'; scroll = 0; render(); return; }
    if (id === 'switch') { authMode = 'switch'; switchCode = ''; recoveryCode = ''; auxiliary = 'switchAccount'; scroll = 0; render(); return; }
    if (id === 'logout') return run(async () => { nativeVoice.syncRoom(undefined,0); await nativeVoice.leave(); connection?.stop(); connection = undefined; room = undefined; user = undefined; lobby = undefined; playerPanel = undefined; await api.logout(); render(); });
    if (id === 'admin') return run(async () => { const key = await edit(id,'管理员口令','',256,true); if (!key) return; await adminPanel.open(key); navigate('admin'); });
    if ((id === 'account' || id === 'friends') && playerPanel) return run(async () => { previousView = 'entry'; await playerPanel!.open(id); navigate('player'); });
  }
  if (view === 'settings') {
    if (id === 'more' && room && user && setupIntent === 'room') { navigate('lobby'); auxiliary = 'roomTools'; scroll = 0; render(); return; }
    if (id === 'presets' && room && user && playerPanel && room.hostId === user.id && setupIntent === 'room') return run(async () => { previousView = 'lobby'; await playerPanel!.open('presets', { roomId: room!.id, settings: room!.settings, canApplyPreset: true }); navigate('player'); });
    if (id === 'setup:offline' || id === 'setup:web') { updateEditableSettings({ ...editableSettings, voiceChatEnabled: id === 'setup:web' }); render(); return; }
    if(id==='drill:open'){drill=startDrill();auxiliary='rejudge';scroll=0;render();return;}
    if(auxiliary==='rejudge' && id.startsWith('drill:')){
      const next=chooseDrill(drill,id);
      if(next.submitted!==drill.submitted)scroll=0;
      drill=next;render();return;
    }
    if(id==='setupAccessToggle'){auxiliary='setupAccess';scroll=0;render();return;}
    if(id==='setupTab:rules'||id==='setupTab:roster'){setupTab=id==='setupTab:rules'?'rules':'roster';scroll=0;render();return;}
    if (id.startsWith('setupRole:')) { guideReturn='settings'; guideRoleId=id.slice(10); guideSection='roles'; guideArt=false; navigate('guide'); return; }
    if (id === 'cancelSettings') { navigate(setupIntent === 'practice' && practice ? 'practice' : setupIntent === 'room' && room ? 'lobby' : 'entry'); return; }
    if (id.startsWith('count:')) { const count = Number(id.slice(6)); if (count >= 5 && count <= 12) updateEditableSettings({ ...editableSettings, playerCount: count, anonymousTeamVote: defaultAnonymousTeamVote(count) }); render(); return; }
    if (id === 'createRoom' && setupIntent === 'create' && lobby) return run(async () => { connect(await lobby!.create(normalizedModeSettings(editableSettings),creationAccess)); });
    if (id === 'startPractice') { startPractice(editableSettings); return; }
    if (id === 'apply') { if (room && lobby && setupIntent === 'room') lobby.updateSettings(normalizedModeSettings(editableSettings)); navigate(room?.game ? 'game' : room ? 'lobby' : 'entry'); return; }
    updateEditableSettings(toggleSetting(editableSettings, id as keyof Settings));
    render(); return;
  }
  if (view === 'lobby' && room && lobby) {
    if (id === 'practice') { startPractice(room.settings); return; }
    if (id === 'more') { auxiliary = 'roomTools'; scroll = 0; render(); return; }
    if (id==='waiting:lady'||id==='waiting:early') { if(room.hostId===user?.id) lobby.updateSettings(normalizedModeSettings(toggleSetting(room.settings, id==='waiting:lady'?'ladyEnabled':'earlyAssassinationEnabled'))); return; }
    if (id === 'ready') lobby.ready(!room.members.find(member => member.id === user?.id)?.ready);
    else if (id === 'start') lobby.start();
    else if (id === 'settings') { setupIntent = 'room'; editableSettings = { ...room.settings }; navigate('settings'); }
    else if (id === 'leave') lobby.leave();
    else if (id === 'friends' && playerPanel) return run(async () => { previousView = 'lobby'; await playerPanel!.open('friends', { roomId: room!.id,roomMemberIds:room!.members.map(m=>m.id) }); navigate('player'); });
    else if (id === 'presets' && playerPanel && room.hostId === user?.id) return run(async () => { previousView = 'lobby'; await playerPanel!.open('presets', { roomId: room!.id, settings: room!.settings, canApplyPreset: true }); navigate('player'); });
    else if (id.startsWith('member:')) {
      const targetId = id.slice(7);
      if (!openMemberCard(targetId) && room.hostId === user?.id && targetId !== user.id) {
        const member = room.members.find(item => item.id === targetId);
        if (member) { pendingConfirm = { underlay:model(),label: `移除 ${member.nickname}？`, execute: () => { if (room?.hostId === user?.id) lobby?.kick(targetId); } }; render(); }
      }
    }
    else if (id === 'chat' && playerPanel) return run(async () => { unreadRoomChatCount = 0; previousView = 'lobby'; await playerPanel!.open('roomchat', { roomId: room!.id }); navigate('player'); });
    return;
  }
  if (view === 'game' && room && user) {
    if (id === 'ended:details' && room.game?.result) {
      const g = room.game, res = g.result!;
      const myRole = g.revealedRoles?.[user.id];
      const selfLabel = BRAWL_ROLE_REGISTRY[g.revealedBrawlRoles?.[user.id]??'']?.name ?? (myRole?formatRoleName(myRole):'未知');
      publicStatus = publicPlayerStatusScreen({ count: room.members.find(m => m.id === user!.id)?.seat ?? 1, text: user.nickname, labels: ['结果：' + (res.winner === null ? '中断不计胜负' : res.winner === 'blue' ? '蓝方获胜' : '红方获胜'), '原因：' + (reasons[res.reason]??'对局已结束'), '我的底牌：' + selfLabel] }, gameUnderlay(room, user));
      auxiliary = 'publicStatus'; scroll = 0; render(); return;
    }
    if (id.startsWith('assassin-pick:')) { gameUi.targetId = id.slice(14); render(); return; }
    if (id === 'chat' && playerPanel) return run(async () => { unreadRoomChatCount = 0; previousView = 'game'; await playerPanel!.open('roomchat', { roomId: room!.id }); navigate('player'); });
    if (id === 'direction' || id.startsWith('player:')) {
      const targetId = id.startsWith('player:') ? id.slice(7) : undefined;
      const draft = id === 'direction' ? draftEdit(room, user) : selectGameTarget(room, user, targetId!);
      if (draft && !connection?.send(draft)) {
        gameUi.draftKey = undefined;
        syncGameUi(gameUi, room, !suspended, user.id);
        showError(describeMiniGameError(new Error(connection?.sendBlockedReason ?? 'NETWORK')));
      } else if (!draft && targetId && !auxiliary && !gameUi.overlay) {
        const selectingTeam = Boolean(room.game && (room.game.phase === 'proposing' || (room.game.phase === 'discussion' && room.game.discussion?.mode !== 'ordered')) && room.game.captainId === user.id);
        const assassinating = Boolean(room.game?.phase === 'assassination' && room.game.self?.role === 'assassin');
        if (!selectingTeam && !assassinating) {
          const seat = lastPaintLayout?.nodes.find(node => node.id === id && node.skin === 'orbit-seat');
          const labels = seat ? orbitMetadataLabels(seat).map(label => describePublicStatus(label.text)) : [];
          if (openMemberCard(targetId, labels)) return;
        }
        render();
      } else render();
      return;
    }
    if (id === 'ptt:talk') {
      if(!nativeVoice.joined)showNotice('请先加入语音');
      return;
    }
    const command = gameAction(room, user, id, gameUi);
    if (!command && ['treasure:heartProtect','treasure:heartSabotage','treasure:guanyinSkip','treasure:tinStaff', 'treasure:guanyinMirror','treasure:bambooLots','treasure:savingHair', 'treasure:humanBag', 'treasure:jinguSeal', 'treasure:bananaFan'].includes(id)) {
      showError('当前法宝不可用，或所选目标不符合条件'); return;
    }
    if (command && (['endGame','requestAbort','assassinate'].includes(command.type) || command.type==='voteAbort'&&command.payload.approve || id === 'earlyAttempt')) {
      const abort=['endGame','requestAbort','voteAbort'].includes(command.type);
      const underlay=gameUnderlay(room,user);
      pendingConfirm = { screen:abort?abortConfirmation(room,user,underlay):undefined,cancelExecute:abort&&room.game?.abortPoll?()=>{if(room&&user){const decline=gameAction(room,user,'rejectAbort',gameUi);if(decline)connection?.send(decline);}}:undefined,underlay,label: command.type === 'endGame' ? '结束游戏并关闭房间？' : command.type === 'assassinate' ? '确认刺杀所选目标？提交后不可撤回。' : id === 'earlyAttempt' ? '确认提前刺杀？命中大圣立刻获胜，刺错将立即判负！' : '确认处理结束申请？',
        execute: () => { if (room && user) { const fresh = gameAction(room, user, id, gameUi); if (fresh && !connection?.send(fresh)) { showError('正在等待上一操作确认'); } } } };
      render(); return;
    }
    if (command?.type === 'brawlCommand') {
      const activeConnection = connection;
      if (!activeConnection) { error = '连接恢复后可施展法宝或查验'; render(); return; }
      error = '';
      try {
        await activeConnection.sendConfirmed(command);
        if (connection === activeConnection && room && view === 'game') {
          clearBrawlTargets();
          syncGameUi(gameUi, room, !suspended, user?.id);
          platform.vibrate('medium');
        }
      } catch (cause) {
        if (connection === activeConnection && !suspended && gameUi.privateRoleVisible) error = describeMiniGameError(cause);
      }
      render(); return;
    }
    if (command && !connection?.send(command)) { error = '正在等待上一操作确认'; render(); }
    else if (command) {
      platform.vibrate('medium');
      if (command.type === 'useTreasure') {
        if (room.game?.phase === 'guanyin_window') guanyinSubmitting = true;
        gameUi.targetId = undefined;
        render();
      }
    }
  }
}

const renderQueue=createRenderQueue(visualRaf,reuse=>render(reuse));
cancelQueuedPaint=renderQueue.cancel;
function scheduleRender(reuseContent=true) { renderQueue.request(reuseContent); }

const cancelTouchMotion=attachTouchNavigation(wx, {
  scrollBy(delta,inFrame) { if(suspended||editingText()||!Number.isFinite(delta))return false;lastInputAt=frameNow();const before=scroll;scroll = Math.min(maxPaintScroll,Math.max(0, scroll + delta));scrollingUntil=Date.now()+180;if(scroll!==before){if(inFrame)renderQueue.flush();else scheduleRender();}else lastInputAt=undefined;return scroll!==before; },
  canScrollHorizontal(x,y){
    const hit=rows.find(r=>r.scrollMaxX!==undefined&&x>=(r.clipLeft??0)&&x<=(r.clipRight??viewport.width)&&y>=Math.max(r.y,r.clipTop??r.y)&&y<=Math.min(r.y+r.height,r.clipBottom??r.y+r.height));
    const node=hit&&lastPaintLayout?.nodes.find(node=>node.id===hit.id);
    practiceSeatDrag=node?.skin==='practice-seat-row'?{id:node.id.slice('practiceSeat:'.length),max:node.scrollMaxX??0}:undefined;
    return !!hit;
  },
  scrollHorizontal(delta){
    if(practiceSeatDrag){const drag=practiceSeatDrag;practiceSeatOffsets[drag.id]=Math.max(0,Math.min(drag.max,(practiceSeatOffsets[drag.id]??0)+delta));scheduleRender(false);return;}
    const max=rows.find(r=>r.scrollMaxX!==undefined)?.scrollMaxX??0;horizontalScroll=Math.max(0,Math.min(max,horizontalScroll+delta));scheduleRender(false);
  },
  pressStart(x,y){
    const hit=hitTest(rows,x,y);
    if(hit?.id!=='ptt:talk'||!room||!user||view!=='game')return;
    syncVoice(room);
    if(nativeVoice.micMode!=='hold'||!nativeVoice.joined||nativeVoice.connecting)return;
    pttPressing=true;
    void nativeVoice.setMicrophoneMuted(false).catch(cause=>{releaseTalk();voiceError(cause);});
    scheduleRender(false);
  },
  pressEnd:releaseTalk,
  tap(x,y) { const row=hitTest(rows,x,y); if(row) void select(row.id);else if(editingText())tapTextInput(''); },
});
if (desktopInput(wx)) wx.onWindowResize?.(size => {
  if (![size.windowWidth, size.windowHeight].every(n => Number.isFinite(n) && n > 0)) return;
  cancelTouchMotion();
  renderQueue.cancel();
  viewport = platform.viewport(size);
  resizeCanvas(canvas, viewport, platform.screen().pixelRatio);
  horizontalScroll = 0;
  practiceSeatDrag = undefined;
  cachedWebLayout = createScrollLayoutCache();
  render();
});
platform.onHide(() => { afterEdit=undefined;if(typeof creationAccess.password==='string')delete creationAccess.password;privacyForm?.clear();passphraseForm?.clear();recoveryCode='';cancelTouchMotion();releaseTalk();if(room)void nativeVoice.setMicMode('listen').catch(voiceError);roomBubbles.clear();settingsChoice.close();void nativeVoice.foreground(false); suspended = true; sound.foreground(false); cancelTextInput(); hideGameSensitiveView(); if (auxiliary === 'practiceSeats'||auxiliary==='practiceSeatInfo'||auxiliary==='publicStatus'){auxiliary = undefined;publicStatus=undefined;publicStatusTargetId=undefined;publicStatusLabels=[];publicStatusFeedback='';} pendingConfirm = undefined; adminPanel.onHide(); if (view === 'admin') view = 'entry'; render(); });
platform.onShow(options => {
  try{wx.setPreferredFramesPerSecond?.(60);}catch{}
  suspended = false;if(room)syncVoice(room);void nativeVoice.foreground(true).catch(()=>{});retryWebFonts();refreshHomeFriends(); sound.foreground(true); hideGameSensitiveView();
  queueCard(options?.query?.invite);
  if(queuedCard && !lobby && !busy)showNotice('请点击「加入邀请房间」完成微信登录后自动入房。');
  processQueuedCard();
  if(!joiningCard)connection?.resume();
  render();
});
queueCard(wx.getLaunchOptionsSync?.()?.query?.invite);
render();
sound.activate();
if (typeof wx.request === 'function') void extras.announcement().then(result => {
  if(result.announcement.enabled)showAnnouncement(result.announcement.text);
  else{timedAnnouncement.clear();announcement='';}
  freeAccess = result.freeAccessMode;
  render();
}).catch(() => { /* The public notice must not block login or offline practice. */ });
if (typeof wx.login==='function' && typeof wx.request==='function' && api.session.get()) void run(async () => {
  user=await api.resumeOnLaunch();
  if (!user) {
    if (invites.code) showNotice('请点击「加入邀请房间」完成微信登录后自动入房。');
    return;
  }
  knownAccounts.remember(user);
  await continueAccountLogin();
}, !invites.code);
enableSharing(wx, () => ({
  lobby: view === 'lobby' && !practice && !auxiliary && !pendingConfirm && !busy ? room : undefined,
  brawl: (view === 'lobby' ? room?.settings : entrySettings)?.brawlModeEnabled,
}));
