import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { defaultBrawlSettings, defaultSettings } from '@avalon/contracts';
import { Accounts, replayDetails } from '../src/accounts.js';
import { database } from './helpers.js';
import {
  applyPlayerMerge,
  auditPlayerMerge,
  parseMergePlan,
} from '../../../scripts/ops/merge-player-records.mjs';

test('PostgreSQL player merge transfers only battle records, handles same-game collisions safely, and erases source accounts', async (t) => {
  const f = await database(t);
  const srcA = await f.store.createGuest('老账号A');
  const srcB = await f.store.createGuest('老账号B');
  const srcC = await f.store.createGuest('老账号C');
  const dst1 = await f.store.createGuest('目标微信1');
  const dst2 = await f.store.createGuest('目标微信2');
  const bystander = await f.store.createGuest('独立路人');

  const plan = parseMergePlan([
    { sourceCode: srcA.user.playerCode!, targetCode: dst1.user.playerCode! },
    { sourceCode: srcB.user.playerCode!, targetCode: dst1.user.playerCode! },
    { sourceCode: srcC.user.playerCode!, targetCode: dst2.user.playerCode! },
  ]);

  // Seed auxiliary non-battle records that must NOT be merged into targets.
  await f.pool.query("INSERT INTO friends(user_id, friend_id, status) VALUES($1, $2, 'accepted'), ($2, $1, 'accepted')", [srcA.user.id, bystander.user.id]);
  await f.pool.query('INSERT INTO setting_presets(id, user_id, name, settings, updated_at) VALUES($1, $2, $3, $4, now())', [randomUUID(), srcA.user.id, '老预设', defaultSettings]);
  await f.pool.query('INSERT INTO direct_messages(id, sender_id, receiver_id, message) VALUES($1, $2, $3, $4)', [randomUUID(), srcA.user.id, bystander.user.id, '老私聊']);
  await f.pool.query('INSERT INTO setting_presets(id, user_id, name, settings, updated_at) VALUES($1, $2, $3, $4, now())', [randomUUID(), dst1.user.id, '目标预设', defaultSettings]);

  const roomClosedId = randomUUID();
  await f.pool.query(
    `INSERT INTO rooms(id, code, invite, host_id, settings, phase, closed_at, created_at)
     VALUES($1, '410001', $2, $3, $4, 'closed', now(), now())`,
    [roomClosedId, randomUUID(), srcA.user.id, defaultSettings],
  );

  // Game 1: clean Classic game with srcA (merlin, win), srcC (morgana, loss), bystander, plus a previously erased seat.
  const g1Id = randomUUID();
  const prevErasedId = randomUUID();
  const g1Players = [
    { id: srcA.user.id, nickname: '老账号A', seat: 1 },
    { id: srcC.user.id, nickname: '老账号C', seat: 2 },
    { id: bystander.user.id, nickname: '独立路人', seat: 3 },
    { id: prevErasedId, nickname: '已注销', seat: 4 },
  ];
  const g1State = {
    phase: 'finished',
    settings: defaultSettings,
    rulesetVersion: 'classic-v7',
    players: g1Players,
    roles: { [srcA.user.id]: 'merlin', [srcC.user.id]: 'morgana', [bystander.user.id]: 'loyal', [prevErasedId]: 'loyal' },
    rounds: [
      {
        number: 1,
        mission: 1,
        captainId: srcA.user.id,
        team: [srcA.user.id, bystander.user.id],
        direction: 'cw',
        vote: { approvals: 2, rejections: 1, passed: true, ballots: { [srcA.user.id]: true, [srcC.user.id]: false, [bystander.user.id]: true } },
        result: { successes: 2, failures: 0, passed: true, cards: { [srcA.user.id]: true, [bystander.user.id]: true } },
      },
    ],
    result: { winner: 'blue', reason: 'three_successes' },
  };
  await f.pool.query(
    `INSERT INTO games(id, room_id, ruleset_version, state, created_at, ended_at)
     VALUES($1, $2, 'classic-v7', $3, now() - interval '2 days', now() - interval '2 days')`,
    [g1Id, roomClosedId, g1State],
  );
  await f.pool.query(
    'INSERT INTO game_participants(game_id, user_id) SELECT $1, unnest($2::uuid[])',
    [g1Id, [srcA.user.id, srcC.user.id, bystander.user.id]],
  );
  // Favorite owned by srcA (must NOT be copied to dst1).
  await f.pool.query('INSERT INTO favorites(user_id, game_id) VALUES($1, $2)', [srcA.user.id, g1Id]);

  // Game 2: Brawl game where srcA AND srcB (same target dst1!) played in the same match -> collision!
  const g2Id = randomUUID();
  const g2State = {
    phase: 'finished',
    settings: defaultBrawlSettings,
    rulesetVersion: 'brawl-v3',
    players: [
      { id: srcA.user.id, nickname: '老账号A', seat: 1 },
      { id: srcB.user.id, nickname: '老账号B', seat: 2 },
      { id: bystander.user.id, nickname: '独立路人', seat: 3 },
    ],
    roles: { [srcA.user.id]: 'loyal', [srcB.user.id]: 'merlin', [bystander.user.id]: 'assassin' },
    brawlRoles: { [srcA.user.id]: 'guanyin_pusa', [srcB.user.id]: 'tangsanzang', [bystander.user.id]: 'honghaier' },
    brawl: {
      enabled: true,
      playerStates: {
        [srcA.user.id]: { roleId: 'guanyin_pusa', camp: 'blue' },
        [srcB.user.id]: { roleId: 'tangsanzang', camp: 'blue' },
        [bystander.user.id]: { roleId: 'honghaier', camp: 'red' },
      },
      replayTimeline: [
        {
          id: 't-1',
          roundNumber: 1,
          mission: 1,
          phase: 'mission',
          actorId: srcB.user.id,
          actorSeat: 2,
          actorNickname: '老账号B',
          roleId: 'tangsanzang',
          roleName: '唐三藏',
          skillName: '紧箍慧眼',
          outcome: 'success',
          detail: '2号 老账号B 使用法宝',
          timestamp: '2026-12-02T10:00:00Z',
        },
      ],
    },
    rounds: [],
    result: { winner: 'blue', reason: 'three_successes' },
  };
  await f.pool.query(
    `INSERT INTO games(id, room_id, ruleset_version, state, created_at, ended_at)
     VALUES($1, $2, 'brawl-v3', $3, now() - interval '1 day', now() - interval '1 day')`,
    [g2Id, roomClosedId, g2State],
  );
  await f.pool.query(
    'INSERT INTO game_participants(game_id, user_id) SELECT $1, unnest($2::uuid[])',
    [g2Id, [srcA.user.id, srcB.user.id, bystander.user.id]],
  );

  // Game 3: Native dst1 game to verify existing stats accumulate cleanly.
  const g3Id = randomUUID();
  const g3State = {
    phase: 'finished',
    settings: defaultSettings,
    rulesetVersion: 'classic-v7',
    players: [
      { id: dst1.user.id, nickname: '目标微信1', seat: 1 },
      { id: bystander.user.id, nickname: '独立路人', seat: 2 },
    ],
    roles: { [dst1.user.id]: 'loyal', [bystander.user.id]: 'morgana' },
    rounds: [],
    result: { winner: 'red', reason: 'three_failures' },
  };
  await f.pool.query(
    `INSERT INTO games(id, room_id, ruleset_version, state, created_at, ended_at)
     VALUES($1, $2, 'classic-v7', $3, now() - interval '1 hour', now() - interval '1 hour')`,
    [g3Id, roomClosedId, g3State],
  );
  await f.pool.query(
    'INSERT INTO game_participants(game_id, user_id) SELECT $1, unnest($2::uuid[])',
    [g3Id, [dst1.user.id, bystander.user.id]],
  );
  await f.pool.query('INSERT INTO favorites(user_id, game_id) VALUES($1, $2)', [dst1.user.id, g3Id]);

  const client = await f.pool.connect();
  try {
    // 1. Audit detects the collision in g2 and active-room blocker when active.
    const activeRoomId = randomUUID();
    await f.pool.query(
      `INSERT INTO rooms(id, code, invite, host_id, settings, phase, created_at)
       VALUES($1, '410002', $2, $3, $4, 'waiting', now())`,
      [activeRoomId, randomUUID(), dst1.user.id, defaultSettings],
    );
    const blockedAudit = await auditPlayerMerge(client, plan);
    assert.equal(blockedAudit.eligible, false);
    assert.equal(blockedAudit.activeBlockers.length, 1);
    await f.pool.query("UPDATE rooms SET phase = 'closed', closed_at = now() WHERE id = $1", [activeRoomId]);

    const dryRun = await auditPlayerMerge(client, plan);
    assert.equal(dryRun.eligible, true);
    assert.equal(dryRun.hasCollisions, true);
    assert.equal(dryRun.collisions.length, 1);
    assert.equal(dryRun.collisions[0].gameId, g2Id);
    assert.equal(dryRun.collisions[0].keptSeat.userId, srcA.user.id);
    assert.equal(dryRun.collisions[0].collidingSeats[0].userId, srcB.user.id);

    // 2. Default apply fails and rolls back when collisions exist.
    await assert.rejects(applyPlayerMerge(client, plan), /MERGE_COLLISIONS_DETECTED/);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM users WHERE id = ANY($1::uuid[])', [[srcA.user.id, srcB.user.id, srcC.user.id]])).rows[0].n, 3);

    // 3. Apply with tombstone collision handling succeeds atomically.
    const receipt = await applyPlayerMerge(client, plan, { handleCollisions: 'tombstone' });
    assert.equal(receipt.status, 'committed');
    assert.equal(receipt.deletedUsers, 3);
    assert.equal(receipt.retiredCodes, 3);
    assert.equal(receipt.rewrittenGames, 2);
    assert.equal(receipt.migratedSeats, 3);
    assert.equal(receipt.tombstonedSeats, 1);
  } finally {
    client.release();
  }

  // 4. Verify erased accounts, retired player codes, non-merged aux tables, and post-merge Accounts APIs.
  const accounts = new Accounts(f.store);
  const dst1Stats = await accounts.statistics(dst1.user.id);
  assert.equal(dst1Stats.completed, 3); // g3 (native loss) + g1 (win as merlin) + g2 (win as guanyin_pusa)
  assert.equal(dst1Stats.wins, 2);
  assert.equal(dst1Stats.losses, 1);
  assert.equal(dst1Stats.byRole.merlin.wins, 1);
  assert.equal(dst1Stats.byRole.loyal.losses, 1);
  assert.equal(dst1Stats.byBrawlRole?.guanyin_pusa?.wins, 1);

  const dst2Stats = await accounts.statistics(dst2.user.id);
  assert.equal(dst2Stats.completed, 1);
  assert.equal(dst2Stats.losses, 1);
  assert.equal(dst2Stats.byRole.morgana.losses, 1);

  const dst1History = await accounts.history(dst1.user.id, { limit: 10, favorites: 'false' });
  assert.equal(dst1History.games.length, 3);
  for (const game of dst1History.games) {
    const replay = await accounts.replay(dst1.user.id, game.id);
    assert.ok(replay.players.some((p) => p.id === dst1.user.id));
  }

  // Verify g2 state passes replayDetails and tombstoned seat 2 is anonymized.
  const g2After = (await f.pool.query('SELECT state, ended_at FROM games WHERE id = $1', [g2Id])).rows[0];
  const g2Details = replayDetails(g2After.state, g2After.ended_at);
  assert.equal(g2Details.players.find((p) => p.seat === 2)?.nickname, '已注销');
  assert.equal(g2Details.brawlReplayTimeline?.[0]?.actorNickname, '已注销');

  // Verify non-game data was NOT merged into dst1 and target's own preset/favorite stayed intact.
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM favorites WHERE user_id = $1', [dst1.user.id])).rows[0].n, 1);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM friends WHERE user_id = $1 OR friend_id = $1', [dst1.user.id])).rows[0].n, 0);
  const presets = await accounts.presets(dst1.user.id);
  assert.deepEqual(presets.map((p) => p.name), ['目标预设']);

  // Verify source accounts are completely gone and their player codes are retired.
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM users WHERE id = ANY($1::uuid[])', [[srcA.user.id, srcB.user.id, srcC.user.id]])).rows[0].n, 0);
  const retired = await f.pool.query(
    "SELECT code FROM player_code_reservations WHERE code = ANY($1::text[]) AND state = 'retired'",
    [[srcA.user.playerCode!, srcB.user.playerCode!, srcC.user.playerCode!]],
  );
  assert.equal(retired.rowCount, 3);
});

test('PostgreSQL player merge supports per-game overrides to resolve shared-account collisions cleanly', async (t) => {
  const f = await database(t);
  const srcMain = await f.store.createGuest('老主号');
  const srcAlt = await f.store.createGuest('老替号');
  const dstBear = await f.store.createGuest('目标熊');
  const dstWukong = await f.store.createGuest('目标悟空');
  const bystander = await f.store.createGuest('路人');

  const roomId = randomUUID();
  await f.pool.query(
    `INSERT INTO rooms(id, code, invite, host_id, settings, phase, closed_at, created_at)
     VALUES($1, '410003', $2, $3, $4, 'closed', now(), now())`,
    [roomId, randomUUID(), srcMain.user.id, defaultSettings],
  );

  // Game A: srcMain + srcAlt played together; srcMain was actually dstWukong in this game!
  const gA = randomUUID();
  const gAState = {
    phase: 'finished',
    settings: defaultSettings,
    rulesetVersion: 'classic-v7',
    players: [
      { id: srcMain.user.id, nickname: '老主号', seat: 1 },
      { id: srcAlt.user.id, nickname: '老替号', seat: 2 },
      { id: bystander.user.id, nickname: '路人', seat: 3 },
    ],
    roles: { [srcMain.user.id]: 'merlin', [srcAlt.user.id]: 'loyal', [bystander.user.id]: 'morgana' },
    rounds: [],
    result: { winner: 'blue', reason: 'three_successes' },
  };
  await f.pool.query(
    `INSERT INTO games(id, room_id, ruleset_version, state, created_at, ended_at)
     VALUES($1, $2, 'classic-v7', $3, now() - interval '2 hours', now() - interval '2 hours')`,
    [gA, roomId, gAState],
  );
  await f.pool.query(
    'INSERT INTO game_participants(game_id, user_id) SELECT $1, unnest($2::uuid[])',
    [gA, [srcMain.user.id, srcAlt.user.id, bystander.user.id]],
  );

  // Game B: srcMain played normally as dstBear.
  const gB = randomUUID();
  const gBState = {
    phase: 'finished',
    settings: defaultSettings,
    rulesetVersion: 'classic-v7',
    players: [
      { id: srcMain.user.id, nickname: '老主号', seat: 1 },
      { id: bystander.user.id, nickname: '路人', seat: 2 },
    ],
    roles: { [srcMain.user.id]: 'assassin', [bystander.user.id]: 'merlin' },
    rounds: [],
    result: { winner: 'red', reason: 'assassin_hit', targetId: bystander.user.id },
  };
  await f.pool.query(
    `INSERT INTO games(id, room_id, ruleset_version, state, created_at, ended_at)
     VALUES($1, $2, 'classic-v7', $3, now() - interval '1 hour', now() - interval '1 hour')`,
    [gB, roomId, gBState],
  );
  await f.pool.query(
    'INSERT INTO game_participants(game_id, user_id) SELECT $1, unnest($2::uuid[])',
    [gB, [srcMain.user.id, bystander.user.id]],
  );

  const plan = parseMergePlan({
    mappings: [
      { sourceCode: srcMain.user.playerCode!, targetCode: dstBear.user.playerCode! },
      { sourceCode: srcAlt.user.playerCode!, targetCode: dstBear.user.playerCode! },
    ],
    overrides: [
      { gameIdPrefix: gA.slice(0, 8), sourceCode: srcMain.user.playerCode!, targetCode: dstWukong.user.playerCode! },
    ],
  });

  const client = await f.pool.connect();
  try {
    const audit = await auditPlayerMerge(client, plan);
    assert.equal(audit.eligible, true);
    assert.equal(audit.hasCollisions, false);
    assert.equal(audit.totalCollisionSeats, 0);

    const receipt = await applyPlayerMerge(client, plan, { handleCollisions: 'fail' });
    assert.equal(receipt.tombstonedSeats, 0);
    assert.equal(receipt.migratedSeats, 3);
  } finally {
    client.release();
  }

  const accounts = new Accounts(f.store);
  const bearStats = await accounts.statistics(dstBear.user.id);
  const wukongStats = await accounts.statistics(dstWukong.user.id);
  assert.equal(bearStats.completed, 2); // Game A (srcAlt) + Game B (srcMain)
  assert.equal(wukongStats.completed, 1); // Game A (srcMain override)
  assert.equal(wukongStats.byRole.merlin.wins, 1);
});
