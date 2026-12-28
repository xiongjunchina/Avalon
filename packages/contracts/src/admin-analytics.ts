import type { Avatar, Team } from './index.js';

export type Mode = 'classic' | 'brawl';
export type Ranking = 'wins' | 'volume' | 'blue' | 'red' | 'streak' | 'specialty';
export interface Score {
  n: number;
  wins: number;
}
export interface Person {
  id: string;
  name: string;
  code: string | null;
  avatar: Avatar;
  image?: string;
}
export interface Match {
  id: string;
  at: number;
  mode: Mode;
  size: number;
  role: string;
  team: Team;
  won: boolean;
}
export interface Specialty extends Score {
  role: string;
  baseline: number;
}
export interface PlayerSummary {
  id: string;
  total: Score;
  blue: Score;
  red: Score;
  days: number;
  recent: Match[];
  previousWins: number | null;
  streak: number;
  best: number;
  sameTeam: number;
  sameRole: number;
  specialties: Specialty[];
}
export interface Pair {
  a: string;
  b: string;
  together: Score;
  opposed: Score;
}
export interface Trend {
  day: string;
  games: number;
  players: number;
  newcomers: number;
  participations: number;
  registered: number;
  converted: number;
  eligible: number;
  returned: number;
  opportunities: number;
  again: number;
  retained: number;
  seats: number;
}
export interface Period extends Omit<Trend, 'day'> {
  series: Trend[];
  weekly: Trend[];
}
export interface Segment {
  mode: Mode;
  size: number;
  blue: Score;
  median: number | null;
  p90: number | null;
}
export interface Lineup {
  role: string;
  size: number;
  team: Team;
  fixed: boolean;
  present: Score;
  absent: Score;
}
export interface SwitchStats {
  mode: Mode;
  size: number;
  key: string;
  on: Score;
  off: Score;
  onMinutes: number;
  offMinutes: number;
}
export interface Leadership {
  id: string;
  team: Team;
  votes: Score;
  tasks: Score;
}
export interface Report {
  asOf: number;
  current: Period;
  previous: Period | null;
  people: Person[];
  players: PlayerSummary[];
  ranks: Record<Ranking, string[]>;
  pairs: Pair[];
  leaders: Leadership[];
  segments: Segment[];
  lineups: Lineup[];
  rules: SwitchStats[];
  comeback: Record<Team, Score>;
  outcomes: Record<string, number>;
  aborted: Record<string, number>;
  missions: (Score & { proposals: number; reached: number })[];
  voting: {
    normal: number;
    rejected: number;
    abstain: number;
    ballots: number;
    forced: number;
    runs: number[];
    missing: number;
  };
  treasures: { role: string; n: number; used: number; count: number }[];
  median: number | null;
  p90: number | null;
  heat: number[][];
  weeks: { day: string; pairs: number }[];
  topSeats: number;
  incomplete: { roles: number; rounds: number; skills: number; result: number };
}
