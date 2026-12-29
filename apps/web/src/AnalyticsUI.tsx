import { compare, measure, fraction, type Metric } from '../../../packages/contracts/src/admin-order';
import { Minimum, SortHead, useOrder, type Ordering } from './AdminOrder';
import { useId, useRef, useState, useEffect, type ReactNode } from 'react';
import type { Role } from '@avalon/contracts';
import type { Person, Report, Score, Trend, Mode } from '../../../packages/contracts/src/admin-analytics';
import { AdminIcon, type AdminIconName } from './AdminIcon';
import { PlayerAvatar, WuYueBackdrop } from './Heraldry';
import { assetUrl } from './deployment';
import { roleNames, WUYUE_MISSIONS } from './roles';
import { getBrawlRoleName, getBrawlRoleArtPrefix } from './brawl-roles';

export type { Report, Score, Trend, Mode, Person };
export const num = (v: number) => v.toLocaleString('zh-CN');
export const pct = (v: number, n = 1) => (n ? ((100 * v) / n).toFixed(1) + '%' : '—');
export const ratio = (s: Score) => pct(s.wins, s.n);
export const recordOf = (s: Score) => num(s.wins) + ' / ' + num(s.n);
export const vs = (s: Score) => num(s.wins) + ' / ' + num(s.n - s.wins);
export const clock = (ms: number) => new Date(ms + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
export const short = (day: string) => day.slice(5, 10).replace('-', '/');
export const modeLabel = (mode: Mode) => (mode === 'classic' ? '经典' : '乱斗');
export const roleLabel = (id: string) => roleNames[id as Role] ?? getBrawlRoleName(id);
export const minutes = (n: number | null) => (n === null ? '—' : Number(n.toFixed(1)) + ' 分钟');
export const sum = (values: Record<string, number>) => Object.values(values).reduce((a, b) => a + b, 0);
export const colors = { blue: '#77b4ff', gold: '#f6c975', sea: '#45cfb0', lav: '#b49afb', red: '#ff8683' };
export function Change({ by }: { by: number }) {
  return (
    <span className={by < 0 ? 'negative' : by > 0 ? 'pos' : 'tiny'}>
      {by > 0 ? '+' : ''}
      {(by * 100).toFixed(1)} 个百分点
    </span>
  );
}
export function Head({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="head">
      <h2>
        <i className="accent" />
        {title}
      </h2>
      {children}
    </div>
  );
}
export function Seg({
  options,
  selected,
  onPick,
}: {
  options: string[];
  selected: number;
  onPick: (i: number) => void;
}) {
  return (
    <div className="seg">
      {options.map((v, i) => (
        <button key={v} aria-pressed={i === selected} onClick={() => onPick(i)}>
          {v}
        </button>
      ))}
    </div>
  );
}
export function Table({
  heads,
  rows,
  people = false,
  fields,
  ordering,
  empty = '暂无符合条件的记录',
  chosen = -1,
  onPick,
}: {
  heads: string[];
  rows: ReactNode[][];
  people?: boolean;
  fields?: readonly string[];
  ordering?: Ordering;
  empty?: ReactNode;
  chosen?: number;
  onPick?: (i: number) => void;
}) {
  return (
    <div className="ac-scroll">
      <table className={people ? 'tpeople' : ''}>
        <thead>
          <tr>
            {heads.map((label, i) =>
              fields?.[i] && ordering ? (
                <SortHead key={i} field={fields[i]} state={ordering}>
                  {label}
                </SortHead>
              ) : (
                <th key={i} scope="col">
                  {label}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              data-row={onPick ? i : undefined}
              className={i === chosen ? 'picked' : ''}
              onClick={onPick ? () => onPick(i) : undefined}
            >
              {row.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="ac-empty">{empty}</div>}
    </div>
  );
}
// Local statistics are already complete. Keep numeric keys separate from the
// formatted cells so locale, rounding, colours and dates never affect order.
type Cell = { text: ReactNode; metric?: Metric };
export const cell = (text: ReactNode, metric?: Metric): Cell => ({ text, metric });
export function MetricTable({
  heads,
  rows,
  labels,
  pinned,
}: {
  heads: string[];
  rows: Cell[][];
  labels?: string[];
  pinned?: Cell[];
}) {
  const state = useOrder();
  const [min, setMin] = useState(0);
  const i = state.order ? Number(state.order.sort) : -1;
  const fields = heads.map((_, j) => (rows.some((r) => r[j]?.metric) ? String(j) : ''));
  const basis = i < 0 || !labels?.[i] ? (labels?.findIndex(Boolean) ?? -1) : i;
  const values = rows.filter((row) => !min || basis < 0 || (row[basis].metric?.n ?? 0) >= min);
  if (i >= 0 && fields[i]) values.sort((a, b) => compare(a[i].metric!, b[i].metric!, state.order!.dir));
  const show = values.map((row) => row.map((c) => c.text));
  if (pinned) show.unshift(pinned.map((c) => c.text));
  return (
    <>
      {labels && basis >= 0 && <Minimum value={min} onChange={setMin} basis={labels[basis]} />}
      <Table heads={heads} fields={fields} ordering={state} rows={show} />
    </>
  );
}
export function Identity({ person, onPick }: { person?: Person; onPick?: () => void }) {
  const name = person?.name || '已注销';
  const content = (
    <>
      <PlayerAvatar className="ava" avatar={person?.avatar} avatarUrl={person?.image} />
      <span className="ac-name" title={name}>
        {name}
      </span>
    </>
  );
  return onPick ? (
    <button
      className="id"
      onClick={(e) => {
        e.stopPropagation();
        onPick();
      }}
    >
      {content}
    </button>
  ) : (
    <span className="id">{content}</span>
  );
}
export function Character({ role }: { role: string }) {
  return (
    <span className="id">
      <img
        className="ava"
        loading="lazy"
        src={assetUrl('/art/roles/' + getBrawlRoleArtPrefix(role) + '-160.webp')}
        alt=""
      />
      {roleLabel(role)}
    </span>
  );
}
export function Track({ s, color = colors.gold }: { s: Score; color?: string }) {
  return (
    <span className="track">
      <i style={{ width: pct(s.wins, s.n || 1), background: color }} />
    </span>
  );
}
export function BalanceBar({ blue }: { blue: Score }) {
  return (
    <span className="balance">
      {blue.n ? (
        <>
          <i style={{ width: pct(blue.wins, blue.n) }} />
          {blue.wins !== blue.n && <i />}
        </>
      ) : null}
    </span>
  );
}
export function Mission({ i }: { i: number }) {
  return (
    <span className="id">
      <span className="msymbol">
        <WuYueBackdrop mission={i + 1} />
      </span>
      <b>{WUYUE_MISSIONS[i].title}</b>
    </span>
  );
}
export function Teams({ report, children }: { report: Report; children?: ReactNode }) {
  const n = report.current.games,
    blue = { n, wins: report.segments.reduce((v, s) => v + s.blue.wins, 0) },
    red = n - blue.wins;
  return (
    <section className="pane">
      <Head title="阵营胜率">{children}</Head>
      <div className="versus">
        <img src={assetUrl('/art/home/duel-desktop.webp')} alt="" />
        <span>VS</span>
      </div>
      <div className="side">
        <span className="vlabel blue">
          蓝方 · 仙<b>{ratio(blue)}</b>
        </span>
        <span className="vlabel red">
          <b>{pct(red, n)}</b>红方 · 妖
        </span>
      </div>
      <BalanceBar blue={blue} />
      <div className="side subline">
        <span>{num(blue.wins)} 胜</span>
        <span>{num(n)} 局</span>
        <span>{num(red)} 胜</span>
      </div>
    </section>
  );
}
function Spark({ points, color }: { points: number[]; color: string }) {
  const id = useId();
  if (points.length < 2) return null;
  const max = Math.max(...points),
    min = Math.min(...points);
  const path = points
    .map((p, i) => [(i * 100) / (points.length - 1), max === min ? 17 : 30 - ((p - min) * 25) / (max - min)].join(','))
    .join(' ');
  return (
    <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="spark" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".26" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={'0,36 ' + path + ' 100,36'} fill={'url(#' + id + ')'} />
      <polyline points={path} fill="none" stroke={color} strokeWidth="1.8" />
    </svg>
  );
}
type OverviewMetric = [string, AdminIconName, string, (v: Omit<Trend, 'day'>) => number | null, string];
const metrics: OverviewMetric[] = [
  ['有效完赛', 'trophy', colors.gold, (v) => v.games, '局'],
  ['完赛玩家', 'people', colors.blue, (v) => v.players, '人'],
  ['7 日内复玩率', 'again', colors.sea, (v) => (v.eligible ? v.returned / v.eligible : null), ''],
  ['同房续局率', 'loop', colors.lav, (v) => (v.opportunities ? v.again / v.opportunities : null), ''],
];
export function Stats({ report: { current, previous } }: { report: Report }) {
  return (
    <div className="quad">
      {metrics.map(([label, icon, color, read, unit]) => {
        const v = read(current),
          p = previous && read(previous);
        const delta = v === null || p === null || (unit && p === 0) ? null : (v - p) / (unit ? p : 1);
        return (
          <section className="stat" key={label}>
            <div className="stat-label">
              <span style={{ color }}>
                <AdminIcon name={icon} />
              </span>
              {label}
            </div>
            <b>
              {v === null ? '—' : unit ? num(v) : pct(v)}
              <span className="sm">{unit}</span>
            </b>
            <small>
              {v === null ? (
                '暂无满观察期样本'
              ) : !previous ? (
                '所选全部时间'
              ) : delta === null ? (
                '暂无可比上期'
              ) : (
                <>
                  较上期
                  <span className={delta < 0 ? 'red' : 'sea'}>
                    {delta > 0 ? '↑ ' : delta < 0 ? '↓ ' : ''}
                    {Math.abs(100 * delta).toFixed(1)}
                    {unit ? '%' : ' 个百分点'}
                  </span>
                </>
              )}
            </small>
            <Spark
              color={color}
              points={current.series
                .map(read)
                .filter((n): n is number => n !== null)
                .slice(-15)}
            />
          </section>
        );
      })}
    </div>
  );
}
export function Trends({ report, detail = false }: { report: Report; detail?: boolean }) {
  const [week, setWeek] = useState(0),
    [idx, setIdx] = useState<number | null>(null);
  const data = week ? report.current.weekly : report.current.series;
  const box = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(620);
  useEffect(() => {
    const obs = new ResizeObserver((entries) => setWidth(Math.max(200, entries[0].contentRect.width)));
    obs.observe(box.current!);
    return () => obs.disconnect();
  }, []);
  const id = useId(),
    h = width < 500 ? 146 : 214;
  const step = Math.max(1, Math.ceil(data.reduce((n, d) => Math.max(n, d.players, d.games), 0) / 4));
  const x = (i: number) => (data.length === 1 ? width / 2 : 34 + (i * (width - 50)) / Math.max(1, data.length - 1));
  const y = (n: number) => 12 + h * (1 - n / (4 * step));
  const lines = [
    ['players', colors.blue, '完赛人数'],
    ['games', colors.gold, '有效局数'],
  ] as const;
  const ticks = Math.min(data.length, Math.max(2, Math.floor(width / 85)));
  const hover = idx === null ? undefined : data[idx];
  return (
    <section className="pane">
      <Head title="玩家与对局趋势">
        <div className="legend">
          {lines.map(([k, color, label]) => (
            <span key={k}>
              <i className="dot" style={{ color }} />
              {label}
            </span>
          ))}
          {detail && (
            <Seg
              options={['按日', '按周']}
              selected={week}
              onPick={(i) => {
                setWeek(i);
                setIdx(null);
              }}
            />
          )}
        </div>
      </Head>
      <div className="trend" ref={box}>
        {data.length ? (
          <svg
            viewBox={`0 0 ${width} ${h + 42}`}
            role="img"
            aria-label="蓝线为完赛人数，金线为有效局数"
            onPointerLeave={() => setIdx(null)}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setIdx(
                Math.min(
                  data.length - 1,
                  Math.max(
                    0,
                    Math.round(((((e.clientX - r.left) * width) / r.width - 34) * (data.length - 1)) / (width - 50)),
                  ),
                ),
              );
            }}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <text x={0} y={y(i * step) + 4}>
                  {num(i * step)}
                </text>
                <line
                  x1="34"
                  x2={width - 16}
                  y1={y(i * step)}
                  y2={y(i * step)}
                  stroke="#364762"
                  strokeDasharray="3 5"
                />
              </g>
            ))}
            {lines.map(([k, color]) => {
              const path = data.map((d, i) => x(i) + ',' + y(d[k])).join(' ');
              return (
                <g key={k}>
                  <defs>
                    <linearGradient id={id + k} x2="0" y2="1">
                      <stop stopColor={color} stopOpacity=".18" />
                      <stop offset="1" stopColor={color} stopOpacity=".01" />
                    </linearGradient>
                  </defs>
                  <polygon
                    fill={'url(#' + id + k + ')'}
                    points={x(0) + ',' + y(0) + ' ' + path + ' ' + x(data.length - 1) + ',' + y(0)}
                  />
                  <polyline fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" points={path} />
                  <circle
                    cx={x(hover ? idx! : data.length - 1)}
                    cy={y((hover ?? data.at(-1)!)[k])}
                    r="4"
                    fill={color}
                    stroke="#161f2e"
                    strokeWidth="2"
                  />
                </g>
              );
            })}
            {Array.from({ length: ticks }, (_, j) => Math.round((j * (data.length - 1)) / Math.max(1, ticks - 1))).map(
              (i) => (
                <text key={i} textAnchor="middle" x={x(i)} y={h + 38}>
                  {short(data[i].day)}
                </text>
              ),
            )}
          </svg>
        ) : (
          <div className="ac-empty">暂无趋势数据</div>
        )}
        {hover && (
          <div className="ac-tip" style={{ left: Math.max(0, Math.min(width - 165, x(idx!) - 80)) }}>
            {hover.day}
            {week ? ' 当周' : ''}
            <br />
            {hover.players} 人 · {hover.games} 局<br />
            首次完赛 {hover.newcomers} 人
          </div>
        )}
      </div>
      {detail && (
        <details className="mt">
          <summary>{week ? '每周明细（周一起）' : '每日明细'} · 首次完赛与人均局数</summary>
          <MetricTable
            key={String(week)}
            heads={['日期', '完赛人数', '首次完赛', '有效局数', '人均局数']}
            labels={['', '完赛人数', '完赛人数', '有效局数', '完赛人数']}
            rows={data
              .slice()
              .reverse()
              .map((d) => [
                cell(d.day, measure(Date.parse(d.day))),
                cell(d.players, measure(d.players, d.players)),
                cell(d.newcomers, measure(d.newcomers, d.players)),
                cell(d.games, measure(d.games, d.games)),
                cell(
                  d.players ? (d.participations / d.players).toFixed(2) : '—',
                  fraction(d.participations, d.players),
                ),
              ])}
          />
        </details>
      )}
    </section>
  );
}
