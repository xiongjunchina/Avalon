import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Accounts } from '../src/accounts.js';
import { confirm, gameFixture, mission } from './game-helpers.js';
import { DAY, chinaDay } from '../src/analytics.js';
import type { Report } from '../../../packages/contracts/src/admin-analytics.js';

test('admin analytics reads an isolated completed game, excludes live secrets and preserves replay, stats and game rows', async (t) => {
  const prior = process.env.ADMIN_KEY,
    key = randomUUID();
  process.env.ADMIN_KEY = key;
  t.after(() => {
    if (prior === undefined) delete process.env.ADMIN_KEY;
    else process.env.ADMIN_KEY = prior;
  });
  const f = await gameFixture(t);
  const url = '/api/admin/analytics';
  const headers = { 'x-admin-key': key };
  const get = async (query = '') => {
    const r = await f.app.inject({ url: url + query, headers });
    assert.equal(r.statusCode, 200, r.body);
    assert.equal(r.headers['cache-control'], 'no-store');
    return r.json<Report>();
  };
  assert.equal((await f.app.inject({ url })).statusCode, 401);
  assert.equal((await f.app.inject({ url: url + '?admin_key=' + key })).statusCode, 401);
  for (const query of [
    '?from=2024-02-31',
    '?mode=other',
    '?size=13',
    '?limit=5000',
    '?from=2025-01-02&to=2025-01-01',
  ]) {
    assert.equal((await f.app.inject({ url: url + query, headers })).statusCode, 400);
  }
  const before = await get();
  assert.equal(before.current.games, 0);
  assert.equal(before.people.length, 0);
  assert.equal(
    before.heat.flat().reduce((a, b) => a + b, 0),
    1,
  );
  assert(!JSON.stringify(before).includes(f.people[0].user.id));
  await confirm(f);
  for (let i = 0; i < 3; i++) await mission(f);
  const views = await Promise.all(f.people.map((p) => f.state(p.user.id)));
  const role = (s: string) => f.people[views.findIndex((v) => v.game?.self?.role === s)].user.id;
  await f.command(role('assassin'), 'assassinate', { targetId: role('merlin') });
  const gameId = (await f.state()).game!.id;
  const owner = f.people[0].user.id;
  const account = new Accounts(f.store);
  const snapshot = async () => ({
    saved: (await f.pool.query('SELECT * FROM games WHERE id=$1', [gameId])).rows,
    memberships: (await f.pool.query('SELECT * FROM game_participants WHERE game_id=$1 ORDER BY user_id', [gameId]))
      .rows,
    stats: await account.statistics(owner),
    replay: await account.replay(owner, gameId),
    admin: (await f.app.inject({ url: '/api/admin/games/' + gameId + '/replay', headers })).json(),
  });
  await account.favorite(owner, gameId, true);
  const original = await snapshot();
  assert.equal(original.replay.favorite, true);
  f.advance(60000);
  await f.command(owner, 'returnToLobby');
  for (const p of f.people) await f.command(p.user.id, 'setReady', { ready: true });
  await f.command(owner, 'startGame');
  const next = (await f.state()).game!.id;
  f.advance(16 * 60000);
  const day = chinaDay(f.now() - 17 * 60000);
  const report = await get('?from=' + day + '&mode=classic&size=5');
  assert.equal(report.current.games, 1);
  assert.equal(report.current.participations, 5);
  assert.equal(report.current.again, 1);
  assert.equal(report.current.retained, 5);
  assert.equal(report.outcomes.merlin_found, 1);
  assert.equal(report.current.newcomers, 5);
  assert.equal(report.people.length, 5);
  assert.equal(report.ranks.wins.length, 0);
  assert.equal(report.pairs.length, 10);
  assert.equal(report.weeks[0].pairs, 10);
  assert.equal(report.voting.normal, 3);
  assert.equal(report.missions[0].wins, 1);
  assert.equal(report.players.find((p) => p.id === owner)!.total.wins, original.stats.wins);
  assert(!JSON.stringify(report).includes(next));
  for (const key of [
    'ballots":{',
    'teamVotes',
    'wechat_openid',
    'secrets',
    'token_hash',
    'assignmentAudit',
    'password_hash',
  ])
    assert(!JSON.stringify(report).includes(key));
  assert.equal((await get('?mode=brawl')).current.games, 0);
  assert.equal((await get('?size=6')).current.games, 0);
  f.advance(9 * DAY);
  const mature = await get();
  assert.equal(mature.current.eligible, 5);
  assert.equal(mature.current.returned, 0);
  assert.deepEqual(await snapshot(), original);
  assert.equal(mature.current.converted, 5);
  assert.equal(mature.current.registered, 5);
});

test('brawl completions, second-day returns and host stops remain distinct and a same-table pair is new only once', async (t) => {
  const prior = process.env.ADMIN_KEY,
    key = randomUUID();
  process.env.ADMIN_KEY = key;
  t.after(() => {
    if (prior === undefined) delete process.env.ADMIN_KEY;
    else process.env.ADMIN_KEY = prior;
  });
  const f = await gameFixture(t, true, {
    brawlModeEnabled: true,
    brawlOrdealsEnabled: false,
    earlyAssassinationEnabled: false,
    captainMode: 'seat_order',
  });
  const owner = f.people[0].user.id;
  const start = async () => {
    await f.command(owner, 'returnToLobby');
    for (const p of f.people) await f.command(p.user.id, 'setReady', { ready: true });
    await f.command(owner, 'startGame');
    await f.finishDeal();
  };
  const get = async (query = '') => {
    const response = await f.app.inject({
      url: '/api/admin/analytics?mode=brawl&size=5' + query,
      headers: { 'x-admin-key': key },
    });
    assert.equal(response.statusCode, 200, response.body);
    return response.json<Report>();
  };
  for (let round = 0; round < 2; round++) {
    if (round) {
      f.advance(DAY);
      await start();
    }
    await confirm(f);
    for (let i = 0; i < 3; i++) await mission(f);
    const views = await Promise.all(f.people.map((p) => f.state(p.user.id)));
    const find = (role: string) => f.people[views.findIndex((v) => v.game?.self?.role === role)].user.id;
    await f.command(find('assassin'), 'assassinate', { targetId: find('merlin') });
  }
  const secondDay = chinaDay(f.now());
  f.advance(60000);
  await start();
  await f.command(owner, 'endGame');
  f.advance(8 * DAY);
  const all = await get();
  assert.equal(all.current.games, 2);
  assert.equal(all.aborted.host_ended, 1);
  assert.equal(all.current.returned, 5);
  assert.equal(all.current.eligible, 5);
  assert.equal(all.current.again, 1);
  assert.equal(all.current.opportunities, 2);
  assert.equal(all.pairs.length, 10);
  assert.equal(
    all.weeks.reduce((n, w) => n + w.pairs, 0),
    10,
  );
  assert.equal(all.outcomes.merlin_found, 2);
  assert.equal(all.incomplete.skills, 0);
  assert.equal(all.treasures.find((s) => s.role === 'hong_haier')?.count, 2);
  assert.equal(all.lineups.find((s) => s.role === 'sun_wukong')?.present.n, 2);
  const selected = await get('&from=' + secondDay + '&to=' + secondDay);
  assert.equal(selected.current.games, 1);
  assert.equal(selected.previous?.games, 1);
  assert.equal(selected.current.newcomers, 0);
  assert.equal(selected.weeks.length, 0);
  assert.equal(selected.pairs.length, 10);
  assert(selected.pairs.every((p) => p.opposed.n + p.together.n === 1));
  assert.equal(selected.previous?.returned, 5);
  assert.equal(selected.current.players, 5);
});
