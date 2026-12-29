import { fraction, measure } from '../../../packages/contracts/src/admin-order';
import { useState } from 'react';
import {
  Head,
  Seg,
  MetricTable,
  cell,
  Teams,
  Character,
  modeLabel,
  minutes,
  num,
  pct,
  ratio,
  colors,
  type Report,
  type Score,
} from './AnalyticsUI';
const names: Record<string, string> = {
  merlin_survived: '终局刺杀落空',
  early_merlin_survived: '提前刺杀落空',
  three_failures: '三次任务失败',
  merlin_found: '终局刺杀命中',
  early_merlin_found: '提前刺杀命中',
  five_rejections: '经典五次流局',
  other: '其他结局',
};
function Outcomes({ report }: { report: Report }) {
  const {
    outcomes: o,
    current: { games },
  } = report;
  const order = Object.keys(names).filter((k) => k !== 'other' || o[k]);
  const palette = [colors.blue, '#4f86df', colors.red, '#d45a65', '#ffad78', colors.lav, colors.gold];
  const early = o.early_merlin_found || 0,
    end = o.merlin_found || 0;
  const attempts = early + (o.early_merlin_survived || 0),
    finals = end + (o.merlin_survived || 0);
  return (
    <>
      <section className="pane">
        <Head title="胜负原因">
          <small>共 {num(games)} 局</small>
        </Head>
        <div className="outbar">
          {order.map((k, i) => (o[k] ? <i key={k} style={{ flex: o[k], background: palette[i] }} /> : null))}
        </div>
        <div className="distrib">
          {order.map((k, i) => (
            <div className="outcome" key={k}>
              <span>
                <i className="dot" style={{ color: palette[i] }} />
                {names[k]}
              </span>
              <span>{num(o[k] || 0)}</span>
              <span>{pct(o[k] || 0, games)}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="pane">
        <Head title="刺杀与翻盘" />
        <h3>红孩儿刺杀命中率</h3>
        <div className="dash mt">
          {[
            ['提前刺杀', early, attempts],
            ['终局刺杀', end, finals],
          ].map(([label, hits, n]) => (
            <div className="fact" key={label}>
              {label}
              <b>{pct(+hits, +n)}</b>
              <small>
                {hits} / {n} 次
              </small>
            </div>
          ))}
        </div>
        <div className="section-gap">
          <div className="detailrow">
            <span>合计刺杀</span>
            <b>{attempts + finals} 次</b>
          </div>
          <div className="detailrow">
            <span>合计命中</span>
            <b>
              {early + end} 次 · {pct(early + end, attempts + finals)}
            </b>
          </div>
        </div>
        <p className="panelnote">蓝方完成三次任务后，红方终局刺杀翻盘率为 {pct(end, finals)}。</p>
      </section>
    </>
  );
}
function scoreCells(s: Score, fixed = false) {
  return [
    cell(fixed ? '固定' : s.wins, measure(fixed ? null : s.wins, s.n)),
    cell(fixed ? '—' : s.n, measure(fixed ? null : s.n, s.n)),
    cell(ratio(s), fraction(s.wins, s.n)),
  ];
}
function campCells(s?: Score) {
  const n = s?.n ?? 0,
    w = s?.wins ?? 0;
  return [
    cell(s?.n ?? '—', measure(s?.n ?? null, n)),
    cell(s?.wins ?? '—', measure(s?.wins ?? null, n)),
    cell(<span className="blue">{pct(w, n)}</span>, fraction(w, n)),
    cell(s ? n - w : '—', measure(s ? n - w : null, n)),
    cell(<span className="red">{pct(n - w, n)}</span>, fraction(n - w, n)),
  ];
}
const campHeads = (mode: string) => ['局数', '蓝胜', '蓝胜率', '红胜', '红胜率'].map((key) => mode + key);
const repeat = (label: string, n: number) => Array<string>(n).fill(label);
const rules: Record<string, string> = {
  earlyAssassinationEnabled: '提前刺杀',
  anonymousTeamVote: '匿名表决',
  treasuresEnabled: '法宝',
};
function Compare({ report }: { report: Report }) {
  const [view, pick] = useState(0),
    [selected, set] = useState('');
  const sections = report.segments.filter((s) => view === 1 || s.mode === 'brawl');
  const current = sections.find((s) => s.mode + s.size === selected) ?? sections[0];
  const lineup = report.lineups
    .filter((l) => l.size === current?.size)
    .sort((a, b) => Number(a.fixed) - Number(b.fixed) || b.present.n - a.present.n);
  const switches = report.rules.filter((s) => s.mode === current?.mode && s.size === current?.size);
  return (
    <section className="pane">
      <div className="local" data-compare="">
        <Seg options={['乱斗阵容', '规则对照', '劣势逆转']} selected={view} onPick={pick} />
        {view < 2 && current && (
          <select aria-label="对照局型" value={current.mode + current.size} onChange={(e) => set(e.target.value)}>
            {sections.map((s) => (
              <option key={s.mode + s.size} value={s.mode + s.size}>
                {modeLabel(s.mode)} · {s.size} 人
              </option>
            ))}
          </select>
        )}
      </div>
      {view === 0 ? (
        <>
          <MetricTable
            key="roles"
            heads={['角色', '在场胜场', '在场局数', '在场胜率', '缺席胜场', '缺席局数', '缺席胜率']}
            labels={['', ...repeat('在场局数', 3), ...repeat('缺席局数', 3)]}
            rows={lineup.map((l) => [
              cell(
                <span className={l.team}>
                  <Character role={l.role} />
                </span>,
              ),
              ...scoreCells(l.present),
              ...scoreCells(l.absent, l.fixed),
            ])}
          />
          <p className="panelnote">同人数下比较该角色所属阵营的胜率。固定角色没有缺席样本。</p>
        </>
      ) : view === 1 ? (
        <>
          <MetricTable
            key="rules"
            heads={[
              '规则',
              '开启蓝胜',
              '开启局数',
              '开启蓝胜率',
              '开启平均时长',
              '关闭蓝胜',
              '关闭局数',
              '关闭蓝胜率',
              '关闭平均时长',
            ]}
            labels={['', ...repeat('开启局数', 4), ...repeat('关闭局数', 4)]}
            rows={switches.map((s) => {
              const duration = (sum: number, n: number) => cell(minutes(n ? sum / n : null), fraction(sum, n));
              return [
                cell(rules[s.key]),
                ...scoreCells(s.on),
                duration(s.onMinutes, s.on.n),
                ...scoreCells(s.off),
                duration(s.offMinutes, s.off.n),
              ];
            })}
          />
          <p className="panelnote">按同模式、同人数的实际设置分组，胜率差异仅反映样本表现。</p>
        </>
      ) : (
        <>
          <MetricTable
            key="comeback"
            labels={['', ...repeat('落后局数', 3)]}
            heads={['前两难结果', '局数', '逆转', '逆转率']}
            rows={(['blue', 'red'] as const).map((t) => {
              const s = report.comeback[t];
              return [
                cell(<span className={t}>{t === 'blue' ? '蓝方' : '红方'}两败</span>),
                cell(s.n, measure(s.n, s.n)),
                cell(s.wins, measure(s.wins, s.n)),
                cell(ratio(s), fraction(s.wins, s.n)),
              ];
            })}
          />
          <p className="panelnote">统计前两次实际出征均失利的阵营最终获胜的比例，包含刺杀翻盘。</p>
        </>
      )}
    </section>
  );
}
export function Balance({ report }: { report: Report }) {
  const sizes = [...new Set(report.segments.map((s) => s.size))];
  return (
    <>
      <div className="triple">
        <Teams report={report} />
        <Outcomes report={report} />
      </div>
      <div className="split">
        <section className="pane">
          <Head title="不同人数下的阵营胜率">
            <small>每局只计一次</small>
          </Head>
          <MetricTable
            heads={['人数', ...campHeads('经典'), ...campHeads('乱斗')]}
            labels={['两种模式总局数', ...repeat('经典局数', 5), ...repeat('乱斗局数', 5)]}
            rows={sizes.map((n) => {
              const scores = report.segments.filter((s) => s.size === n);
              const a = scores.find((s) => s.mode === 'classic')?.blue,
                b = scores.find((s) => s.mode === 'brawl')?.blue;
              return [cell(n + ' 人', measure(n, (a?.n ?? 0) + (b?.n ?? 0))), ...campCells(a), ...campCells(b)];
            })}
          />
        </section>
        <Compare report={report} />
      </div>
    </>
  );
}
