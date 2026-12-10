import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Pool } from 'pg';
import { defaultBrawlSettings } from '@avalon/contracts';
import { gameFixture } from './game-helpers.js';
import { requireIsolatedTestDatabase, assertConnectedTestDatabase } from './test-database-guard.js';
import { AdminService } from '../src/admin.js';

test('PostgreSQL persisted brawl identity agrees across history, replay, admin and role statistics without rewriting games', async t => {
  const target = requireIsolatedTestDatabase(process.env);
  const runId = randomUUID(), cleanups: (() => Promise<void>)[] = [];
  let schema: string | undefined;
  try {
    const f = await gameFixture({ after: fn => cleanups.push(fn) }, true, { ...defaultBrawlSettings, playerCount: 10 });
    schema = f.schema;
    const id = (await f.state()).game!.id, self = f.people[0], userId = self.user.id;
    const g = (await f.pool.query('SELECT state FROM games WHERE id=$1', [id])).rows[0].state;
    g.phase = 'finished'; g.result = { winner: 'blue', reason: 'merlin_survived' };
    g.roles[userId] = 'loyal'; g.brawlRoles[userId] = 'guanyin_pusa';
    g.brawl.playerStates[userId].roleId = 'guanyin_pusa'; g.brawl.playerStates[userId].camp = 'blue';
    await f.pool.query('UPDATE games SET state=$2,ended_at=$3 WHERE id=$1', [id, g, new Date(f.now())]);
    await f.pool.query("UPDATE rooms SET phase='finished' WHERE id=$1", [f.room.id]);
    const before = (await f.pool.query('SELECT state FROM games WHERE id=$1', [id])).rows[0].state;
    t.diagnostic(JSON.stringify({ runId, schema, accounts: f.people.map(p => p.user.id), rooms: [f.room.id], games: [id] }));
    const headers = { cookie: `avalon_session=${self.token}` };
    const history = await f.app.inject({ url: '/api/me/games', headers });
    const replay = await f.app.inject({ url: `/api/games/${id}/replay`, headers });
    assert.equal(history.statusCode, 200); assert.equal(replay.statusCode, 200);
    const admin = await new AdminService(f.store).getGameReplay(id);
    for (const summary of [history.json().games[0], replay.json(), admin]) {
      assert.equal(summary.self.brawlRoleId, 'guanyin_pusa');
      assert.equal(summary.self.brawlRoleName, '观音菩萨'); assert.equal(summary.self.team, 'blue');
    }
    assert.equal(replay.json().brawlRoles[userId], 'guanyin_pusa');
    const response = await f.app.inject({ url: '/api/me/stats', headers });
    assert.equal(response.statusCode, 200);
    const stats = response.json();
    assert.equal(stats.completed, 1); assert.equal(stats.wins, 1); assert.equal(stats.byTeam.blue.wins, 1);
    assert.equal(stats.byRole.loyal.completed, 0); assert.equal(stats.byBrawlRole.guanyin_pusa.wins, 1);
    assert.deepEqual((await f.pool.query('SELECT state FROM games WHERE id=$1', [id])).rows[0].state, before);
  } finally {
    for (const cleanup of cleanups.reverse()) await cleanup();
    if (schema) {
      const verifier = new Pool({ connectionString: target.connectionString, connectionTimeoutMillis: 3000 });
      try {
        assertConnectedTestDatabase(target.database, (await verifier.query('SELECT current_database() AS db')).rows[0].db);
        assert.equal((await verifier.query('SELECT 1 FROM pg_namespace WHERE nspname=$1', [schema])).rowCount, 0);
        t.diagnostic(JSON.stringify({ runId, schema, cleanup: 'verified schema removed; app and fixture pool closed first' }));
      } finally { await verifier.end(); }
    }
  }
});
