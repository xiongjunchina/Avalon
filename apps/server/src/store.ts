import { createHash, randomBytes, randomUUID, randomInt } from 'node:crypto';
import { hashSecret, verifySecret, newRecoveryCode } from './access-secrets.js';
import { validatePassphrase } from './passphrases.js';
import { allocateRoomCode } from './room-codes.js';
import { allocatePlayerCode } from './player-codes.js';
import { secureRandomBelow } from './secure-random.js';
import { advanceExpiredSpeech, createGame, transition, projectGame, isEnded, finish, RuleError, ROLE_CONFIG, isBrawlRoleEligible, type GameState } from '@avalon/game-core';
import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';
import { normalizeRoomSettings, defaultSettings, looksLikeRoomNumber, type Command, type RoomView, type Settings, type User, type ServerMessage, type Role } from '@avalon/contracts';

export class DomainError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}
export const SESSION_MS = 30 * 86400_000;
export const GRACE_MS = 60_000;
const MAINTENANCE_BATCH = 100;
export const DEAL_MS = 5_000;
const LEASE_MS = 45_000;
export const digest = (token: string) => createHash('sha256').update(token).digest('hex');
type RoomRow = { dedicated_room_id?: string | null; password_hash?: string | null; id: string; code: string; invite: string; host_id: string; settings: RoomView['settings'];
  version: number; accepting_new_members: boolean; phase: RoomView['phase'] | 'closed'; offline_since: Date | null; recycle_at: Date | null; current_game_id: string | null };
type MemberRow = { user_id: string; nickname: string; avatar: User['avatar']; avatar_url?: string | null; wechat_avatar_url?: string | null; player_code?: string | null;
seat: number; ready: boolean;
  connection_id: string | null; last_seen_at: Date; disconnected_at: Date | null; joined_at: Date; join_order: string; role_preferences?: string[] };
// Private persistence metadata, never projected to a client. Only a consecutive
// run of ballots for this exact proposal can share a room version.
type StoredGame = GameState & {
  ballotWindow?: { phase: 'team_vote' | 'mission'; round: number; firstVersion: number; lastVersion: number };
};
type SessionAccess = { is_banned?: boolean | null; must_change_passphrase?: boolean };
// Re-check saved wishes when the host changes room size, without rewriting the saved list.
export function eligiblePreferences(settings: Settings, wishes: string[]): string[] {
  if (settings.brawlModeEnabled) {
    return wishes.filter(id => isBrawlRoleEligible(id, settings.playerCount)).slice(0, 5);
  }
  const roles = ROLE_CONFIG[settings.playerCount] ?? [];
  return wishes.filter(id => roles.includes(id as Role)).slice(0, 3);
}

function sessionError(user: SessionAccess | undefined, allowPending = false) {
  if (!user) return new DomainError('UNAUTHENTICATED', 401);
  if (user.is_banned) return new DomainError('USER_BANNED', 403);
  if (user.must_change_passphrase && !allowPending) return new DomainError('PASSPHRASE_CHANGE_REQUIRED', 403);
}
export class PostgresStore {
  private restartGraceUntil = 0;
  constructor(public pool: Pool, public now: () => number = Date.now) {}
  private date() { return new Date(this.now()); }
  async tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    let client: PoolClient | undefined;
    try {
      client = await this.pool.connect(); await client.query('BEGIN');
      const result = await fn(client); await client.query('COMMIT'); return result;
    } catch (err) {
      await client?.query('ROLLBACK').catch(() => {});
      if (err instanceof DomainError) throw err;
      if (err instanceof RuleError) throw new DomainError(err.message, 409);
      throw new DomainError('SERVICE_UNAVAILABLE', 503);
    } finally { client?.release(); }
  }
  private async lock(c: PoolClient, id: string) {
    const r = await c.query<RoomRow>('SELECT * FROM rooms WHERE id=$1 FOR UPDATE', [id]);
    if (!r.rows[0]) throw new DomainError('ROOM_NOT_FOUND', 404);
    return r.rows[0];
  }
  private async members(c: PoolClient, id: string) {
    return (await c.query<MemberRow>(`SELECT m.*,u.nickname,u.avatar,u.avatar_url,u.wechat_avatar_url,u.player_code FROM room_members m JOIN users u ON u.id=m.user_id
      WHERE room_id=$1 ORDER BY joined_at,join_order`, [id])).rows;
  }
  private async viewSource(c: PoolClient, r: RoomRow, members: MemberRow[]) {
    const game = await this.game(c,r);
    const dedicatedName = r.dedicated_room_id ? (await c.query('SELECT name FROM dedicated_rooms WHERE id=$1', [r.dedicated_room_id])).rows[0]?.name : undefined;
    return { r, members, game, dedicatedName };
  }
  private async view(c: PoolClient, r: RoomRow, members: MemberRow[], userId?: string): Promise<RoomView> {
    return this.projectRoom(await this.viewSource(c,r,members), userId);
  }
  private projectRoom({ r, members, game, dedicatedName }: Awaited<ReturnType<PostgresStore['viewSource']>>, userId?: string): RoomView {
    const selfMember = userId ? members.find(m => m.user_id === userId) : undefined;
    const wishes = selfMember?.role_preferences;
    const selfPreferences = wishes && r.phase === 'waiting' && r.settings.brawlModeEnabled
      ? eligiblePreferences(r.settings, wishes) : wishes;
    return { id: r.id, code: r.code, hostId: r.host_id, version: r.version, settings: r.settings,
      ...(userId ? { viewerId: userId } : {}),
      hasPassword: Boolean(r.password_hash), inviteKey: r.invite,
      ...(r.dedicated_room_id ? { dedicatedRoomId: r.dedicated_room_id, dedicatedRoomName: dedicatedName } : {}),
      serverTime: this.date().toISOString(),
      phase: r.phase === 'closed' ? 'waiting' : r.phase, acceptingNewMembers: r.accepting_new_members,
      ...(r.settings.rolePreferenceEnabled && selfPreferences ? {
        selfRolePreferences: selfPreferences,
      } : {}),
      ...(game ? { game: projectGame(game,userId) } : {}),
      members: members.map(m => ({
        id: m.user_id,
        nickname: m.nickname,
        avatar: m.avatar,
        ...(m.avatar_url ? { avatarUrl: m.avatar_url } : {}),
        ...(m.wechat_avatar_url ? { wechatAvatarUrl: m.wechat_avatar_url } : {}),
        ...(m.player_code ? { playerCode: m.player_code } : {}),
        seat: m.seat,
        ready: m.ready,
        online: m.connection_id !== null,
        ...(r.settings.rolePreferenceEnabled && (r.settings.brawlModeEnabled
          ? m.user_id === userId && selfPreferences?.length : m.role_preferences?.length) ? {
          hasRolePreference: true,
        } : {}),
      })).sort((a,b) => a.seat-b.seat) };
  }
  private open(r: RoomRow) { if (r.phase === 'closed') throw new DomainError('ROOM_CLOSED', 410); }
  private async assertMember(c: PoolClient, r: RoomRow, userId: string) {
    this.open(r);
    const members = await this.members(c, r.id);
    if (!members.some(m => m.user_id === userId)) throw new DomainError('FORBIDDEN', 403);
    return members;
  }
  async health() { return this.tx(async c => { await c.query('SELECT 1'); }); }
  async createGuest(nickname: string, options: {registrationId?:string;roomKey?:string} = {}) {
    let user: User = { id: randomUUID(), nickname, avatar:'leaf', hasPassphrase:false, mustChangePassphrase:false };
    const token = randomBytes(32).toString('base64url');
    return this.tx(async c => {
      let recoveryCode: string | undefined;
      let newlyCreated = false;
      if(options.registrationId){
        await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`guest:${options.registrationId}`]);
        const existing=(await c.query<{id:string;nickname:string;avatar:User['avatar'];avatar_url:string|null;wechat_avatar_url:string|null;player_code:string;is_banned:boolean|null;vip_until:Date|null}>(
          `SELECT u.id,u.nickname,u.avatar,u.avatar_url,u.wechat_avatar_url,u.player_code,m.is_banned,m.vip_until
           FROM users u LEFT JOIN user_memberships m ON m.user_id=u.id WHERE u.guest_registration_id=$1 FOR SHARE OF u`,[options.registrationId])).rows[0];
        if(existing){
          if(existing.is_banned)throw new DomainError('USER_BANNED',403);
          user={id:existing.id,nickname:existing.nickname,avatar:existing.avatar,playerCode:existing.player_code,
            ...(existing.avatar_url?{avatarUrl:existing.avatar_url}:{}),...(existing.wechat_avatar_url?{wechatAvatarUrl:existing.wechat_avatar_url}:{}),
            isVip:Boolean(existing.vip_until&&existing.vip_until.getTime()>this.now()),...(existing.vip_until?{vipUntil:existing.vip_until.toISOString()}:{})};
        }
      }
      if(!user.playerCode){
        if(looksLikeRoomNumber(nickname))throw new DomainError('NICKNAME_LOOKS_LIKE_ROOM_CODE');
        if(options.roomKey){
          // Only a valid invite or an unprotected room code may reveal a name collision.
          const duplicate=await c.query(`SELECT 1 FROM rooms r JOIN room_members rm ON rm.room_id=r.id JOIN users u ON u.id=rm.user_id
            WHERE r.phase<>'closed' AND (r.invite=$1 OR (r.code=$2 AND r.password_hash IS NULL)) AND u.nickname=$3 LIMIT 1`,
            [options.roomKey,options.roomKey.toUpperCase(),nickname]);
          if(duplicate.rowCount)throw new DomainError('NICKNAME_ALREADY_IN_ROOM',409);
        }
        user.playerCode = await allocatePlayerCode(c);
        recoveryCode = newRecoveryCode();
        await c.query('INSERT INTO users(id,nickname,created_at,player_code,guest_registration_id,recovery_hash) VALUES($1,$2,$3,$4,$5,$6)',
          [user.id,nickname,this.date(),user.playerCode,options.registrationId??null,await hashSecret(recoveryCode)]);
        newlyCreated = true;
      }
      await c.query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)', [digest(token),user.id,new Date(this.now()+SESSION_MS)]);
      // A registration retry may restore its session, but never rotates an existing key.
      return { user, token, newlyCreated, ...(recoveryCode ? { recoveryCode } : {}) };
    });
  }
  async switchAccount(playerCode: string, expectedUserId?: string, sourceToken?: string, recoveryCode?: string, passphrase?: string): Promise<{ user: User; token: string }> {
    const token = randomBytes(32).toString('base64url');
    return this.tx(async c => {
      const u = (await c.query<{
        id: string;
        nickname: string;
        avatar: User['avatar'];
        avatar_url?: string | null;
        wechat_avatar_url?: string | null;
        player_code: string;
        recovery_hash: string | null;
        has_passphrase?: boolean; must_change_passphrase?: boolean;
        is_banned?: boolean | null;
        vip_until?: Date | null;
      }>(
        `SELECT u.id, u.nickname, u.avatar, u.avatar_url, u.wechat_avatar_url, u.player_code, u.recovery_hash, u.has_passphrase, u.must_change_passphrase,
                m.is_banned, m.vip_until
         FROM users u
         LEFT JOIN user_memberships m ON m.user_id = u.id
         WHERE u.player_code = $1 FOR SHARE OF u`,
        [playerCode]
      )).rows[0];

      if (!u) throw new DomainError('USER_NOT_FOUND', 404);
      if (expectedUserId && expectedUserId !== u.id) throw new DomainError('ACCOUNT_CODE_CHANGED', 409);
      if (u.is_banned) throw new DomainError('USER_BANNED', 403);

      const source = sourceToken ? (await c.query<{user_id:string}>(
        'SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>$2 FOR SHARE', [digest(sourceToken),this.date()])).rows[0] : undefined;
      // If the user supplies a key, it must really be verified before a client
      // can save it. A same-account cookie only substitutes for an absent key.
      if (passphrase !== undefined) {
        // New clients can enter a surviving legacy key manually without storing it.
        if (!await verifySecret(passphrase,u.recovery_hash)) throw new DomainError('PASSPHRASE_INVALID',403);
      } else if (recoveryCode) {
        // Old clients persist recoveryCode in their remembered-account cache;
        // never let them treat a user's chosen passphrase as a cacheable key.
        if (u.has_passphrase || !await verifySecret(recoveryCode,u.recovery_hash)) throw new DomainError('ACCOUNT_RECOVERY_INVALID',403);
      }else if(source?.user_id!==u.id)throw new DomainError('ACCOUNT_RECOVERY_REQUIRED',403);

      await c.query('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES($1, $2, $3)', [
        digest(token),
        u.id,
        new Date(this.now() + SESSION_MS),
      ]);
      // The current operator's verified identity follows the session, never the target account.
      if(sourceToken)await c.query(`UPDATE sessions target SET wechat_actor_openid=source.wechat_actor_openid,
        wechat_actor_verified_at=source.wechat_actor_verified_at FROM sessions source
        WHERE target.token_hash=$1 AND source.token_hash=$2 AND source.expires_at>$3`,[digest(token),digest(sourceToken),this.date()]);

      const isVip = Boolean(u.vip_until && u.vip_until.getTime() > this.now());
      const user: User = {
        id: u.id,
        nickname: u.nickname,
        avatar: u.avatar || 'leaf',
        ...(u.avatar_url ? { avatarUrl: u.avatar_url } : {}),
        ...(u.wechat_avatar_url ? { wechatAvatarUrl: u.wechat_avatar_url } : {}),
        playerCode: u.player_code,
        hasPassphrase:Boolean(u.has_passphrase), mustChangePassphrase:Boolean(u.must_change_passphrase),
        isVip,
        ...(u.vip_until ? { vipUntil: u.vip_until.toISOString() } : {}),
      };
      return { user, token };
    });
  }
  async replaceRecoveryCode(userId: string, currentToken: string): Promise<{userId:string;recoveryCode:string}> {
    return this.tx(async c => {
      // Every credential-based session mint takes this user's SHARE lock first;
      // serialize replacement before taking a fresh snapshot of all sessions.
      const account=(await c.query<{must_change_passphrase:boolean}>('SELECT id,must_change_passphrase FROM users WHERE id=$1 FOR NO KEY UPDATE',[userId])).rows[0];
      if(account?.must_change_passphrase)throw new DomainError('PASSPHRASE_CHANGE_REQUIRED',403);
      const session=(await c.query<{user_id:string}>(
        'SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>$2 FOR UPDATE',[digest(currentToken),this.date()])).rows[0];
      if (!session) throw new DomainError('UNAUTHENTICATED',401);
      if (session.user_id!==userId) throw new DomainError('SESSION_IDENTITY_CHANGED',409);
      const recoveryCode=newRecoveryCode();
      // A registration retry nonce also restores a session: retire it together
      // with the old key so a captured pre-rotation request cannot sign back in.
      await c.query('UPDATE users SET recovery_hash=$2,guest_registration_id=NULL,has_passphrase=false WHERE id=$1',[userId,await hashSecret(recoveryCode)]);
      await c.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2',[userId,digest(currentToken)]);
      return {userId,recoveryCode};
    });
  }

  async setPassphrase(userId:string,currentToken:string,passphrase:string):Promise<User> {
    return this.tx(async c=>{
      const u=(await c.query<{id:string;player_code:string;recovery_hash:string|null;must_change_passphrase:boolean}>(
        'SELECT id,player_code,recovery_hash,must_change_passphrase FROM users WHERE id=$1 FOR NO KEY UPDATE',[userId])).rows[0];
      if(!u)throw new DomainError('UNAUTHENTICATED',401);
      const source=(await c.query<{user_id:string}>('SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>$2 FOR UPDATE',[digest(currentToken),this.date()])).rows[0];
      if(!source)throw new DomainError('UNAUTHENTICATED',401);
      if(source.user_id!==userId)throw new DomainError('SESSION_IDENTITY_CHANGED',409);
      validatePassphrase(passphrase,u.player_code);
      if(u.must_change_passphrase&&await verifySecret(passphrase,u.recovery_hash))throw new DomainError('PASSPHRASE_REUSE',400);
      await c.query('UPDATE users SET recovery_hash=$2,guest_registration_id=NULL,has_passphrase=true,must_change_passphrase=false WHERE id=$1',[userId,await hashSecret(passphrase)]);
      await c.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2',[userId,digest(currentToken)]);
      await c.query("INSERT INTO account_security_audit(id,user_id,action,actor) VALUES($1,$2,'self_passphrase','self')",[randomUUID(),userId]);
      return this.sessionUser(c,userId);
    });
  }
  async setTemporaryPassphrase(userId:string,expectedPlayerCode:string,passphrase:string) {
    return this.tx(async c=>{
      const u=(await c.query<{id:string;player_code:string;recovery_hash:string|null}>('SELECT id,player_code,recovery_hash FROM users WHERE id=$1 FOR NO KEY UPDATE',[userId])).rows[0];
      if(!u)throw new DomainError('USER_NOT_FOUND',404);
      if(u.player_code!==expectedPlayerCode)throw new DomainError('ACCOUNT_CODE_CHANGED',409);
      validatePassphrase(passphrase,u.player_code);
      if(await verifySecret(passphrase,u.recovery_hash))throw new DomainError('PASSPHRASE_REUSE',400);
      await c.query('UPDATE users SET recovery_hash=$2,guest_registration_id=NULL,has_passphrase=true,must_change_passphrase=true WHERE id=$1',[userId,await hashSecret(passphrase)]);
      await c.query('DELETE FROM sessions WHERE user_id=$1',[userId]);
      await c.query("INSERT INTO account_security_audit(id,user_id,action,actor) VALUES($1,$2,'admin_temporary_passphrase','admin')",[randomUUID(),userId]);
      return {ok:true as const,userId,playerCode:u.player_code,mustChangePassphrase:true as const};
    });
  }
  async loginWechat(input: {
    openid: string;
    unionid?: string;
    nickname?: string;
    avatarUrl?: string;
  }, registrationApproved = false): Promise<{ user: User; token: string; newlyCreated: boolean }> {
    const token = randomBytes(32).toString('base64url');
    return this.tx(async c => {
      // Serialize concurrent first logins for this WeChat identity before allocating a player ID.
      if (registrationApproved) await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`wechat:${input.openid}`]);
      let newlyCreated = false;
      let u = (await c.query<{
        id: string;
        nickname: string;
        avatar: User['avatar'];
        avatar_url?: string | null;
        wechat_avatar_url?: string | null;
        player_code: string;
        has_passphrase?: boolean; must_change_passphrase?: boolean;
        is_banned?: boolean | null;
        vip_until?: Date | null;
      }>(
        `SELECT u.id, u.nickname, u.avatar, u.avatar_url, u.wechat_avatar_url, u.player_code, u.has_passphrase, u.must_change_passphrase,
                m.is_banned, m.vip_until
         FROM users u
         LEFT JOIN user_memberships m ON m.user_id = u.id
         WHERE u.wechat_openid = $1 FOR SHARE OF u`,
        [input.openid]
      )).rows[0];

      if (!u) {
        if (!registrationApproved) throw new DomainError('WECHAT_REGISTRATION_REQUIRED', 403);
        const playerCode = await allocatePlayerCode(c);
        const userId = randomUUID();
        const nickname = input.nickname?.trim() || `微信仙友${playerCode.slice(-4)}`;
        await c.query(
          `INSERT INTO users(id, nickname, created_at, player_code, wechat_openid, wechat_unionid, wechat_avatar_url)
           VALUES($1, $2, $3, $4, $5, $6, $7)`,
          [userId, nickname, this.date(), playerCode, input.openid, input.unionid ?? null, input.avatarUrl ?? null]
        );
        newlyCreated = true;
        u = {
          id: userId,
          nickname,
          avatar: 'leaf',
          avatar_url: null,
          wechat_avatar_url: input.avatarUrl ?? null,
          player_code: playerCode,
          is_banned: false,
          vip_until: null,
        };
      } else if (u.is_banned) {
        throw new DomainError('USER_BANNED', 403);
      }

      await c.query('INSERT INTO sessions(token_hash, user_id, expires_at,wechat_actor_openid,wechat_actor_verified_at) VALUES($1, $2, $3,$4,$5)', [
        digest(token),
        u.id,
        new Date(this.now() + SESSION_MS),
        input.openid,
        this.date(),
      ]);

      const isVip = Boolean(u.vip_until && u.vip_until.getTime() > this.now());
      const user: User = {
        id: u.id,
        nickname: u.nickname,
        avatar: u.avatar || 'leaf',
        ...(u.avatar_url ? { avatarUrl: u.avatar_url } : {}),
        ...(u.wechat_avatar_url ? { wechatAvatarUrl: u.wechat_avatar_url } : {}),
        playerCode: u.player_code,
        hasPassphrase:Boolean(u.has_passphrase), mustChangePassphrase:Boolean(u.must_change_passphrase),
        isVip,
        ...(u.vip_until ? { vipUntil: u.vip_until.toISOString() } : {}),
      };
      return { user, token, newlyCreated };
    });
  }
  async authenticate(token?: string, renew = false, allowPending = false): Promise<User> {
    if (!token) throw new DomainError('UNAUTHENTICATED', 401);
    return this.tx(async c => {
      const result = renew
        ? await c.query(`UPDATE sessions SET expires_at=$2 WHERE token_hash=$1 AND expires_at>$3 RETURNING user_id`, [digest(token),new Date(this.now()+SESSION_MS),this.date()])
        : await c.query('SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>$2', [digest(token),this.date()]);
      if (!result.rows[0]) throw new DomainError('UNAUTHENTICATED', 401);
      return this.sessionUser(c,result.rows[0].user_id,allowPending);
    });
  }
  private async sessionUser(c: PoolClient, userId: string, allowPending = false): Promise<User> {
    const u = (await c.query<{
      id: string;
      nickname: string;
      avatar: User['avatar'];
      avatar_url?: string | null;
      wechat_avatar_url?: string | null;
      player_code?: string | null;
      has_passphrase?: boolean; must_change_passphrase?: boolean;
      is_banned?: boolean | null;
      vip_until?: Date | null;
    }>(
      `SELECT u.id, u.nickname, u.avatar, u.avatar_url, u.wechat_avatar_url, u.player_code, u.has_passphrase, u.must_change_passphrase,
              m.is_banned, m.vip_until
       FROM users u
       LEFT JOIN user_memberships m ON m.user_id = u.id
       WHERE u.id=$1`,
      [userId]
    )).rows[0];
    const error = sessionError(u, allowPending);
    if (error) throw error;
    const isVip = Boolean(u.vip_until && u.vip_until.getTime() > this.now());
    return {
      id: u.id,
      nickname: u.nickname,
      avatar: u.avatar,
      ...(u.avatar_url ? { avatarUrl: u.avatar_url } : {}),
      ...(u.wechat_avatar_url ? { wechatAvatarUrl: u.wechat_avatar_url } : {}),
      ...(u.player_code ? { playerCode: u.player_code } : {}),
      hasPassphrase:Boolean(u.has_passphrase), mustChangePassphrase:Boolean(u.must_change_passphrase),
      isVip,
      ...(u.vip_until ? { vipUntil: u.vip_until.toISOString() } : {}),
    };
  }
  async createWebHandoffSession(sourceToken: string, userId: string, roomId?: string): Promise<{user:User;token:string}> {
    return this.tx(async c=>{
      // Match recovery login and replacement lock order. Otherwise a handoff
      // can commit a new session outside a concurrently started DELETE snapshot.
      await c.query('SELECT id FROM users WHERE id=$1 FOR SHARE',[userId]);
      // Lock the source session until the new session is committed, including against logout.
      const source=await c.query('SELECT user_id FROM sessions WHERE token_hash=$1 AND expires_at>$2 FOR SHARE',[digest(sourceToken),this.date()]);
      if(source.rows[0]?.user_id!==userId)throw new DomainError('HANDOFF_EXPIRED',401);
      if(roomId){
        const room=(await c.query<RoomRow>('SELECT * FROM rooms WHERE id=$1 FOR SHARE',[roomId])).rows[0];
        const member=room&&room.phase!=='closed'&&(await c.query('SELECT 1 FROM room_members WHERE room_id=$1 AND user_id=$2 FOR SHARE',[roomId,userId])).rowCount;
        if(!member)throw new DomainError('HANDOFF_ROOM_CHANGED',409);
      }
      const user=await this.sessionUser(c,userId);
      const token=randomBytes(32).toString('base64url');
      await c.query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)',[digest(token),userId,new Date(this.now()+SESSION_MS)]);
      await c.query(`UPDATE sessions target SET wechat_actor_openid=source.wechat_actor_openid,
        wechat_actor_verified_at=source.wechat_actor_verified_at FROM sessions source
        WHERE target.token_hash=$1 AND source.token_hash=$2`,[digest(token),digest(sourceToken)]);
      return {user,token};
    });
  }
  async revokeSession(token: string): Promise<void> {
    await this.tx(async client => { await client.query('DELETE FROM sessions WHERE token_hash=$1', [digest(token)]); });
  }
  async currentRoom(userId: string) {
    return this.tx(async c => (await c.query('SELECT room_id FROM room_members WHERE user_id=$1', [userId])).rows[0]?.room_id ?? null);
  }
  async createRoom(user: User, initialSettings?: Settings, access: { dedicatedRoomId?: string; password?: string | null } = {}) {
    const customHash = access.password ? await hashSecret(access.password) : null;
    return this.tx(async c => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext('avalon:room-codes'))");
      await c.query('SELECT id FROM users WHERE id=$1 FOR NO KEY UPDATE', [user.id]);
      if ((await c.query('SELECT 1 FROM room_members WHERE user_id=$1', [user.id])).rowCount) throw new DomainError('ALREADY_IN_ROOM', 409);
      const dedicated = access.dedicatedRoomId ? (await c.query('SELECT * FROM dedicated_rooms WHERE id=$1 FOR UPDATE', [access.dedicatedRoomId])).rows[0] : undefined;
      if (access.dedicatedRoomId && (!dedicated || dedicated.manager_id !== user.id)) throw new DomainError('FORBIDDEN', 403);
      if (dedicated && (await c.query("SELECT 1 FROM rooms WHERE dedicated_room_id=$1 AND phase<>'closed'", [dedicated.id])).rowCount) throw new DomainError('DEDICATED_ROOM_ACTIVE', 409);
      const id = randomUUID(), invite = randomBytes(24).toString('base64url');
      const code = dedicated?.code ?? await allocateRoomCode(c,this.date());
      if (!code) throw new DomainError('SERVICE_UNAVAILABLE',503);
      const passwordHash = access.password === undefined ? dedicated?.password_hash ?? null : customHash;
      if (dedicated && access.password !== undefined) await c.query('UPDATE dedicated_rooms SET password_hash=$2, updated_at=$3 WHERE id=$1', [dedicated.id,passwordHash,this.date()]);
      await c.query(`INSERT INTO rooms(id,code,invite,host_id,settings,offline_since,created_at,dedicated_room_id,password_hash) VALUES($1,$2,$3,$4,$5,$6,$6,$7,$8)`, [id,code,invite,user.id,normalizeRoomSettings(initialSettings??dedicated?.settings??defaultSettings),this.date(),dedicated?.id ?? null,passwordHash]);
      await this.addMember(c,id,user.id,1);
      return this.view(c,await this.lock(c,id),await this.members(c,id),user.id);
    });
  }
  async updateRoomPassword(userId: string, roomId: string, password: string | null, expectedVersion: number) {
    const encoded = password ? await hashSecret(password) : null;
    return this.tx(async c => {
      await c.query("SELECT pg_advisory_xact_lock(hashtext('avalon:room-codes'))");
      const r = await this.lock(c,roomId);
      this.open(r);
      if (r.host_id !== userId) throw new DomainError('FORBIDDEN',403);
      if (r.phase !== 'waiting') throw new DomainError('GAME_IN_PROGRESS',409);
      if (r.version !== expectedVersion) throw new DomainError('VERSION_CONFLICT',409);
      await c.query('UPDATE rooms SET password_hash=$2,invite=$3,version=version+1 WHERE id=$1',[roomId,encoded,randomBytes(24).toString('base64url')]);
      if (r.dedicated_room_id) await c.query('UPDATE dedicated_rooms SET password_hash=$2,updated_at=$3 WHERE id=$1 AND manager_id=$4',[r.dedicated_room_id,encoded,this.date(),userId]);
      return this.view(c,await this.lock(c,roomId),await this.members(c,roomId),userId);
    });
  }
  private async addMember(c: PoolClient, roomId: string, userId: string, seat: number) {
    await c.query(`INSERT INTO room_members(room_id,user_id,seat,joined_at,last_seen_at,disconnected_at) VALUES($1,$2,$3,$4,$4,$4)`, [roomId,userId,seat,this.date()]);
  }
  private async removeLeavingMember(c: PoolClient, r: RoomRow, members: MemberRow[], userId: string) {
    if (r.phase === 'playing') throw new DomainError('GAME_IN_PROGRESS',409);
    await c.query('DELETE FROM room_members WHERE room_id=$1 AND user_id=$2',[r.id,userId]);
    const remaining=members.filter(m=>m.user_id!==userId);
    if (!remaining.length) return this.closeRoom(c,r.id);
    if (r.host_id===userId) await c.query('UPDATE rooms SET host_id=$2 WHERE id=$1',[r.id,(remaining.find(m=>m.connection_id)??remaining[0]).user_id]);
    if (!remaining.some(m=>m.connection_id)) await c.query('UPDATE rooms SET offline_since=COALESCE(offline_since,$2) WHERE id=$1',[r.id,this.date()]);
  }
  async join(user: User, key: string, password?: string) {
    return (await this.joinOrSwitch(user,key,password)).room;
  }
  async joinOrSwitch(user: User, key: string, password?: string, switchFrom?: {id:string; confirmed:boolean}) {
    return this.tx(async c => {
      await c.query('SELECT id FROM users WHERE id=$1 FOR NO KEY UPDATE', [user.id]);
      // A friend invitation is tied to this specific session and still needs
      // the password. Only an explicit numeric entry follows a recycled code.
      const bound = /^([1-9]\d{5})@([a-f0-9-]{36})$/.exec(key);
      const code = bound?.[1] ?? key.toUpperCase();
      const found = bound
        ? await c.query('SELECT id FROM rooms WHERE code=$1 AND id::text=$2',[code,bound[2]])
        : await c.query("SELECT id FROM rooms WHERE code=$1 OR invite=$2 ORDER BY (phase<>'closed') DESC,created_at DESC LIMIT 1", [code,key]);
      if (!found.rows[0]) throw new DomainError('ROOM_NOT_FOUND',404);
      const targetId:string = found.rows[0].id;
      const membership = async () => (await c.query<{room_id:string}>('SELECT room_id FROM room_members WHERE user_id=$1', [user.id])).rows[0]?.room_id;
      const previousId = switchFrom && await membership();
      // Lock both rooms in the same order even for simultaneous A -> B and B -> A.
      const ids = previousId && previousId !== targetId && previousId === switchFrom?.id
        ? [previousId,targetId].sort() : [targetId];
      const locked = new Map<string,RoomRow>();
      for (const id of ids) locked.set(id,await this.lock(c,id));
      const r = locked.get(targetId)!;
      this.open(r);
      if (key!==r.invite && code!==r.code) throw new DomainError('ROOM_NOT_FOUND',404);
      const current = await membership();
      if (current && current !== r.id && (switchFrom?.id !== current || !locked.has(current))) throw new DomainError('ALREADY_IN_ROOM',409);
      const members = await this.members(c,r.id);
      if (current === r.id) return {room:await this.view(c,r,members,user.id)};
      if (key !== r.invite && r.password_hash && !await verifySecret(password ?? '',r.password_hash)) throw new DomainError(password ? 'ROOM_PASSWORD_INVALID' : 'ROOM_PASSWORD_REQUIRED',403);
      if (r.phase === 'finished') throw new DomainError('GAME_FINISHED',409);
      if (r.phase !== 'waiting') throw new DomainError('GAME_IN_PROGRESS',409);
      if (!r.accepting_new_members) throw new DomainError('JOIN_DISABLED',403);
      if (members.length >= r.settings.playerCount) throw new DomainError('ROOM_FULL',409);
      if (current) {
        const previous = locked.get(current)!;
        const sourceMembers = await this.members(c,current);
        if (previous.phase==='playing') throw new DomainError('CURRENT_GAME_ACTIVE',409);
        if (!switchFrom?.confirmed && (sourceMembers.length!==1 || previous.phase!=='waiting')) {
          throw new DomainError('ROOM_SWITCH_CONFIRM',409);
        }
        await this.removeLeavingMember(c,previous,sourceMembers,user.id);
        await c.query('UPDATE rooms SET version=version+1 WHERE id=$1',[current]);
      }
      let seat=1; while (members.some(m => m.seat===seat)) seat++;
      await this.addMember(c,r.id,user.id,seat);
      // Refresh the waiting deadline when the second seat is taken offline.
      await c.query('UPDATE rooms SET version=version+1,offline_since=offline_since WHERE id=$1',[r.id]);
      r.version++; return {room:await this.view(c,r,await this.members(c,r.id),user.id),leftRoomId:current};
    });
  }
  async roomFor(userId: string, id: string) {
    return this.tx(async c => { const r=await this.lock(c,id); const m=await this.assertMember(c,r,userId); return { room:await this.view(c,r,m,userId),invite:r.invite }; });
  }
  async snapshot(id: string, userId?: string) {
    return this.tx(async c => {
      const r=await this.lock(c,id), members=await this.members(c,id);
      return r.phase==='closed' || (userId && !members.some(m=>m.user_id===userId)) ? null : this.view(c,r,members,userId);
    });
  }
  // One locked read per broadcast. Never cache by version alone: presence and
  // session revocation may change without advancing the game version.
  async broadcastViews(roomId: string, recipients: {userId: string; token: string}[]) {
    const hashes = recipients.map(recipient => digest(recipient.token));
    const {source, sessions} = await this.tx(async c => {
      const r = await this.lock(c,roomId);
      const source = r.phase === 'closed' ? null : await this.viewSource(c,r,await this.members(c,roomId));
      const sessions = await c.query<SessionAccess & {token_hash:string;user_id:string}>(`
        SELECT s.token_hash,s.user_id,u.must_change_passphrase,m.is_banned
        FROM sessions s JOIN users u ON u.id=s.user_id
        LEFT JOIN user_memberships m ON m.user_id=s.user_id
        WHERE s.token_hash=ANY($1::text[]) AND s.expires_at>$2`, [hashes,this.date()]);
      return {source, sessions:new Map(sessions.rows.map(row => [row.token_hash,row]))};
    });
    // Compute private views after releasing the row lock, independently per viewer.
    return recipients.map(({userId}, i): RoomView | DomainError | null => {
      const session = sessions.get(hashes[i]);
      const error = sessionError(session?.user_id === userId ? session : undefined);
      if (error) return error;
      if (!source?.members.some(member => member.user_id === userId)) return null;
      try { return this.projectRoom(source,userId); }
      catch { return new DomainError('SERVICE_UNAVAILABLE',503); }
    });
  }
  private async game(c: PoolClient, r: RoomRow): Promise<StoredGame | null> {
    if (!r.current_game_id) return null;
    return (await c.query('SELECT state FROM games WHERE id=$1',[r.current_game_id])).rows[0].state;
  }
  private async saveGame(c: PoolClient, roomId: string, game: GameState) {
    await c.query('UPDATE games SET state=$2,ended_at=CASE WHEN $3::boolean THEN COALESCE(ended_at,$4) ELSE ended_at END WHERE id=$1',
      [game.id,game,isEnded(game),this.date()]);
    await c.query('UPDATE rooms SET phase=$2 WHERE id=$1',[roomId,isEnded(game)?'finished':'playing']);
  }
  async pendingDeals(): Promise<{roomId:string;deadline:string}[]> {
    return this.tx(async c => (await c.query(`SELECT r.id AS "roomId", CASE g.state->>'phase' WHEN 'discussion' THEN g.state->'discussionState'->>'speakerEndsAt'
        WHEN 'dealing' THEN g.state->>'dealEndsAt' ELSE g.state->>'guanyinEndsAt' END AS deadline
      FROM rooms r JOIN games g ON g.id=r.current_game_id WHERE r.phase='playing' AND (g.state->>'phase'='dealing' OR g.state->>'phase'='guanyin_window'
        OR (g.state->>'phase'='discussion' AND g.state->'discussionState'->>'speakerEndsAt' IS NOT NULL))`)).rows);
  }
  async releaseDeal(roomId:string):Promise<{changed:boolean;deadline?:string}> {
    return this.tx(async c=>{
      const r=await this.lock(c,roomId),g=await this.game(c,r);
      if(r.phase!=='playing')return {changed:false};
      if(g?.phase==='discussion' && g.discussionState?.speakerEndsAt) {
        const next=advanceExpiredSpeech(g,this.now(),r.host_id,secureFraction);
        if(next===g)return {changed:false,deadline:g.discussionState.speakerEndsAt};
        await this.saveGame(c,roomId,next);
        await c.query('UPDATE rooms SET version=version+1 WHERE id=$1',[roomId]);
        return {changed:true,deadline:next.discussionState?.speakerEndsAt};
      }
      if(g?.phase==='dealing') {
        if(!g.dealEndsAt||!Number.isFinite(Date.parse(g.dealEndsAt)))throw new DomainError('SERVICE_UNAVAILABLE',503);
        if(this.now()<Date.parse(g.dealEndsAt))return {changed:false,deadline:g.dealEndsAt};
        g.phase='proposing';delete g.dealEndsAt;
        await this.saveGame(c,roomId,g);
        await c.query('UPDATE rooms SET version=version+1 WHERE id=$1',[roomId]);
        return {changed:true};
      }
      if(g?.phase==='guanyin_window') {
        if(!g.guanyinEndsAt||!Number.isFinite(Date.parse(g.guanyinEndsAt)))throw new DomainError('SERVICE_UNAVAILABLE',503);
        if(this.now()<Date.parse(g.guanyinEndsAt))return {changed:false,deadline:g.guanyinEndsAt};
        g.phase='mission';delete g.guanyinEndsAt;
        await this.saveGame(c,roomId,g);
        await c.query('UPDATE rooms SET version=version+1 WHERE id=$1',[roomId]);
        return {changed:true};
      }
      return {changed:false};
    });
  }
  async execute(userId: string, roomId: string, command: Command, connectionId?: string) {
    return this.tx(async c => {
      const r=await this.lock(c,roomId);
      if (r.phase==='waiting') r.settings=normalizeRoomSettings(r.settings);
      const prior=(await c.query('SELECT command_body,command_fingerprint,result FROM command_receipts WHERE room_id=$1 AND user_id=$2 AND command_id=$3',[roomId,userId,command.commandId])).rows[0];
      if (prior) {
        if (prior.command_fingerprint ? prior.command_fingerprint !== fingerprint(command) : !isDeepStrictEqual(prior.command_body,command)) throw new DomainError('COMMAND_ID_REUSED',409);
        return { result:prior.result as ServerMessage,left:command.type==='leaveRoom',kickedUserId:undefined,dealEndsAt:undefined };
      }
      const members=await this.assertMember(c,r,userId);
      const self=members.find(m=>m.user_id===userId)!;
      if (connectionId && self.connection_id!==connectionId) throw new DomainError('CONNECTION_REPLACED',409);
      const ballotPhase = command.type === 'teamVote' ? 'team_vote' : command.type === 'missionVote' ? 'mission' : undefined;
      const ballotGame = ballotPhase && r.phase === 'playing' ? await this.game(c,r) : null;
      const window = ballotGame?.ballotWindow;
      const firstVersion = window && window.lastVersion === r.version && window.phase === ballotPhase
        && ballotGame.phase === ballotPhase && window.round === ballotGame.rounds.at(-1)?.number
        ? window.firstVersion : r.version;
      if (command.expectedVersion < firstVersion || command.expectedVersion > r.version) throw new DomainError('VERSION_CONFLICT',409);
      if (['setReady','updateSettings','setAdmission','startGame'].includes(command.type) && r.phase!=='waiting') throw new DomainError('GAME_IN_PROGRESS',409);
      if (command.type==='setReady') {
        await c.query('UPDATE room_members SET ready=$3 WHERE room_id=$1 AND user_id=$2',[roomId,userId,command.payload.ready]);
      } else if (command.type==='updateSettings') {
        if (r.host_id!==userId) throw new DomainError('FORBIDDEN',403);
        if (members.length>command.payload.playerCount) throw new DomainError('SEATS_OCCUPIED');
        const overflow = members.filter(m => m.seat > command.payload.playerCount);
        if (overflow.length > 0) {
          const occupied = new Set(members.filter(m => m.seat <= command.payload.playerCount).map(m => m.seat));
          const vacant: number[] = [];
          for (let s = 1; s <= command.payload.playerCount; s++) {
            if (!occupied.has(s)) vacant.push(s);
          }
          for (let i = 0; i < overflow.length; i++) {
            await c.query('UPDATE room_members SET seat=$3 WHERE room_id=$1 AND user_id=$2', [roomId, overflow[i].user_id, vacant[i]]);
          }
        }
        await c.query('UPDATE rooms SET settings=$2 WHERE id=$1',[roomId,normalizeRoomSettings(command.payload)]);
        await c.query('UPDATE room_members SET ready=false WHERE room_id=$1',[roomId]);
      } else if (command.type==='setAdmission') {
        if (r.host_id!==userId) throw new DomainError('FORBIDDEN',403);
        await c.query('UPDATE rooms SET accepting_new_members=$2 WHERE id=$1',[roomId,command.payload.acceptingNewMembers]);
      } else if (command.type==='setRolePreferences') {
        if (r.phase!=='waiting') throw new DomainError('WRONG_PHASE',409);
        if (!r.settings.rolePreferenceEnabled) throw new DomainError('ROLE_PREFERENCE_DISABLED', 409);
        const sanitized = eligiblePreferences(r.settings, command.payload.preferences);
        await c.query('UPDATE room_members SET role_preferences=$3 WHERE room_id=$1 AND user_id=$2',[roomId,userId,JSON.stringify(sanitized)]);
      } else if (command.type==='leaveRoom') {
        await this.removeLeavingMember(c,r,members,userId);
      } else if (command.type==='transferHost') {
        if (r.host_id !== userId) throw new DomainError('FORBIDDEN',403);
        if (r.phase !== 'waiting' && r.phase !== 'finished') throw new DomainError('HOST_TRANSFER_LOCKED',409);
        const target = members.find(m => m.user_id === command.payload.userId);
        if (!target?.connection_id || target.user_id === userId || target.last_seen_at.getTime() <= this.now() - LEASE_MS)
          throw new DomainError('HOST_TARGET_UNAVAILABLE',409);
        // The room lock serializes transfers with start/return, disconnect and automatic handover.
        // Never change seats, game state, readiness or the dedicated room's manager.
        await c.query('UPDATE rooms SET host_id=$2 WHERE id=$1',[roomId,target.user_id]);
      } else if (command.type==='kickMember') {
        if (r.phase==='playing') throw new DomainError('GAME_IN_PROGRESS',409);
        if (r.host_id!==userId) throw new DomainError('FORBIDDEN',403);
        const targetUserId=command.payload.userId;
        if (targetUserId===userId || !members.some(m=>m.user_id===targetUserId)) throw new DomainError('INVALID_TARGET');
        await c.query('DELETE FROM room_members WHERE room_id=$1 AND user_id=$2',[roomId,targetUserId]);
        const remaining=members.filter(m=>m.user_id!==targetUserId);
        if (!remaining.some(m=>m.connection_id)) await c.query('UPDATE rooms SET offline_since=COALESCE(offline_since,$2) WHERE id=$1',[roomId,this.date()]);
      }
      let dealEndsAt:string|undefined;
      if (command.type==='startGame') {
        if(r.host_id!==userId) throw new DomainError('FORBIDDEN',403);
        if(members.length!==r.settings.playerCount || !members.every(m=>m.ready)) throw new DomainError('NOT_READY',409);
        const recentRoles=await c.query<{user_id:string;role:string;rn:number}>(
          `SELECT user_id,role,rn FROM (
             SELECT p.user_id,g.state->'roles'->>(p.user_id::text) AS role,
                    ROW_NUMBER() OVER (PARTITION BY p.user_id ORDER BY g.created_at DESC,g.id DESC) AS rn
             FROM game_participants p JOIN games g ON g.id=p.game_id
             WHERE p.user_id=ANY($1::uuid[])
           ) t WHERE rn<=5`,
          [members.map(m=>m.user_id)]
        );
        const bossRoles = ['merlin', 'morgana', 'mordred'];
        const visionGuaranteedUserIds: string[] = [];
        const bossCooldownUserIds: string[] = [];
        const recentRoleHistory: Record<string, Role[]> = {};

        for (const m of members) {
          const hist = recentRoles.rows
            .filter(row => row.user_id === m.user_id)
            .sort((a,b) => Number(a.rn) - Number(b.rn));
          recentRoleHistory[m.user_id] = hist.map(row => row.role as Role);
          const recentTwo = hist.slice(0, 2);
          if (recentTwo.length === 2 && recentTwo.every(row => row.role === 'loyal')) {
            visionGuaranteedUserIds.push(m.user_id);
          }
          const lastGame = hist.find(row => Number(row.rn) === 1);
          if (lastGame && bossRoles.includes(lastGame.role)) {
            bossCooldownUserIds.push(m.user_id);
          }
        }
        const rolePreferences: Record<string, string[]> = {};
        if (r.settings.rolePreferenceEnabled) {
          for (const m of members) {
            if (m.role_preferences && Array.isArray(m.role_preferences) && m.role_preferences.length > 0) {
              const sanitized = eligiblePreferences(r.settings, m.role_preferences);
              if (sanitized.length > 0) {
                rolePreferences[m.user_id] = sanitized;
              }
            }
          }
        }
        const game=createGame(randomUUID(),members.map(m=>({id:m.user_id,nickname:m.nickname,seat:m.seat})),r.settings,secureShuffle,{
          visionGuaranteedUserIds,
          bossCooldownUserIds,
          recentRoles: recentRoleHistory,
          randomBelow: secureRandomBelow,
          rolePreferences: r.settings.rolePreferenceEnabled ? rolePreferences : undefined,
        },secureFraction);
        dealEndsAt=new Date(this.now()+DEAL_MS).toISOString();
        game.phase='dealing';game.dealEndsAt=dealEndsAt;
        await c.query('INSERT INTO games(id,room_id,ruleset_version,state,created_at) VALUES($1,$2,$3,$4,$5)',[game.id,roomId,game.rulesetVersion,game,this.date()]);
        await c.query('INSERT INTO game_participants(game_id,user_id) SELECT $1,unnest($2::uuid[])',[game.id,game.players.map(p=>p.id)]);
        await c.query("UPDATE rooms SET phase='playing',current_game_id=$2 WHERE id=$1",[roomId,game.id]);
      } else if(command.type==='returnToLobby') {
        if(r.host_id!==userId) throw new DomainError('FORBIDDEN',403);
        if(r.phase!=='finished') throw new DomainError('WRONG_PHASE',409);
        await c.query("UPDATE rooms SET phase='waiting',current_game_id=NULL WHERE id=$1",[roomId]);
        await c.query('UPDATE room_members SET ready=false WHERE room_id=$1',[roomId]);
      } else if(!['setReady','updateSettings','setAdmission','leaveRoom','kickMember','transferHost','setRolePreferences'].includes(command.type)) {
        const game=ballotGame ?? await this.game(c,r);
        if(!game) throw new DomainError('WRONG_PHASE',409);
        // The engine still checks eligibility, ballot type and duplicate votes
        // against the current locked state. Skills and any other action reset the window.
        const next: StoredGame = transition(game,userId,command,members.filter(m=>m.connection_id).map(m=>m.user_id), { hostId: r.host_id, now: this.now() }, secureFraction);
        const round = next.rounds.at(-1);
        if (ballotPhase && next.phase === ballotPhase && round && game.rounds.at(-1)?.number === round.number) {
          next.ballotWindow = {phase:ballotPhase, round:round.number, firstVersion, lastVersion:r.version+1};
        } else {
          delete next.ballotWindow;
        }
        await this.saveGame(c,roomId,next);
        if (next.phase==='discussion') dealEndsAt=next.discussionState?.speakerEndsAt;
        else if (next.guanyinEndsAt) dealEndsAt = next.guanyinEndsAt;
        if (next.result?.reason === 'host_ended') await this.closeRoom(c,roomId);
      }
      await c.query('UPDATE rooms SET version=version+1 WHERE id=$1',[roomId]);
      const result: ServerMessage={type:'commandResult',commandId:command.commandId,ok:true};
      await c.query('INSERT INTO command_receipts(room_id,user_id,command_id,command_fingerprint,result,created_at) VALUES($1,$2,$3,$4,$5,$6)',[roomId,userId,command.commandId,fingerprint(command),result,this.date()]);
      return { result,left:command.type==='leaveRoom',kickedUserId:command.type==='kickMember'?command.payload.userId:undefined,dealEndsAt };
    });
  }
  private async closeRoom(c:PoolClient,id:string) {
    const r=await this.lock(c,id);
    if (r.phase==='closed') return;
    if (r.phase==='playing' && r.current_game_id) {
      const game=(await c.query<{state:StoredGame}>(
        'SELECT state FROM games WHERE id=$1 AND room_id=$2 AND ended_at IS NULL FOR UPDATE',
        [r.current_game_id,id])).rows[0]?.state;
      if (game && !isEnded(game)) {
        finish(game,{winner:null,reason:'offline_timeout'});
        // Scope the write to this unfinished session, never a historical game ID
        // from a serialized snapshot.
        await c.query('UPDATE games SET state=$3,ended_at=$4 WHERE id=$1 AND room_id=$2 AND ended_at IS NULL',
          [r.current_game_id,id,game,this.date()]);
      }
    }
    const closedAt=this.date();
    await c.query("UPDATE rooms SET phase='closed',closed_at=$2,accepting_new_members=false WHERE id=$1",[id,closedAt]);
    await c.query(`INSERT INTO room_code_cooldowns(code,reuse_at) VALUES($1,$2::timestamptz + interval '24 hours')
      ON CONFLICT(code) DO UPDATE SET reuse_at=EXCLUDED.reuse_at`,[r.code,closedAt]);
    await c.query('DELETE FROM room_members WHERE room_id=$1',[id]);
  }
  async forceCloseRoom(id: string) {
    return this.tx(async c => {
      await this.closeRoom(c, id);
    });
  }
  async connect(userId:string,roomId:string,connectionId:string) {
    return this.tx(async c=>{
      const r=await this.lock(c,roomId); await this.assertMember(c,r,userId);
      await c.query('UPDATE room_members SET connection_id=$3,last_seen_at=$4,disconnected_at=NULL WHERE room_id=$1 AND user_id=$2',[roomId,userId,connectionId,this.date()]);
      await c.query('UPDATE rooms SET offline_since=NULL WHERE id=$1',[roomId]);
      await this.handover(c,r,await this.members(c,roomId));
    });
  }
  async disconnect(userId:string,roomId:string,connectionId:string) {
    return this.tx(async c=>{
      const r=await this.lock(c,roomId); if(r.phase==='closed') return;
      const changed=await c.query('UPDATE room_members SET connection_id=NULL,disconnected_at=$4,last_seen_at=$4 WHERE room_id=$1 AND user_id=$2 AND connection_id=$3',[roomId,userId,connectionId,this.date()]);
      if(changed.rowCount && !(await this.members(c,roomId)).some(m=>m.connection_id)) {
        await c.query('UPDATE rooms SET offline_since=COALESCE(offline_since,$2) WHERE id=$1',[roomId,this.date()]);
      }
    });
  }
  async touch(connectionIds:string[]) {
    if(!connectionIds.length) return;
    await this.tx(async c=>{ await c.query('UPDATE room_members SET last_seen_at=$2 WHERE connection_id=ANY($1::uuid[])',[connectionIds,this.date()]); });
  }
  async recoverPresence() {
    this.restartGraceUntil=this.now()+GRACE_MS;
    await this.tx(async c=>{
      // Preserve the last durable online timestamp on a crash; never extend a pending deadline.
      await c.query(`UPDATE rooms r SET offline_since=COALESCE(offline_since,(SELECT max(last_seen_at) FROM room_members WHERE room_id=r.id),created_at) WHERE phase<>'closed' AND offline_since IS NULL`);
      await c.query('UPDATE room_members SET disconnected_at=CASE WHEN connection_id IS NOT NULL THEN $1 ELSE COALESCE(disconnected_at,$1) END,connection_id=NULL WHERE connection_id IS NOT NULL OR disconnected_at IS NULL',[this.date()]);
    });
  }
  private async handover(c:PoolClient,r:RoomRow,members:MemberRow[]) {
    if(this.now()<this.restartGraceUntil) return false;
    const host=members.find(m=>m.user_id===r.host_id);
    if(host?.connection_id || !host?.disconnected_at || this.now()-host.disconnected_at.getTime()<GRACE_MS) return false;
    const next=members.find(m=>m.connection_id);
    if(!next) return false;
    await c.query('UPDATE rooms SET host_id=$2,version=version+1 WHERE id=$1',[r.id,next.user_id]);
    return true;
  }
  async maintain():Promise<string[]> {
    const now=this.date(), stale=new Date(now.getTime()-LEASE_MS);
    // Separate bounded queues keep a backlog of offline rooms from starving
    // heartbeat expiry or host transfer. No transaction per healthy room.
    const ids=await this.tx(async c=>(await c.query<{id:string}>(`
      (SELECT id FROM rooms WHERE recycle_at <= $1 ORDER BY recycle_at,id LIMIT $4)
      UNION
      (SELECT room_id FROM room_members WHERE connection_id IS NOT NULL AND last_seen_at <= $2
        ORDER BY last_seen_at,room_id LIMIT $4)
      UNION
      (SELECT r.id FROM room_members m JOIN rooms r ON r.id=m.room_id AND r.host_id=m.user_id
        WHERE r.phase <> 'closed' AND r.offline_since IS NULL AND m.connection_id IS NULL AND m.disconnected_at <= $3
        ORDER BY m.disconnected_at,m.room_id LIMIT $4)`,
      [now,stale,new Date(now.getTime()-GRACE_MS),MAINTENANCE_BATCH])).rows.map(r=>r.id));
    const changed:string[]=[];
    for(const id of ids) {
      const updated=await this.tx(async c=>{
        // A reconnect may already have won the lock since candidate selection.
        const r=(await c.query<RoomRow>("SELECT * FROM rooms WHERE id=$1 AND phase<>'closed' FOR UPDATE SKIP LOCKED",[id])).rows[0];
        if (!r) return false;
        const expired=await c.query('UPDATE room_members SET connection_id=NULL,disconnected_at=last_seen_at WHERE room_id=$1 AND connection_id IS NOT NULL AND last_seen_at<=$2',[id,stale]);
        const members=await this.members(c,id);
        if(!members.some(m=>m.connection_id)) {
          if(!r.offline_since && members.length) {
            const lastSeen=new Date(Math.max(...members.map(m=>m.last_seen_at.getTime())));
            r.recycle_at=(await c.query('UPDATE rooms SET offline_since=$2 WHERE id=$1 RETURNING recycle_at',[id,lastSeen])).rows[0].recycle_at;
          }
          if(!members.length || (r.recycle_at && r.recycle_at<=now)) { await this.closeRoom(c,id); return true; }
        }
        return (await this.handover(c,r,members)) || !!expired.rowCount;
      });
      if(updated) changed.push(id);
    }
    await this.tx(async c=>{
      await c.query('DELETE FROM room_code_cooldowns WHERE reuse_at<=$1',[now]);
      await c.query("DELETE FROM command_receipts cr USING rooms r WHERE cr.room_id=r.id AND r.closed_at<=$1",[new Date(this.now()-SESSION_MS)]);
      await c.query('DELETE FROM sessions WHERE expires_at<=$1',[this.date()]);
    });
    return changed;
  }
}

// Supply the server's own source to camp, skill and ordeal draws. No seed enters a snapshot.
function secureFraction(): number {
  return randomInt(2 ** 32) / 2 ** 32;
}

// Fisher-Yates with crypto.randomInt (unbiased), never Math.random for identities.
function secureShuffle<T>(items: T[]): T[] {
  const copy=[...items];
  for(let i=copy.length-1;i>0;i--) { const j=randomInt(i+1); [copy[i],copy[j]]=[copy[j],copy[i]]; }
  return copy;
}
function canonical(value: unknown): unknown {
  if(Array.isArray(value)) return value.map(canonical);
  if(value && typeof value==='object') return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,canonical(v)]));
  return value;
}
function fingerprint(command: Command) { return digest(JSON.stringify(canonical(command))); }
