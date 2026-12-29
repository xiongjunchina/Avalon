import test from 'node:test';
import assert from 'node:assert/strict';
import type { RoundView } from '@avalon/contracts';
import type { Pool } from 'pg';
import { Analysis, DAY, startOfDay, chinaDay, type GameFact } from '../src/analytics.js';
import { parseRange, AnalyticsReader } from '../src/analytics-query.js';

const from = startOfDay('2026-12-07');
const now = from + 21 * DAY - 1;
const range = parseRange({ from: '2026-12-07' }, now).window;
function fact(i: number, extra: Partial<GameFact> = {}): GameFact {
  const end = from + i * 3600000;
  return {
    id: 'match' + i,
    started: new Date(end - 60000 * (i + 1)),
    ended: new Date(end),
    phase: 'finished',
    winner: 'blue',
    reason: 'merlin_survived',
    mode: 'classic',
    size: 5,
    members: ['a', 'b', 'c', 'd', 'e'],
    roles: { a: 'merlin', b: 'loyal', c: 'percival', d: 'assassin', e: 'morgana' },
    actual: null,
    rounds: [],
    settings: { anonymousTeamVote: i % 2 === 0, earlyAssassinationEnabled: true },
    skills: null,
    nextSeats: null,
    ...extra,
  };
}
function analyze(games: GameFact[]) {
  const a = new Analysis(range);
  for (const g of games) a.add(g);
  return a.finish([], []);
}
function proposal(mission: number, passed: boolean, success?: boolean): RoundView {
  return {
    number: mission,
    mission,
    captainId: 'a',
    direction: 'clockwise',
    team: ['a', 'b'],
    vote: {
      approvals: 2,
      rejections: 2,
      abstentions: 1,
      passed,
      ballots: { a: true, b: false, c: 'abstain', d: true, e: false },
    },
    result:
      success === undefined ? undefined : { successes: success ? 2 : 1, failures: success ? 0 : 1, passed: success },
  };
}
test('Shanghai boundaries include the first millisecond, compare the preceding calendar days and exclude future days', () => {
  assert.equal(chinaDay(from - 1), '2026-12-06');
  assert.equal(chinaDay(from), '2026-12-07');
  assert.equal(range.prior, from - 21 * DAY);
  assert.throws(() => parseRange({ to: '2026-12-28' }, now));
  assert.throws(() => parseRange({ from: '2026-12-16', to: '2026-12-15' }, now));
  const r = analyze([fact(-505), fact(-1), fact(0), fact(504)]);
  assert.equal(r.current.games, 1);
  assert.equal(r.previous!.games, 1);
  assert.equal(r.current.series.length, 21);
  assert.equal(r.current.weekly.length, 3);
  assert.equal(r.current.weekly[0].day, '2026-12-07');
});
test('A1–A4 rank after five eligible finishes per side, with exact streaks, active days and two ten-game windows', () => {
  const four = analyze([0, 1, 2, 3].map((i) => fact(i)));
  assert.deepEqual(four.ranks.wins, []);
  assert.equal(four.ranks.volume.length, 5);
  const games = Array.from({ length: 20 }, (_, i) => fact(i * 2, { winner: i < 10 ? 'red' : 'blue' }));
  const r = analyze(games),
    a = r.players.find((p) => p.id === 'a')!;
  assert.deepEqual(r.ranks.blue, ['a', 'b', 'c']);
  assert.deepEqual(r.ranks.red, ['d', 'e']);
  assert.equal(a.previousWins, 0);
  assert.equal(a.recent[0].id, 'match38');
  assert.equal(a.recent.length, 10);
  assert.equal(a.best, 10);
  assert.equal(a.streak, 10);
  assert.equal(a.sameTeam, 20);
  assert.equal(a.sameRole, 20);
  assert.equal(a.days, 2);
  assert.equal(r.current.weekly[0].players, 5);
  assert.equal(r.current.participations, 100);
  assert.equal(r.topSeats, 100);
  const mixed = analyze(
    games.slice(0, 5).map((g, i) => (i ? g : { ...g, roles: { ...g.roles!, a: 'assassin', d: 'merlin' } })),
  );
  assert.deepEqual(mixed.ranks.wins, []);
  assert(mixed.ranks.blue.includes('b'));
  assert(!mixed.ranks.red.includes('a') && !mixed.ranks.blue.includes('a'));
});
test('win rankings use all valid finishes and accept custom thresholds independent of the sort column', () => {
  const valid = Array.from({ length: 15 }, (_, i) => fact(i));
  const invalid = [fact(16, { phase: 'aborted', winner: null }), fact(17, { winner: null }), fact(18, { roles: null })];
  const run = (n: number, params: Record<string, string> = {}) => {
    const { window, ranking } = parseRange(params, now);
    const a = new Analysis(window);
    for (const g of [...valid.slice(0, n), ...invalid]) a.add(g);
    return a.finish([], [], ranking);
  };
  assert.deepEqual(run(9).ranks.wins, []);
  assert.equal(run(10).ranks.wins.length, 5);
  assert.equal(run(10).players.find((p) => p.id === 'a')?.total.n, 10);
  assert.equal(run(9, { board: 'wins', sort: 'wins', dir: 'desc' }).ranks.wins.length, 0);
  assert.equal(run(10, { board: 'wins' }).ranks.wins.length, 5);
  assert.equal(run(4, { board: 'wins', min: '4' }).ranks.wins.length, 5);
  assert.equal(run(1, { board: 'wins', min: '1' }).ranks.wins.length, 5);
  const recent = { board: 'wins', min: '15', sort: 'recent', dir: 'asc' };
  assert.deepEqual(run(14, recent).ranks.wins, []);
  assert.equal(run(15, recent).ranks.wins[0], 'd');
  assert.equal(run(15, recent).ranks.wins.length, 5);
  for (const min of ['', '0', '-1', '1.5', '1e1', 'abc', '9007199254740992']) {
    assert.throws(() => parseRange({ board: 'wins', min }, now));
  }
});

test('A5–A6 separate teammates from opponents and weight role baseline by the player’s actual table sizes', () => {
  const games = Array.from({ length: 6 }, (_, i) => fact(i));
  games[4] = { ...games[4], winner: 'red', roles: { ...games[4].roles!, a: 'loyal', b: 'merlin' } };
  games[5] = { ...games[5], size: 6, members: [...games[5].members, 'f'], roles: { ...games[5].roles!, f: 'loyal' } };
  const r = analyze(games);
  assert.deepEqual(r.pairs.find((p) => p.a === 'a' && p.b === 'b')!.together, { n: 6, wins: 5 });
  assert.deepEqual(r.pairs.find((p) => p.a === 'a' && p.b === 'd')!.opposed, { n: 6, wins: 5 });
  const s = r.players.find((p) => p.id === 'a')!.specialties[0];
  assert.equal(s.role, 'merlin');
  assert.equal(s.n, 5);
  assert.equal(s.wins, 5);
  assert.equal(s.baseline, ((4 * 4) / 5 + 1) / 5);
  assert(r.ranks.specialty.includes('a'));
});
test('B1–B3, B5–B6 use actual outcomes once, group switches separately and distinguish opening deficits', () => {
  const r = analyze([
    fact(0, { rounds: [proposal(1, true, false), proposal(2, true, false)] }),
    fact(1, { winner: 'red', reason: 'merlin_found', rounds: [proposal(1, true, true), proposal(2, true, true)] }),
    fact(2, { winner: 'red', reason: 'early_merlin_found', settings: null }),
    fact(3, { reason: 'early_merlin_survived' }),
    fact(4, { reason: 'five_rejections', winner: 'red' }),
    fact(5, { reason: 'three_failures', winner: 'red' }),
  ]);
  assert.equal(Object.keys(r.outcomes).length, 6);
  assert.deepEqual(r.segments[0].blue, { n: 6, wins: 2 });
  assert.deepEqual(r.comeback, { blue: { n: 1, wins: 1 }, red: { n: 1, wins: 1 } });
  const sw = r.rules.find((s) => s.key === 'anonymousTeamVote')!;
  assert.deepEqual(sw.on, { n: 2, wins: 1 });
  assert.equal(sw.onMinutes, 6);
  assert.deepEqual(sw.off, { n: 3, wins: 1 });
  assert.equal(sw.offMinutes, 12);
});
test('B4, C4 count actual brawl charges and assassinations, distinguish fixed roles, missing state and refunded uses', () => {
  const g = fact(0, {
    mode: 'brawl',
    actual: { a: 'sun_wukong', b: 'rulai_fozu', c: 'tang_seng', d: 'hong_haier', e: 'liuer_mihou' },
    skills: {
      a: { skillUsed: false },
      b: { skillUsed: true },
      c: { skillUsed: false },
      d: { skillUsed: false },
      e: { skillUsed: false },
    },
  });
  const r = analyze([
    g,
    { ...g, id: 'second', skills: { ...g.skills!, b: { skillUsed: false } }, reason: 'three_failures', winner: 'red' },
    { ...g, id: 'third', skills: null },
    { ...g, id: 'fourth', actual: null },
  ]);
  assert.equal(r.incomplete.roles, 1);
  assert.equal(r.incomplete.skills, 2);
  assert.equal(r.treasures.find((t) => t.role === 'hong_haier')!.count, 1);
  assert.deepEqual(
    r.treasures.find((t) => t.role === 'rulai_fozu'),
    { role: 'rulai_fozu', n: 2, used: 1, count: 1 },
  );
  assert(!r.treasures.some((t) => t.role === 'sun_wukong'));
  assert.equal(r.lineups.find((l) => l.role === 'sun_wukong')!.fixed, true);
  assert(!r.lineups.some((l) => l.role === 'erlang_shen' || (!l.fixed && l.team === 'red')));
  assert.equal(r.lineups.find((l) => l.role === 'rulai_fozu')!.present.n, 3);
  const nine = analyze([
    {
      ...g,
      size: 9,
      members: [...g.members, 'f', 'g', 'h', 'i'],
      actual: { ...g.actual!, f: 'guanyin_pusa', g: 'huangmei_laoguai', h: 'nezha', i: 'niu_mowang' },
    },
  ]);
  for (const id of ['guanyin_pusa', 'huangmei_laoguai']) assert(nine.lineups.find((l) => l.role === id)?.fixed);
});
test('C1–C3 separate cancelled proposals, rejections, forced departures, missing ballots and unreached missions', () => {
  const rounds: RoundView[] = [
    { ...proposal(1, false), cancellation: 'team_disbanded' },
    proposal(1, false),
    proposal(1, false),
    { ...proposal(1, true, true), vote: { passed: true, approvals: 0, rejections: 0, forced: true } },
    proposal(2, true, false),
    { ...proposal(3, false), vote: { approvals: 1, rejections: 4, passed: false } },
  ];
  const r = analyze([fact(0, { rounds })]);
  assert.deepEqual(r.missions[0], { n: 1, wins: 1, reached: 1, proposals: 3 });
  assert.deepEqual(r.missions[2], { n: 0, wins: 0, reached: 1, proposals: 1 });
  assert.equal(r.missions[3].reached, 0);
  assert.deepEqual(r.voting, {
    normal: 4,
    rejected: 3,
    forced: 1,
    ballots: 15,
    abstain: 3,
    runs: [1, 0, 1],
    missing: 1,
  });
  assert.deepEqual(r.leaders[0], { id: 'a', team: 'blue', votes: { n: 4, wins: 1 }, tasks: { n: 1, wins: 0 } });
});
test('C5–C6 and D1–D6 use exact percentiles, dedup weeks, matured follow-ups, retained seats and separate stops', () => {
  const a = new Analysis(range);
  for (let i = 0; i < 10; i++) a.add(fact(i, { nextSeats: i ? null : ['a', 'b', 'f', 'g', 'h'] }));
  a.add(fact(168));
  a.add(fact(503, { ended: new Date(now - 899999), nextSeats: ['a'] }));
  a.add(fact(4, { phase: 'aborted', winner: null, reason: 'offline_timeout' }));
  a.add(fact(5, { phase: 'aborted', winner: null, reason: 'host_ended' }));
  a.add(fact(6, { winner: null }));
  a.add(fact(7, { phase: 'aborted', winner: null, reason: null }));
  a.addCohort({ day: '2026-12-07', registered: 10, converted: 4, newcomers: 5, eligible: 5, returned: 1 });
  const r = a.finish([[1]], [{ day: '2026-12-07', pairs: 10 }]);
  assert.equal(r.median, 6.5);
  assert.equal(r.p90, 169);
  assert.equal(r.current.games, 12);
  assert.equal(r.current.players, 5);
  assert.equal(r.current.weekly[1].players, 5);
  assert.equal(r.current.opportunities, 11);
  assert.equal(r.current.again, 1);
  assert.equal(r.current.retained, 2);
  assert.equal(r.current.seats, 5);
  assert.equal(r.current.returned, 1);
  assert.equal(r.current.registered, 10);
  assert.equal(r.incomplete.result, 1);
  assert.deepEqual(r.aborted, { host_ended: 1, offline_timeout: 1, other: 1 });
  assert.equal(r.weeks[0].pairs, 10);
  assert.equal(r.heat[0][0], 1);
});
test('failed parallel requests share a single read-only snapshot and always roll back before pool release', async () => {
  const statements: string[] = [];
  const db = {
    connect: async () => ({
      query: async (sql: string) => {
        statements.push(sql);
        if (sql.includes('AS candidates')) return { rows: [{ candidates: [], weeks: [] }] };
        if (sql.startsWith('DECLARE')) throw Object.assign(new Error('timeout'), { code: '57014' });
      },
      release: (broken: boolean) => statements.push(broken ? 'discard' : 'release'),
    }),
  } as unknown as Pool;
  const reader = new AnalyticsReader(db, () => now);
  const first = reader.report({}),
    second = reader.report({});
  await assert.rejects(reader.report({ size: 6 }), { code: 'ANALYTICS_BUSY' });
  await Promise.all([first, second].map((p) => assert.rejects(p, { code: 'ANALYTICS_TIMEOUT' })));
  assert.match(statements[0], /REPEATABLE READ READ ONLY/);
  assert.equal(statements.filter((s) => s.startsWith('DECLARE')).length, 1);
  assert.deepEqual(statements.slice(-2), ['ROLLBACK', 'release']);
});

test('sort and sample selection run before top 50 for players, deal statistics and leaders', () => {
  const games = Array.from({ length: 55 }, (_, i) => {
    const id = 'leader' + String(i).padStart(2, '0');
    return fact(i, {
      members: [id, 'b', 'c', 'd', 'e'],
      roles: { [id]: 'merlin', b: 'loyal', c: 'percival', d: 'assassin', e: 'morgana' },
      rounds: [
        { ...proposal(1, true, i === 54), captainId: id },
        ...(i === 54 ? [] : [{ ...proposal(2, false), captainId: id }]),
      ],
    });
  });
  const run = (board: string, sort: string, dir = 'desc', min?: number) => {
    const a = new Analysis(range);
    games.forEach((g) => a.add(g));
    return a.finish([], [], parseRange({ board, sort, dir, min }, now).ranking);
  };
  const ordinary = analyze(games);
  assert.ok(!ordinary.leaders.some((l) => l.id === 'leader54'));
  assert.equal(run('leaders', 'successRate').leaders[0].id, 'leader54');
  assert.equal(run('leaders', 'successRate', 'desc', 3).leaders.length, 0);
  assert.equal(run('volume', 'latest').ranks.volume.includes('leader54'), true);
  assert.equal(run('volume', 'games', 'asc').topSeats, ordinary.topSeats);
  assert.equal(run('deal', 'blueShare', 'asc').ranks.volume[0], 'd');
  assert.equal(run('wins', 'losses', 'asc', 3).ranks.wins.length, 4);
  assert.equal(run('wins', 'rate', 'asc').ranks.wins[0], 'd');
  assert.equal(run('blue', 'redRate', 'desc', 5).ranks.blue.length, 0);
  assert.equal(run('volume', 'days', 'desc', 5).ranks.volume.length, 4);
});
test('sorting validates field and sample against the selected board', () => {
  for (const query of [
    { sort: 'days', dir: 'asc' },
    { board: 'leaders', sort: 'days', dir: 'asc' },
    { board: 'pairs', sort: 'constructor', dir: 'asc' },
    { board: 'volume', min: 4 },
    { min: 5 },
    { board: 'red', dir: 'desc' },
    { board: 'deal', sort: 'games' },
    { board: 'pairs', sort: 'games', dir: 'down' },
  ]) {
    assert.throws(() => parseRange(query, now));
  }
});
