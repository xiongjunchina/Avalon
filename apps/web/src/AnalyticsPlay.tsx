import { boardFields, measure, fraction } from '../../../packages/contracts/src/admin-order';
import { useBoard } from './AnalyticsOrder';
import { useState } from 'react';
import {
  Head,
  Identity,
  Mission,
  Character,
  Seg,
  Table,
  Track,
  MetricTable,
  cell,
  ratio,
  minutes,
  modeLabel,
  pct,
  num,
  type Report,
} from './AnalyticsUI';
export function Play({ report }: { report: Report }) {
  const [team, pick] = useState(0);
  const lead = useBoard(report, 'leaders'),
    deal = useBoard(report, 'deal');
  const people = new Map(lead.data?.people.map((p) => [p.id, p])),
    dealt = new Map(deal.data?.people.map((p) => [p.id, p])),
    players = new Map(deal.data?.players.map((p) => [p.id, p]));
  const { voting: v, segments, incomplete, treasures } = report;
  const leaders = (lead.data?.leaders ?? []).filter((l) => l.team === (team ? 'red' : 'blue'));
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
          {lead.control}
          <Table
            heads={['领队', '普通提案', '表决通过', '表决通过率', '实际出征', '任务成功', '任务成功率']}
            fields={['', ...boardFields.leaders]}
            ordering={lead.state}
            empty={lead.empty}
            rows={leaders.map((l) => [
              <Identity person={people.get(l.id)} />,
              l.votes.n,
              l.votes.wins,
              ratio(l.votes),
              l.tasks.n,
              l.tasks.wins,
              ratio(l.tasks),
            ])}
          />
          <p className="status-msg">按当前排序取前 50 名。仅统计普通提案及其实际出征，强制出征单列。</p>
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
          <MetricTable
            heads={['局型', '局数', '中位时长', '最长 10% 起点']}
            labels={['', '局数', '局数', '局数']}
            pinned={[
              cell('全部'),
              cell(num(report.current.games)),
              cell(minutes(report.median)),
              cell(minutes(report.p90)),
            ]}
            rows={segments.map((s) => [
              cell(modeLabel(s.mode) + ' · ' + s.size + ' 人'),
              cell(s.blue.n, measure(s.blue.n, s.blue.n)),
              cell(minutes(s.median), measure(s.median, s.blue.n)),
              cell(minutes(s.p90), measure(s.p90, s.blue.n)),
            ])}
          />
          <p className="status-msg">从开局到完赛，按分钟计算。</p>
        </section>
      </div>
      <div className="equal">
        <section className="pane">
          <Head title="乱斗法宝使用">
            <small>缺少法宝记录 {incomplete.skills} 局</small>
          </Head>
          <MetricTable
            heads={['角色', '出场局', '发动局', '发动率', '发动次数']}
            labels={['', '出场局数', '出场局数', '出场局数', '出场局数']}
            rows={treasures
              .slice()
              .sort((a, b) => b.n - a.n)
              .map((t) => [
                cell(<Character role={t.role} />),
                cell(t.n, measure(t.n, t.n)),
                cell(t.used, measure(t.used, t.n)),
                cell(pct(t.used, t.n), fraction(t.used, t.n)),
                cell(t.count, measure(t.count, t.n)),
              ])}
          />
          <p className="status-msg">按主动法宝最终消耗计数，三昧真火按实际刺杀计。退还、被动和缺失记录不计。</p>
        </section>
        <section className="pane">
          <Head title="发牌分布">
            <small>按当前排序取前 50 名</small>
          </Head>
          {deal.control}
          <Table
            heads={['玩家', '完赛', '蓝方占比', '红方占比', '最长同阵营', '连续同角色']}
            fields={['', ...boardFields.deal]}
            ordering={deal.state}
            empty={deal.empty}
            rows={(deal.data?.ranks.volume ?? []).map((id) => {
              const p = players.get(id)!;
              return [
                <Identity person={dealt.get(id)} />,
                p.total.n,
                <span className="blue">{pct(p.blue.n, p.total.n)}</span>,
                <span className="red">{pct(p.red.n, p.total.n)}</span>,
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
