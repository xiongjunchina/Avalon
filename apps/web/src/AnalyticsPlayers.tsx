import { boardFields, type Board } from '../../../packages/contracts/src/admin-order';
import { useBoard, type RankingView } from './AnalyticsOrder';
import { useState, useRef } from 'react';
import type { PlayerSummary, Ranking } from '../../../packages/contracts/src/admin-analytics';
import { PlayerAvatar } from './Heraldry';
import {
  Head,
  Identity,
  Track,
  Table,
  Seg,
  Change,
  clock,
  pct,
  ratio,
  vs,
  roleLabel,
  modeLabel,
  type Report,
} from './AnalyticsUI';

const labels = ['胜率榜', '场次榜', '分阵营表现', '近期状态', '搭档与对手', '角色特长'];
const cols = [
  ['完赛', '胜场', '负场', '胜率', '近 10 局胜率'],
  ['完赛', '活跃天数', '最近完赛', '胜率'],
  ['蓝方胜场', '蓝方局数', '蓝方胜率', '红方胜场', '红方局数', '红方胜率'],
  ['近十局胜率', '此前十局胜率', '胜率变化', '当前连胜', '最长连胜'],
  ['同桌局数', '共同胜场', '同阵营局数', '共同胜率', '交锋局数', '交锋胜场', '交锋负场', '交锋胜率'],
  ['代表角色', '角色胜场', '角色局数', '个人胜率', '同期基准', '差值'],
];
const hints = [
  '仅统计正常结束且胜负明确的对局。近 10 局从左到右由早到晚，绿色为胜，灰色为负。',
  '活跃天数按北京时间去重。',
  '所选阵营至少 5 局，另一阵营按实际局数显示。',
  '完赛满 20 局才比较前后两个十局的胜率。',
  '默认按同桌局数排序。共同胜率仅计同阵营，交锋胜负及胜率从左侧玩家视角统计。',
  '代表角色至少 5 局。基准按同模式、同人数、同角色的全服胜率加权。',
];
const boardName = (i: number, team: number): Board =>
  (['wins', 'volume', team ? 'red' : 'blue', 'streak', 'pairs', 'specialty'] as const)[i];
const recent = (p: PlayerSummary) => ({ n: p.recent.length, wins: p.recent.filter((m) => m.won).length });
function Marks({ p }: { p: PlayerSummary }) {
  const games = p.recent.slice().reverse();
  return (
    <span className="marks" role="img" aria-label={games.map((m) => (m.won ? '胜' : '负')).join('')}>
      {games.map((m) => (
        <i className={m.won ? '' : 'loss'} key={m.id} />
      ))}
    </span>
  );
}
function columns(p: PlayerSummary, i: number) {
  const s = p.total,
    r = recent(p),
    a = p.specialties[0];
  const win = (
    <span className="rate">
      <Track s={s} />
      <b className="gold">{ratio(s)}</b>
    </span>
  );
  switch (i) {
    case 1:
      return [s.n, p.days + ' 天', clock(p.recent[0].at).slice(5), win];
    case 2:
      return [
        p.blue.wins,
        p.blue.n,
        <b className="blue">{ratio(p.blue)}</b>,
        p.red.wins,
        p.red.n,
        <b className="red">{ratio(p.red)}</b>,
      ];
    case 3:
      return [
        ratio(r),
        p.previousWins === null ? '—' : pct(p.previousWins, 10),
        p.previousWins === null ? '—' : <Change by={(r.wins - p.previousWins) / 10} />,
        p.streak,
        p.best,
      ];
    case 5:
      return [roleLabel(a.role), a.wins, a.n, ratio(a), pct(a.baseline), <Change by={a.wins / a.n - a.baseline} />];
    default:
      return [
        s.n,
        s.wins,
        s.n - s.wins,
        win,
        <span className="rate">
          {ratio(r)}
          <Marks p={p} />
        </span>,
      ];
  }
}

function board(report: Report, index: number, team: number, limit: number) {
  const key: Ranking = (['wins', 'volume', team ? 'red' : 'blue', 'streak', 'volume', 'specialty'] as const)[index];
  return index === 4 ? report.pairs.slice(0, limit).map((p) => p.a) : report.ranks[key].slice(0, limit);
}
type RankProps = {
  source: ReturnType<typeof useBoard>;
  choose: (id: string, pair?: string) => void;
  index?: number;
  team?: number;
  limit?: number;
  chosen?: number;
};
export function RankTable({ source, choose, index = 0, team = 0, limit = 5, chosen }: RankProps) {
  const report = source.data;
  const ids = report ? board(report, index, team, limit) : [];
  const people = new Map((report?.people ?? []).map((p) => [p.id, p]));
  const players = new Map((report?.players ?? []).map((p) => [p.id, p]));
  const pairKey = (i: number) => (index === 4 ? report!.pairs[i].a + ':' + report!.pairs[i].b : undefined);
  const rows = ids.map((id, i) => {
    const name = (person: string) => <Identity person={people.get(person)} onPick={() => choose(person, pairKey(i))} />;
    const ribbon = <span className={'ribbon ' + (i < 3 ? 'top r' + (i + 1) : '')}>{i + 1}</span>;
    if (index === 4) {
      const { b, together, opposed } = report!.pairs[i];
      return [
        ribbon,
        <div className="id">
          {name(id)}
          <small>与</small>
          {name(b)}
        </div>,
        together.n + opposed.n,
        together.wins,
        together.n,
        ratio(together),
        opposed.n,
        opposed.wins,
        opposed.n - opposed.wins,
        ratio(opposed),
      ];
    }
    return [ribbon, name(id), ...columns(players.get(id)!, index)];
  });
  return (
    <Table
      people
      heads={['排名', index === 4 ? '玩家组合' : '玩家', ...cols[index]]}
      rows={rows}
      fields={['', '', ...(index === 5 ? [''] : []), ...boardFields[boardName(index, team)]]}
      ordering={source.state}
      chosen={chosen}
      onPick={(i) => choose(ids[i], pairKey(i))}
      empty={
        source.empty ??
        (index === 0
          ? `暂无有效完赛满 ${source.min} 局的玩家`
          : source.min
            ? '暂无满足样本量的记录，试试降低门槛'
            : [2, 5].includes(index)
              ? '暂无满足 5 局门槛的玩家，试试扩大日期范围'
              : '暂无符合条件的记录')
      }
    />
  );
}

function Profile({ report, p, replay }: { report: Report; p: PlayerSummary; replay: (id: string) => void }) {
  const people = new Map(report.people.map((v) => [v.id, v])),
    user = people.get(p.id);
  const pair = report.pairs
    .filter((v) => (v.a === p.id || v.b === p.id) && v.together.n)
    .sort((a, b) => b.together.n - a.together.n)[0];
  return (
    <>
      <div className="hero-id">
        <PlayerAvatar avatar={user?.avatar} avatarUrl={user?.image} className="ava" />
        <div>
          <b>{user?.name || '已注销'}</b>
          <br />
          <small className="mono">ID {user?.code || '—'}</small>
        </div>
      </div>
      <div className="section-gap">
        <div className="side">
          <div className="readout">
            <small>完赛</small>
            <b className="big">{p.total.n}</b>
          </div>
          <div className="readout">
            <small>胜 / 负</small>
            <b className="big">{vs(p.total)}</b>
          </div>
          <div className="readout">
            <small>胜率</small>
            <b className="gold big">{ratio(p.total)}</b>
          </div>
        </div>
      </div>
      <div className="section-gap">
        <h3>分阵营表现</h3>
        {(['blue', 'red'] as const).map((t) => (
          <div key={t} className="detailrow">
            <b className={t}>{t === 'blue' ? '蓝方' : '红方'}</b>
            <small>
              {p[t].wins} 胜 / {p[t].n} 局
            </small>
            <b>{ratio(p[t])}</b>
          </div>
        ))}
      </div>
      <div className="section-gap">
        <h3>近期状态</h3>
        <div className="detailrow">
          <Marks p={p} />
          <span>
            {recent(p).wins} 胜 {p.recent.length - recent(p).wins} 负
          </span>
        </div>
        <small>
          当前连胜 {p.streak} 局 · 最长连胜 {p.best} 局
        </small>
      </div>
      <div className="section-gap">
        <h3>角色特长</h3>
        {p.specialties.slice(0, 2).map((s) => (
          <div key={s.role} className="detailrow">
            <span>
              {roleLabel(s.role)} · {s.n} 局
            </span>
            <b>{ratio(s)}</b>
            <Change by={s.wins / s.n - s.baseline} />
          </div>
        ))}
        <small>与同模式、人数、角色的全服胜率比较</small>
      </div>
      {pair && (
        <div className="section-gap">
          <h3>常见搭档</h3>
          <div className="detailrow">
            <Identity person={people.get(pair.a === p.id ? pair.b : pair.a)} />
            <small>{pair.together.n} 局</small>
            {ratio(pair.together)}
          </div>
        </div>
      )}
      <div className="section-gap">
        <h3>最近对局</h3>
        {p.recent.slice(0, 3).map((m) => (
          <div key={m.id} className="detailrow">
            <small title={clock(m.at)}>
              {shortGame(m.at)} · {modeLabel(m.mode)} {m.size} 人
            </small>
            <span className={m.team}>{roleLabel(m.role)}</span>
            <button className="link" onClick={() => replay(m.id)}>
              {m.won ? '胜' : '负'} · 复盘
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
const shortGame = (at: number) => clock(at).slice(5, 10);
type PlayerProps = { report: Report; initial?: RankingView; replay: (id: string) => void };
export function Players({ report, initial, replay }: PlayerProps) {
  const [index, setIndex] = useState(0);
  const [team, setTeam] = useState(0);
  const [limit, setLimit] = useState(10);
  const [opening, setOpening] = useState(initial);
  return (
    <PlayerBoard
      key={index + ':' + team}
      {...{ index, team, limit, report, replay, setLimit, setTeam }}
      initial={opening}
      setIndex={(i) => {
        if (i !== index) setOpening(undefined);
        setIndex(i);
      }}
    />
  );
}
function PlayerBoard({
  index,
  team,
  limit,
  initial,
  report,
  replay,
  setIndex,
  setTeam,
  setLimit,
}: PlayerProps & {
  index: number;
  team: number;
  limit: number;
  setIndex: (n: number) => void;
  setTeam: (n: number) => void;
  setLimit: (n: number) => void;
}) {
  const [selection, setSelection] = useState<{ id: string; pair?: string } | undefined>(
    initial?.id ? { id: initial.id } : undefined,
  );
  const panel = useRef<HTMLElement>(null);
  const source = useBoard(report, boardName(index, team), initial);
  const data = source.data;
  const ids = data ? board(data, index, team, limit) : [];
  const selectedRow =
    index === 4
      ? (data?.pairs.slice(0, limit).findIndex((p) => p.a + ':' + p.b === selection?.pair) ?? -1)
      : ids.indexOf(selection?.id ?? '');
  const active = data?.players.find((p) => p.id === (selectedRow >= 0 ? selection?.id : ids[0]));
  const choose = (id: string, pair?: string) => {
    setSelection({ id, pair });
    if (window.matchMedia('(max-width:1000px)').matches) panel.current?.scrollIntoView({ block: 'start' });
  };
  return (
    <div className="rank-grid">
      <section className="pane">
        <div className="local">
          <Seg
            options={labels}
            selected={index}
            onPick={(v) => {
              setIndex(v);
              setSelection(undefined);
            }}
          />
          <select
            aria-label="显示名次"
            value={limit}
            onChange={(e) => {
              setLimit(+e.target.value);
              setSelection(undefined);
            }}
          >
            {[10, 20, 50].map((n) => (
              <option key={n} value={n}>
                前 {n} 名
              </option>
            ))}
          </select>
        </div>
        {index === 2 && (
          <div className="offset">
            <Seg
              options={['蓝方胜率', '红方胜率']}
              selected={team}
              onPick={(v) => {
                setTeam(v);
                setSelection(undefined);
              }}
            />
          </div>
        )}
        {source.control}
        <RankTable {...{ index, team, limit, choose, source }} chosen={Math.max(selectedRow, 0)} />
        <p className="status-msg">{hints[index]}</p>
      </section>
      <section ref={panel} className="pane ac-profile">
        <Head title="玩家详情">{active && <small>活跃 {active.days} 天</small>}</Head>
        {active ? (
          <Profile p={active} report={data!} replay={replay} />
        ) : (
          <div className="ac-empty">选择上榜玩家查看详情</div>
        )}
      </section>
    </div>
  );
}
