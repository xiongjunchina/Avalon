import { createHash, timingSafeEqual, randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type {
  AdminCleanupConfirmation,
  AdminCleanupPreview,
  AdminGameSummary,
  AdminOverview,
  AdminRoomFilter,
  AdminRoomPage,
  AdminUserSummary,
  RedemptionCodeItem,
  Replay,
  SystemAnnouncement,
} from '@avalon/contracts';
import { teamOf } from '@avalon/game-core';
import { brawlHistorySelfFields } from './replay-brawl.js';
import { replayDetails } from './accounts.js';
import { DomainError, PostgresStore } from './store.js';

// A passphrase is independent of participation. Include both new and password-protected
// accounts, but never users with game history or a current room responsibility.
const cleanupCandidatesSql = `
  SELECT u.id, u.player_code AS "playerCode", u.nickname,
    array_remove(ARRAY[
      CASE WHEN EXISTS (SELECT 1 FROM friends WHERE user_id=u.id OR friend_id=u.id) THEN 'friends' END,
      CASE WHEN EXISTS (SELECT 1 FROM direct_messages WHERE sender_id=u.id OR receiver_id=u.id) THEN 'messages' END,
      CASE WHEN EXISTS (
        SELECT 1 FROM rooms r WHERE r.host_id=u.id AND r.phase='closed' AND (
          EXISTS (SELECT 1 FROM command_receipts WHERE room_id=r.id AND user_id<>u.id)
          OR EXISTS (SELECT 1 FROM room_members WHERE room_id=r.id AND user_id<>u.id)
        )
      ) THEN 'sharedRoom' END
    ], NULL) AS risks
  FROM users u
  WHERE NOT EXISTS (SELECT 1 FROM game_participants WHERE user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM dedicated_rooms WHERE manager_id = u.id)
    AND NOT EXISTS (
      SELECT 1 FROM room_members rm JOIN rooms r ON r.id = rm.room_id
      WHERE rm.user_id = u.id AND r.phase <> 'closed'
    )
    AND NOT EXISTS (
      SELECT 1 FROM rooms r WHERE r.host_id = u.id
        AND (r.phase <> 'closed' OR EXISTS (SELECT 1 FROM games WHERE room_id = r.id))
    )`;

export class AdminService {
  private readonly cleanupBatches = new Map<string, {
    expiresAt: number;
    candidates: AdminCleanupPreview['candidates'];
  }>();

  constructor(private readonly store: PostgresStore) {}

  get pool(): Pool {
    return this.store.pool;
  }

  verifyKey(key?: string): boolean {
    const configuredKey = (process.env.ADMIN_KEY || '').trim();
    if (!configuredKey || typeof key!=='string' || !key) return false;
    return timingSafeEqual(createHash('sha256').update(key).digest(),createHash('sha256').update(configuredKey).digest());
  }

  async getOverview(onlineConnections: number): Promise<AdminOverview> {
    const client = await this.pool.connect();
    try {
      const [uRes, uTodayRes, rRes, gRes, gTodayRes, sRes] = await Promise.all([
        client.query<{ count: string }>('SELECT count(*) FROM users'),
        client.query<{ count: string }>('SELECT count(*) FROM users WHERE created_at >= date_trunc(\'day\', now())'),
        client.query<{ count: string }>("SELECT count(*) FROM rooms WHERE phase<>'closed' AND offline_since IS NULL"),
        client.query<{ count: string }>('SELECT count(*) FROM games'),
        client.query<{ count: string }>('SELECT count(*) FROM games WHERE created_at >= date_trunc(\'day\', now())'),
        client.query<{ value: boolean }>('SELECT value FROM system_settings WHERE key = \'free_access_mode\''),
      ]);

      const freeAccess = sRes.rows[0] ? Boolean(sRes.rows[0].value) : true;

      return {
        totalUsers: Number(uRes.rows[0]?.count || 0),
        todayNewUsers: Number(uTodayRes.rows[0]?.count || 0),
        activeRoomsCount: Number(rRes.rows[0]?.count || 0),
        totalGames: Number(gRes.rows[0]?.count || 0),
        todayGames: Number(gTodayRes.rows[0]?.count || 0),
        freeAccessMode: freeAccess,
        onlineConnections,
      };
    } finally {
      client.release();
    }
  }

  async getSystemSettings(): Promise<{
    freeAccessMode: boolean;
    adRewardHours: number;
    announcement: SystemAnnouncement;
  }> {
    const client = await this.pool.connect();
    try {
      const res = await client.query<{ key: string; value: any }>('SELECT key, value FROM system_settings');
      const map = new Map<string, any>(res.rows.map(r => [r.key, r.value]));
      let announcement: SystemAnnouncement = map.get('broadcast_announcement') || {
        text: '',
        enabled: false,
      };
      if (!announcement || announcement.text?.includes('欢迎光临') || !announcement.text?.trim()) {
        announcement = { text: '', enabled: false };
      }
      return {
        freeAccessMode: map.has('free_access_mode') ? Boolean(map.get('free_access_mode')) : true,
        adRewardHours: map.has('ad_reward_hours') ? Number(map.get('ad_reward_hours')) : 24,
        announcement,
      };
    } finally {
      client.release();
    }
  }

  async updateSystemSetting(key: string, value: any): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(
        `INSERT INTO system_settings (key, value, updated_at)
         VALUES ($1, $2, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [key, JSON.stringify(value)]
      );
    } finally {
      client.release();
    }
  }

  async searchUsers(query?: string, limit = 50, offset = 0): Promise<{ users: AdminUserSummary[]; total: number }> {
    const client = await this.pool.connect();
    try {
      const q = (query || '').trim();
      let where = '';
      const params: any[] = [];

      if (q) {
        params.push(`%${q}%`, q);
        where = `WHERE u.nickname ILIKE $1 OR u.player_code = $2 OR u.id::text = $2`;
      }

      const countSql = `SELECT count(*) FROM users u ${where}`;
      const countRes = await client.query<{ count: string }>(countSql, params.slice(0, q ? 2 : 0));
      const total = Number(countRes.rows[0]?.count || 0);

      const dataParams = [...params, limit, offset];
      const limitIdx = params.length + 1;
      const offsetIdx = params.length + 2;

      const dataSql = `
        SELECT u.id, u.nickname, u.player_code, u.avatar, u.avatar_url, u.created_at, u.must_change_passphrase,
               COALESCE(m.is_banned, false) as is_banned,
               m.banned_reason,
               m.vip_until,
               (SELECT count(*) FROM game_participants gp WHERE gp.user_id = u.id) as games_count,
               (SELECT count(*) FROM friends f WHERE (f.user_id = u.id OR f.friend_id = u.id) AND f.status = 'accepted') as friends_count
        FROM users u
        LEFT JOIN user_memberships m ON m.user_id = u.id
        ${where}
        ORDER BY ${q ? '(u.player_code = $2) DESC NULLS LAST,' : ''} u.created_at DESC
        LIMIT $${limitIdx} OFFSET $${offsetIdx}
      `;

      const res = await client.query<any>(dataSql, dataParams);

      const now = Date.now();
      const users: AdminUserSummary[] = res.rows.map(r => {
        const vipUntil = r.vip_until ? new Date(r.vip_until).toISOString() : null;
        const isVip = Boolean(r.vip_until && new Date(r.vip_until).getTime() > now);
        return {
          id: r.id,
          nickname: r.nickname,
          playerCode: r.player_code,
          avatar: r.avatar,
          avatarUrl: r.avatar_url,
          isBanned: Boolean(r.is_banned),
          bannedReason: r.banned_reason || null,
          vipUntil,
          isVip,
          gamesCount: Number(r.games_count || 0),
          friendsCount: Number(r.friends_count || 0),
          createdAt: new Date(r.created_at).toISOString(),
          mustChangePassphrase:Boolean(r.must_change_passphrase),
        };
      });

      return { users, total };
    } finally {
      client.release();
    }
  }

  async banUser(userId: string, isBanned: boolean, reason?: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO user_memberships (user_id, is_banned, banned_reason, banned_at, updated_at)
         VALUES ($1, $2, $3, CASE WHEN $2 THEN now() ELSE NULL END, now())
         ON CONFLICT (user_id) DO UPDATE SET
           is_banned = EXCLUDED.is_banned,
           banned_reason = EXCLUDED.banned_reason,
           banned_at = EXCLUDED.banned_at,
           updated_at = now()`,
        [userId, isBanned, isBanned ? reason || '违规被管理员封禁' : null]
      );
      if (isBanned) {
        // Kick active sessions immediately
        await client.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
      }
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async grantVip(userId: string, days: number): Promise<string> {
    const client = await this.pool.connect();
    try {
      const res = await client.query<{ vip_until: Date }>(
        `INSERT INTO user_memberships (user_id, vip_until, updated_at)
         VALUES ($1, now() + ($2 || ' days')::interval, now())
         ON CONFLICT (user_id) DO UPDATE SET
           vip_until = GREATEST(COALESCE(user_memberships.vip_until, now()), now()) + ($2 || ' days')::interval,
           updated_at = now()
         RETURNING vip_until`,
        [userId, days]
      );
      return res.rows[0].vip_until.toISOString();
    } finally {
      client.release();
    }
  }

  async resetUserProfile(userId: string, resetNickname = false, resetAvatar = false): Promise<void> {
    const client = await this.pool.connect();
    try {
      const sets: string[] = [];
      const params: any[] = [userId];

      if (resetNickname) {
        sets.push(`nickname = '仙友' || player_code`);
      }
      if (resetAvatar) {
        sets.push(`avatar = 'leaf', avatar_url = NULL, wechat_avatar_url = NULL`);
      }

      if (sets.length > 0) {
        await client.query(`UPDATE users SET ${sets.join(', ')} WHERE id = $1`, params);
      }
    } finally {
      client.release();
    }
  }

  async deleteUser(userId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const uRes = await client.query<{ id: string; nickname: string }>('SELECT id, nickname FROM users WHERE id = $1 FOR UPDATE', [userId]);
      if (uRes.rowCount === 0) {
        throw new DomainError('USER_NOT_FOUND');
      }

      if ((await client.query('SELECT 1 FROM dedicated_rooms WHERE manager_id=$1',[userId])).rowCount) throw new DomainError('MANAGES_DEDICATED_ROOMS',409);
      const gRes = await client.query<{ count: string }>('SELECT count(*) FROM game_participants WHERE user_id = $1', [userId]);
      if (Number(gRes.rows[0]?.count || 0) > 0) {
        throw new DomainError('HAS_GAME_RECORDS');
      }

      const rRes = await client.query<{ count: string }>(
        `SELECT count(*) FROM room_members rm
         JOIN rooms r ON r.id = rm.room_id
         WHERE rm.user_id = $1 AND r.phase <> 'closed'`,
        [userId]
      );
      if (Number(rRes.rows[0]?.count || 0) > 0) {
        throw new DomainError('USER_IN_ACTIVE_ROOM');
      }

      const hRes = await client.query<{ count: string }>(
        `SELECT count(*) FROM rooms r WHERE r.host_id = $1
          AND (r.phase <> 'closed' OR EXISTS (SELECT 1 FROM games WHERE room_id = r.id))`,
        [userId]
      );
      if (Number(hRes.rows[0]?.count || 0) > 0) {
        throw new DomainError('USER_IN_ACTIVE_ROOM');
      }

      await client.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM command_receipts WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM setting_presets WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM favorites WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM room_members WHERE user_id = $1', [userId]);

      await client.query(
        `DELETE FROM command_receipts WHERE room_id IN (
           SELECT id FROM rooms WHERE host_id = $1 AND phase = 'closed' AND id NOT IN (SELECT room_id FROM games)
         )`,
        [userId]
      );
      await client.query(
        `DELETE FROM room_members WHERE room_id IN (
           SELECT id FROM rooms WHERE host_id = $1 AND phase = 'closed' AND id NOT IN (SELECT room_id FROM games)
         )`,
        [userId]
      );
      await client.query(
        `DELETE FROM rooms WHERE host_id = $1 AND phase = 'closed' AND id NOT IN (SELECT room_id FROM games)`,
        [userId]
      );

      await client.query('DELETE FROM users WHERE id = $1', [userId]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async previewEmptyUsers(): Promise<AdminCleanupPreview> {
    const { rows: candidates } = await this.pool.query<AdminCleanupPreview['candidates'][number]>(
      cleanupCandidatesSql + ' ORDER BY u.player_code, u.id'
    );
    const batchId = randomUUID();
    const now = Date.now();
    // The single server owner keeps only a few short-lived previews. A restart
    // invalidates them, and confirming a batch consumes it even on failure.
    for (const [id, batch] of this.cleanupBatches) {
      if (batch.expiresAt <= now || this.cleanupBatches.size >= 4) this.cleanupBatches.delete(id);
    }
    this.cleanupBatches.set(batchId, { expiresAt: now + 5 * 60_000, candidates });
    return { batchId, candidates };
  }

  async deleteEmptyUsers({ batchId, excludedIds, acceptedRiskIds, selectedCount }: AdminCleanupConfirmation): Promise<string[]> {
    const batch = this.cleanupBatches.get(batchId);
    this.cleanupBatches.delete(batchId);
    if (!batch || batch.expiresAt <= Date.now()) throw new DomainError('CLEANUP_PREVIEW_STALE', 409);
    const excluded = new Set(excludedIds);
    const selected = batch.candidates.filter(user => !excluded.has(user.id));
    const accepted = new Set(acceptedRiskIds);
    const affected = selected.filter(user => user.risks.length);
    if (!selected.length || selected.length !== selectedCount || excluded.size !== excludedIds.length ||
        accepted.size !== acceptedRiskIds.length || affected.length !== accepted.size || affected.some(user => !accepted.has(user.id)) ||
        selected.length + excluded.size !== batch.candidates.length) {
      throw new DomainError('CLEANUP_SELECTION_INVALID', 400);
    }
    const userIds = selected.map(user => user.id);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // FK inserts (join, host, game, manager) take a key-share lock. Acquire
      // user locks first, then recheck on a fresh READ COMMITTED snapshot.
      await client.query('SELECT id FROM users WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE', [userIds]);
      const { rows: current } = await client.query<AdminCleanupPreview['candidates'][number]>(
        cleanupCandidatesSql + ' AND u.id = ANY($1::uuid[]) ORDER BY u.player_code, u.id', [userIds]
      );
      if (current.length !== selected.length || current.some((user, index) => {
        const prior = selected[index]!;
        return user.id !== prior.id || user.playerCode !== prior.playerCode || user.nickname !== prior.nickname ||
          user.risks.join() !== prior.risks.join();
      })) throw new DomainError('CLEANUP_PREVIEW_STALE', 409);

      await client.query('DELETE FROM sessions WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM command_receipts WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM setting_presets WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM favorites WHERE user_id = ANY($1::uuid[])', [userIds]);
      await client.query('DELETE FROM room_members WHERE user_id = ANY($1::uuid[])', [userIds]);

      await client.query(
        `DELETE FROM command_receipts WHERE room_id IN (
           SELECT id FROM rooms WHERE host_id = ANY($1::uuid[]) AND phase = 'closed' AND id NOT IN (SELECT room_id FROM games)
         )`,
        [userIds]
      );
      await client.query(
        `DELETE FROM room_members WHERE room_id IN (
           SELECT id FROM rooms WHERE host_id = ANY($1::uuid[]) AND phase = 'closed' AND id NOT IN (SELECT room_id FROM games)
         )`,
        [userIds]
      );
      await client.query(
        `DELETE FROM rooms WHERE host_id = ANY($1::uuid[]) AND phase = 'closed' AND id NOT IN (SELECT room_id FROM games)`,
        [userIds]
      );

      const delRes = await client.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
      if (delRes.rowCount !== selectedCount) throw new DomainError('CLEANUP_PREVIEW_STALE', 409);
      await client.query('COMMIT');
      return userIds;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async getRooms(filter: AdminRoomFilter, limit: number, offset: number): Promise<AdminRoomPage> {
    const condition = {
      active: 'r.offline_since IS NULL',
      pending: 'r.recycle_at IS NOT NULL',
      playing: "r.phase = 'playing'",
    }[filter];
    const order = filter === 'pending' ? 'r.recycle_at,r.id' : 'r.created_at DESC,r.id DESC';
    const {rows} = await this.pool.query(`
      SELECT r.*, u.nickname AS host_nickname, seats.members, seats.online
      FROM (
        SELECT r.id,r.code,r.host_id,r.phase,r.settings,r.created_at,r.offline_since,r.recycle_at
        FROM rooms r WHERE r.phase<>'closed' AND ${condition}
        ORDER BY ${order} LIMIT $1 OFFSET $2
      ) r
      JOIN users u ON u.id=r.host_id
      CROSS JOIN LATERAL (
        SELECT count(*)::int AS members, count(connection_id)::int AS online
        FROM room_members WHERE room_id=r.id
      ) seats
      ORDER BY ${order}`,[limit+1,offset]);
    return {
      hasMore: rows.length > limit,
      serverTime: new Date(this.store.now()).toISOString(),
      rooms: rows.slice(0,limit).map(r => ({
        id:r.id, code:r.code, hostId:r.host_id, hostNickname:r.host_nickname, phase:r.phase,
        memberCount:r.members, onlineCount:r.online, playerCount:r.settings.playerCount ?? 6,
        voiceChatEnabled:Boolean(r.settings.voiceChatEnabled), createdAt:r.created_at.toISOString(),
        offlineSince:r.offline_since?.toISOString() ?? null, recycleAt:r.recycle_at?.toISOString() ?? null,
      })),
    };
  }

  async getGameHistory(limit = 20, offset = 0): Promise<AdminGameSummary[]> {
    const client = await this.pool.connect();
    try {
      const res = await client.query<any>(`
        SELECT g.id, g.room_id, r.code as room_code, g.created_at, g.ended_at,
               g.state->'result' as result,
               jsonb_array_length(g.state->'players') as player_count
        FROM games g
        JOIN rooms r ON r.id = g.room_id
        WHERE g.ended_at IS NOT NULL
        ORDER BY g.ended_at DESC, g.id DESC
        LIMIT $1 OFFSET $2
      `, [limit, offset]);

      return res.rows.map((r: any) => ({
        id: r.id,
        roomId: r.room_id,
        roomCode: r.room_code,
        playerCount: Number(r.player_count || 0),
        winner: r.result?.winner || null,
        reason: r.result?.reason || null,
        createdAt: new Date(r.created_at).toISOString(),
        endedAt: r.ended_at ? new Date(r.ended_at).toISOString() : null,
      }));
    } finally {
      client.release();
    }
  }

  async getGameReplay(id: string): Promise<Replay> {
    const client = await this.pool.connect();
    try {
      const res = await client.query<any>(`
        SELECT g.id,g.created_at,g.ended_at,g.state
        FROM games g
        WHERE g.id = $1 AND g.ended_at IS NOT NULL AND g.state->>'phase' IN ('finished','aborted')
      `, [id]);
      const r = res.rows[0];
      if (!r) throw new DomainError('GAME_NOT_FOUND', 404);
      const g = r.state;
      const firstPlayer = g.players?.[0];
      const self = firstPlayer
        ? { nickname: firstPlayer.nickname, seat: firstPlayer.seat, role: g.roles[firstPlayer.id], team: teamOf(g.roles[firstPlayer.id]), ...brawlHistorySelfFields(g,firstPlayer.id) }
        : { nickname: '管理员', seat: 0, role: 'merlin' as const, team: 'blue' as const };

      return {
        id: r.id,
        startedAt: new Date(r.created_at).toISOString(),
        endedAt: new Date(r.ended_at).toISOString(),
        rulesetVersion: g.rulesetVersion,
        playerCount: g.players?.length || 0,
        self,
        result: {
          winner: g.result?.winner ?? null,
          reason: g.result?.reason ?? 'unknown',
          ...(g.result?.targetId ? { targetId: g.result.targetId } : {}),
        },
        favorite: false,
        ...replayDetails(g,r.ended_at),
        ...(r.ended_at && ['finished', 'aborted'].includes(g.phase) && g.roleAssignmentAudit
          ? { roleAssignmentAudit: g.roleAssignmentAudit } : {}),
      };
    } finally {
      client.release();
    }
  }

  async generateRedemptionCodes(count: number, days: number, note?: string): Promise<string[]> {
    const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    const generated: string[] = [];
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      for (let i = 0; i < count; i++) {
        let code = '';
        const bytes = randomBytes(8);
        for (let b = 0; b < 8; b++) {
          code += chars[bytes[b] % chars.length];
        }
        await client.query(
          `INSERT INTO redemption_codes (code, days, note, created_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT DO NOTHING`,
          [code, days, note || null]
        );
        generated.push(code);
      }
      await client.query('COMMIT');
      return generated;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async listRedemptionCodes(limit = 50): Promise<RedemptionCodeItem[]> {
    const client = await this.pool.connect();
    try {
      const res = await client.query<any>(`
        SELECT rc.code, rc.days, rc.note, rc.redeemed_by, rc.redeemed_at, rc.created_at,
               u.nickname as redeemer_nickname
        FROM redemption_codes rc
        LEFT JOIN users u ON u.id = rc.redeemed_by
        ORDER BY rc.created_at DESC
        LIMIT $1
      `, [limit]);

      return res.rows.map((r: any) => ({
        code: r.code,
        days: Number(r.days),
        note: r.note || null,
        redeemedBy: r.redeemed_by || null,
        redeemerNickname: r.redeemer_nickname || null,
        redeemedAt: r.redeemed_at ? new Date(r.redeemed_at).toISOString() : null,
        createdAt: new Date(r.created_at).toISOString(),
      }));
    } finally {
      client.release();
    }
  }

  async redeemCode(userId: string, rawCode: string): Promise<{ ok: boolean; days: number; vipUntil: string }> {
    const code = rawCode.trim().toUpperCase();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const r = await client.query<{ code: string; days: number; redeemed_at: Date | null }>(
        'SELECT code, days, redeemed_at FROM redemption_codes WHERE code = $1 FOR UPDATE',
        [code]
      );
      if (!r.rows[0]) {
        throw new DomainError('INVALID_CODE', 400);
      }
      if (r.rows[0].redeemed_at) {
        throw new DomainError('CODE_ALREADY_REDEEMED', 409);
      }
      const days = r.rows[0].days;
      await client.query(
        'UPDATE redemption_codes SET redeemed_by = $1, redeemed_at = now() WHERE code = $2',
        [userId, code]
      );

      const vipRes = await client.query<{ vip_until: Date }>(
        `INSERT INTO user_memberships (user_id, vip_until, updated_at)
         VALUES ($1, now() + ($2 || ' days')::interval, now())
         ON CONFLICT (user_id) DO UPDATE SET
           vip_until = GREATEST(COALESCE(user_memberships.vip_until, now()), now()) + ($2 || ' days')::interval,
           updated_at = now()
         RETURNING vip_until`,
        [userId, days]
      );
      await client.query('COMMIT');
      return { ok: true, days, vipUntil: vipRes.rows[0].vip_until.toISOString() };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async getUserFriends(userId: string): Promise<any[]> {
    const client = await this.pool.connect();
    try {
      const res = await client.query<any>(`
        SELECT f.id, f.status, f.created_at,
               CASE WHEN f.user_id = $1 THEN f.friend_id ELSE f.user_id END as friend_id,
               u.nickname, u.player_code, u.avatar, u.avatar_url
        FROM friends f
        JOIN users u ON u.id = CASE WHEN f.user_id = $1 THEN f.friend_id ELSE f.user_id END
        WHERE f.user_id = $1 OR f.friend_id = $1
        ORDER BY f.created_at DESC
      `, [userId]);
      return res.rows;
    } finally {
      client.release();
    }
  }
}
