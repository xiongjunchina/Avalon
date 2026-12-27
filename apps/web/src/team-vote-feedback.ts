import type { GameView, Settings } from '@avalon/contracts';
import { BRAWL_MAX_REJECTIONS_BEFORE_FORCE } from '@avalon/game-core';

export type VoteStamp = {
  key: string;
  started: number;
  duration: number;
  tone: 'jade' | 'red' | 'amber' | 'danger';
  title: string;
  tally: string;
  detail: string;
  handover?: string;
  captainId?: string;
};

// Only the settled public vote determines the verdict. Brawl can override a tie
// or change the totals, and forced expeditions never had a ballot.
function verdict(game: GameView, scope: Settings['rejectionScope'], started: number): VoteStamp {
  const round = game.rounds.at(-1)!;
  const { approvals, rejections, abstentions = 0, forced, passed } = round.vote!;
  const tally = `${approvals}赞成 ${rejections}反对` + (abstentions ? ` ${abstentions}弃权` : '');
  const base = { key: game.id + ':' + round.number, started, tally };
  if (forced) return { ...base, title: '强制出征', tally: '两流必发', detail: '跳过组队表决', tone: 'amber', duration: 1500 };
  if (passed) return {
    ...base, title: '组队通过', detail: approvals <= rejections ? '技能生效 · 准予出征' : `第${round.mission}难 · 准予出征`,
    tone: 'jade', duration: 1200,
  };
  if (game.result?.reason === 'five_rejections') return {
    ...base, title: '五次流局', detail: '群妖获胜', tone: 'danger', duration: 3000,
  };
  const count = game.rejectionCount;
  const captain = game.players.find(p => p.id === game.captainId);
  const next = {
    ...base, captainId: captain?.id,
    handover: captain ? `第${round.mission}难 · ${captain.seat}号接任队长` : undefined,
  };
  if (game.brawl && count >= BRAWL_MAX_REJECTIONS_BEFORE_FORCE) return {
    ...next, title: '流局', detail: '两流必发 · 下队免表决', tone: 'amber', duration: 3000,
  };
  if (!game.brawl && count === 4) return {
    ...next, title: '流局警告', detail: '再流局一次群妖胜', tone: 'danger', duration: 3000,
  };
  const label = game.brawl || scope === 'mission' ? '本难' : '全局';
  const reason = approvals === rejections ? (approvals ? '平票' : '全员弃权') : '组队未通过';
  return {
    ...next, title: '流局', detail: `${reason} · ${label} ${count}/${game.brawl ? BRAWL_MAX_REJECTIONS_BEFORE_FORCE : 5}`,
    tone: 'red', duration: 2500,
  };
}

/** Baseline the first snapshot after mount, foreground or reconnect. Never queue old results. */
export class TeamVoteTracker {
  private gameId?: string;
  private settled = -1;
  private stamp?: VoteStamp;

  reset() {
    this.gameId = undefined;
    this.stamp = undefined;
  }

  update(game: GameView | undefined, active: boolean, scope: Settings['rejectionScope'], now: number) {
    if (!active || !game) { this.reset(); return; }
    const round = game.rounds.at(-1);
    const fresh = this.gameId !== game.id;
    if (fresh) {
      this.reset();
      this.gameId = game.id;
      this.settled = -1;
    }
    const newVote = round?.vote && round.number > this.settled;
    if (newVote) this.settled = round.number;
    if (fresh || !round?.vote || round.number !== this.settled || round.result || round.cancellation
        || game.mission !== round.mission || (game.result && game.result.reason !== 'five_rejections')
        || game.phase === 'assassination' || game.phase === 'aborted') {
      this.stamp = undefined;
    } else if (newVote) {
      this.stamp = verdict(game, scope, now);
    }
    return this.visible(now);
  }

  visible(now: number) {
    if (this.stamp && now - this.stamp.started >= this.stamp.duration) this.stamp = undefined;
    return this.stamp;
  }
}
