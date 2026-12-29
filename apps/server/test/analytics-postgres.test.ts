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
  for (const q of [
    'pairs&sort=opposedRate&dir=desc',
    'leaders&sort=successRate&dir=asc&min=3',
    'volume&sort=latest&dir=desc',
  ]) {
    const sorted = await get('?board=' + q);
    assert.deepEqual(sorted.current, mature.current);
    assert(!JSON.stringify(sorted).includes(next));
  }
  const search = await f.app.inject({ url: '/api/admin/users?query=' + owner + '&sort=rate&dir=desc', headers });
  assert.equal(search.statusCode, 200);
  const row = search.json().users[0];
  assert.equal(row.completedCount, 1);
  assert.equal(row.wins, original.stats.wins);
  const ranked = await get('?board=wins&min=1&sort=recent&dir=desc');
  assert.equal(ranked.ranks.wins.length, 5);
  assert(!JSON.stringify(ranked).includes(next));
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
  f.advance(35 * DAY);
  const historical = await get('&board=wins&min=2');
  assert.equal(historical.ranks.wins.length, 5);
  assert(historical.players.every((p) => p.total.n === 2));
  assert.deepEqual((await get('&board=wins&min=3')).ranks.wins, []);
  assert.deepEqual((await get('&board=wins&min=2&from=' + chinaDay(f.now() - 29 * DAY))).ranks.wins, []);
});

test('complete pair population, direction, denominator and admin pagination precede limits', async (t) => {
  const key = process.env.ADMIN_KEY ?? randomUUID(),
    before = process.env.ADMIN_KEY;
  process.env.ADMIN_KEY = key;
  t.after(() => {
    if (before === undefined) delete process.env.ADMIN_KEY;
    else process.env.ADMIN_KEY = before;
  });
  const f = await gameFixture(t, false);
  const ids = f.people.map((p) => p.user.id);
  for (let i = ids.length; i < 17; i++) ids.push((await f.store.createGuest('排序' + i)).user.id);
  const get = async (path: string, status = 200) => {
    const r = await f.app.inject({ url: '/api/admin/' + path, headers: { 'x-admin-key': key } });
    assert.equal(r.statusCode, status, r.body.slice(0, 180));
    return r.json();
  };
  // 66 frequent combinations precede a group of 10 who only met once.
  const save = async (members: string[], winner: string, minutes: number) => {
    const id = randomUUID(),
      state = {
        phase: 'finished',
        players: members.map((id) => ({ id })),
        result: { winner },
        roles: Object.fromEntries(members.map((id, i) => [id, i < 3 ? 'loyal' : 'assassin'])),
        rounds: [],
      };
    await f.pool.query(
      "INSERT INTO games(id,room_id,ruleset_version,state,created_at,ended_at) VALUES($1,$2,'classic',$3,$4,$5)",
      [id, f.room.id, JSON.stringify(state), new Date(f.now() - minutes * 60000), new Date(f.now() - 1)],
    );
    await f.pool.query('INSERT INTO game_participants(game_id,user_id) SELECT $1,unnest($2::uuid[])', [id, members]);
    return id;
  };
  const frequent = ids.slice(0, 12),
    rare = ids.slice(12);
  await save(frequent, 'red', 10);
  await save(frequent, 'blue', 9);
  const short = await save(rare, 'blue', 2);
  const ordinary: Report = await get('analytics');
  assert.equal(ordinary.pairs.length, 50);
  assert(ordinary.pairs.every((p) => frequent.includes(p.a)));
  const top: Report = await get('analytics?board=pairs&sort=togetherRate&dir=desc');
  assert(rare.includes(top.pairs[0].a));
  assert.deepEqual(top.pairs[0].together, { wins: 1, n: 1 });
  const low: Report = await get('analytics?board=pairs&sort=togetherRate&dir=asc');
  assert.deepEqual(low.pairs[0].together, { wins: 0, n: 1 });
  assert.equal(low.pairs.at(-1)?.together.n, 0);
  const filtered: Report = await get('analytics?board=pairs&sort=opposedRate&dir=desc&min=3');
  assert.equal(filtered.pairs.length, 0);
  assert.deepEqual(filtered.weeks, ordinary.weeks);
  const query = 'games?sort=duration&dir=asc&limit=1';
  assert.equal((await get(query)).games[0].id, short);
  assert.notEqual((await get(query + '&offset=1')).games[0].id, short);
  assert.equal((await get('games?sort=players&dir=desc&limit=1')).games[0].playerCount, 12);
  const users = await get('users?sort=rate&dir=desc&limit=1');
  assert.equal(users.total, 17);
  assert.equal(users.users[0].completedCount, 1);
  assert.equal(users.users[0].wins, 1);
  assert.equal((await get('users?min=5')).total, 0);
  const beyond = await get('users?limit=5&offset=20');
  assert.deepEqual(beyond, { users: [], total: 17 });
  for (const sort of ['friends', 'vip', 'registered', 'last']) {
    const page = await get('users?limit=2&sort=' + sort + '&dir=asc');
    assert.equal(page.total, 17);
    assert.equal(page.users.length, 2);
    assert.ok(page.users.every((u: any) => u.completedCount > 0 && u.lastGameAt && u.friendsCount === 0));
  }
  assert.equal((await get('users?sort=games&dir=desc&limit=1')).users[0].gamesCount, 2);
  assert.equal((await get('users?query=' + rare[0] + '&sort=registered&dir=asc')).total, 1);
  assert.equal((await get('rooms?sort=online&dir=desc')).rooms[0].onlineCount, 5);
  await f.pool.query("INSERT INTO redemption_codes(code,days,redeemed_at) VALUES ('first',3,now()),('second',30,NULL)");
  assert.equal((await get('redemption-codes?sort=days&dir=desc&limit=1')).codes[0].days, 30);
  assert.equal((await get('redemption-codes?sort=redeemed&dir=asc')).codes.at(-1).code, 'second');
  for (const url of [
    'games?sort=days&dir=asc',
    'users?sort=__proto__&dir=asc',
    'rooms?sort=online&dir=foo',
    'analytics?board=pairs&sort=days&dir=asc',
    'analytics?board=wins&min=0',
    'analytics?board=wins&min=3.5',
    'redemption-codes?limit=100000',
    'users?min=2',
  ])
    await get(url, 400);
});
