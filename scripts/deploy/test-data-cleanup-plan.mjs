/**
 * Fail-closed, read-only cleanup planning. Identity evidence must be supplied by
 * an operator from independently established test-run provenance. Nickname
 * patterns and player codes alone are deliberately never evidence.
 *
 * The caller owns a consistent complete snapshot, live FK discovery, backup,
 * transaction locking/revalidation, exact-ID deletion and invariant checks.
 */
export const CLEANUP_SNAPSHOT_TABLES = Object.freeze([
  'users', 'sessions', 'rooms', 'room_members', 'games', 'game_participants',
  'favorites', 'command_receipts', 'setting_presets', 'friends', 'direct_messages',
  'user_memberships', 'redemption_codes', 'dedicated_rooms',
  'player_code_reservations', 'player_code_audit', 'content_safety_checks',
  'content_safety_reviews',
]);

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sorted = values => [...values].sort();
const unique = values => [...new Set(values)];
const dateValue = value => value instanceof Date ? value.toISOString() : value;
const sameValue = (actual, expected, key) => key.endsWith('_at')
  ? Number.isFinite(Date.parse(dateValue(actual))) && Date.parse(dateValue(actual)) === Date.parse(dateValue(expected))
  : JSON.stringify(actual) === JSON.stringify(expected);

function indexRows(rows, table) {
  const map = new Map();
  for (const row of rows) {
    if (!row || typeof row !== 'object' || !uuidPattern.test(row.id ?? '') || map.has(row.id)) {
      throw new Error(`Invalid or duplicate ${table} id`);
    }
    map.set(row.id, row);
  }
  return map;
}

function evidenceIndex(rows, required, name) {
  if (!Array.isArray(rows)) throw new Error(`${name} evidence must be an array`);
  const map = indexRows(rows, `${name} evidence`);
  for (const row of rows) {
    for (const key of required) {
      if (!Object.hasOwn(row, key) || typeof row[key] !== 'string' || !row[key]) {
        throw new Error(`${name} evidence requires ${key}`);
      }
      if (key.endsWith('_at') && !Number.isFinite(Date.parse(row[key]))) throw new Error(`Invalid ${name} evidence ${key}`);
    }
  }
  return map;
}

export function planTestDataCleanup(snapshot, evidence) {
  for (const name of CLEANUP_SNAPSHOT_TABLES) {
    if (!Array.isArray(snapshot?.[name])) throw new Error(`Complete snapshot requires ${name}`);
  }
  const users = indexRows(snapshot.users, 'users');
  const rooms = indexRows(snapshot.rooms, 'rooms');
  const games = indexRows(snapshot.games, 'games');
  const userEvidence = evidenceIndex(evidence?.users, ['id', 'nickname', 'player_code', 'created_at'], 'users');
  const gameEvidence = evidence?.games === undefined ? null : evidenceIndex(evidence.games, ['id'], 'games');
  const candidates = new Set();
  const exclusions = new Map();
  const exclude = (id, reason, reference) => {
    if (!userEvidence.has(id)) return;
    const key = `${id}:${reason}:${reference ?? ''}`;
    exclusions.set(key, { id, reason, ...(reference ? { reference } : {}) });
    candidates.delete(id);
  };
  for (const [id, expected] of userEvidence) {
    const actual = users.get(id);
    if (!actual || Object.entries(expected).some(([key, value]) => !sameValue(actual[key], value, key))) {
      exclude(id, 'IDENTITY_EVIDENCE_MISMATCH');
    } else candidates.add(id);
  }

  const group = (rows, key) => {
    const map = new Map();
    for (const row of rows) {
      const list = map.get(row[key]) ?? [];
      list.push(row);
      map.set(row[key], list);
    }
    return map;
  };
  const participants = group(snapshot.game_participants, 'game_id');
  const roomGames = group(snapshot.games, 'room_id');
  const roomMembers = group(snapshot.room_members, 'room_id');
  const roomReceipts = group(snapshot.command_receipts, 'room_id');
  const stateText = new Map(snapshot.games.map(g => [g.id, JSON.stringify(g.state ?? null)]));
  // Search IDs anywhere in JSON, including role-map keys and historical logs.
  const mentions = (text, ids) => [...ids].filter(id => text.includes(id));

  let eligibleGames = new Set();
  let eligibleRooms = new Set();
  let changed;
  do {
    const previousSize = candidates.size;
    for (const id of [...candidates]) {
      const user = users.get(id);
      if (user.wechat_openid || user.wechat_unionid || snapshot.sessions.some(s => s.user_id === id && s.wechat_actor_openid)) exclude(id, 'WECHAT_IDENTITY');
      if (snapshot.dedicated_rooms.some(r => r.manager_id === id)) exclude(id, 'DEDICATED_ROOM_MANAGER');
      if (snapshot.user_memberships.some(m => m.user_id === id && (m.is_banned || m.vip_until))) exclude(id, 'MANAGED_MEMBERSHIP');
      if (snapshot.redemption_codes.some(r => r.redeemed_by === id)) exclude(id, 'REDEMPTION_HISTORY');
      if (snapshot.player_code_audit.some(r => r.user_id === id) || snapshot.player_code_reservations.some(r => r.user_id === id)) exclude(id, 'MANAGED_PLAYER_CODE');
      if (snapshot.content_safety_checks.some(r => r.user_id === id) || snapshot.content_safety_reviews.some(r => r.user_id === id)) exclude(id, 'CONTENT_SAFETY_HISTORY');
      if (snapshot.friends.some(r => (r.user_id === id && !candidates.has(r.friend_id)) || (r.friend_id === id && !candidates.has(r.user_id)))) exclude(id, 'EXTERNAL_FRIEND');
      if (snapshot.direct_messages.some(r => (r.sender_id === id && !candidates.has(r.receiver_id)) || (r.receiver_id === id && !candidates.has(r.sender_id)))) exclude(id, 'EXTERNAL_MESSAGE');
      if (snapshot.room_members.some(r => r.user_id === id && (r.connection_id || !rooms.has(r.room_id)))) exclude(id, 'LIVE_OR_ORPHAN_MEMBERSHIP');
      if (snapshot.game_participants.some(p => p.user_id === id && !games.has(p.game_id))) exclude(id, 'ORPHAN_PARTICIPATION');
      if (snapshot.command_receipts.some(r => r.user_id === id && !rooms.has(r.room_id))) exclude(id, 'ORPHAN_RECEIPT');
    }

    eligibleGames = new Set();
    for (const game of snapshot.games) {
      const jsonPlayers = Array.isArray(game.state?.players) ? game.state.players.map(p => p?.id) : [];
      const rows = participants.get(game.id) ?? [];
      const durablePlayers = rows.map(p => p.user_id);
      const involved = unique([...jsonPlayers, ...durablePlayers, ...mentions(stateText.get(game.id), candidates)]);
      const testInvolved = involved.filter(id => candidates.has(id));
      if (!testInvolved.length) continue;
      const jsonSet = new Set(jsonPlayers);
      const durableSet = new Set(durablePlayers);
      let reason;
      if (!jsonPlayers.length || jsonSet.size !== jsonPlayers.length || durableSet.size !== durablePlayers.length
        || sorted(jsonSet).join(',') !== sorted(durableSet).join(',') || jsonPlayers.some(id => !uuidPattern.test(id ?? ''))) reason = 'PARTICIPANT_SET_MISMATCH';
      else if (involved.some(id => !candidates.has(id)) || mentions(stateText.get(game.id), [...users.keys()].filter(id => !candidates.has(id))).length) reason = 'MIXED_OR_EXTERNAL_GAME';
      else if (!game.ended_at || !['finished', 'aborted'].includes(game.state.phase)) reason = 'UNFINISHED_GAME';
      else if (!rooms.has(game.room_id)) reason = 'ORPHAN_GAME_ROOM';
      else if (gameEvidence && (!gameEvidence.has(game.id) || Object.entries(gameEvidence.get(game.id)).some(([key, value]) => !sameValue(game[key], value, key)))) reason = 'GAME_EVIDENCE_MISMATCH';
      if (reason) for (const id of testInvolved) exclude(id, reason, game.id);
      else eligibleGames.add(game.id);
    }

    eligibleRooms = new Set();
    for (const room of snapshot.rooms) {
      const members = roomMembers.get(room.id) ?? [];
      const receipts = roomReceipts.get(room.id) ?? [];
      const containedGames = roomGames.get(room.id) ?? [];
      const roomJson = JSON.stringify([room.settings, ...receipts.map(r => [r.command_body, r.result])]);
      const related = unique([room.host_id, ...members.map(m => m.user_id), ...receipts.map(r => r.user_id), ...containedGames.flatMap(g => (participants.get(g.id) ?? []).map(p => p.user_id)), ...mentions(roomJson, candidates)]);
      const testRelated = related.filter(id => candidates.has(id));
      if (!testRelated.length) continue;
      let reason;
      if (room.phase !== 'closed') reason = 'ROOM_NOT_CLOSED';
      else if (room.dedicated_room_id) reason = 'DEDICATED_ROOM';
      else if (related.some(id => !candidates.has(id)) || containedGames.some(g => !eligibleGames.has(g.id))) reason = 'MIXED_OR_PRESERVED_ROOM';
      else if (room.current_game_id && !containedGames.some(g => g.id === room.current_game_id)) reason = 'EXTERNAL_CURRENT_GAME';
      else if (members.some(m => m.connection_id)) reason = 'LIVE_ROOM';
      else {
        if (mentions(roomJson, [...users.keys()].filter(id => !candidates.has(id))).length) reason = 'EXTERNAL_ROOM_JSON_REFERENCE';
      }
      if (reason) for (const id of testRelated) exclude(id, reason, room.id);
      else eligibleRooms.add(room.id);
    }
    // A game may have been eligible before its room rejected a candidate.
    changed = previousSize !== candidates.size;
  } while (changed);

  return {
    userIds: sorted(candidates),
    gameIds: sorted(eligibleGames),
    roomIds: sorted(eligibleRooms),
    excluded: [...exclusions.values()].sort((a, b) => `${a.id}:${a.reason}:${a.reference ?? ''}`.localeCompare(`${b.id}:${b.reason}:${b.reference ?? ''}`)),
  };
}
