import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const roster = z.object({
  players: z.array(z.object({
    id: z.string().min(1),
    seat: z.number().int().min(1).max(12),
    nickname: z.string().min(1).max(256),
  })).min(1).max(12),
});
const invalid = (): never => { throw new Error('INVALID_REPLAY_IDENTITY'); };
const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Rewrite one persisted game at a time. The caller must roll back if the roster is unusable. */
export function redactReplay(state: unknown, userId: string, eraseAccount: boolean, clearProfile = true): unknown {
  const parsed = roster.safeParse(state);
  if (!parsed.success) return invalid();
  const { players } = parsed.data;
  const ids = new Set(players.map(p => p.id));
  const seats = new Set(players.map(p => p.seat));
  const player = players.find(p => p.id === userId);
  if (!player || ids.size !== players.length || seats.size !== players.length) return invalid();
  const { seat: targetSeat, nickname } = player;
  const alias = eraseAccount ? '已注销' : '匿名仙友';
  const newId = eraseAccount ? randomUUID() : userId;
  const uniqueName = players.filter(p => p.nickname === nickname).length === 1;

  // Match whole labelled players so a nickname that itself resembles a seat label stays intact.
  const labels = new RegExp('(?<!\\d)(?:' + players.map(p =>
    '0?' + p.seat + '\\s*号(?:\\s*·)?\\s*' + escapePattern(p.nickname)).join('|') + ')', 'gu');
  const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(userId);
  function replaceId(value: string) {
    if (!eraseAccount) return value;
    if (value === userId) return newId;
    return uuid ? value.replaceAll(userId, newId) : value;
  }

  // Match actor/target/added/removed fields to their own sibling ID or seat, never to the
  // receipt's recipient. Some historical secret results carry only targetSeat + targetNickname.
  function ownsName(row: Record<string, unknown>, field: string, inheritedId?: string) {
    const prefix = field.slice(0, -'nickname'.length);
    const id = prefix ? row[prefix + 'Id'] : row.playerId ?? row.userId ?? row.id;
    const seat = row[prefix ? prefix + 'Seat' : 'seat'];
    if (id !== undefined && id !== null) return id === userId;
    if (seat !== undefined) return seat === targetSeat && row[field] === nickname;
    if (inheritedId !== undefined) return inheritedId === userId && row[field] === nickname;
    return uniqueName && row[field] === nickname;
  }

  function visit(value: unknown, inheritedId?: string): unknown {
    if (typeof value === 'string') {
      return replaceId(value.replace(labels, label => Number.parseInt(label, 10) === targetSeat
        ? label.slice(0, -nickname.length) + alias : label));
    }
    if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
    if (Array.isArray(value)) return value.map(item => visit(item, inheritedId));
    if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return invalid();
    const row = value as Record<string, unknown>;
    const entries: [string, unknown][] = [];
    for (const [key, item] of Object.entries(row)) {
      const personal = (row.playerId ?? row.userId ?? row.id ?? inheritedId) === userId;
      if (personal && eraseAccount && ['playerCode','openid','unionid','wechatOpenid','wechatUnionid'].includes(key)) continue;
      if (personal && clearProfile && ['avatar','avatarUrl','wechatAvatarUrl'].includes(key)) continue;
      if (personal && clearProfile && (key==='preferences'||(eraseAccount && key==='recentRoles')) && Array.isArray(item)) {
        entries.push([key,[]]);continue;
      }
      if (personal && clearProfile && key==='weights' && 'preferences' in row) {
        entries.push([key,{}]);continue;
      }
      const nextKey = replaceId(key);
      if (nextKey !== key && Object.hasOwn(row, nextKey)) return invalid();
      if (typeof item === 'string' && (key === 'nickname' || key.endsWith('Nickname'))) {
        entries.push([nextKey, ownsName(row, key, inheritedId) ? alias : item]);
      } else {
        entries.push([nextKey, visit(item, ids.has(key) ? key : inheritedId)]);
      }
    }
    return Object.fromEntries(entries);
  }

  return visit(state);
}
