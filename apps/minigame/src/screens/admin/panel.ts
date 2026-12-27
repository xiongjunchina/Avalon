import {SpecialPanel} from './special.js';
import { cleanupRiskLabel, confirmCleanup, defaultCleanupExclusions } from '@avalon/contracts';
import type { AdminCleanupPreview, AdminGameSummary, AdminOverview, AdminRoomFilter, AdminRoomSummary, AdminUserSummary, RedemptionCodeItem, Replay, SystemAnnouncement } from '@avalon/contracts';
import type { ScreenModel } from '../../ui/widgets.js';
import { AdminApi } from './auth.js';
import {PassphraseForm,type PrivateInput} from '../passphrase.js';
import { adminCodesScreen, adminGamesScreen, adminOverviewScreen, adminReplayScreen, adminRoomsScreen, adminSettingsScreen, adminUserScreen, adminUsersScreen } from './views.js';

type Page = 'special' | 'overview' | 'users' | 'rooms' | 'games' | 'codes' | 'settings' | 'reviews' | 'user' | 'replay' | 'friends';
type Input = PrivateInput;
type Settings = { freeAccessMode: boolean; adRewardHours: number; announcement: SystemAnnouncement };

export class AdminPanel {
  private page: Page = 'overview';
  private overviewData?: AdminOverview;
  private usersData: AdminUserSummary[] = [];
  private userTotal = 0;
  private roomFilter:AdminRoomFilter='active';
  private roomOffset=0;
  private moreRooms=false;
  private roomClockOffset=0;
  private roomRefreshAt=0;
  private roomsData: AdminRoomSummary[] = [];
  private gamesData: AdminGameSummary[] = [];
  private reviewsData: { id: string; kind: string; content: string; userId: string; createdAt: string }[] = [];
  private moreGames = false;
  private codesData: RedemptionCodeItem[] = [];
  private settingsData?: Settings;
  private rewardDraft=24;
  private announcementDraft={enabled:false,text:""};
  private user?: AdminUserSummary;
  private replayData?: Replay;
  private replayExpanded=new Set<string>();
  private friendNames: string[] = [];private friendDetails:{nickname:string;player_code:string;status:string}[]=[];
  private query = '';
  private cleanup?: { preview: AdminCleanupPreview; excluded: Set<string> };
  private pending?: { label: string; action: () => Promise<unknown> };
  private feedback = '';
  private loadEpoch = 0;
  private codeDraft={count:'5',days:'30',note:''};
  private special:SpecialPanel;
  private passphraseForm?:PassphraseForm;
  constructor(readonly api: AdminApi, private readonly copy?: (text: string) => Promise<void>) {this.special=new SpecialPanel(api,(label,action)=>{this.pending={label,action};});}

  async open(key: string) {
    try { await this.api.verify(key); await this.load('overview'); }
    catch (error) { this.onHide(); throw error; }
  }
  onHide() {
    this.passphraseForm?.clear();this.passphraseForm=undefined;
    this.special.clear();
    this.cleanup = undefined;
    this.loadEpoch++;
    this.api.onHide(); this.pending = undefined; this.page = 'overview'; this.overviewData = undefined;
    this.roomFilter='active';this.roomOffset=0;this.moreRooms=false;this.roomRefreshAt=0;
    this.usersData = []; this.userTotal = 0; this.roomsData = []; this.gamesData = []; this.reviewsData = []; this.moreGames = false;
    this.codesData = []; this.settingsData = undefined;this.rewardDraft=24;this.announcementDraft={enabled:false,text:''}; this.user = undefined; this.replayData = undefined;this.replayExpanded.clear();
    this.friendNames = [];this.friendDetails=[]; this.query = ''; this.feedback = '';this.codeDraft={count:'5',days:'30',note:''};
  }

  confirmationMismatch(value:string){return this.passphraseForm?.confirmationMismatch(value)??false;}
  inputValue(id:string):string {if(id.startsWith('special:')||id.startsWith('codeEditor:'))return this.special.inputValue(id);if(id==='broadcast:input')return this.announcementDraft.text;if(id==='reward:input')return String(this.rewardDraft);if(id==='search:input')return this.query;if(id.startsWith('codeDraft:'))return this.codeDraft[id.slice(10) as keyof typeof this.codeDraft]??'';return '';}
  model(includePending=true): ScreenModel {
    if(this.passphraseForm)return this.passphraseForm.model({...adminUsersScreen(this.usersData),web:{page:'sheet',activeTab:'page:users',document:{kind:'admin',adminUsers:this.usersData,adminUserTotal:this.userTotal}}});
    const pending=includePending&&(this.pending || this.cleanup);
    const result = this.pageModel(includePending);
    result.web ??= { page:'sheet',background:'library',activeTab:'page:'+this.page,backId:pending?'confirm:no':'back',document:{kind:pending?'confirm':'admin',modal:!!pending} };
    if (pending && this.cleanup && result.web.document) result.web.document.adminCleanup = {
      selectedCount: this.cleanup.preview.candidates.length - this.cleanup.excluded.size,
      excludedIds: [...this.cleanup.excluded],
    };
    if(result.web.document?.kind==='admin' && this.page==='rooms') {
      result.web.document.roomMonitor={filter:this.roomFilter,offset:this.roomOffset,hasMore:this.moreRooms,now:Date.now()+this.roomClockOffset};
    }
    if(result.web.document?.kind==='admin'){result.web.document.adminOverview=this.overviewData;if(this.page==='special')result.web.document.adminSpecial=this.special.data();result.web.document.adminUsers=this.usersData;result.web.document.adminUserTotal=this.userTotal;result.web.document.adminUserQuery=this.query;result.web.document.adminRooms=this.roomsData;result.web.document.adminGames=this.gamesData;result.web.document.adminReviews=this.reviewsData;result.web.document.adminCodes=this.codesData;result.web.document.adminCodeDraft=this.codeDraft;if(this.settingsData)result.web.document.adminSettings={...this.settingsData,adRewardHours:this.rewardDraft,announcement:this.announcementDraft};}
    if(this.page==='codes'&&!pending){result.rows=result.rows.filter(r=>r.id!=='generate');result.rows.splice(6,0,{id:'codeDraft:count',text:'生成数量：'+this.codeDraft.count},{id:'codeDraft:days',text:'有效天数：'+this.codeDraft.days},{id:'codeDraft:note',text:'备注：'+(this.codeDraft.note||'未填写')},{id:'generateDraft',text:'生成兑换码'});}
    if(pending)result.web.underlay=this.model(false);
    return result;
  }
  private pageModel(includePending=true): ScreenModel {
    if (includePending && this.cleanup) {
      const { preview: { candidates }, excluded } = this.cleanup;
      return { title: '批量清理无战绩账号', rows: [
        { id: 'notice', text: candidates.length
          ? `全站共 ${candidates.length} 个候选账号。已设口令的账号和真实新玩家也可能在内。删除不可恢复，可能同时清除他人的关联记录。有标注的账号默认保留。`
          : '当前没有可清理的账号。' },
        ...candidates.map(({ id, nickname, playerCode, risks }) => ({
          id: 'cleanupItem:' + id, text: `${excluded.has(id) ? '□ 保留' : '☑ 删除'}  ${playerCode}  ${nickname}${risks.length ? '（涉及'+cleanupRiskLabel(risks)+'）' : ''}`,
        })),
        { id: 'confirm:no', text: '取消' },
        { id: 'confirm:yes', text: `确认删除 ${candidates.length - excluded.size} 个` },
      ] };
    }
    if (includePending&&this.pending) return { title: '确认管理操作', rows: [{ id: 'notice', text: this.pending.label }, { id: 'confirm:yes', text: '确认执行' }, { id: 'confirm:no', text: '取消' }] };
    const codeEditor=this.special.codeEditorModel();if(codeEditor)return codeEditor;
    if(this.page==='special')return this.special.model();
    if (this.page === 'user' && this.user) return adminUserScreen(this.user);
    if (this.page === 'replay' && this.replayData){const result=adminReplayScreen(this.replayData);result.web={page:'sheet',backId:'page:games',document:{kind:'replay',adminReplay:true,modal:true,replay:this.replayData,expanded:[...this.replayExpanded]},underlay:{...adminGamesScreen(this.gamesData),web:{page:'sheet',activeTab:'page:games',document:{kind:'admin',adminRooms:this.roomsData,adminGames:this.gamesData}}}};return result;}
    if (this.page === 'friends') return {title:'用户仙友',web:{page:'sheet',backId:'page:users',document:{kind:'admin-friends',modal:true,adminFriendOwner:this.user?.nickname,adminFriends:this.friendDetails},underlay:{...adminUsersScreen(this.usersData),web:{page:'sheet',activeTab:'page:users',document:{kind:'admin',adminUsers:this.usersData,adminUserTotal:this.userTotal}}}}, rows: [...this.friendNames.map((name, index) => ({ id: `friend:${index}`, text: name })), { id: 'page:users', text: '返回用户列表' }] };
    if (this.page === 'overview' && this.overviewData) return adminOverviewScreen(this.overviewData);
    if (this.page === 'users') {const result=adminUsersScreen(this.usersData, this.query, this.usersData.length < this.userTotal);if(this.feedback)result.rows.unshift({id:'notice',text:this.feedback});return result;}
    if (this.page === 'rooms') return adminRoomsScreen(this.roomsData,this.roomFilter);
    if (this.page === 'games') return adminGamesScreen(this.gamesData, this.moreGames);
    if (this.page === 'codes') { const result = adminCodesScreen(this.codesData); if (this.feedback) { result.subtitle = this.feedback; result.rows.unshift({ id: 'guide:feedback', text: this.feedback }); } return result; }
    if (this.page === 'reviews') return { title: '内容审核', rows: [
      ...(this.feedback ? [{ id: 'notice', text: this.feedback }] : []),
      ...(!this.reviewsData.length ? [{ id: 'empty', text: '当前没有待审核内容。' }] : []),
      ...this.reviewsData.flatMap(item => [
        { id: 'stats:review:' + item.id, text: `[${item.kind}] ${item.content}\n用户：${item.userId} · ${new Date(item.createdAt).toLocaleString('zh-CN')}` },
        { id: 'review:pass:' + item.id, text: '✓ 标记通过' },
        { id: 'review:risky:' + item.id, text: '× 标记风险' },
      ]),
    ] };
    if (this.page === 'settings' && this.settingsData) return adminSettingsScreen(this.settingsData);
    return { title: '管理员', rows: [{ id: 'page:overview', text: '刷新管理总览' }, { id: 'back', text: '返回游戏' }] };
  }

  async refreshRoomList() {
    if(this.page!=='rooms' || this.pending || Date.now()<this.roomRefreshAt)return;
    this.roomRefreshAt=Date.now()+15000;
    await this.load('rooms');
  }

  async load(page: Page,filter=this.roomFilter,offset=this.roomOffset): Promise<void> {
    const epoch = ++this.loadEpoch;
    this.page = page;
    this.feedback = '';
    if(page==='special'){await this.special.load();return;}
    if (page === 'overview') { const data = await this.api.overview(); if (epoch === this.loadEpoch) this.overviewData = data; }
    else if (page === 'users') { const result = await this.api.users(this.query, 0); if (epoch === this.loadEpoch) { this.usersData = result.users; this.userTotal = result.total; } }
    else if (page === 'rooms') {
      const data=await this.api.rooms(filter,offset);
      if(epoch!==this.loadEpoch)return;
      if(offset && !data.rooms.length)return this.load('rooms',filter,0);
      this.roomsData=data.rooms;
      this.roomFilter=filter;
      this.roomOffset=offset;
      this.moreRooms=data.hasMore;
      this.roomClockOffset=Date.parse(data.serverTime)-Date.now();
      this.roomRefreshAt=Date.now()+15000;
    }
    else if (page === 'games') {
      const data=await this.api.games(0);
      if(epoch===this.loadEpoch){this.gamesData=data.games;this.moreGames=data.hasMore;}
    }
    else if (page === 'codes') { const result = await this.api.codes(); if (epoch === this.loadEpoch) this.codesData = result.codes; }
    else if (page === 'reviews') { const result = await this.api.reviews(); if (epoch === this.loadEpoch) this.reviewsData = result.reviews; }
    else if (page === 'settings') { const data = await this.api.settings() as Settings; if (epoch === this.loadEpoch){this.settingsData=data;this.rewardDraft=data.adRewardHours;this.announcementDraft={...data.announcement};} }
  }

  async handle(id: string, input: Input): Promise<'back' | void> {
    if(this.passphraseForm){const form=this.passphraseForm;const outcome=await form.handle(id,input,async phrase=>{await this.api.resetPassphrase(form.target.id,form.target.playerCode!,phrase);});if(outcome==='cancel'){this.passphraseForm=undefined;return;}if(outcome==='saved'){this.passphraseForm=undefined;await this.load('users');this.feedback='临时口令已重置，旧登录已退出；请线下告知本人，登录后须设置自己的私密口令。';}return;}
    if(this.page==='replay'&&id.startsWith('details:')){const key=id.slice(8);if(this.replayExpanded.has(key))this.replayExpanded.delete(key);else this.replayExpanded.add(key);return;}
    if (this.cleanup) {
      const { preview, excluded } = this.cleanup;
      if (id === 'back' || id === 'confirm:no') this.cleanup = undefined;
      if (id.startsWith('cleanupItem:')) {
        const userId = id.slice('cleanupItem:'.length);
        if (!preview.candidates.some(user => user.id === userId)) return;
        if (excluded.has(userId)) excluded.delete(userId); else excluded.add(userId);
      }
      const selectedCount = preview.candidates.length - excluded.size;
      if (id === 'confirm:yes' && selectedCount > 0) {
        this.cleanup = undefined;
        const epoch = this.loadEpoch;
        const result = await this.api.deleteEmptyUsers(confirmCleanup(preview, excluded));
        if (epoch !== this.loadEpoch) return;
        await this.load('users');
        if (this.loadEpoch === epoch + 1) this.feedback = `已清理 ${result.deletedCount} 个无战绩账号。`;
      }
      return;
    }
    if (id === 'cleanup' && this.page === 'users') {
      const epoch = this.loadEpoch;
      const preview = await this.api.previewEmptyUsers();
      if (epoch === this.loadEpoch) this.cleanup = { preview, excluded: defaultCleanupExclusions(preview) };
      return;
    }
    if (id === 'back'||id==='admin:logout') {if(id==='admin:logout')this.onHide();return 'back';}
    if(id==='admin:refresh'){await this.load(this.page);return;}
    if(id==='admin:mode'){await this.load('settings');await this.handle('mode',input);return;}
    if (id === 'confirm:no') { this.pending = undefined; return; }
    if (id === 'confirm:yes' && this.pending) { const action = this.pending.action; this.pending = undefined; await action(); this.user = undefined; await this.load(this.page === 'user' ? 'users' : this.page); return; }
    if (id === 'more:users' && this.page === 'users' && this.usersData.length < this.userTotal) { const epoch = this.loadEpoch; const result = await this.api.users(this.query, this.usersData.length); if (epoch === this.loadEpoch) { this.usersData.push(...result.users); this.userTotal = result.total; } return; }
    if (id === 'more:games' && this.page === 'games' && this.moreGames) { const epoch = this.loadEpoch; const result = await this.api.games(this.gamesData.length); if (epoch === this.loadEpoch) { this.gamesData.push(...result.games); this.moreGames = result.hasMore; } return; }
    if (id === 'copy:unused' && this.page === 'codes') {
      const unused = this.codesData.filter(code => !code.redeemedAt).map(code => `${code.code} (${code.days}天 - ${code.note || '无备注'})`);
      if (!unused.length) { this.feedback = '当前没有未使用兑换码'; return; }
      if (!this.copy) { this.feedback = '当前设备不支持复制'; return; }
      await this.copy(unused.join('\n')); this.feedback = `已复制 ${unused.length} 个未使用兑换码`; return;
    }
    if (id.startsWith('code:') && this.page === 'codes') {
      const code = this.codesData.find(item => item.code === id.slice(5));
      if (code) this.feedback = `${code.code} · ${code.days}天 · ${code.note || '无备注'} · ${code.redeemerNickname || '未兑换'}`;
      return;
    }
    if(id.startsWith('codeEditor:')){await this.special.handleCodeEditor(id,input);return;}
    if(id==='page:rooms')return this.load('rooms','active',0);
    if(id==='roomFilter:special')return this.load('special');
    if(id==='roomFilter:active'||id==='roomFilter:pending'||id==='roomFilter:playing')return this.load('rooms',id.slice(11) as AdminRoomFilter,0);
    if(id==='roomsNext'&&this.moreRooms)return this.load('rooms',this.roomFilter,this.roomOffset+20);
    if(id==='roomsPrev'&&this.roomOffset)return this.load('rooms',this.roomFilter,this.roomOffset-20);
    if (id.startsWith('page:')) { await this.load(id.slice(5) as Page); return; }
    if(id.startsWith('playerCode:')&&this.user){await this.special.editPlayerCode(this.user,input,this.model());return;}
    if(this.page==='special'){await this.special.handle(id,input);return;}
    if(id==='search:input'){this.query=await input('搜索用户',40)??this.query;return;}
    if(id==='search:submit'){await this.load('users');return;}
    if(id==='search:clear'){this.query='';await this.load('users');return;}
    if(id.startsWith('userAction:')){const [,action,target]=id.split(':');this.user=this.usersData.find(u=>u.id===target);if(!this.user)return;if(action==='delete'&&this.user.gamesCount>0)return;if(action==='playerCode'){await this.special.editPlayerCode(this.user,input,this.model());return;}this.page='user';await this.handle(action+':'+target,input);return;}
    if (id === 'search') { this.query = await input('搜索用户', 40) ?? ''; await this.load('users'); return; }
    if (id.startsWith('user:')) { this.user = this.usersData.find(user => user.id === id.slice(5)); if (this.user) this.page = 'user'; return; }
    if (id.startsWith('review:pass:') || id.startsWith('review:risky:')) {
      const decision = id.startsWith('review:pass:') ? 'pass' : 'risky';
      const reviewId = id.slice(decision === 'pass' ? 12 : 13);
      const note = await input(decision === 'pass' ? '通过备注（可选）' : '风险备注（可选）', 200);
      if (note === undefined) return;
      await this.api.resolveReview(reviewId, decision, note.trim() || (decision === 'pass' ? '人工审核通过' : '人工判定风险'));
      await this.load('reviews');
      this.feedback = decision === 'pass' ? '已标记为通过' : '已标记为风险';
      return;
    }
    if (id.startsWith('ban:') && this.user) {
      const target = this.user, ban = !target.isBanned;
      const reason = ban ? (await input('封禁原因（留空则填写管理员操作）', 100)) ?? undefined : '';
      if (ban && reason === undefined) return;
      this.pending = { label: `${ban ? '封禁' : '解封'} ${target.nickname}？`, action: () => this.api.banUser(target.id, ban, ban ? (reason!.trim() || '管理员操作') : '') };
      return;
    }
    if (id.startsWith('vip:') && this.user) { const days = Number(await input('赠送 VIP 天数（1-3650）', 4)); if (Number.isInteger(days) && days >= 1 && days <= 3650) { await this.api.grantVip(this.user.id, days); await this.load('users'); } return; }
    if (id.startsWith('friends:') && this.user) {
      const epoch = this.loadEpoch;
      const response = await this.api.userFriends(this.user.id) as { friends: { nickname: string; player_code: string; status: string }[] };
      if (epoch === this.loadEpoch) {
        this.friendDetails=response.friends;this.friendNames = response.friends.map(friend => `${friend.nickname} (${friend.player_code}) · ${friend.status === 'accepted' ? '已互关' : '申请中'}`);
        this.page = 'friends';
      }
      return;
    }
    if (id.startsWith('reset:') && this.user) { const target = this.user; this.pending = { label: `重置 ${target.nickname} 的资料？`, action: () => this.api.resetProfile(target.id, true, true) }; return; }
    if(id.startsWith('passphrase:')&&this.user){this.passphraseForm=new PassphraseForm(this.user,'admin');return;}
    if (id.startsWith('delete:') && this.user) { const target = this.user; this.pending = { label: `确定永久删除【${target.nickname}】（仙友码 #${target.playerCode}）吗？该账号及仙友码将被彻底注销，不可恢复。`, action: () => this.api.deleteUser(target.id, true) }; return; }
    if (id.startsWith('room:')) {
      const target = this.roomsData.find(room => room.id === id.slice(5));
      if (target) this.pending = { label: `确认强制解散房间【${target.code}】？此操作将立即结束该房并将全员送回大厅。`, action: () => this.api.killRoom(target.id, true) };
      return;
    }
    if (this.page === 'games' && id.startsWith('replay:')) { const epoch = this.loadEpoch; const result = await this.api.replay(id.slice(7)); if (epoch === this.loadEpoch) { this.replayData = result;this.replayExpanded.clear(); this.page = 'replay'; } return; }
    if(id.startsWith('codeDraft:')){const key=id.slice(10) as keyof typeof this.codeDraft;if(['count','days','note'].includes(key)){const value=await input(key==='note'?'兑换码备注':key==='count'?'生成数量（1-100）':'有效天数（1-365）',key==='note'?100:3);if(value!==undefined)this.codeDraft[key]=value;}return;}
    if(id==='generateDraft'){const count=Number(this.codeDraft.count),days=Number(this.codeDraft.days);if(!Number.isInteger(count)||count<1||count>100||!Number.isInteger(days)||days<1||days>365){this.feedback='数量或天数超出范围';return;}const result=await this.api.generateCodes(count,days,this.codeDraft.note.trim()||undefined);await this.load('codes');this.feedback=`已生成 ${result.codes.length} 个兑换码`;return;}
    if (id === 'generate') {
      const countInput = await input('生成数量（1-100）', 3); if (countInput === undefined) return;
      const daysInput = await input('有效天数（1-365）', 3); if (daysInput === undefined) return;
      const count = Number(countInput), days = Number(daysInput);
      if (!Number.isInteger(count) || count < 1 || count > 100 || !Number.isInteger(days) || days < 1 || days > 365) { this.feedback = '数量或天数超出范围'; return; }
      const note = await input('备注（可留空）', 100); if (note === undefined) return;
      const result = await this.api.generateCodes(count, days, note.trim() || undefined);
      await this.load('codes'); this.feedback = `已生成 ${result.codes.length} 个兑换码`; return;
    }
    if(id==='reward:input'){const n=Number(await input('广告奖励小时数（1-720）',3));if(Number.isInteger(n)&&n>=1&&n<=720)this.rewardDraft=n;return;}
    if(id==='reward:save'){await this.api.updateSetting('ad_reward_hours',this.rewardDraft);await this.load('settings');return;}
    if(id==='broadcast:input'){const text=await input('全服公告内容',200);if(text!==undefined)this.announcementDraft.text=text;return;}
    if(id==='broadcast:toggle'){this.announcementDraft.enabled=!this.announcementDraft.enabled;return;}
    if(id==='broadcast:save'){await this.api.broadcast(this.announcementDraft.text,this.announcementDraft.enabled);await this.load('settings');return;}
    if (id === 'mode' && this.settingsData) { const value = !this.settingsData.freeAccessMode; this.pending = { label: value ? '恢复全员免费？' : '切换商业模式？', action: () => this.api.updateSetting('free_access_mode', value) }; return; }
    if (id === 'reward' && this.settingsData) { const hours = Number(await input('广告奖励小时数', 3)); if (Number.isInteger(hours) && hours >= 1 && hours <= 720) { await this.api.updateSetting('ad_reward_hours', hours); await this.load('settings'); } return; }
    if (id === 'broadcast' && this.settingsData) { const text = await input('公告内容（留空关闭）', 200); if (text !== undefined) { await this.api.broadcast(text, Boolean(text)); await this.load('settings'); } }
  }
}
