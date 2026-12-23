import { settlementText, adjustedVoteText, proposalNotice } from '@avalon/contracts';
import type { Player, RoundView, BrawlReplayAction } from '@avalon/contracts';
import { PlayerToken } from './PlayerToken';
import { WUYUE_MISSIONS } from './roles';
import { useRef, useState } from 'react';

/** Shared by live mission details, all rounds and historical replays. */
export function BattleRound({ round: r, players, anonymous, userId, replay, brawlActions, compact }: {
  round: RoundView; players: Player[]; anonymous: boolean; userId?: string; replay?: boolean; brawlActions?: BrawlReplayAction[]; compact?: boolean;
}) {
  const captain = players.find(p => p.id === r.captainId);
  const playerById = (id: string): Player => players.find(p => p.id === id) ?? { id, seat: 0, nickname: '未知成员' };
  // Even if a stale/inconsistent response contains ballots, anonymous rooms never render them unless in replay.
  const ballots = (!anonymous || replay) ? r.vote?.ballots : undefined;
  const state=r.cancellation?'提案已撤回':r.result?(r.result.passed?'✓ 任务成功':'× 任务失败'):r.vote?(r.vote.passed?'等待任务结算':'组队未通过'):'表决未完成';
  const tone=r.result?(r.result.passed?'pass':'fail'):r.vote&&!r.vote.passed?'fail':'pending';
  if (compact) {
    const teamText = r.team.map(id => { const p = playerById(id); return p.seat > 0 ? `${p.seat}号${p.nickname}` : p.nickname; }).join('、');
    const revealed = Boolean(replay);
    const masked = r.result?.masked && (!revealed || r.result.successes < 0 || r.result.failures < 0);
    return <article className="battle-round chronicle-round is-compact-round" aria-label={`第${r.number}次提案`}>
      <div className="chronicle-round-head"><h3>第 {r.number} 次 <small>{WUYUE_MISSIONS[r.mission - 1]?.title ?? `任务 ${r.mission}`}</small></h3><span className={`chronicle-state is-${tone}`}>{state}</span></div>
      <p className="compact-meta"><strong>领队</strong> {captain ? `${captain.seat}号${captain.nickname}` : '未知'}（{r.direction === 'clockwise' ? '↻' : '↺'}） · <strong>出征</strong> {teamText}</p>
      {proposalNotice(r) && <p className="compact-hint">{proposalNotice(r)}</p>}
      {r.vote ? (r.vote.forced ? (
        <p className="compact-hint">🔥 两流必发 · 免表决直接出征</p>
      ) : <>
        <div className="compact-vote-line"><span className="approve">✓{r.vote.approvals}</span><span className="reject">×{r.vote.rejections}</span><span className="abstain">−{r.vote.abstentions ?? 0}</span><strong>{r.vote.passed ? '通过' : '流局'}</strong>{r.militaryWager && <em>📜军令状</em>}</div>
        {replay && ballots && adjustedVoteText(r.vote) && <p className="compact-hint">{adjustedVoteText(r.vote)}</p>}
        {ballots && <div className="compact-chip-grid" aria-label="全员票型">{players.map(p => {
          const b = ballots[p.id];
          const cls = b === true ? 'is-pass' : b === false ? 'is-fail' : b === 'abstain' ? 'is-abstain' : 'is-unknown';
          const mark = b === true ? '✓' : b === false ? '×' : b === 'abstain' ? '−' : '?';
          return <span key={p.id} className={`compact-chip ${cls}`}>{p.seat} {p.nickname} {mark}</span>;
        })}</div>}
      </>) : !r.cancellation && <p className="compact-hint">表决未完成</p>}
      {r.result && <div className="compact-result-row">
        <div className="compact-vote-line"><strong>任务</strong>{masked ? <span>混沌迷雾（隐藏）</span> : <><span className="approve">成×{r.result.successes}</span><span className="reject">败×{r.result.failures}</span></>}{replay && r.result.settlement && <em>{settlementText(r.result)}</em>}</div>
        {!masked && r.result.cards && <div className="compact-chip-grid" aria-label="出征出牌">{r.team.map(id => {
          const p = playerById(id), card = r.result!.cards![id];
          const cls = card === true ? 'is-pass' : card === false ? 'is-fail' : 'is-unknown';
          return <span key={id} className={`compact-chip ${cls}`}>{p.seat > 0 ? `${p.seat}号` : p.nickname} {card === undefined ? '无记录' : card ? '✓护经' : '×作祟'}</span>;
        })}</div>}
      </div>}
      {brawlActions && brawlActions.length > 0 && <div className="compact-brawl-lines">{brawlActions.map(a => <p key={a.id} className="compact-hint">⚡ {a.actorSeat > 0 ? `${a.actorSeat}号` : ''}{a.actorNickname}【{a.skillName}】{a.targetNickname ? `→ ${a.targetNickname}` : ''}：{a.detail}</p>)}</div>}
    </article>;
  }
  return <article className="battle-round chronicle-round" aria-label={`第${r.number}次提案`}>
    <div className="chronicle-round-head"><h3>第 {r.number} 次提案 <small>{WUYUE_MISSIONS[r.mission - 1]?.title ?? `任务 ${r.mission}`}</small></h3><span className={`chronicle-state is-${tone}`}>{state}</span></div>
    <section className="battle-section battle-party" aria-label="组队方案">
      <div className="battle-captain"><h4>领队</h4>{captain ? <PlayerToken player={captain} self={captain.id === userId} />:<span>未知成员</span>}<span className="chronicle-direction">{r.direction === 'clockwise' ? '顺时针' : '逆时针'}发言</span></div>
      <p className="battle-section-label">出征队员 · {r.team.length} 人</p>
      <div className="battle-party-grid" data-count={r.team.length}>{r.team.map(id => <PlayerToken key={id} player={playerById(id)} self={id === userId} />)}</div>
    </section>
    <section className="battle-section" aria-label="组队表决">
      <h4>组队表决{r.militaryWager ? ' · 📜 立军令状' : ''}</h4>
      {proposalNotice(r) && <p className="hint">{proposalNotice(r)}</p>}
      {r.vote ? (r.vote.forced ? (
        <p className="hint" style={{ color: '#92400e', fontWeight: 600 }}>🔥 两流必发：本难已流局 2 次，第 3 轮跳过组队表决强制发车出征。</p>
      ) : <>
        <div className="battle-vote-totals"><span className="approve">✓ {r.vote.approvals} 赞成</span><span className="reject">× {r.vote.rejections} 反对</span><span className="abstain">− {r.vote.abstentions ?? 0} 弃权</span><strong>{r.vote.passed ? '组队通过' : '组队未通过（流局）'}</strong></div>
        {replay && ballots && adjustedVoteText(r.vote) && <p className="hint">{adjustedVoteText(r.vote)}</p>}
        {ballots ? <details className="chronicle-ballots" open={replay}><summary>全员{replay ? '真实' : '公开'}票型 · {players.length} 人</summary><div className="battle-voters" aria-label="全员公开票型">{players.map(p => <div key={p.id} aria-label={`${p.seat} 号 ${p.nickname}：${ballots[p.id] === true ? '赞成' : ballots[p.id] === false ? '反对' : ballots[p.id] === 'abstain' ? '弃权' : '无票型记录'}`}><PlayerToken player={p} vote={ballots[p.id]} self={p.id === userId} />{ballots[p.id]===undefined&&<span className="chronicle-no-ballot">无记录</span>}</div>)}</div><p className="hint">{replay ? '解密显示各仙友当时所投真实票型。' : '图标表示组队投票，不代表任务出牌。'}</p></details> : <p className="hint">{anonymous ? '匿名组队投票，仅展示总票数。' : '本次未记录个人票型，仅展示总票数。'}</p>}
      </>) : !r.cancellation && <p className="hint">本次表决未完成，不展示未收齐的个人选择。</p>}
    </section>
    {r.result && <section className={`battle-section battle-result ${r.result.passed ? 'is-pass' : 'is-fail'}`} aria-label="任务结算">
      <h4>任务结算</h4>
      {replay && r.result.settlement && <p className="hint">{settlementText(r.result)}</p>}
      {r.result.masked && r.result.successes < 0 ? (
        <div className="battle-card-counts"><span className="approve">🌫️ 混沌迷雾 · 牌数已隐藏（? 张）</span></div>
      ) : (
        <div className="battle-card-counts"><span className="approve">成功牌 × {r.result.successes}</span><span className="reject">失败牌 × {r.result.failures}</span></div>
      )}
      <p className="hint">
        {r.result.masked && r.result.successes < 0
          ? '本难触发混沌迷雾，终局复盘揭晓真实牌底。'
          : r.result.masked
            ? '🌫️ 本难原为混沌迷雾，复盘已还原真实成功/失败牌数。'
            : r.result.cards
              ? '终局复盘已解密车队队员真实牌底（出牌不计法宝转化，法宝效果见下方斗法实录）。'
              : '任务牌在对局中匿名，不对应个人。'}
      </p>
      {r.result.cards ? (
        <div className="battle-task-cards battle-member-cards" aria-label="出征队员出牌明细">
          <p className="battle-member-cards-title">🎴 出征队员实际出牌（终局揭晓）：</p>
          <div className="battle-cards-list battle-member-cards-grid">
            {r.team.map(id => {
              const p = playerById(id);
              const card = r.result!.cards![id];
              return (
                <div key={id} className={`battle-card-badge battle-member-card is-${card === undefined ? 'unknown' : card ? 'pass' : 'fail'}`} aria-label={`${p.seat > 0 ? `${p.seat} 号 ` : ''}${p.nickname}：${card === undefined ? '无记录' : card ? '护经（成功）' : '作祟（失败）'}`}>
                  <span className="card-player battle-member-name">{p.seat > 0 ? `${p.seat} 号 ` : ''}{p.nickname}</span>
                  <span className="card-val">{card === undefined ? '无记录' : card ? '✓ 护经' : '× 作祟'}</span>
                </div>
              );
            })}
          </div>
          <p className="hint">复盘已解密出征队员实际出牌。</p>
        </div>
      ) : <p className="hint">任务牌未记录个人出牌，仅展示总数。</p>}
    </section>}
    {brawlActions && brawlActions.length > 0 && (
      <section className="battle-section battle-brawl-summary" aria-label="仙妖斗法实录">
        <h4 className="brawl-summary-heading">⚡ 仙妖斗法实录 · {brawlActions.length} 处</h4>
        <div className="brawl-summary-chips">
          {brawlActions.map(action => (
            <div key={action.id} className={`brawl-summary-chip outcome-${action.outcome}`} title={action.detail}>
              <span className="brawl-summary-actor">
                {action.actorSeat > 0 ? `${action.actorSeat}号 · ` : ''}{action.actorNickname}
                <strong className="brawl-summary-role">({action.roleName})</strong>
              </span>
              <span className="brawl-summary-skill">【{action.skillName}】</span>
              {action.targetNickname && (
                <span className="brawl-summary-target">
                  🎯 {action.targetSeat ? `${action.targetSeat}号 · ` : ''}{action.targetNickname}
                </span>
              )}
              <span className={`brawl-summary-badge is-${action.outcome}`}>
                {action.outcome === 'success' ? '✓ 生效' : action.outcome === 'blocked' ? '🛡️ 被化解' : action.outcome === 'info' ? '👁️ 天机' : '× 未触发'}
              </span>
              <p className="brawl-summary-detail">{action.detail}</p>
            </div>
          ))}
        </div>
      </section>
    )}
  </article>;
}

/** Keep every proposal in chronological order; each individual card stays compact. */
export function BattleHistory({ rounds, brawlActions, compact, ...props }: Omit<Parameters<typeof BattleRound>[0], 'round'> & { rounds: RoundView[]; brawlActions?: BrawlReplayAction[]; compact?: boolean }) {
  const cards=useRef(new Map<number, HTMLDivElement>());
  const [active,setActive]=useState<number|null>(null);
  const jump=(number:number)=>{setActive(number);cards.current.get(number)?.scrollIntoView({block:'start'});};
  if (!rounds.length) return <p className="chronicle-empty">尚无提案记录。</p>;

  return <div className={compact ? 'battle-history is-compact' : 'battle-history'}>
    <nav className="round-jump-nav" aria-label="提案快速定位">
      <button type="button" className="secondary" onClick={()=>jump(rounds.at(-1)!.number)}>最近一轮</button>
      {rounds.map(r=><button key={r.number} type="button" className="secondary" aria-pressed={active===r.number} onClick={()=>jump(r.number)}>第{r.number}次 · 第{r.mission}难</button>)}
    </nav>
    {compact && <p className="compact-legend">图例：✓ 准行/护经 · × 封驳/作祟 · − 弃权{props.replay ? '（终局已解密真实票型与出牌）' : ''}</p>}
    {rounds.map(round => (
      <div className="battle-round-anchor" key={round.number} ref={el=>{if(el)cards.current.set(round.number,el);else cards.current.delete(round.number);}}>
        <BattleRound {...props} compact={compact} round={round} brawlActions={brawlActions?.filter(a => a.roundNumber === round.number && a.phase !== 'assassination')} />
      </div>
    ))}
  </div>;
}
