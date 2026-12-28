import { deployment } from './deployment';
import {announceAccountSessionChange} from './account-session-sync';
export const errors: Record<string, string> = {
  CONTENT_REJECTED: '内容未通过安全检测，请修改文字或更换头像后重试。',
  CONTENT_PENDING: '内容需要进一步复核，暂未公开，请修改后重试或稍后再试。',
  CONTENT_CHECK_UNAVAILABLE: '内容检测暂时不可用，本次内容未发布，请稍后重试。',
  CONTENT_IDENTITY_REQUIRED: '微信身份已过期，请重新微信登录后重试。',
  INVALID_AVATAR: '头像格式或来源不受支持，请重新从相册选择上传。',
  ACCOUNT_RECOVERY_REQUIRED: '请输入自己的账号口令；忘记或从未设置过时，请联系管理员核实身份后重置临时口令。玩家 ID 和房间号不能单独登录账号。',
  ACCOUNT_RECOVERY_INVALID: '账号口令或原有密钥不正确，或已被更新，请使用最新口令。',
  SESSION_IDENTITY_CHANGED: '当前登录账号已在其他页面改变，已暂停操作，请确认当前账号后继续。',
  ACCOUNT_IDENTITY_CHANGED: '房间返回的账号身份不一致，已停止连接，请确认当前账号后继续。',
  HANDOFF_EXPIRED: '接续链接已过期、已使用或已被新链接替换，请回到小游戏重新复制本人接续链接。',
  HANDOFF_ROOM_CHANGED: '原房间或席位已变化，请回到小游戏确认后重新生成接续链接。',
  HANDOFF_UNAVAILABLE: '接续服务暂时繁忙，请稍后重试；原房间可以继续游戏。',
  WECHAT_VOICE_DISABLED: '微信语音尚未开放；可继续游戏，需要内置通话时请全员使用网页版。',
  NOT_MINION: '同心铃仅限女妖精使用。',
  TREASURES_DISABLED: '本局未启用专属法宝。', ALREADY_USED: '此法宝本局已使用。',
  PLAYER_BANNED_BY_HUMAN_BAG: '该成员被人种袋禁选，请重新选择其他队员。',
  TREASURE_UNAVAILABLE: '当前阶段无法发动此法宝，请查看最新对局状态。',
  INVALID_TREASURE_ACTION: '当前对局规则不支持此法宝操作，请重新进入游戏后查看。',
  BLUE_TREASURES_DISABLED: '已开启护法天机，蓝方法宝本局禁用；红方法宝保留。',
  HEART_BELL_TWO_FAILURES: '本轮需两张失败牌才会失败，不可使用同心铃。',
  HEART_BELL_UNAVAILABLE: '同心铃仅限 11–12 人局，双方须同车、已相认且都未出牌。',
  DEAL_PENDING: '正在发牌倒计时，请稍候，身份尚未开放查看。',
  GAME_NOT_FOUND: '这局尚未结束，或你没有查看权限。只有参与过的对局才会出现在历史中。', PRESET_LIMIT: '最多保存 10 个预设，请先删除不用的预设。',
  ROOM_PASSWORD_REQUIRED: '请输入房间密码。', ROOM_PASSWORD_INVALID: '房间密码不正确。',
  ROOM_CODE_TAKEN: '房号已被占用，请更换。', DEDICATED_ROOM_ACTIVE: '专属房已开桌，请关闭本次房间后修改配置。',
  PLAYER_CODE_TAKEN: '该仙友码已被占用。', PLAYER_CODE_RETIRED: '该号码关联历史对局，已保留，不能重新分配。',
  PLAYER_CODE_CHANGED: '玩家号码已被更新，请刷新后重试。', ACCOUNT_CODE_CHANGED: '玩家 ID 已变更，请刷新信息后使用新的玩家 ID 重试。',
  USER_IN_ACTIVE_GAME: '玩家正在对局中，请结束本局后改号。', MANAGES_DEDICATED_ROOMS: '该玩家管理专属房，请先转移房主管理权。',
  HOST_TRANSFER_LOCKED: '只能在等待房或本局结束后转交房主。',
  HOST_TARGET_UNAVAILABLE: '请选择本房间内其他在线玩家接任房主。',
  NOT_READY: '需要人数到齐且所有人准备后，房主才能开局。',
  ROLE_PREFERENCE_DISABLED: '房主已关闭心仪选角。',
  CLEANUP_PREVIEW_STALE: '名单已过期或账号状态有变，本次未删除。请重新预览。',
  CLEANUP_SELECTION_INVALID: '清理名单不一致，本次未删除。请重新预览。',
  GAME_IN_PROGRESS: '本局已开始，人数、设置与席位已锁定。请先完成本局，或请房主结束游戏。',
  GAME_FINISHED: '本局已结束，请房主返回等待区；如无法返回，可由管理员结束本次房间后重新开桌。',
  WRONG_PHASE: '当前已进入其他步骤，请查看最新对局进度。', GAME_ENDED: '本局已经结束。',
  NOT_CAPTAIN: '此操作需要当前队长完成。', NOT_ASSASSIN: '只有刺客能提交刺杀目标。',
  INVALID_TEAM: '请选择正确数量且不重复的任务成员。', INVALID_TARGET: '请选择有效的刺杀目标。',
  NOT_ON_TEAM: '你不在本次任务队伍中，无需出牌。', BLUE_MUST_SUCCEED: '蓝方只能提交任务成功，请重新选择。',
  ALREADY_SUBMITTED: '你已完成本次提交，不能更改。', ABORT_PENDING: '已有中断请求，请先处理。', NO_ABORT_POLL: '中断请求已取消，请查看最新进度。',
  UNAUTHENTICATED: '登录已失效，请刷新页面重新进入。', ROOM_NOT_FOUND: '没有找到房间，请检查房间码或邀请链接。',
  ROOM_FULL: '房间已满，请联系房主。', ALREADY_IN_ROOM: '你已在另一个房间，请先回到该房间退出。',
  ROOM_SWITCH_UNAVAILABLE: '当前服务暂不支持直接换房。请稍后再点邀请，或退出原房后重试。',
  CURRENT_GAME_ACTIVE: '当前对局尚未结束，已保留原席位。请在结束后再点击邀请。',
  ROOM_SWITCH_CONFIRM: '原房间状态已变化，请再次确认是否换房。',
  FORBIDDEN: '你没有进行此操作的权限。', VERSION_CONFLICT: '房间刚刚更新，已同步最新状态，请重新操作。',
  COMMAND_PENDING: '上一项操作正在确认，请稍候重试。', CONNECTION_STOPPED: '房间连接已结束，请重新进入。',
  CONNECTION_REPLACED: '其他页面已接管此账号，请在当前页面重连后重试。',
  SEATS_OCCUPIED: '目标人数中有座位已被占用，不能缩减。', INVALID_INPUT: '输入格式不正确，请检查后重试。',
  ROOM_CLOSED: '房间已关闭，请重新创建或加入其他房间。', JOIN_DISABLED: '房主已关闭新成员加入，请联系房主。',
  USER_NOT_FOUND: '未找到该玩家，请核对6位仙友码或昵称。',
  NICKNAME_ALREADY_IN_ROOM: '房间里已有这个昵称。恢复原账号需要玩家 ID 和账号口令；新玩家请换一个昵称。',
  NICKNAME_LOOKS_LIKE_ROOM_CODE: '这是房间号，请在昵称里填写朋友认识的称呼，例如“小陈”或“阿辉”。',
  INVALID_ROOM_ENTRY: '请在房间号一栏填写朋友发来的 6 位号码，或粘贴完整邀请链接。',
  USER_BANNED: '此账号已被系统封禁。',
  INVALID_PLAYER_CODE: '请输入6位有效数字仙友码。',
  HAS_GAME_RECORDS: '该用户存在对局记录，为维护对局复盘与数据完整性不可删除。如需限制其访问可使用封禁功能。',
  USER_IN_ACTIVE_ROOM: '该用户当前正处于活跃房间中，请先将其移出房间再执行删除。',
  CANNOT_ADD_SELF: '不能添加自己为仙友。',
  ALREADY_FRIENDS: '你们已经是仙友了。',
  REQUEST_ALREADY_SENT: '已发送过好友请求，等待对方确认中。',
  REQUEST_NOT_FOUND: '未找到对应的好友申请。',
  PASSPHRASE_INVALID: '玩家 ID 或账号口令不正确，请核对后重试。',
  PASSPHRASE_WEAK: '口令≥8位，须含字母和数字，可使用符号；请避开易猜内容或控制字符。',
  PASSPHRASE_REUSE: '新口令不能与当前有效口令相同，请换一个。',
  PASSPHRASE_CHANGE_REQUIRED: '请先设置自己的私密口令，再继续使用游戏。',
  LOGIN_COOLDOWN: '口令尝试过于频繁，请稍后再试；也可联系管理员核实身份。',
  RATE_LIMITED: '操作过于频繁，请稍后再试。', NETWORK: '连接失败，请检查网络后重试。',
};
let expectedAccountUserId:string|undefined;
let accountGeneration=0;
export function setExpectedAccountUserId(id:string|undefined){if(expectedAccountUserId!==id)accountGeneration++;expectedAccountUserId=id;}
export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', options: { timeoutMs?: number;expectedUserId?:string|null } = {}): Promise<T> {
  const controller=new AbortController(); const timer=setTimeout(()=>controller.abort(),options.timeoutMs ?? 10_000);
  try {
    const expected=options.expectedUserId===null?undefined:options.expectedUserId??(path.startsWith('/sessions/')||(path==='/me'&&method==='GET')?undefined:expectedAccountUserId);
    const generation=accountGeneration;
    const response = await fetch(deployment.path(`api${path}`), { method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(method === 'GET' ? {} : { 'X-Avalon-Request': '1' }),...(expected?{'X-Avalon-User':expected}:{}) },
      body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin', signal:controller.signal });
    const data = await response.json();
    if(expected&&generation!==accountGeneration)throw Error('SESSION_IDENTITY_CHANGED');
    if (!response.ok) {
      if(data.error==='SESSION_IDENTITY_CHANGED'||data.error==='ACCOUNT_IDENTITY_CHANGED')announceAccountSessionChange();
      throw new Error(data.error ?? 'NETWORK');
    }
    return data;
  } finally {clearTimeout(timer);}

}
export const describe = (err: unknown) => errors[err instanceof Error ? err.message : 'NETWORK'] ?? '操作未完成，请稍后重试。';
