import type { Leadership, PlayerSummary, Score } from './admin-analytics.js';

export type Direction = 'asc' | 'desc';
export type Order = { sort: string; dir: Direction };
export const defaultWinMinimum = 10;
export const samples = [0, 3, 5, 10, 20] as const;
export const boardFields = {
  wins: ['games', 'wins', 'losses', 'rate', 'recent'],
  volume: ['games', 'days', 'latest', 'rate'],
  blue: ['blueWins', 'blueGames', 'blueRate', 'redWins', 'redGames', 'redRate'],
  red: ['blueWins', 'blueGames', 'blueRate', 'redWins', 'redGames', 'redRate'],
  streak: ['recent', 'previous', 'difference', 'streak', 'best'],
  pairs: [
    'games',
    'togetherWins',
    'together',
    'togetherRate',
    'opposed',
    'opposedWins',
    'opposedLosses',
    'opposedRate',
  ],
  specialty: ['roleWins', 'roleGames', 'roleRate', 'baseline', 'delta'],
  leaders: ['proposals', 'approved', 'approval', 'tasks', 'successes', 'successRate'],
  deal: ['games', 'blueShare', 'redShare', 'sameTeam', 'sameRole'],
} as const;
export type Board = keyof typeof boardFields;
export interface BoardQuery {
  board: Board;
  min: number;
  order?: Order;
}
export const listFields = {
  users: ['games', 'friends', 'registered', 'last', 'rate', 'vip', 'channel'],
  rooms: ['created', 'online', 'members', 'capacity', 'offline', 'recycle'],
  games: ['players', 'started', 'ended', 'duration'],
  codes: ['days', 'redeemed', 'created'],
} as const;

export type Metric = { value: number | null; n: number };
export const measure = (value: number | null, n = 0): Metric => ({ value, n });
export const fraction = (wins: number, n: number) => measure(n ? wins / n : null, n);
export function compare(a: Metric, b: Metric, dir: Direction) {
  if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null);
  return (dir === 'desc' ? b.value - a.value : a.value - b.value) || b.n - a.n;
}
const rate = (s: Score) => fraction(s.wins, s.n);
export function playerMetric(p: PlayerSummary, key: string): Metric {
  const all = p.total,
    role = p.specialties[0];
  switch (key) {
    case 'games':
      return measure(all.n, all.n);
    case 'wins':
      return measure(all.wins, all.n);
    case 'losses':
      return measure(all.n - all.wins, all.n);
    case 'rate':
      return rate(all);
    case 'days':
      return measure(p.days, all.n);
    case 'latest':
      return measure(p.recent[0]?.at ?? null, all.n);
    case 'blueWins':
      return measure(p.blue.wins, p.blue.n);
    case 'blueGames':
      return measure(p.blue.n, p.blue.n);
    case 'blueRate':
      return rate(p.blue);
    case 'redWins':
      return measure(p.red.wins, p.red.n);
    case 'redGames':
      return measure(p.red.n, p.red.n);
    case 'redRate':
      return rate(p.red);
    case 'recent':
      return fraction(p.recent.filter((m) => m.won).length, p.recent.length);
    case 'previous':
      return measure(p.previousWins === null ? null : p.previousWins / 10, p.previousWins === null ? 0 : 10);
    case 'difference':
      return measure(
        p.previousWins === null ? null : (p.recent.filter((m) => m.won).length - p.previousWins) / 10,
        p.previousWins === null ? 0 : 20,
      );
    case 'streak':
      return measure(p.streak, all.n);
    case 'best':
      return measure(p.best, all.n);
    case 'roleWins':
      return measure(role.wins, role.n);
    case 'roleGames':
      return measure(role.n, role.n);
    case 'roleRate':
      return rate(role);
    case 'baseline':
      return measure(role.baseline, role.n);
    case 'delta':
      return measure(role.wins / role.n - role.baseline, role.n);
    case 'blueShare':
      return fraction(p.blue.n, all.n);
    case 'redShare':
      return fraction(p.red.n, all.n);
    case 'sameTeam':
      return measure(p.sameTeam, all.n);
    case 'sameRole':
      return measure(p.sameRole, all.n);
    default:
      throw Error('Unknown player metric');
  }
}
export function leaderMetric(l: Leadership, key: string): Metric {
  switch (key) {
    case 'proposals':
      return measure(l.votes.n, l.votes.n);
    case 'approved':
      return measure(l.votes.wins, l.votes.n);
    case 'approval':
      return rate(l.votes);
    case 'tasks':
      return measure(l.tasks.n, l.tasks.n);
    case 'successes':
      return measure(l.tasks.wins, l.tasks.n);
    case 'successRate':
      return rate(l.tasks);
    default:
      throw Error('Unknown leader metric');
  }
}
