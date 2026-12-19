import { createHash, createHmac, randomBytes } from 'node:crypto';
import { exchangeWechatCode, type WechatConfig } from './wechat-auth.js';
import { DomainError } from './store.js';

// WeChat native VoIP supports at most ten members, independently of game capacity.
export async function issueWechatVoiceTicket(
  userId: string, roomId: string, code: string, config: WechatConfig,
  lookup: (userId: string, roomId: string) => Promise<{ openid?: string | null; playerCount: number }>,
  fetcher: typeof fetch = fetch,
  onIssued?: (openid: string, nonceStr: string) => void,
) {
  const member = await lookup(userId, roomId);
  if (member.playerCount > 10) throw new DomainError('WECHAT_VOICE_LIMIT', 409);
  if (!member.openid) throw new DomainError('WECHAT_VOICE_IDENTITY', 403);
  const identity = await exchangeWechatCode(code, config, fetcher, true);
  if (identity.openid !== member.openid) throw new DomainError('WECHAT_VOICE_IDENTITY', 403);
  if (!identity.sessionKey) throw new DomainError('WECHAT_VOICE_SESSION', 503);
  // Membership may have changed while the code exchange was in flight.
  const current = await lookup(userId, roomId);
  if (current.playerCount > 10) throw new DomainError('WECHAT_VOICE_LIMIT', 409);
  if (current.openid !== identity.openid) throw new DomainError('WECHAT_VOICE_IDENTITY', 403);
  const groupId = `avalon-${roomId}`, nonceStr = randomBytes(24).toString('hex');
  const timeStamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', identity.sessionKey)
    .update([config.appId, groupId, nonceStr, String(timeStamp)].sort().join('')).digest('hex');
  onIssued?.(identity.openid, nonceStr);
  return { groupId, nonceStr, timeStamp, signature };
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
type VoicePresence = {
  proof: string;
  roomId: string;
  identity: string;
  expiresAt: number;
  observed?: { peers: Set<string>; until: number };
};

// One active server owns a room. Keep only short-lived, room-scoped digests in
// memory. Issuing a ticket alone never makes someone visible to another caller.
export class WechatVoicePresence {
  private readonly calls = new Map<string, VoicePresence>();
  constructor(private readonly now: () => number = Date.now) {}

  issue(userId: string, roomId: string, token: string, openid: string, nonceStr: string) {
    this.calls.set(userId, {
      roomId, proof: digest(token + ':' + nonceStr), identity: digest(roomId + ':' + openid),
      expiresAt: this.now() + 60_000,
    });
  }

  resolve(userId: string, roomId: string, token: string, members: {id: string}[],
          input: {nonceStr: string; openIdList: string[]; leave?: boolean}) {
    const caller = this.calls.get(userId);
    const now = this.now();
    if (!caller || caller.roomId !== roomId || caller.expiresAt <= now ||
        caller.proof !== digest(token + ':' + input.nonceStr)) {
      throw new DomainError('WECHAT_VOICE_IDENTITY', 403);
    }
    if (input.leave) {
      this.calls.delete(userId);
      return [];
    }
    const observed = input.openIdList.map(openid => digest(roomId + ':' + openid));
    caller.observed = { peers: new Set(observed), until: now + 120_000 };
    // A suspended client can renew its own mapping on foreground without
    // advertising other members while suspended or requesting another ticket.
    caller.expiresAt = now + 15 * 60_000;
    const matches = new Map<string, string>();
    for (const {id} of members) {
      const peer = this.calls.get(id);
      // A caller-supplied list is not authoritative. Require reciprocal
      // observations from independently authenticated calls in this room.
      if (peer?.roomId === roomId && peer.observed && peer.observed.until > now &&
          peer.observed.peers.has(caller.identity)) {
        matches.set(peer.identity, id);
      }
    }
    return observed.map(identity => matches.get(identity) ?? null);
  }

  forget(userId:string) { this.calls.delete(userId); }

  expire() {
    const now = this.now();
    for (const [id, call] of this.calls) {
      if (call.expiresAt <= now) this.calls.delete(id);
      else if (call.observed && call.observed.until <= now) call.observed = undefined;
    }
  }
}
