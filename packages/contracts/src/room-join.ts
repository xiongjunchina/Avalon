import type { RoomView } from './index.js';

export type SwitchFrom = { id: string; confirmed: boolean };
type JoinPayload = { key: string; password?: string; switchFrom?: SwitchFrom };
type Joined = { room: RoomView };

// Older servers strictly reject unknown keys. The ordinary join is safe to retry:
// it cannot remove a seat and succeeds if the old seat has already expired.
export async function joinInvitedRoom(
  post: (payload: JoinPayload) => Promise<Joined>,
  key: string, password?: string, switchFrom?: SwitchFrom,
): Promise<Joined> {
  const body = { key: key.trim(), ...(password ? { password } : {}) };
  if (!switchFrom) return post(body);
  try {
    return await post({ ...body, switchFrom });
  } catch (cause) {
    if (!(cause instanceof Error) || cause.message !== 'INVALID_INPUT') throw cause;
    try {
      return await post(body);
    } catch (retry) {
      if (retry instanceof Error && retry.message === 'ALREADY_IN_ROOM') throw Error('ROOM_SWITCH_UNAVAILABLE');
      throw retry;
    }
  }
}

// A friend knows the table number and session ID, not the password-bypassing
// share token. Binding both preserves that distinction after number reuse.
export function friendRoomKey(code:string, roomId:string) {
  return code+'@'+roomId;
}

export function shareRoomKey(room:Pick<RoomView,'code'|'id'|'inviteKey'>) {
  return room.inviteKey || friendRoomKey(room.code,room.id);
}

// Numeric-only legacy links cannot identify the original session. Plain manual
// room number input is deliberately handled by the caller, outside this path.
export function invitationKey(value:string|null|undefined) {
  const key=value?.trim() ?? '';
  return /^\d{6}$/.test(key) ? '' : key;
}
