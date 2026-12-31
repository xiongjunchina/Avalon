// Operator-only battle-record merge and old-account erasure tool. Never imported by the HTTP application.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function loadDep(name) {
  try {
    return createRequire(import.meta.url)(name);
  } catch (error) {
    if (error?.code === 'MODULE_NOT_FOUND' && existsSync('/app/package.json')) {
      return createRequire('/app/package.json')(name);
    }
    throw error;
  }
}

const { z } = loadDep('zod');

const playerCodeSchema = z.string().regex(/^[1-9]\d{5}$/, 'Six-digit player code required');
const mappingItemSchema = z.object({
  sourceCode: playerCodeSchema,
  targetCode: playerCodeSchema,
  sourceNickname: z.string().optional(),
  targetNickname: z.string().optional(),
  row: z.number().int().positive().optional(),
});
const overrideItemSchema = z.object({
  gameId: z.string().uuid().optional(),
  gameIdPrefix: z.string().regex(/^[0-9a-f]{8,36}$/i).optional(),
  sourceCode: playerCodeSchema,
  targetCode: playerCodeSchema,
}).refine((item) => Boolean(item.gameId) !== Boolean(item.gameIdPrefix), {
  message: 'Each override must specify exactly one of gameId or gameIdPrefix',
});

const replayRosterSchema = z.object({
  phase: z.string(),
  players: z.array(z.object({
    id: z.string().min(1),
    seat: z.number().int().min(1).max(12),
    nickname: z.string().min(1).max(256),
  })).min(1).max(12),
  roles: z.record(z.string(), z.unknown()),
});

const escapePattern = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Validate and index a list of source -> target player_code merge mappings and optional per-game overrides. */
export function parseMergePlan(input) {
  const raw = Array.isArray(input) ? input : input?.mappings;
  const mappings = z.array(mappingItemSchema).min(1, 'At least one merge mapping is required').parse(raw);
  const rawOverrides = Array.isArray(input) ? [] : (input?.overrides ?? []);
  const overrides = z.array(overrideItemSchema).parse(rawOverrides).map((o) => ({
    ...o,
    gameId: o.gameId?.toLowerCase(),
    gameIdPrefix: o.gameIdPrefix?.toLowerCase(),
  }));

  const targetBySource = new Map();
  const sourcesByTarget = new Map();
  for (const item of mappings) {
    if (item.sourceCode === item.targetCode) {
      throw new Error(`Self-merge is not allowed: ${item.sourceCode}`);
    }
    if (targetBySource.has(item.sourceCode)) {
      throw new Error(`Duplicate sourceCode in merge plan: ${item.sourceCode}`);
    }
    targetBySource.set(item.sourceCode, item.targetCode);
    const list = sourcesByTarget.get(item.targetCode) ?? [];
    list.push(item.sourceCode);
    sourcesByTarget.set(item.targetCode, list);
  }
  for (const targetCode of sourcesByTarget.keys()) {
    if (targetBySource.has(targetCode)) {
      throw new Error(`Chained or cyclic merge is not allowed: ${targetCode} appears as both source and target`);
    }
  }

  const seenOverrides = new Set();
  const allTargetCodes = new Set(sourcesByTarget.keys());
  for (const o of overrides) {
    if (!targetBySource.has(o.sourceCode)) {
      throw new Error(`Override sourceCode must belong to merge sources: ${o.sourceCode}`);
    }
    if (targetBySource.has(o.targetCode)) {
      throw new Error(`Override targetCode cannot be a deleted source account: ${o.targetCode}`);
    }
    const key = `${o.gameId ?? o.gameIdPrefix}:${o.sourceCode}`;
    if (seenOverrides.has(key)) {
      throw new Error(`Duplicate override entry: ${key}`);
    }
    seenOverrides.add(key);
    allTargetCodes.add(o.targetCode);
  }

  return {
    mappings,
    overrides,
    sourceCodes: [...targetBySource.keys()],
    targetCodes: [...allTargetCodes],
    targetBySource,
    sourcesByTarget,
  };
}

/**
 * Rewrite participant userIds inside a single persisted game state JSONB snapshot.
 * Merged seats retain their historical nicknames; optional tombstoneIds redact duplicate-seat metadata.
 */
export function rewriteGameParticipantState(state, replacementsInput, options = {}) {
  const replacements = replacementsInput instanceof Map
    ? replacementsInput
    : new Map(Object.entries(replacementsInput ?? {}));
  if (!replacements.size) return { state, modified: false };

  const parsed = replayRosterSchema.safeParse(state);
  if (!parsed.success) throw new Error('INVALID_REPLAY_STATE');
  const { players, roles } = parsed.data;
  const originalIds = new Set(players.map((p) => p.id));
  const seats = new Set(players.map((p) => p.seat));
  if (originalIds.size !== players.length || seats.size !== players.length) {
    throw new Error('INVALID_REPLAY_ROSTER');
  }
  for (const p of players) {
    if (!Object.hasOwn(roles, p.id)) throw new Error('INVALID_REPLAY_ROLES');
  }

  const activeMap = new Map();
  for (const [oldId, newId] of replacements.entries()) {
    if (!originalIds.has(oldId)) throw new Error(`SOURCE_NOT_IN_GAME:${oldId}`);
    if (oldId === newId) throw new Error(`NOOP_REPLACEMENT:${oldId}`);
    activeMap.set(oldId, newId);
  }

  const mappedIds = new Set(players.map((p) => activeMap.get(p.id) ?? p.id));
  if (mappedIds.size !== players.length) {
    throw new Error('PARTICIPANT_COLLISION_IN_GAME');
  }

  const tombstoneIds = new Set(options.tombstoneIds ?? []);
  for (const id of tombstoneIds) {
    if (!activeMap.has(id)) throw new Error(`INVALID_TOMBSTONE_ID:${id}`);
  }
  const tombstonesBySeat = new Map();
  const tombstoneLabels = [];
  for (const p of players) {
    if (!tombstoneIds.has(p.id)) continue;
    tombstonesBySeat.set(p.seat, p);
    tombstoneLabels.push('0?' + p.seat + '\\s*号(?:\\s*·)?\\s*' + escapePattern(p.nickname));
  }
  const labelRegex = tombstoneLabels.length
    ? new RegExp('(?<!\\d)(?:' + tombstoneLabels.join('|') + ')', 'gu')
    : null;

  const sortedOldIds = [...activeMap.keys()].sort((a, b) => b.length - a.length);
  const idRegex = new RegExp(sortedOldIds.map(escapePattern).join('|'), 'g');
  const replaceIds = (text) => (activeMap.has(text) ? activeMap.get(text) : text.replace(idRegex, (m) => activeMap.get(m)));

  function ownsTombstone(row, field, inheritedId) {
    const prefix = field.slice(0, -'nickname'.length);
    const id = prefix ? row[prefix + 'Id'] : (row.playerId ?? row.userId ?? row.id);
    const seat = row[prefix ? prefix + 'Seat' : 'seat'];
    if (typeof id === 'string' && tombstoneIds.has(id)) return true;
    if (typeof seat === 'number' && tombstonesBySeat.has(seat)) {
      return row[field] === tombstonesBySeat.get(seat).nickname;
    }
    if (typeof inheritedId === 'string' && tombstoneIds.has(inheritedId)) {
      const p = players.find((item) => item.id === inheritedId);
      return Boolean(p && row[field] === p.nickname);
    }
    return false;
  }

  function visit(value, inheritedId) {
    if (typeof value === 'string') {
      const anonymized = labelRegex
        ? value.replace(labelRegex, (label) => {
            const seat = Number.parseInt(label, 10);
            const p = tombstonesBySeat.get(seat);
            return p ? label.slice(0, -p.nickname.length) + '已注销' : label;
          })
        : value;
      return replaceIds(anonymized);
    }
    if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
      return value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => visit(item, inheritedId));
    }
    if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
      throw new Error('INVALID_REPLAY_VALUE');
    }
    const entries = [];
    const seenKeys = new Set();
    const row = value;
    const ownerCandidate = row.playerId ?? row.userId ?? row.id ?? inheritedId;
    const isTombstonedPersonal = typeof ownerCandidate === 'string' && tombstoneIds.has(ownerCandidate);

    for (const [key, item] of Object.entries(row)) {
      if (isTombstonedPersonal && ['playerCode', 'openid', 'unionid', 'wechatOpenid', 'wechatUnionid', 'avatar', 'avatarUrl', 'wechatAvatarUrl'].includes(key)) {
        continue;
      }
      const nextKey = replaceIds(key);
      if (seenKeys.has(nextKey)) throw new Error(`REPLAY_KEY_COLLISION:${nextKey}`);
      seenKeys.add(nextKey);

      if (typeof item === 'string' && (key === 'nickname' || key.endsWith('Nickname'))) {
        entries.push([nextKey, ownsTombstone(row, key, inheritedId) ? '已注销' : item]);
      } else {
        entries.push([nextKey, visit(item, originalIds.has(key) ? key : inheritedId)]);
      }
    }
    return Object.fromEntries(entries);
  }

  const nextState = visit(state, undefined);
  const recheck = replayRosterSchema.safeParse(nextState);
  if (!recheck.success) throw new Error('POST_REWRITE_REPLAY_INVALID');
  const nextIds = new Set(recheck.data.players.map((p) => p.id));
  if (nextIds.size !== recheck.data.players.length) throw new Error('POST_REWRITE_DUPLICATE_PLAYER_ID');
  for (const p of recheck.data.players) {
    if (!Object.hasOwn(recheck.data.roles, p.id)) throw new Error('POST_REWRITE_MISSING_ROLE');
  }
  return { state: nextState, modified: true };
}

function normalizeUserRow(row) {
  return {
    id: row.id,
    playerCode: row.player_code,
    nickname: row.nickname,
    hasWechat: Boolean(row.wechat_openid || row.wechat_unionid),
    wechatOpenid: row.wechat_openid ?? null,
    avatarUrl: row.avatar_url ?? null,
    wechatAvatarUrl: row.wechat_avatar_url ?? null,
    gamesCount: Number(row.games_count ?? 0),
    favoritesCount: Number(row.favorites_count ?? 0),
  };
}

/** Read-only audit of the full merge plan, identifying blockers, collisions, and per-target game deltas. */
export async function auditPlayerMerge(client, plan) {
  const allCodes = [...new Set([...plan.sourceCodes, ...plan.targetCodes])];
  const userRes = await client.query(
    `SELECT u.id, u.player_code, u.nickname, u.wechat_openid, u.wechat_unionid, u.avatar_url, u.wechat_avatar_url,
       (SELECT count(*)::int FROM game_participants gp JOIN games g ON g.id = gp.game_id
        WHERE gp.user_id = u.id AND g.ended_at IS NOT NULL AND g.state->>'phase' IN ('finished', 'aborted')) AS games_count,
       (SELECT count(*)::int FROM favorites f WHERE f.user_id = u.id) AS favorites_count
     FROM users u
     WHERE u.player_code = ANY($1::text[])`,
    [allCodes],
  );

  const userByCode = new Map();
  const userById = new Map();
  for (const row of userRes.rows) {
    const user = normalizeUserRow(row);
    userByCode.set(user.playerCode, user);
    userById.set(user.id, user);
  }

  const missingSourceCodes = plan.sourceCodes.filter((c) => !userByCode.has(c));
  const missingTargetCodes = plan.targetCodes.filter((c) => !userByCode.has(c));
  const sourceUsers = plan.sourceCodes.map((c) => userByCode.get(c)).filter(Boolean);
  const targetUsers = plan.targetCodes.map((c) => userByCode.get(c)).filter(Boolean);
  const sourceIds = sourceUsers.map((u) => u.id);
  const allIds = [...userById.keys()];

  const targetIdBySourceId = new Map();
  for (const m of plan.mappings) {
    const src = userByCode.get(m.sourceCode);
    const dst = userByCode.get(m.targetCode);
    if (src && dst) targetIdBySourceId.set(src.id, dst.id);
  }

  const activeBlockers = allIds.length
    ? (await client.query(
        `SELECT DISTINCT u.id, u.player_code AS "playerCode", u.nickname, 'active_room' AS reason
         FROM users u
         WHERE u.id = ANY($1::uuid[]) AND (
           EXISTS (
             SELECT 1 FROM rooms r WHERE r.phase <> 'closed'
               AND (r.host_id = u.id OR EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = u.id))
           )
           OR EXISTS (
             SELECT 1 FROM games g JOIN game_participants gp ON gp.game_id = g.id
             WHERE gp.user_id = u.id AND (g.ended_at IS NULL OR COALESCE(g.state->>'phase', '') NOT IN ('finished', 'aborted'))
           )
         )`,
        [allIds],
      )).rows
    : [];

  const dedicatedRoomBlockers = sourceIds.length
    ? (await client.query(
        `SELECT d.id, d.code, d.name, d.manager_id AS "managerId", u.player_code AS "playerCode"
         FROM dedicated_rooms d JOIN users u ON u.id = d.manager_id
         WHERE d.manager_id = ANY($1::uuid[])`,
        [sourceIds],
      )).rows
    : [];

  const auxCounts = sourceIds.length
    ? (await client.query(
        `SELECT
           (SELECT count(*)::int FROM favorites WHERE user_id = ANY($1::uuid[])) AS favorites,
           (SELECT count(*)::int FROM friends WHERE user_id = ANY($1::uuid[]) OR friend_id = ANY($1::uuid[])) AS friends,
           (SELECT count(*)::int FROM direct_messages WHERE sender_id = ANY($1::uuid[]) OR receiver_id = ANY($1::uuid[])) AS "directMessages",
           (SELECT count(*)::int FROM setting_presets WHERE user_id = ANY($1::uuid[])) AS "settingPresets",
           (SELECT count(*)::int FROM sessions WHERE user_id = ANY($1::uuid[])) AS sessions,
           (SELECT count(*)::int FROM command_receipts WHERE user_id = ANY($1::uuid[])) AS "commandReceipts",
           (SELECT count(*)::int FROM room_members WHERE user_id = ANY($1::uuid[])) AS "roomMembers",
           (SELECT count(*)::int FROM rooms WHERE host_id = ANY($1::uuid[]) AND phase = 'closed') AS "closedHostedRooms",
           (SELECT count(*)::int FROM user_memberships WHERE user_id = ANY($1::uuid[])) AS memberships,
           (SELECT count(*)::int FROM redemption_codes WHERE redeemed_by = ANY($1::uuid[])) AS "redemptionCodes",
           (SELECT count(*)::int FROM player_code_audit WHERE user_id = ANY($1::uuid[])) AS "playerCodeAudit"`,
        [sourceIds],
      )).rows[0]
    : {
        favorites: 0, friends: 0, directMessages: 0, settingPresets: 0, sessions: 0,
        commandReceipts: 0, roomMembers: 0, closedHostedRooms: 0, memberships: 0, redemptionCodes: 0, playerCodeAudit: 0,
      };

  const gameRows = sourceIds.length
    ? (await client.query(
        `SELECT g.id, g.ruleset_version, g.ended_at, g.state,
           ARRAY(SELECT gp.user_id::text FROM game_participants gp WHERE gp.game_id = g.id ORDER BY gp.user_id) AS participant_ids
         FROM games g
         WHERE EXISTS (
           SELECT 1 FROM game_participants gp WHERE gp.game_id = g.id AND gp.user_id = ANY($1::uuid[])
         )
         ORDER BY g.id`,
        [sourceIds],
      )).rows
    : [];

  const unfinishedGames = [];
  const invalidStates = [];
  const invalidOverrides = [];
  const collisions = [];
  const gamePlans = [];
  const migratedByTarget = new Map();
  const collisionSkipsByTarget = new Map();

  const overrideTargetByGameAndSource = new Map();
  for (const o of plan.overrides ?? []) {
    const srcUser = userByCode.get(o.sourceCode);
    const dstUser = userByCode.get(o.targetCode);
    if (!srcUser || !dstUser) continue;
    const matches = gameRows.filter((r) => (o.gameId ? r.id.toLowerCase() === o.gameId : r.id.toLowerCase().startsWith(o.gameIdPrefix)));
    if (matches.length !== 1) {
      invalidOverrides.push({ override: o, reason: `MATCH_COUNT_${matches.length}` });
      continue;
    }
    const matchedRow = matches[0];
    if (!matchedRow.participant_ids.includes(srcUser.id)) {
      invalidOverrides.push({ override: o, gameId: matchedRow.id, reason: 'SOURCE_NOT_IN_GAME' });
      continue;
    }
    let gameMap = overrideTargetByGameAndSource.get(matchedRow.id);
    if (!gameMap) {
      gameMap = new Map();
      overrideTargetByGameAndSource.set(matchedRow.id, gameMap);
    }
    if (gameMap.has(srcUser.id)) {
      invalidOverrides.push({ override: o, gameId: matchedRow.id, reason: 'DUPLICATE_GAME_SOURCE_OVERRIDE' });
      continue;
    }
    gameMap.set(srcUser.id, dstUser.id);
  }

  for (const row of gameRows) {
    const phase = row.state?.phase;
    if (!row.ended_at || !['finished', 'aborted'].includes(phase)) {
      unfinishedGames.push({ gameId: row.id, phase: phase ?? null, endedAt: row.ended_at ?? null });
      continue;
    }
    const parsed = replayRosterSchema.safeParse(row.state);
    if (!parsed.success) {
      invalidStates.push({ gameId: row.id, reason: 'INVALID_REPLAY_SCHEMA' });
      continue;
    }
    const statePlayers = parsed.data.players;
    const seatById = new Map(statePlayers.map((p) => [p.id, p.seat]));
    const nickById = new Map(statePlayers.map((p) => [p.id, p.nickname]));
    const stateIdSet = new Set(statePlayers.map((p) => p.id));
    const participantSet = new Set(row.participant_ids);
    const allParticipantsInState = row.participant_ids.every((id) => stateIdSet.has(id));
    const unknownMissingSeat = statePlayers.some((p) => !participantSet.has(p.id) && p.nickname !== '已注销');
    if (stateIdSet.size !== statePlayers.length || !allParticipantsInState || unknownMissingSeat) {
      invalidStates.push({ gameId: row.id, reason: 'PARTICIPANTS_MISMATCH_STATE' });
      continue;
    }

    const rowOverrides = overrideTargetByGameAndSource.get(row.id);
    const clusterMembers = new Map();
    for (const uid of row.participant_ids) {
      const targetId = rowOverrides?.get(uid) ?? targetIdBySourceId.get(uid) ?? (userById.has(uid) && !targetIdBySourceId.has(uid) ? uid : null);
      if (!targetId) continue;
      const list = clusterMembers.get(targetId) ?? [];
      list.push(uid);
      clusterMembers.set(targetId, list);
    }

    const migrations = [];
    const collidingSeats = [];
    for (const [targetId, members] of clusterMembers.entries()) {
      const hasNativeTarget = members.includes(targetId);
      const sourceMembers = members.filter((id) => id !== targetId);
      if (!sourceMembers.length) continue;

      if (members.length === 1) {
        const srcId = sourceMembers[0];
        migrations.push({ sourceId: srcId, targetId });
        migratedByTarget.set(targetId, (migratedByTarget.get(targetId) ?? 0) + 1);
      } else {
        sourceMembers.sort((a, b) => (seatById.get(a) ?? 99) - (seatById.get(b) ?? 99));
        let keeperId = targetId;
        let toMigrate = null;
        let extras = sourceMembers;
        if (!hasNativeTarget) {
          toMigrate = sourceMembers[0];
          keeperId = toMigrate;
          extras = sourceMembers.slice(1);
          migrations.push({ sourceId: toMigrate, targetId });
          migratedByTarget.set(targetId, (migratedByTarget.get(targetId) ?? 0) + 1);
        }
        for (const extraId of extras) {
          collidingSeats.push(extraId);
          collisionSkipsByTarget.set(targetId, (collisionSkipsByTarget.get(targetId) ?? 0) + 1);
        }
        const targetUser = userById.get(targetId);
        collisions.push({
          gameId: row.id,
          endedAt: row.ended_at instanceof Date ? row.ended_at.toISOString() : String(row.ended_at),
          rulesetVersion: row.ruleset_version,
          targetCode: targetUser.playerCode,
          targetNickname: targetUser.nickname,
          keptSeat: {
            userId: keeperId,
            playerCode: userById.get(keeperId)?.playerCode ?? null,
            seat: seatById.get(keeperId) ?? null,
            nickname: nickById.get(keeperId) ?? null,
            alreadyTarget: hasNativeTarget,
          },
          collidingSeats: extras.map((id) => ({
            userId: id,
            playerCode: userById.get(id)?.playerCode ?? null,
            seat: seatById.get(id) ?? null,
            nickname: nickById.get(id) ?? null,
          })),
        });
      }
    }

    if (migrations.length || collidingSeats.length) {
      gamePlans.push({
        gameId: row.id,
        migrations,
        collidingSeats,
      });
    }
  }

  const targetsSummary = targetUsers.map((t) => {
    const srcCodes = plan.sourcesByTarget.get(t.playerCode) ?? [];
    const srcs = srcCodes.map((c) => userByCode.get(c)).filter(Boolean);
    const migratedGames = migratedByTarget.get(t.id) ?? 0;
    const collisionSkipped = collisionSkipsByTarget.get(t.id) ?? 0;
    return {
      targetCode: t.playerCode,
      targetId: t.id,
      nickname: t.nickname,
      beforeGames: t.gamesCount,
      migratedGames,
      collisionSkippedSeats: collisionSkipped,
      expectedAfterGames: t.gamesCount + migratedGames,
      sources: srcs.map((s) => ({
        playerCode: s.playerCode,
        userId: s.id,
        nickname: s.nickname,
        gamesCount: s.gamesCount,
        favoritesCount: s.favoritesCount,
      })),
    };
  });

  const eligible = missingSourceCodes.length === 0
    && missingTargetCodes.length === 0
    && activeBlockers.length === 0
    && dedicatedRoomBlockers.length === 0
    && unfinishedGames.length === 0
    && invalidStates.length === 0
    && invalidOverrides.length === 0;

  return {
    eligible,
    hasCollisions: collisions.length > 0,
    totalMappings: plan.mappings.length,
    totalOverrides: (plan.overrides ?? []).length,
    totalTargets: targetUsers.length,
    totalSourcesFound: sourceUsers.length,
    totalGamesTouched: gamePlans.length,
    totalMigratedSeats: gamePlans.reduce((sum, g) => sum + g.migrations.length, 0),
    totalCollisionSeats: collisions.reduce((sum, c) => sum + c.collidingSeats.length, 0),
    missingSourceCodes,
    missingTargetCodes,
    activeBlockers,
    dedicatedRoomBlockers,
    unfinishedGames,
    invalidStates,
    invalidOverrides,
    auxiliaryCleanupCounts: auxCounts,
    collisions,
    targets: targetsSummary,
    _internal: { sourceIds, sourceUsers, targetUsers, gamePlans },
  };
}

function summarizeAuditForOutput(audit) {
  const { _internal, ...rest } = audit;
  return rest;
}

async function cleanupSourceContentSafetyAndImages(client, sourceUsers) {
  const sourceIds = sourceUsers.map((u) => u.id);
  if (!sourceIds.length) return [];

  const candidateIds = new Set();
  for (const u of sourceUsers) {
    for (const url of [u.avatarUrl, u.wechatAvatarUrl]) {
      const m = url?.match(/\/api\/avatars\/([a-f0-9]{64})$/);
      if (m) candidateIds.add(m[1]);
    }
  }
  const uploaded = await client.query(
    'SELECT image_id FROM privacy_avatar_uploads WHERE user_id = ANY($1::uuid[])',
    [sourceIds],
  );
  for (const row of uploaded.rows) candidateIds.add(row.image_id);

  const dataHash = "encode(sha256(convert_to('data:'||i.mime||';base64,'||replace(encode(i.data,'base64'),chr(10),''),'UTF8')),'hex')";
  const hashLinked = await client.query(
    `SELECT i.id FROM content_safety_images i
     WHERE ${dataHash} IN (
       SELECT content_hash FROM content_safety_checks WHERE user_id = ANY($1::uuid[]) AND kind = 'image'
       UNION SELECT content_hash FROM content_safety_reviews WHERE user_id = ANY($1::uuid[]) AND kind = 'image'
     )`,
    [sourceIds],
  );
  for (const row of hashLinked.rows) candidateIds.add(row.id);

  await client.query('DELETE FROM privacy_avatar_uploads WHERE user_id = ANY($1::uuid[])', [sourceIds]);

  await client.query(
    `UPDATE content_safety_checks x SET user_id = NULL, trace_id = NULL
     WHERE x.user_id = ANY($1::uuid[]) AND x.decision = 'pass' AND (
       (x.kind = 'profile' AND x.content_hash IN (
         SELECT encode(sha256(convert_to(nickname, 'UTF8')), 'hex') FROM users WHERE NOT (id = ANY($1::uuid[]))
         UNION ALL SELECT encode(sha256(convert_to(name, 'UTF8')), 'hex') FROM setting_presets
         UNION ALL SELECT encode(sha256(convert_to(name, 'UTF8')), 'hex') FROM dedicated_rooms
       ))
       OR (x.kind = 'chat' AND x.content_hash IN (
         SELECT encode(sha256(convert_to(message, 'UTF8')), 'hex') FROM direct_messages
         WHERE NOT (sender_id = ANY($1::uuid[])) AND NOT (receiver_id = ANY($1::uuid[]))
       ))
     )`,
    [sourceIds],
  );
  await client.query('DELETE FROM content_safety_reviews WHERE user_id = ANY($1::uuid[])', [sourceIds]);
  await client.query('DELETE FROM content_safety_checks WHERE user_id = ANY($1::uuid[])', [sourceIds]);

  const idArray = [...candidateIds];
  if (!idArray.length) return [];
  await client.query('SELECT id FROM content_safety_images WHERE id = ANY($1::text[]) ORDER BY id FOR UPDATE', [idArray]);
  const deleted = await client.query(
    `DELETE FROM content_safety_images i
     WHERE id = ANY($1::text[])
       AND NOT EXISTS (SELECT 1 FROM privacy_avatar_uploads a WHERE a.image_id = i.id)
       AND NOT EXISTS (
         SELECT 1 FROM users u WHERE u.avatar_url LIKE '%/api/avatars/' || i.id
           OR u.wechat_avatar_url LIKE '%/api/avatars/' || i.id
           OR 'data:' || i.mime || ';base64,' || replace(encode(i.data, 'base64'), chr(10), '') IN (u.avatar_url, u.wechat_avatar_url)
       )
     RETURNING i.id`,
    [idArray],
  );
  return deleted.rows.map((r) => r.id);
}

/** Execute battle-record merge and full erasure of source accounts inside one atomic PostgreSQL transaction. */
export async function applyPlayerMerge(client, plan, options = {}) {
  const handleCollisions = options.handleCollisions ?? 'fail';
  if (!['fail', 'tombstone'].includes(handleCollisions)) {
    throw new Error(`Unsupported handleCollisions policy: ${handleCollisions}`);
  }

  const allCodes = [...new Set([...plan.sourceCodes, ...plan.targetCodes])];
  await client.query('BEGIN');
  let commitAttempted = false;
  try {
    await client.query("SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '120s'");
    await client.query(
      'SELECT id FROM users WHERE player_code = ANY($1::text[]) ORDER BY id FOR NO KEY UPDATE',
      [allCodes],
    );
    await client.query(
      `SELECT g.id FROM games g
       WHERE EXISTS (
         SELECT 1 FROM game_participants gp JOIN users u ON u.id = gp.user_id
         WHERE gp.game_id = g.id AND u.player_code = ANY($1::text[])
       )
       ORDER BY g.id FOR UPDATE OF g`,
      [plan.sourceCodes],
    );

    const audit = await auditPlayerMerge(client, plan);
    if (!audit.eligible) {
      throw new Error(`MERGE_AUDIT_FAILED: ${JSON.stringify({
        missingSourceCodes: audit.missingSourceCodes,
        missingTargetCodes: audit.missingTargetCodes,
        activeBlockers: audit.activeBlockers,
        dedicatedRoomBlockers: audit.dedicatedRoomBlockers,
        unfinishedGames: audit.unfinishedGames,
        invalidStates: audit.invalidStates,
        invalidOverrides: audit.invalidOverrides,
      })}`);
    }
    if (audit.hasCollisions && handleCollisions !== 'tombstone') {
      throw new Error(`MERGE_COLLISIONS_DETECTED: ${audit.collisions.length} game(s) have multiple accounts from the same merge group. Re-run with handleCollisions='tombstone' after reviewing dry-run.`);
    }

    const { sourceIds, sourceUsers, targetUsers, gamePlans } = audit._internal;
    const sourceCodes = sourceUsers.map((u) => u.playerCode);
    const sourceOpenids = sourceUsers.map((u) => u.wechatOpenid).filter(Boolean);

    // Clear source accounts' favorites first (FK references game_participants).
    const deletedFavorites = (await client.query(
      'DELETE FROM favorites WHERE user_id = ANY($1::uuid[])',
      [sourceIds],
    )).rowCount;

    let rewrittenGames = 0;
    let migratedSeats = 0;
    let tombstonedSeats = 0;

    for (const gp of gamePlans) {
      const row = (await client.query('SELECT state FROM games WHERE id = $1', [gp.gameId])).rows[0];
      const replacements = new Map();
      const tombstoneIds = new Set();
      for (const m of gp.migrations) {
        replacements.set(m.sourceId, m.targetId);
      }
      for (const cId of gp.collidingSeats) {
        replacements.set(cId, randomUUID());
        tombstoneIds.add(cId);
      }
      const { state: nextState } = rewriteGameParticipantState(row.state, replacements, { tombstoneIds });
      await client.query('UPDATE games SET state = $2 WHERE id = $1', [gp.gameId, nextState]);

      if (gp.collidingSeats.length) {
        const delRes = await client.query(
          'DELETE FROM game_participants WHERE game_id = $1 AND user_id = ANY($2::uuid[])',
          [gp.gameId, gp.collidingSeats],
        );
        if (delRes.rowCount !== gp.collidingSeats.length) {
          throw new Error(`COLLIDING_PARTICIPANT_DELETE_MISMATCH:${gp.gameId}`);
        }
        tombstonedSeats += delRes.rowCount;
      }

      for (const m of gp.migrations) {
        const updRes = await client.query(
          'UPDATE game_participants SET user_id = $3 WHERE game_id = $1 AND user_id = $2',
          [gp.gameId, m.sourceId, m.targetId],
        );
        if (updRes.rowCount !== 1) {
          throw new Error(`PARTICIPANT_UPDATE_MISMATCH:${gp.gameId}:${m.sourceId}`);
        }
        migratedSeats += 1;
      }
      rewrittenGames += 1;
    }

    // Erase source accounts and retire their player_codes without merging non-game data.
    await client.query('DELETE FROM setting_presets WHERE user_id = ANY($1::uuid[])', [sourceIds]);
    await client.query('DELETE FROM direct_messages WHERE sender_id = ANY($1::uuid[]) OR receiver_id = ANY($1::uuid[])', [sourceIds]);
    await client.query('DELETE FROM friends WHERE user_id = ANY($1::uuid[]) OR friend_id = ANY($1::uuid[])', [sourceIds]);
    await client.query('DELETE FROM user_memberships WHERE user_id = ANY($1::uuid[])', [sourceIds]);
    await client.query('DELETE FROM account_security_audit WHERE user_id = ANY($1::uuid[])', [sourceIds]);
    await client.query('DELETE FROM sessions WHERE user_id = ANY($1::uuid[])', [sourceIds]);
    if (sourceOpenids.length) {
      await client.query(
        'UPDATE sessions SET wechat_actor_openid = NULL, wechat_actor_verified_at = NULL WHERE wechat_actor_openid = ANY($1::text[])',
        [sourceOpenids],
      );
    }
    await client.query('DELETE FROM command_receipts WHERE user_id = ANY($1::uuid[])', [sourceIds]);
    await client.query('DELETE FROM room_members WHERE user_id = ANY($1::uuid[])', [sourceIds]);
    await client.query("UPDATE rooms SET host_id = NULL, password_hash = NULL WHERE host_id = ANY($1::uuid[]) AND phase = 'closed'", [sourceIds]);
    await client.query('DELETE FROM player_code_audit WHERE user_id = ANY($1::uuid[])', [sourceIds]);
    await client.query("UPDATE player_code_reservations SET user_id = NULL, note = '' WHERE user_id = ANY($1::uuid[])", [sourceIds]);
    await client.query(
      `INSERT INTO player_code_reservations(code, state)
       SELECT code, 'retired' FROM unnest($1::text[]) AS code
       ON CONFLICT (code) DO UPDATE SET state = 'retired', user_id = NULL, note = ''`,
      [sourceCodes],
    );
    await client.query(
      "UPDATE privacy_requests SET user_id = NULL, status = 'superseded', outcome = 'account', resolved_at = now() WHERE user_id = ANY($1::uuid[])",
      [sourceIds],
    );
    const deletedAvatarImages = await cleanupSourceContentSafetyAndImages(client, sourceUsers);
    await client.query('UPDATE redemption_codes SET redeemed_by = NULL WHERE redeemed_by = ANY($1::uuid[])', [sourceIds]);

    const delUsers = await client.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [sourceIds]);
    if (delUsers.rowCount !== sourceIds.length) {
      throw new Error(`USER_DELETE_COUNT_MISMATCH:${delUsers.rowCount}!=${sourceIds.length}`);
    }

    // In-transaction verification readbacks before COMMIT.
    const leftoverUsers = (await client.query(
      'SELECT count(*)::int AS n FROM users WHERE id = ANY($1::uuid[]) OR player_code = ANY($2::text[])',
      [sourceIds, sourceCodes],
    )).rows[0].n;
    if (leftoverUsers !== 0) throw new Error(`VERIFY_LEFTOVER_USERS:${leftoverUsers}`);

    const leftoverParticipants = (await client.query(
      'SELECT count(*)::int AS n FROM game_participants WHERE user_id = ANY($1::uuid[])',
      [sourceIds],
    )).rows[0].n;
    if (leftoverParticipants !== 0) throw new Error(`VERIFY_LEFTOVER_PARTICIPANTS:${leftoverParticipants}`);

    const retiredCount = (await client.query(
      "SELECT count(*)::int AS n FROM player_code_reservations WHERE code = ANY($1::text[]) AND state = 'retired'",
      [sourceCodes],
    )).rows[0].n;
    if (retiredCount !== sourceCodes.length) throw new Error(`VERIFY_RETIRED_CODES:${retiredCount}!=${sourceCodes.length}`);

    if (gamePlans.length) {
      const touchedIds = gamePlans.map((g) => g.gameId);
      const mismatch = await client.query(
        `SELECT g.id FROM games g
         WHERE g.id = ANY($1::uuid[]) AND (
           jsonb_array_length(g.state->'players') < (SELECT count(*)::int FROM game_participants gp WHERE gp.game_id = g.id)
           OR EXISTS (
             SELECT 1 FROM game_participants gp WHERE gp.game_id = g.id
               AND (
                 NOT (g.state->'roles' ? gp.user_id::text)
                 OR NOT EXISTS (
                   SELECT 1 FROM jsonb_array_elements(g.state->'players') p WHERE p->>'id' = gp.user_id::text
                 )
               )
           )
           OR EXISTS (
             SELECT 1 FROM jsonb_array_elements(g.state->'players') p
             WHERE NOT (g.state->'roles' ? (p->>'id'))
               OR (
                 p->>'nickname' <> '已注销'
                 AND NOT EXISTS (
                   SELECT 1 FROM game_participants gp WHERE gp.game_id = g.id AND gp.user_id::text = p->>'id'
                 )
               )
           )
         )`,
        [touchedIds],
      );
      if (mismatch.rowCount) {
        throw new Error(`VERIFY_POST_MERGE_GAME_INTEGRITY:${mismatch.rows.map((r) => r.id).join(',')}`);
      }
    }

    const postTargetRes = await client.query(
      `SELECT u.id, u.player_code,
         (SELECT count(*)::int FROM game_participants gp JOIN games g ON g.id = gp.game_id
          WHERE gp.user_id = u.id AND g.ended_at IS NOT NULL AND g.state->>'phase' IN ('finished', 'aborted')) AS games_count
       FROM users u WHERE u.id = ANY($1::uuid[])`,
      [targetUsers.map((t) => t.id)],
    );
    const afterById = new Map(postTargetRes.rows.map((r) => [r.id, Number(r.games_count)]));
    const verifiedTargets = audit.targets.map((t) => {
      const afterGames = afterById.get(t.targetId) ?? -1;
      if (afterGames !== t.expectedAfterGames) {
        throw new Error(`VERIFY_TARGET_COUNT_MISMATCH:${t.targetCode}:${afterGames}!=${t.expectedAfterGames}`);
      }
      return { ...t, afterGames };
    });

    commitAttempted = true;
    await client.query('COMMIT');
    return {
      status: 'committed',
      deletedUsers: delUsers.rowCount,
      retiredCodes: retiredCount,
      rewrittenGames,
      migratedSeats,
      tombstonedSeats,
      deletedFavorites,
      deletedAvatarImages: deletedAvatarImages.length,
      targets: verifiedTargets,
      collisions: audit.collisions,
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Keep original failure */ }
    if (commitAttempted) {
      const uncertain = new Error('Commit outcome uncertain. Verify database state before retrying.');
      uncertain.code = 'COMMIT_OUTCOME_UNCERTAIN';
      throw uncertain;
    }
    throw error;
  }
}

export function parseCliArgs(argv = process.argv.slice(2)) {
  const args = {
    planPath: null,
    apply: false,
    confirmBackup: false,
    handleCollisions: 'fail',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--plan') {
      args.planPath = argv[++i] ?? null;
    } else if (token === '--dry-run') {
      args.apply = false;
    } else if (token === '--apply') {
      args.apply = true;
    } else if (token === '--confirm-backup') {
      args.confirmBackup = true;
    } else if (token === '--handle-collisions') {
      args.handleCollisions = argv[++i] ?? 'fail';
    } else if (token.startsWith('--handle-collisions=')) {
      args.handleCollisions = token.slice('--handle-collisions='.length);
    } else {
      throw new Error(`Unknown CLI argument: ${token}`);
    }
  }
  if (!args.planPath) {
    throw new Error('Usage: merge-player-records.mjs --plan /path/to/merge-plan.json [--dry-run | --apply --confirm-backup --handle-collisions=fail|tombstone]');
  }
  if (args.apply && !args.confirmBackup) {
    throw new Error('--apply requires --confirm-backup after taking a PostgreSQL dump backup.');
  }
  return args;
}

export async function main(argv = process.argv.slice(2)) {
  const cliArgs = parseCliArgs(argv);
  const rawPlan = JSON.parse(readFileSync(resolve(cliArgs.planPath), 'utf8'));
  const plan = parseMergePlan(rawPlan);

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required; its value must remain private.');
  }
  const { Client } = loadDep('pg');
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    application_name: 'avalon-player-merge',
  });
  await client.connect();
  try {
    if (!cliArgs.apply) {
      await client.query('BEGIN READ ONLY');
      try {
        const audit = await auditPlayerMerge(client, plan);
        console.log(JSON.stringify({ mode: 'dry-run', ...summarizeAuditForOutput(audit) }, null, 2));
        if (!audit.eligible) process.exitCode = 2;
      } finally {
        await client.query('ROLLBACK');
      }
      return;
    }
    const receipt = await applyPlayerMerge(client, plan, {
      handleCollisions: cliArgs.handleCollisions,
    });
    console.log(JSON.stringify({ mode: 'apply', ...receipt }, null, 2));
  } finally {
    try { await client.end(); } catch { /* ignore transport close failure */ }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error?.message || String(error));
    process.exitCode = 1;
  });
}
