import { useBoard } from '../src/AnalyticsOrder';
import { cycle, orderParams } from '../src/AdminOrder';
import { compare, fraction } from '../../../packages/contracts/src/admin-order';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { Analysis, type GameFact } from '../../server/src/analytics.js';
import { Stats, Teams, clock, pct } from '../src/AnalyticsUI';
import { RankTable, Players } from '../src/AnalyticsPlayers';
import { Balance } from '../src/AnalyticsBalance';
import { Play } from '../src/AnalyticsPlay';
import { Growth } from '../src/AnalyticsGrowth';

function fixture(n = 0) {
  const at = Date.parse('2026-12-07T16:00:00Z');
  const a = new Analysis({ now: at + 2000000, from: at, until: at + 2000001, prior: 0, previousUntil: 0, all: true });
  for (let i = 0; i < n; i++) {
    const g: GameFact = {
      id: 'match' + i,
      started: new Date(at),
      ended: new Date(at + 1000000 + i),
      phase: 'finished',
      mode: 'classic',
      size: 5,
      members: ['a', 'b', 'c', 'd', 'e'],
      roles: { a: 'merlin', b: 'assassin', c: 'loyal', d: 'morgana', e: 'percival' },
      winner: i ? 'blue' : 'red',
      reason: i ? 'merlin_survived' : 'merlin_found',
      rounds: null,
      actual: null,
      skills: null,
      settings: null,
      nextSeats: null,
    };
    a.add(g);
  }
  const report = a.finish(
    Array.from({ length: 7 }, () => Array(24).fill(0)),
    [],
  );
  report.people = report.players.map(({ id }) => ({
    id,
    avatar: 'leaf',
    code: '510000',
    name: id === 'a' ? '<img src=x>' : id,
  }));
  return report;
}
test('no observations are not zero rates, isolated panels render without invented results', () => {
  const report = fixture();
  assert.equal(clock(Date.parse('2026-12-07T16:00:00Z')), '2026-12-08 00:00');
  assert.equal(pct(0, 0), '—');
  assert.equal(pct(0, 5), '0.0%');
  const sections = [
    render(createElement(Stats, { report })),
    render(createElement(Players, { report, replay: () => {} })),
    render(createElement(Balance, { report })),
    render(createElement(Play, { report })),
    render(createElement(Growth, { report })),
  ];
  for (const html of sections) assert.doesNotMatch(html, /NaN|Infinity|undefined|示例数据/);
  assert.match(sections[1], /暂无有效完赛满 10 局的玩家/);
  assert.match(sections[1], /aria-label="最低完赛局数"[^>]*value="10"/);
  assert.match(sections[3], /未到达/);
  assert.match(sections[4], /仅含已满观察期/);
});
function FixtureTable({ report, index }: { report: ReturnType<typeof fixture>; index: number }) {
  const source = useBoard(report, (['wins', 'volume', 'blue', 'streak', 'pairs', 'specialty'] as const)[index]);
  return createElement('section', null, source.control, createElement(RankTable, { source, index, choose: () => {} }));
}
test('six player views escape names and expose no untrusted markup, including the role and pair tables', () => {
  const report = fixture(10);
  for (let i = 0; i < 6; i++) {
    const html = render(createElement(FixtureTable, { report, index: i }));
    assert.match(html, /&lt;img src=x&gt;/);
    assert.doesNotMatch(html, /<img src=x>/);
  }
  const html = render(createElement(Players, { report, replay: () => {} }));
  assert.match(html, /玩家详情/);
  assert.match(html, /复盘/);
  assert.match(html, /90.0%/);
});
test('team counts, assassination rates, timing and follow-up denominators reflect the same filtered report', () => {
  const report = fixture(5);
  const vs = render(createElement(Teams, { report }));
  assert.match(vs, /80.0%/);
  assert.match(vs, /20.0%/);
  assert.match(render(createElement(Balance, { report })), /刺杀翻盘率为 20.0%/);
  assert.match(render(createElement(Play, { report })), /16.7 分钟/);
  assert.match(render(createElement(Growth, { report })), /0.0%/);
});

test('headers cycle and restore default filters, raw ratios and nulls sort consistently', () => {
  const down = cycle(undefined, 'wins'),
    up = cycle(down, 'wins');
  assert.deepEqual(down, { sort: 'wins', dir: 'desc' });
  assert.deepEqual(up, { sort: 'wins', dir: 'asc' });
  assert.equal(cycle(up, 'wins'), undefined);
  assert.equal(orderParams(cycle(up, 'rate'), 5), 'sort=rate&dir=desc&min=5');
  assert.equal(orderParams(undefined, 0), '');
  assert.ok(compare(fraction(1001, 2001), fraction(1, 2), 'desc') < 0);
  for (const dir of ['asc', 'desc'] as const) {
    assert.ok(compare(fraction(0, 0), fraction(0, 10), dir) > 0);
    assert.ok(compare(fraction(2, 4), fraction(1, 2), dir) < 0);
  }
});
test('split paired statistics and leadership expose buttons only on comparable fields', () => {
  const report = fixture(5);
  const pairs = render(createElement(FixtureTable, { report, index: 4 }));
  for (const name of [
    '同桌局数',
    '共同胜场',
    '同阵营局数',
    '共同胜率',
    '交锋局数',
    '交锋胜场',
    '交锋负场',
    '交锋胜率',
  ]) {
    assert.ok(pairs.includes(name));
  }
  assert.equal(pairs.match(/aria-sort="none"/g)?.length, 8);
  assert.match(pairs, /<th scope="col">玩家组合<\/th>/);
  assert.match(pairs, /最低样本量/);
  const play = render(createElement(Play, { report }));
  for (const name of ['普通提案', '表决通过率', '实际出征', '任务成功', '任务成功率']) assert.ok(play.includes(name));
});
