import { useState } from 'react';
import {
  Head,
  Identity,
  Mission,
  Character,
  Seg,
  Table,
  Track,
  BalanceBar,
  ratio,
  minutes,
  modeLabel,
  pct,
  recordOf,
  num,
  type Report,
} from './AnalyticsUI';
export function Play({ report }: { report: Report }) {
  const [team, pick] = useState(0);
  const people = new Map(report.people.map((p) => [p.id, p])),
    players = new Map(report.players.map((p) => [p.id, p]));
  const { voting: v, segments, incomplete, treasures } = report;
  const leaders = report.leaders.filter((l) => l.team === (team ? 'red' : 'blue'));
  return (
    <>
      <div className="stagehead">
        <h2>五难通过率</h2>
        <small>按实际出征次数统计</small>
      </div>
      <div className="fifth">
        {report.missions.map((m, i) => (
          <section className="pane" key={i}>
            <Mission i={i} />
            <div className="side">
              <b className="big">{ratio(m)}</b>
              <small>{num(m.n)} 次出征</small>
            </div>
            <Track s={m} />
            <span className="subline">
              {m.reached ? '平均 ' + (m.proposals / m.reached).toFixed(2) + ' 次提案' : '未到达'}
              <span className="ac-mobile">
                <br />
                {m.n} 次出征
              </span>
            </span>
          </section>
        ))}
      </div>
      <div className="triple">
        <section className="pane">
          <Head title="领队组队表现">
            <Seg options={['蓝方', '红方']} selected={team} onPick={pick} />
          </Head>
          <Table
            heads={['领队', '普通提案', '表决通过率', '任务成功率']}
            rows={leaders.map((l) => [
              <Identity person={people.get(l.id)} />,
              l.votes.n,
              ratio(l.votes),
              <span title={recordOf(l.tasks)}>{ratio(l.tasks)}</span>,
            ])}
          />
          <p className="status-msg">按普通提案次数取前 50 名，强制出征单列。</p>
        </section>
        <section className="pane">
          <Head title="表决与流局" />
          <div className="dash">
            <div className="fact">
              普通表决否决率<b>{pct(v.rejected, v.normal)}</b>
              <small>
                {num(v.rejected)} / {num(v.normal)} 次
              </small>
            </div>
            <div className="fact">
              弃权票占比<b>{pct(v.abstain, v.ballots)}</b>
              <small>
                {num(v.abstain)} / {num(v.ballots)} 票
              </small>
            </div>
          </div>
          <div className="section-gap">
            <h3>出征前连续流局次数</h3>
            {v.runs.map((n, i) => (
              <div className="detailrow" key={i}>
                <span>{['直接出征', '流局 1 次', '流局 2 次及以上'][i]}</span>
                <b>{num(n)} 局次</b>
              </div>
            ))}
          </div>
          <div className="section-gap side">
            <span>乱斗强制出征</span>
            <b className="gold">{num(v.forced)} 次</b>
          </div>
          {v.missing > 0 && <p className="status-msg">{v.missing} 次表决缺少票数记录。</p>}
        </section>
        <section className="pane">
          <Head title="对局节奏">
            <small>{num(report.current.games)} 局</small>
          </Head>
          <Table
            heads={['局型', '中位时长', '最长 10% 起点']}
            rows={[
              ['全部', minutes(report.median), minutes(report.p90)],
              ...segments.map((s) => [modeLabel(s.mode) + ' · ' + s.size + ' 人', minutes(s.median), minutes(s.p90)]),
            ]}
          />
          <p className="status-msg">从开局到完赛，按分钟计算。</p>
        </section>
      </div>
      <div className="equal">
        <section className="pane">
          <Head title="乱斗法宝使用">
            <small>缺少法宝记录 {incomplete.skills} 局</small>
          </Head>
          <Table
            heads={['角色', '出场局', '发动局', '发动率', '发动次数']}
            rows={treasures
              .slice()
              .sort((a, b) => b.n - a.n)
              .map((t) => [<Character role={t.role} />, t.n, t.used, pct(t.used, t.n), t.count])}
          />
          <p className="status-msg">按主动法宝最终消耗计数，三昧真火按实际刺杀计。退还、被动和缺失记录不计。</p>
        </section>
        <section className="pane">
          <Head title="发牌分布">
            <small>按完赛顺序 · 场次前 50 名</small>
          </Head>
          <Table
            heads={['玩家', '蓝方 / 红方', '最长同阵营', '连续同角色']}
            rows={report.ranks.volume.map((id) => {
              const p = players.get(id)!;
              return [
                <Identity person={people.get(id)} />,
                <div className="dist">
                  <span className="blue">{pct(p.blue.n, p.total.n)}</span>
                  <BalanceBar blue={{ n: p.total.n, wins: p.blue.n }} />
                  <span className="red">{pct(p.red.n, p.total.n)}</span>
                </div>,
                p.sameTeam + ' 局',
                p.sameRole + ' 局',
              ];
            })}
          />
          <p className="status-msg">通过顶部人数筛选对比不同人数局的发牌情况。</p>
        </section>
      </div>
    </>
  );
}
