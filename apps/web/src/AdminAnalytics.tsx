import { defaultWinMinimum } from '../../../packages/contracts/src/admin-order';
import { BoardSource, useBoard, type RankingView } from './AnalyticsOrder';
import { useCallback, useEffect, useEffectEvent, useState, useRef } from 'react';
import type { AdminApi } from './SpecialAdmin';
import { AdminIcon, type AdminIconName } from './AdminIcon';
import { Head, Stats, Trends, Teams, Mission, Track, ratio, num, short, clock, type Report } from './AnalyticsUI';
import { Players, RankTable } from './AnalyticsPlayers';
import { Balance } from './AnalyticsBalance';
import { Play } from './AnalyticsPlay';
import { Growth } from './AnalyticsGrowth';
import './admin-analytics.css';

const tabs = ['分析总览', '玩家榜单', '阵营平衡', '玩法复盘', '推广与复玩'];
const icons: AdminIconName[] = ['dash', 'trophy', 'duel', 'scroll', 'up'];
const day = (daysAgo = 0) => clock(Date.now() - daysAgo * 86400000).slice(0, 10);
const ranges = [
  ['30', '近30天'],
  ['7', '近7天'],
  ['1', '今天'],
  ['90', '近90天'],
  ['all', '全部时间'],
  ['custom', '自定义'],
];
type Props = { request: AdminApi; refreshToken: number; replay: (id: string) => void };
type Range = { period: string; from: string; to: string };
const dates = (period: string): Range => ({ period, from: period === 'all' ? '' : day(+period - 1), to: day() });
function Overview({ report, go }: { report: Report; go: (index: number, view?: RankingView) => void }) {
  const wins = useBoard(report, 'wins');
  const view = { order: wins.state.order };
  const link = (i: number, label: string) => (
    <button className="link" onClick={() => go(i, i === 1 ? view : undefined)}>
      {label}
      <AdminIcon name="arrow" size={12} />
    </button>
  );
  return (
    <>
      <Stats report={report} />
      <div className="split">
        <Trends report={report} detail />
        <Teams report={report}>{link(2, '阵营详情')}</Teams>
      </div>
      <div className="split">
        <section className="pane">
          <Head title="玩家胜率榜">{link(1, '全部榜单')}</Head>
          {wins.control}
          <RankTable source={wins} choose={(id) => go(1, { ...view, id })} />
        </section>
        <section className="pane">
          <Head title="五难通过率">{link(3, '玩法复盘')}</Head>
          <div className="stages">
            {report.missions.map((m, i) => (
              <div className="mrow" key={i}>
                <Mission i={i} />
                <Track s={m} />
                <strong>{ratio(m)}</strong>
                <small>{num(m.n)} 次</small>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
function Coverage({ report: { incomplete: i } }: { report: Report }) {
  const gaps = [
    ['胜负', i.result],
    ['角色', i.roles],
    ['回合', i.rounds],
    ['法宝', i.skills],
  ].filter(([, n]) => n);
  return gaps.length ? (
    <p className="status-msg">
      记录不完整的对局仅从缺失指标中排除。{gaps.map(([k, n]) => k + ' ' + n + ' 局').join(' · ')}
    </p>
  ) : null;
}
export function AdminAnalytics({ request, refreshToken, replay }: Props) {
  const [tab, setTab] = useState(0),
    [initial, select] = useState<RankingView>();
  const winMinimum = useState(defaultWinMinimum);
  const [range, setRange] = useState(() => dates('all')),
    [draft, setDraft] = useState<Range>();
  const [mode, setMode] = useState(''),
    [size, setSize] = useState('');
  const [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(true);
  const { from, to, period } = range;
  const params = new URLSearchParams({ to });
  if (from) params.set('from', from);
  if (mode) params.set('mode', mode);
  if (size) params.set('size', size);
  const query = '/analytics?' + params.toString();
  // The server permits one analytics snapshot at a time. Skip superseded
  // requests before starting another read, including during rapid header taps.
  const queue = useRef(Promise.resolve());
  const load = useCallback(
    (params: string, current: () => boolean) => {
      const task = queue.current.then(() =>
        current() ? request<Report>(query + (params ? '&' + params : '')) : undefined,
      );
      queue.current = task.then(
        () => {},
        () => {},
      );
      return task;
    },
    [request, query, refreshToken],
  );
  // A fresh date/mode/size snapshot already includes the current win cutoff.
  // Changing just the cutoff only refreshes the ranking, not the entire page.
  const readMinimum = useEffectEvent(() => winMinimum[0]);
  const [snapshot, setSnapshot] = useState<{ load: typeof load; data: Report; minimum: number }>();
  const result = snapshot?.load === load ? snapshot.data : undefined;
  useEffect(() => {
    let cancelled = false;
    const minimum = readMinimum();
    setBusy(true);
    setError('');
    setSnapshot(undefined);
    select(undefined);
    load(minimum === defaultWinMinimum ? '' : 'board=wins&min=' + minimum, () => !cancelled)
      .then((data) => {
        if (!cancelled && data) setSnapshot({ load, data, minimum });
      })
      .catch((e) => {
        if (!cancelled)
          setError(
            e.message === 'ANALYTICS_TIMEOUT'
              ? '统计超时，请缩小日期范围。'
              : e.message === 'ANALYTICS_BUSY'
                ? '上一份统计正在计算，请稍后重试。'
                : '暂未取得分析数据，请稍后重试。',
          );
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load, retry]);
  function go(i: number, view?: RankingView) {
    setTab(i);
    select(view);
    if (view || tab !== i) document.querySelector('#xiyou-ac')?.scrollIntoView({ block: 'start' });
  }
  const label = from ? short(from) + ' – ' + short(to) : '';
  return (
    <div id="xiyou-ac">
      <div className="ac-frame">
        <div className="ac-main">
          <div className="ac-title">
            <div className="ac-h">
              <h1>数据分析中心</h1>
            </div>
            <div className="ac-filters">
              <label>
                <AdminIcon name="cal" size={15} />
                {label && <b className="range">{label}</b>}
                <select
                  disabled={busy}
                  aria-label="时间范围"
                  value={draft ? 'custom' : period}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === 'custom') setDraft(from ? range : dates('30'));
                    else {
                      setDraft(undefined);
                      setRange(dates(v));
                    }
                  }}
                >
                  {ranges.map(([v, k]) => (
                    <option key={v} value={v}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
              <select disabled={busy} aria-label="模式" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="">全部模式</option>
                <option value="classic">经典模式</option>
                <option value="brawl">乱斗模式</option>
              </select>
              <select disabled={busy} aria-label="人数" value={size} onChange={(e) => setSize(e.target.value)}>
                <option value="">全部人数</option>
                {Array.from({ length: 8 }, (_, i) => (
                  <option key={i} value={i + 5}>
                    {i + 5} 人局
                  </option>
                ))}
              </select>
            </div>
          </div>
          {(draft || period === 'custom') && (
            <form
              className="ac-custom seg mt"
              onSubmit={(e) => {
                e.preventDefault();
                if (draft) {
                  setRange({ ...draft, period: 'custom' });
                  setDraft(undefined);
                }
              }}
            >
              <input
                required
                type="date"
                aria-label="开始日期"
                min="2000-01-01"
                max={day()}
                value={(draft ?? range).from}
                onChange={(e) => setDraft({ ...(draft ?? range), from: e.target.value })}
              />
              至
              <input
                required
                type="date"
                aria-label="结束日期"
                min={(draft ?? range).from}
                max={day()}
                value={(draft ?? range).to}
                onChange={(e) => setDraft({ ...(draft ?? range), to: e.target.value })}
              />
              {draft && (
                <>
                  <button disabled={busy}>应用日期</button>
                  <button type="button" onClick={() => setDraft(undefined)}>
                    取消
                  </button>
                </>
              )}
            </form>
          )}
          <div className="ac-tabs">
            {tabs.map((t, i) => (
              <button key={t} aria-pressed={tab === i} onClick={() => go(i)}>
                <AdminIcon name={icons[i]} />
                {t}
              </button>
            ))}
          </div>
          <BoardSource.Provider value={{ load, winMinimum, snapshotMinimum: snapshot?.minimum }}>
            <div id="ac-view" aria-busy={busy}>
              {busy ? (
                <div className="pane" role="status">
                  正在统计对局…
                </div>
              ) : error ? (
                <div className="pane" role="alert">
                  {error}
                  <div className="seg mt">
                    <button onClick={() => setRetry((v) => v + 1)}>重试</button>
                  </div>
                </div>
              ) : (
                result &&
                (tab === 0 ? (
                  <Overview report={result} go={go} />
                ) : tab === 1 ? (
                  <Players initial={initial} report={result} replay={replay} />
                ) : tab === 2 ? (
                  <Balance report={result} />
                ) : tab === 3 ? (
                  <Play report={result} />
                ) : (
                  <Growth report={result} />
                ))
              )}
            </div>
          </BoardSource.Provider>
          {result && (
            <>
              <Coverage report={result} />
              <footer className="ac-foot">
                <span>胜负统计仅含有效完赛，中止局单列。— 表示暂无可用样本。</span>
                <span>
                  北京时间　{from ? from + ' 至 ' + to : '全部时间'} · 更新于 {clock(result.asOf)}
                </span>
              </footer>
              <details className="ac-notes">
                <summary>统计口径</summary>
                <p>
                  按北京时间的完赛日期统计，开局高峰按开局时间统计。上期为所选日期之前相同天数，今天只计截至更新时间的数据。
                </p>
                <p>复玩率按首次完赛已满 7 个后续自然日的玩家计算。新注册玩家须已满 24 小时才计入首局转化率。</p>
                <p>
                  原房间在完赛后 15 分钟内再次开局算续局。留场率按已续局的原班参赛人次计算。未满 15 分钟的对局暂不计入。
                </p>
              </details>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
