import { canTransferHost } from '../../../../packages/contracts/src/host-transfer.js';
import { joinInvitedRoom, type SwitchFrom } from '../../../../packages/contracts/src/room-join.js';
import { defaultSettings, type Command, type RoomView, type Settings, type User } from '@avalon/contracts';
import type { MiniGameApi } from '../net/api.js';
import type { MiniGameRoomConnection } from '../net/socket.js';
import type { ScreenModel } from '../ui/widgets.js';
import { isBrawlRoleEligible } from '@avalon/game-core';
import { preferenceModeInfo } from '../../../../packages/contracts/src/preference-mode.js';

export function commandId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
    const value = Math.floor(Math.random() * 16);
    return (char === 'x' ? value : (value & 3) | 8).toString(16);
  });
}

export class LobbyController {
  private room?: RoomView;
  private connection?: Pick<MiniGameRoomConnection, 'send'>;
  constructor(private readonly api: MiniGameApi, readonly user: User) {}
  setRoom(room: RoomView) { this.room = room; }
  setConnection(connection: Pick<MiniGameRoomConnection, 'send'>) { this.connection = connection; }

  async create(settings: Settings = defaultSettings, access: {dedicatedRoomId?:string;password?:string|null} = {}): Promise<RoomView> {
    const { room } = await this.api.request<{ room: RoomView }>('/rooms', { settings, ...access });
    this.room = room;
    return room;
  }
  async join(key: string, password?:string, switchFrom?:SwitchFrom): Promise<RoomView> {
    const { room } = await joinInvitedRoom(body => this.api.request('/rooms/join', body), key, password, switchFrom);
    this.room = room;
    return room;
  }
  async resume(): Promise<RoomView | undefined> {
    const { roomId } = await this.api.request<{ user: User; roomId: string | null }>('/me');
    if (!roomId) return undefined;
    try {
      const { room } = await this.api.request<{ room: RoomView }>(`/rooms/${roomId}`);
      this.room = room;
      return room;
    } catch (cause) {
      // The room can close or the seat can disappear between /me and the snapshot.
      if (cause instanceof Error && ['ROOM_NOT_FOUND','ROOM_CLOSED','FORBIDDEN'].includes(cause.message)) return undefined;
      throw cause;
    }
  }

  private send(type: Command['type'], payload: Command['payload']): boolean {
    if (!this.room || !this.connection) return false;
    return this.connection.send({ type, payload, commandId: commandId(), expectedVersion: this.room.version } as Command);
  }
  ready(value: boolean) { return this.send('setReady', { ready: value }); }
  start() { return this.room?.hostId === this.user.id && this.send('startGame', {}); }
  updateSettings(settings: Settings) { return this.room?.hostId === this.user.id && this.send('updateSettings', settings); }
  transferHost(userId: string) {
    return !!this.room && canTransferHost(this.room, this.user.id, userId) && this.send('transferHost', { userId });
  }
  kick(userId: string) { return this.room?.hostId === this.user.id && this.send('kickMember', { userId }); }
  leave() { return this.send('leaveRoom', {}); }
}

export function canChooseRoles(room: RoomView, userId: string): boolean {
  return false;
}

export function preferenceList(ids: readonly string[] | undefined, playerCount: number): string[] {
  return [...new Set(ids)].filter(id => isBrawlRoleEligible(id, playerCount)).slice(0, 5);
}

export function rolePreferenceScreen(room: RoomView, user: User, draft: string[]): ScreenModel {
  if (!canChooseRoles(room, user.id)) return lobbyScreen(room, user);
  return { title: '心仪选角', rows: [], web: {
    page: 'sheet', background: 'pavilion', backId: 'auxiliaryClose', underlay: lobbyScreen(room, user),
    document: { kind: 'preferences', modal: true, preferences: preferenceList(draft, room.settings.playerCount), settings: room.settings },
  } };
}

export function lobbyScreen(room: RoomView, user: User, status = ''): ScreenModel {
  const me = room.members.find(member => member.id === user.id);
  const {selfRolePreferences, ...publicRoom} = room;
  return { title: `房间 ${room.code}`, web: { page: 'table', room: publicRoom, user }, subtitle: `${room.settings.playerCount}人 · ${status}`, rows: [
    ...room.members.map(member => ({ id: `member:${member.id}`, text: `${member.seat}号 ${member.nickname} · ${member.ready ? '已准备' : '未准备'} · ${member.online ? '在线' : '离线'}` })),
    { id: 'ready', text: me?.ready ? '取消准备' : '准备' },
    ...(canChooseRoles(room,user.id) ? [{ id:'rolePreferences', text:'心仪选角 · '+preferenceModeInfo(room.settings.preferenceMode).label+' · '+preferenceList(selfRolePreferences, room.settings.playerCount).length+'/5' }] : []),
    ...(room.hostId === user.id ? [
      { id: 'start', text: '开始游戏' },
      { id: 'settings', text: '房间玩法设置' },
      ...(room.phase==='waiting'?[{id:'roomPassword',text:room.hasPassword?'修改或关闭房间密码':'设置房间密码'}]:[]),
      { id: 'presets', text: '保存或应用玩法预设' },
    ] : []),
    { id: 'share', text: '邀请微信好友' }, { id: 'friends', text: '邀请仙友入房' }, { id: 'chat', text: '房间聊天' },
    { id: 'web:open', text: '转到网页版' },
    { id: 'practice', text: `幻化分身试玩（${room.settings.playerCount}人局）` },
    { id: 'leave', text: '离开房间' },
  ] };
}

export const READY_REMINDER_DELAY_MS = 3000;

export function needsReadyReminder(room: RoomView, userId: string): boolean {
  return room.phase === 'waiting' && room.members.some(member => member.id === userId && !member.ready);
}

export function readyReminder(room: RoomView, userId: string): boolean {
  return room.phase === 'waiting' && room.members.length === room.settings.playerCount
    && room.members.some(member => member.id === userId && !member.ready)
    && room.members.every(member => member.id === userId || member.ready);
}
