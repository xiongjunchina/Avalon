import {
  compare,
  defaultWinMinimum,
  leaderMetric,
  playerMetric,
  type BoardQuery,
  type Metric,
} from '../../../packages/contracts/src/admin-order.js';
import { BRAWL_ROLE_REGISTRY as registry, BRAWL_PLAYER_CONFIG, teamOf, isBrawlRoleEligible } from '@avalon/game-core';
import { roleSchema, type Role, type Team, type RoundView } from '@avalon/contracts';
import type {
  Person,
  PlayerSummary,
  Score,
  Period,
  Trend,
  Report,
  Mode,
  Pair,
  Segment,
  Lineup,
  SwitchStats,
  Leadership,
  Ranking,
  Match,
} from '../../../packages/contracts/src/admin-analytics.js';

export const DAY = 86400000,
  OFFSET = 8 * 3600000;
export const chinaDay = (ms: number) => new Date(ms + OFFSET).toISOString().slice(0, 10);
export const startOfDay = (s: string) => Date.parse(s + 'T00:00:00+08:00');
export interface Window {
  from: number;
  until: number;
  prior: number;
  previousUntil: number;
  now: number;
  all: boolean;
}
export interface GameFact {
  id: string;
  ended: Date;
  started: Date;
  mode: Mode;
  size: number;
  phase: string;
  winner: Team | null;
  reason: string | null;
  members: string[];
  roles: Record<string, Role> | null;
  actual: Record<string, string> | null;
  rounds: RoundView[] | null;
  settings: Record<string, unknown> | null;
  skills: Record<string, { skillUsed?: boolean; bonusRoleId?: string }> | null;
  nextSeats: string[] | null;
}
const score = (): Score => ({ n: 0, wins: 0 });
const record = (s: Score, win: boolean) => {
  s.n++;
  if (win) s.wins++;
};
const rate = (s: Score) => (s.n ? s.wins / s.n : 0);
function get<K, V>(m: Map<K, V>, key: K, init: () => V): V {
  const v = m.get(key);
  if (v !== undefined) return v;
  const next = init();
  m.set(key, next);
  return next;
}
const numbers = () => ({
  games: 0,
  players: 0,
  newcomers: 0,
  participations: 0,
  registered: 0,
  converted: 0,
  eligible: 0,
  returned: 0,
  opportunities: 0,
  again: 0,
  retained: 0,
  seats: 0,
});
export type Cohort = Pick<Trend, 'day' | 'newcomers' | 'registered' | 'converted' | 'eligible' | 'returned'>;
class Totals {
  private people = new Set<string>();
  private bins = new Map<string, { values: Trend; ids: Set<string> }>();
  constructor(from: number, to: number) {
    if (from !== 0) for (let i = from; i < to; i += DAY) this.bin(chinaDay(i));
  }
  private bin(day: string) {
    return get(this.bins, day, () => ({ values: { day, ...numbers() }, ids: new Set<string>() }));
  }
  cohort(c: Cohort) {
    Object.assign(this.bin(c.day).values, c);
  }
  finishGame(g: GameFact, now: number) {
    const { values, ids } = this.bin(chinaDay(g.ended.getTime()));
    values.games++;
    for (const id of g.members) {
      this.people.add(id);
      ids.add(id);
      values.participations++;
    }
    if (g.ended.getTime() + 900000 <= now) {
      values.opportunities++;
      if (g.nextSeats?.length) {
        values.again++;
        values.seats += g.members.length;
        values.retained += g.members.filter((id) => g.nextSeats!.includes(id)).length;
      }
    }
  }
  export(): Period {
    const total = numbers();
    const weeks = new Map<string, { values: Trend; ids: Set<string> }>();
    const series = Array.from(this.bins.values(), ({ values, ids }) => {
      const date = startOfDay(values.day) + OFFSET;
      const day = chinaDay(date - OFFSET - ((new Date(date).getUTCDay() + 6) % 7) * DAY);
      const week = get(weeks, day, () => ({ values: { day, ...numbers() }, ids: new Set<string>() }));
      for (const id of ids) week.ids.add(id);
      for (const key of Object.keys(total) as (keyof typeof total)[]) week.values[key] += values[key];
      for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += values[key];
      return { ...values, players: ids.size };
    }).sort((a, b) => a.day.localeCompare(b.day));
    const weekly = Array.from(weeks.values(), ({ values, ids }) => ({ ...values, players: ids.size })).sort((a, b) =>
      a.day.localeCompare(b.day),
    );
    return { ...total, players: this.people.size, series, weekly };
  }
}
type Player = PlayerSummary & {
  dates: Set<string>;
  lastTeam: number;
  lastRole: number;
  byRole: Map<string, Map<number, Score>>;
};
function blank(id: string): Player {
  return {
    id,
    total: score(),
    blue: score(),
    red: score(),
    recent: [],
    days: 0,
    previousWins: null,
    streak: 0,
    best: 0,
    sameRole: 0,
    sameTeam: 0,
    specialties: [],
    dates: new Set(),
    lastTeam: 0,
    lastRole: 0,
    byRole: new Map(),
  };
}
function quantiles(durations: number[]) {
  durations.sort((a, b) => a - b);
  const n = durations.length;
  return {
    median: n ? (durations[Math.floor(n / 2)] + durations[Math.floor((n - 1) / 2)]) / 2 : null,
    p90: n ? durations[Math.ceil(0.9 * n) - 1] : null,
  };
}
const teams: Team[] = ['blue', 'red'];
const reasonKeys = [
  'merlin_found',
  'merlin_survived',
  'early_merlin_found',
  'early_merlin_survived',
  'three_failures',
  'five_rejections',
];
const stopKeys = ['host_ended', 'offline_timeout', 'unanimous_abort'];
function countKey(map: Record<string, number>, keys: string[], reason: string | null) {
  const key = reason && keys.includes(reason) ? reason : 'other';
  map[key] = (map[key] ?? 0) + 1;
}
// One report per read snapshot. Never retain full game states, private receipts or ballot values.
export class Analysis {
  private current: Totals;
  private previous: Totals;
  private players = new Map<string, Player>();
  private pairs = new Map<string, Pair>();
  private populations = new Map<string, Score>();
  private buckets = new Map<string, Segment & { durations: number[] }>();
  private rules = new Map<string, SwitchStats>();
  private lineups = new Map<string, Lineup>();
  private leaders = new Map<string, Leadership>();
  private treasures = new Map<string, Report['treasures'][number]>();
  private outcomes: Record<string, number> = {};
  private aborted: Record<string, number> = {};
  private voting = { normal: 0, rejected: 0, abstain: 0, ballots: 0, forced: 0, runs: [0, 0, 0] };
  private missions = Array.from({ length: 5 }, () => ({ ...score(), proposals: 0, reached: 0 }));
  private comeback = { blue: score(), red: score() };
  private incomplete = { roles: 0, rounds: 0, skills: 0, result: 0 };
  private missingBallots = 0;
  constructor(
    readonly range: Window,
    private readonly pairCandidates?: ReadonlySet<string>,
  ) {
    this.current = new Totals(range.from, range.until);
    this.previous = new Totals(range.prior, range.previousUntil);
  }
  addCohort(row: Cohort) {
    const at = startOfDay(row.day);
    if (at >= this.range.from && at < this.range.until) this.current.cohort(row);
    else if (at >= this.range.prior && at < this.range.previousUntil) this.previous.cohort(row);
  }
  add(g: GameFact) {
    const at = g.ended.getTime(),
      current = at >= this.range.from;
    if (at < this.range.prior || at >= this.range.until || (!current && at >= this.range.previousUntil)) return;
    if (g.phase === 'aborted') {
      if (current) countKey(this.aborted, stopKeys, g.reason);
      return;
    }
    if (g.phase !== 'finished' || !teams.includes(g.winner as Team)) {
      if (current) this.incomplete.result++;
      return;
    }
    if (!current) {
      this.previous.finishGame(g, this.range.now);
      return;
    }
    this.current.finishGame(g, this.range.now);
    const blue = g.winner === 'blue',
      minutes = (at - g.started.getTime()) / 60000;
    countKey(this.outcomes, reasonKeys, g.reason);
    const { size, mode } = g;
    const bucket = get(this.buckets, mode + size, () => ({
      mode,
      size,
      blue: score(),
      median: null,
      p90: null,
      durations: [],
    }));
    record(bucket.blue, blue);
    if (minutes >= 0) bucket.durations.push(minutes);
    for (const key of ['anonymousTeamVote', 'earlyAssassinationEnabled', 'treasuresEnabled']) {
      const enabled = g.settings?.[key];
      if (typeof enabled !== 'boolean' || (key === 'treasuresEnabled' && mode === 'brawl')) continue;
      const sw = get(this.rules, mode + size + key, () => ({
        mode,
        size,
        key,
        on: score(),
        off: score(),
        onMinutes: 0,
        offMinutes: 0,
      }));
      record(enabled ? sw.on : sw.off, blue);
      if (enabled) sw.onMinutes += minutes;
      else sw.offMinutes += minutes;
    }
    const known = new Map<string, Team>();
    for (const id of g.members) {
      const raw = g.roles?.[id],
        actual = g.actual?.[id];
      if (mode === 'brawl' ? !actual || !Object.hasOwn(registry, actual) : !roleSchema.safeParse(raw).success) continue;
      const team = mode === 'brawl' ? registry[actual!].camp : teamOf(raw!);
      known.set(id, team);
      const role = mode === 'brawl' ? actual! : raw!;
      this.addPlayer(id, { id: g.id, at, team, role, mode, size, won: team === g.winner });
    }
    if (known.size !== size) this.incomplete.roles++;
    if (mode === 'brawl') this.skillsAndLineup(g, known.size === size);
    this.addPairs(known, g.winner!);
    this.proposals(g, known);
  }
  private addPlayer(id: string, m: Match) {
    const p = get(this.players, id, () => blank(id)),
      prev = p.recent[0];
    record(p.total, m.won);
    record(p[m.team], m.won);
    p.dates.add(chinaDay(m.at));
    p.streak = m.won ? p.streak + 1 : 0;
    p.best = Math.max(p.best, p.streak);
    p.lastTeam = prev?.team === m.team ? p.lastTeam + 1 : 1;
    p.lastRole = prev?.role === m.role && prev.mode === m.mode ? p.lastRole + 1 : 1;
    p.sameTeam = Math.max(p.sameTeam, p.lastTeam);
    p.sameRole = Math.max(p.sameRole, p.lastRole);
    p.recent.unshift(m);
    if (p.recent.length > 20) p.recent.pop();
    record(
      get(
        get(p.byRole, m.role, () => new Map()),
        m.size,
        score,
      ),
      m.won,
    );
    record(get(this.populations, m.role + ':' + m.size, score), m.won);
  }
  private addPairs(known: Map<string, Team>, winner: Team) {
    const ids = [...known.keys()].sort();
    for (let i = 0; i < ids.length; i++)
      for (const b of ids.slice(i + 1)) {
        const a = ids[i];
        const key = a + ':' + b;
        if (this.pairCandidates && !this.pairCandidates.has(key)) continue;
        const pair = get(this.pairs, key, () => ({ a, b, together: score(), opposed: score() }));
        record(known.get(a) === known.get(b) ? pair.together : pair.opposed, known.get(a) === winner);
      }
  }
  private skillsAndLineup(g: GameFact, full: boolean) {
    if (!full) {
      this.incomplete.skills++;
      return;
    }
    const lineup = new Set(g.members.map((id) => g.actual![id]));
    for (const def of Object.values(registry)) {
      const fixed = def.isCore || (g.size >= 9 && ['guanyin_pusa', 'huangmei_laoguai'].includes(def.id));
      const config = BRAWL_PLAYER_CONFIG[g.size];
      if (
        !fixed &&
        (!isBrawlRoleEligible(def.id, g.size) || !(def.camp === 'blue' ? config?.blueDrawCount : config?.redDrawCount))
      )
        continue;
      const group = get(this.lineups, g.size + def.id, () => ({
        role: def.id,
        size: g.size,
        team: def.camp,
        fixed,
        present: score(),
        absent: score(),
      }));
      record(lineup.has(def.id) ? group.present : group.absent, def.camp === g.winner);
    }
    // An activation can emit several effects and refunds. All current active skills
    // have a single charge. Count settled charges, not lines in the replay.
    let missing = false;
    for (const id of g.members) {
      const state = g.skills?.[id],
        role = state?.bonusRoleId ?? g.actual![id];
      if (!Object.hasOwn(registry, role)) {
        missing = true;
        continue;
      }
      if (registry[role].skill.actionType === 'passive') continue;
      if (typeof state?.skillUsed !== 'boolean') {
        missing = true;
        continue;
      }
      const t = get(this.treasures, role, () => ({ role, n: 0, used: 0, count: 0 }));
      // Red Boy acts via the assassination command, outside the normal charge path.
      const used =
        registry[role].skill.skillId === 'sanmei_zhenhuo'
          ? ['merlin_found', 'merlin_survived', 'early_merlin_found', 'early_merlin_survived'].includes(g.reason ?? '')
          : state.skillUsed;
      t.n++;
      if (used) {
        t.used++;
        t.count++;
      }
    }
    if (missing) this.incomplete.skills++;
  }
  private proposals(g: GameFact, known: Map<string, Team>) {
    if (!Array.isArray(g.rounds) || !g.rounds.length) {
      this.incomplete.rounds++;
      return;
    }
    const results: boolean[] = [];
    const reached = new Set<number>();
    let run = 0;
    for (const r of g.rounds) {
      if (r.cancellation || !this.missions[r.mission - 1]) continue;
      const mission = this.missions[r.mission - 1],
        vote = r.vote;
      if (vote || r.result) {
        mission.proposals++;
        if (!reached.has(r.mission)) {
          mission.reached++;
          reached.add(r.mission);
        }
      }
      const team = known.get(r.captainId);
      const leader = team
        ? get(this.leaders, r.captainId + team, () => ({ id: r.captainId, team, votes: score(), tasks: score() }))
        : null;
      if (vote?.forced) {
        this.voting.forced++;
      } else if (vote) {
        this.voting.normal++;
        if (leader) record(leader.votes, vote.passed);
        if (!vote.passed) {
          this.voting.rejected++;
          run++;
        }
        if (vote.ballots && Object.keys(vote.ballots).length) {
          for (const v of Object.values(vote.ballots)) {
            this.voting.ballots++;
            if (v === 'abstain') this.voting.abstain++;
          }
        } else if (vote.abstentions !== undefined) {
          this.voting.abstain += vote.abstentions;
          this.voting.ballots += vote.abstentions + vote.approvals + vote.rejections;
        } else this.missingBallots++;
      }
      if (typeof r.result?.passed === 'boolean') {
        record(mission, r.result.passed);
        results.push(r.result.passed);
        if (leader && vote?.passed && !vote.forced) record(leader.tasks, r.result.passed);
        this.voting.runs[Math.min(2, run)]++;
        run = 0;
      }
    }
    if (results.length >= 2 && results[0] === results[1]) {
      const losing = results[0] ? 'red' : 'blue';
      record(this.comeback[losing], g.winner === losing);
    }
  }
  finish(heat: number[][], weeks: Report['weeks'], query?: BoardQuery): Report {
    const list = [...this.players.values()];
    const roleMin = query?.board === 'specialty' ? Math.max(5, query.min) : 5;
    for (const p of list) {
      p.days = p.dates.size;
      p.previousWins = p.recent.length === 20 ? p.recent.slice(10).filter((m) => m.won).length : null;
      p.recent.length = Math.min(10, p.recent.length);
      for (const [role, sizes] of p.byRole) {
        let wins = 0,
          n = 0,
          expected = 0;
        for (const [size, s] of sizes) {
          wins += s.wins;
          n += s.n;
          expected += rate(this.populations.get(role + ':' + size)!) * s.n;
        }
        p.specialties.push({ role, n, wins, baseline: expected / n });
      }
      p.specialties.sort(
        (a, b) =>
          Number(b.n >= roleMin) - Number(a.n >= roleMin) || rate(b) - b.baseline - (rate(a) - a.baseline) || b.n - a.n,
      );
    }
    const ranks = {} as Record<Ranking, string[]>;
    const selected = new Set<string>();
    // Compute the selected statistic once per row, before applying the response cap.
    function top<T extends { id: string }>(rows: T[], metric: (r: T) => Metric, q?: BoardQuery) {
      return (
        rows
          .map((row) => ({ row, metric: metric(row) }))
          // The win board qualifies players by total finishes before sorting, even for the last-ten column.
          .filter((x) => q?.board === 'wins' || x.metric.n >= (q?.min ?? 0))
          .sort((a, b) => compare(a.metric, b.metric, q?.order?.dir ?? 'desc') || a.row.id.localeCompare(b.row.id))
          .slice(0, 50)
          .map((x) => x.row)
      );
    }
    const defaults = {
      wins: 'rate',
      volume: 'games',
      blue: 'blueRate',
      red: 'redRate',
      streak: 'streak',
      specialty: 'delta',
    };
    const volume = top(list, (p) => playerMetric(p, 'games'));
    for (const key of Object.keys(defaults) as Ranking[]) {
      const q = query?.board === key || (key === 'volume' && query?.board === 'deal') ? query : undefined;
      const eligible = list.filter((p) =>
        key === 'wins'
          ? p.total.n >= (q?.min ?? defaultWinMinimum)
          : key === 'blue' || key === 'red'
            ? p[key].n >= 5
            : key === 'specialty'
              ? p.specialties[0]?.n >= roleMin
              : true,
      );
      ranks[key] = (
        key === 'volume' && !q ? volume : top(eligible, (p) => playerMetric(p, q?.order?.sort ?? defaults[key]), q)
      ).map((p) => p.id);
      ranks[key].forEach((id) => selected.add(id));
    }
    // PostgreSQL ranks all qualifying combinations and returns their ordered IDs.
    const candidates = this.pairCandidates;
    const pairs = candidates
      ? Array.from(candidates).flatMap((key) => this.pairs.get(key) ?? [])
      : [...this.pairs.values()].sort((a, b) => b.together.n + b.opposed.n - a.together.n - a.opposed.n).slice(0, 50);
    for (const p of pairs) {
      selected.add(p.a);
      selected.add(p.b);
    }
    const leadership = query?.board === 'leaders' ? query : undefined;
    const leaders = teams.flatMap((t) =>
      top(
        [...this.leaders.values()].filter((l) => l.team === t && l.votes.n),
        (l) => leaderMetric(l, leadership?.order?.sort ?? 'proposals'),
        leadership,
      ),
    );
    leaders.forEach((l) => selected.add(l.id));
    const players = list
      .filter((p) => selected.has(p.id))
      .map(({ byRole, dates, lastTeam, lastRole, ...summary }) => summary);
    const segments = [...this.buckets.values()]
      .map(({ durations, ...s }) => ({ ...s, ...quantiles(durations) }))
      .sort((a, b) => a.size - b.size);
    return {
      asOf: this.range.now,
      current: this.current.export(),
      previous: this.range.all ? null : this.previous.export(),
      heat,
      weeks,
      people: [] as Person[],
      players,
      ranks,
      pairs,
      leaders,
      segments,
      lineups: [...this.lineups.values()],
      rules: [...this.rules.values()],
      comeback: this.comeback,
      outcomes: this.outcomes,
      aborted: this.aborted,
      missions: this.missions,
      voting: { ...this.voting, missing: this.missingBallots },
      treasures: [...this.treasures.values()],
      ...quantiles([...this.buckets.values()].flatMap((s) => s.durations)),
      topSeats: volume.slice(0, 10).reduce((n, p) => n + p.total.n, 0),
      incomplete: this.incomplete,
    };
  }
}
