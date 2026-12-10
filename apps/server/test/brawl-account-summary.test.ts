import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultBrawlSettings, type Role } from '@avalon/contracts';
import { BRAWL_ROLE_REGISTRY, type GameState } from '@avalon/game-core';
import { Accounts, historyQuery } from '../src/accounts.js';
import { AdminService } from '../src/admin.js';
import { brawlHistorySelfFields, brawlReplayFields } from '../src/replay-brawl.js';
import type { PostgresStore } from '../src/store.js';

// In-memory persisted-row fixtures only: no database, account, room or game is created.
const roleDefs = Object.values(BRAWL_ROLE_REGISTRY);
function fixture() {
  const players = roleDefs.map((def, index) => ({ id: `fixture-${def.id}`, nickname: `玩家${index + 1}`, seat: index + 1 }));
  const state = {
    id: 'synthetic-history', phase: 'finished', rulesetVersion: 'v2', players,
    settings: defaultBrawlSettings, result: { winner: 'blue', reason: 'merlin_survived' },
    roles: Object.fromEntries(players.map((p, index) => [p.id, roleDefs[index].camp === 'blue' ? 'loyal' : 'minion'])),
    brawlRoles: Object.fromEntries(players.map((p, index) => [p.id, roleDefs[index].id])),
    brawl: { enabled: true }, rounds: [],
  } as unknown as GameState;
  const row = { id: state.id, state, created_at: new Date('2026-12-09T14:00:00Z'), ended_at: new Date('2026-12-09T14:34:00Z'), cursor_at: '2026-12-09T14:34:00.000000Z', favorite: false };
  const query = async () => ({ rows: [row], rowCount: 1 });
  const client = { query, release() {} };
  const store = { tx: async (callback: (c: typeof client) => unknown) => callback(client), pool: { connect: async () => client } } as unknown as PostgresStore;
  return { state, row, store, accounts: new Accounts(store) };
}

test('brawl history and personal replay summaries match every recorded true role and camp without rewriting stored history', async () => {
  const f = fixture(), before = JSON.stringify(f.state);
  for (const [index, def] of roleDefs.entries()) {
    const id = f.state.players[index].id;
    const history = await f.accounts.history(id, historyQuery.parse({}));
    const replay = await f.accounts.replay(id, f.state.id);
    for (const self of [history.games[0].self, replay.self]) {
      assert.equal(self.brawlRoleId, def.id);
      assert.equal(self.brawlRoleName, def.name);
      assert.equal(self.team, def.camp);
      assert.equal(self.seat, index + 1);
    }
    assert.equal(replay.brawlRoles![id], def.id);
  }
  assert.equal(JSON.stringify(f.state), before);
});

test('legacy completed brawl rows retain their actual recorded role even without the live brawl container', async () => {
  const f = fixture(), id = 'fixture-guanyin_pusa';
  delete f.state.brawl;
  const replay = await f.accounts.replay(id, f.state.id);
  assert.equal(replay.self.brawlRoleName, '观音菩萨');
  assert.equal(replay.brawlRoles![id], 'guanyin_pusa');
});

test('classic history keeps its classic contract and ignores unrecorded brawl identity', async () => {
  const f = fixture(), id = f.state.players[0].id;
  delete f.state.brawl;
  delete f.state.brawlRoles;
  f.state.roles[id] = 'merlin';
  const replay = await f.accounts.replay(id, f.state.id);
  assert.deepEqual(replay.self, { nickname: f.state.players[0].nickname, seat: 1, role: 'merlin', team: 'blue' });
  assert.equal(replay.brawlRoles, undefined);
});

test('recorded brawl camp is authoritative, unknown role stays explicit and active identities remain private', async () => {
  const f=fixture(), id='fixture-guanyin_pusa';
  f.state.roles[id]='minion';
  assert.equal((await f.accounts.replay(id,f.state.id)).self.team,'blue');
  f.state.brawlRoles![id]='removed-legacy-role';
  assert.equal((await f.accounts.replay(id,f.state.id)).self.brawlRoleName,'未知乱斗角色');
  f.state.phase='proposing';
  assert.deepEqual(brawlHistorySelfFields(f.state,id),{});
  assert.deepEqual(brawlReplayFields(f.state),{});
});

test('admin completed replay uses the same recorded brawl identity as the personal replay', async () => {
  const f = fixture(), id = f.state.players[0].id;
  const admin = await new AdminService(f.store).getGameReplay(f.state.id);
  assert.deepEqual(admin.self, (await f.accounts.replay(id, f.state.id)).self);
  assert.equal(admin.self.brawlRoleName, roleDefs[0].name);
});

test('brawl role statistics are separated from classic placeholders while preserving total wins and team counts', async () => {
  const rows: { role: Role; brawl_role_id: string | null; winner: string | null; count: number }[] = [
    { role: 'minion', brawl_role_id: 'guanyin_pusa', winner: 'blue', count: 2 },
    { role: 'loyal', brawl_role_id: 'guanyin_pusa', winner: 'red', count: 1 },
    { role: 'loyal', brawl_role_id: 'guanyin_pusa', winner: null, count: 1 },
    { role: 'minion', brawl_role_id: 'yutu_jing', winner: 'red', count: 1 },
    { role: 'loyal', brawl_role_id: null, winner: 'blue', count: 1 },
  ];
  const store = { tx: async (callback: (c: unknown) => unknown) => callback({ query: async () => ({ rows }) }) } as unknown as PostgresStore;
  const stats = await new Accounts(store).statistics('synthetic-player');
  assert.equal(stats.completed, 5);
  assert.equal(stats.wins, 4);
  assert.equal(stats.aborted, 1);
  assert.equal(stats.byRole.loyal.completed, 1);
  assert.equal(stats.byRole.minion.completed, 0);
  assert.deepEqual(stats.byBrawlRole!.guanyin_pusa, { completed: 3, wins: 2, losses: 1, aborted: 1, winRate: 2 / 3 });
  assert.equal(stats.byBrawlRole!.yutu_jing.wins, 1);
  assert.equal(stats.byTeam.blue.completed, 4);
  assert.equal(stats.byTeam.red.completed, 1);
});
