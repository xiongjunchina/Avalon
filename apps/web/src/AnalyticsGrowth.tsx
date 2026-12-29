import { measure } from '../../../packages/contracts/src/admin-order';
import { Fragment, useState } from 'react';
import { Head, Seg, MetricTable, cell, Track, Trends, pct, num, colors, sum, type Report } from './AnalyticsUI';
function Heat({ heat }: { heat: number[][] }) {
  const [detail, setDetail] = useState(0),
    [cell, select] = useState('');
  const step = detail ? 1 : 2,
    hours = 24 / step;
  const data = heat.map((row) =>
    Array.from({ length: hours }, (_, h) => row[h * step] + (step === 2 ? row[h * step + 1] : 0)),
  );
  const peak = Math.max(1, ...data.flat());
  const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const subtotal = (rows: number[][]) => num(rows.flat().reduce((a, b) => a + b, 0));
  return (
    <section className="pane">
      <Head title="开局高峰">
        <Seg
          options={['每 2 小时', '每小时']}
          selected={detail}
          onPick={(i) => {
            setDetail(i);
            select('');
          }}
        />
      </Head>
      <div className="ac-scroll">
        <div className={'heat' + (detail ? ' hourly' : '')}>
          <span />
          {data[0].map((_, i) => (
            <span key={i}>{String(i * step).padStart(2, '0')}</span>
          ))}
          {data.map((row, i) => (
            <Fragment key={i}>
              <span>{weekdays[i]}</span>
              {row.map((n, j) => {
                const desc = weekdays[i] + ' ' + j * step + ' 时至 ' + (j + 1) * step + ' 时 · ' + n + ' 局';
                return (
                  <button
                    key={j}
                    style={{ background: n ? 'rgba(69,207,176,' + (0.15 + (n / peak) * 0.85) + ')' : '#263349' }}
                    title={desc}
                    aria-label={desc}
                    onPointerEnter={() => select(desc)}
                    onClick={() => select(desc)}
                    onFocus={() => select(desc)}
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
      <div className="side mt">
        <small>{cell || '颜色越亮，开局越多'}</small>
        <small>
          工作日 {subtotal(heat.slice(0, 5))} · 周末 {subtotal(heat.slice(5))}
        </small>
      </div>
    </section>
  );
}
export function Growth({ report }: { report: Report }) {
  const { current: c, aborted, topSeats, heat } = report,
    stopped = sum(aborted),
    ended = stopped + c.games;
  const metrics: [string, number, number][] = [
    ['注册后 24 小时内完赛', c.converted, c.registered],
    ['首局后第 1–7 天再次完赛', c.returned, c.eligible],
    ['同房 15 分钟内再开局', c.again, c.opportunities],
    ['续局原班玩家留场率', c.retained, c.seats],
  ];
  const byWeek = new Map(report.weeks.map((w) => [w.day, w.pairs]));
  return (
    <>
      <div className="split">
        <Trends report={report} detail />
        <section className="pane">
          <Head title="首局、复玩与续局">
            <small>仅含已满观察期的样本</small>
          </Head>
          <div className="distrib">
            {metrics.map(([title, wins, n], i) => (
              <div key={title}>
                <div className="side offset">
                  <span>{title}</span>
                  <small>
                    {num(wins)} / {num(n)}
                  </small>
                  <b>{pct(wins, n)}</b>
                </div>
                <Track s={{ wins, n }} color={[colors.gold, colors.sea, colors.lav, colors.blue][i]} />
              </div>
            ))}
          </div>
          <p className="status-msg">首局按全服首次完赛认定，模式与人数只筛选起始局。回访和同房续局不限模式、人数。</p>
        </section>
      </div>
      <div className="triple">
        <Heat heat={heat} />
        <section className="pane">
          <Head title="中止原因">
            <small>已结束 {num(ended)} 局</small>
          </Head>
          <div className="dash">
            <div className="fact">
              中止率<b>{pct(stopped, ended)}</b>
            </div>
            <div className="fact">
              中止对局<b>{num(stopped)} 局</b>
            </div>
          </div>
          <div className="section-gap">
            {['有效完赛', '房主结束', '离线超时', '一致同意中断', '其他原因'].map((k, i) => (
              <div key={k} className="detailrow">
                <span>{k}</span>
                <b>
                  {num(
                    [c.games, aborted.host_ended, aborted.offline_timeout, aborted.unanimous_abort, aborted.other][i] ||
                      0,
                  )}{' '}
                  局
                </b>
              </div>
            ))}
          </div>
        </section>
        <section className="pane">
          <Head title="活跃圈子集中度" />
          <div className="dash">
            <div className="fact">
              前 10 名参赛占比<b>{pct(topSeats, c.participations)}</b>
            </div>
            <div className="fact">
              总参赛人次<b>{num(c.participations)}</b>
            </div>
          </div>
          <div className="section-gap">
            <h3 className="offset">新增同桌组合</h3>
            <MetricTable
              heads={['所在周 · 周一', '新增组合']}
              rows={c.weekly
                .slice()
                .reverse()
                .map((w) => {
                  const n = byWeek.get(w.day) ?? 0;
                  return [cell(w.day, measure(Date.parse(w.day))), cell(num(n) + ' 对', measure(n))];
                })}
            />
          </div>
          <p className="status-msg">按所选局型首次同桌完赛时间统计，同一对玩家只计一次。</p>
        </section>
      </div>
    </>
  );
}
