import type { Member, RoomView } from './index.js';

export function canTransferHost(room: RoomView, viewer: string, targetId: string) {
  return (room.phase === 'waiting' || room.phase === 'finished')
    && room.id !== 'practice-room' && room.id !== 'local-practice'
    && room.hostId === viewer && targetId !== viewer
    && room.members.some(member => member.id === targetId && member.online);
}

export function transferPrompt(member: Pick<Member, 'seat' | 'nickname'>, finished: boolean) {
  const action = finished ? '由新房主带大家返回等待房。' : '座位和准备状态保持不变。';
  return `将房主转交给 ${member.seat}号「${member.nickname}」？你将以普通玩家身份留在房间。${action}`;
}

// All clients learn the outcome from an authoritative snapshot, including
// recovery from an acknowledgement lost during a reconnect.
export function hostChangeNotice(previous: Pick<RoomView, 'id' | 'hostId'> | undefined, room: RoomView, viewer: string) {
  if (!previous || previous.id !== room.id || previous.hostId === room.hostId) return;
  if (viewer === room.hostId) return room.phase === 'finished' ? '你已成为房主，可带大家返回等待房。' : '你已成为房主。';
  const host = room.members.find(member => member.id === room.hostId);
  if (host) return `${host.seat}号「${host.nickname}」已成为房主。`;
}
