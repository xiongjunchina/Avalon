import { BRAWL_ROLE_REGISTRY, teamOf } from '@avalon/game-core';
import { roleSchema } from '@avalon/contracts';
import {
  boardFields,
  defaultWinMinimum,
  samples,
  type Board,
  type BoardQuery,
} from '../../../packages/contracts/src/admin-order.js';
import { z } from 'zod';
import type { Pool, PoolClient } from 'pg';
import type { Report } from '../../../packages/contracts/src/admin-analytics.js';
import { Analysis, chinaDay, startOfDay, DAY, type Window, type GameFact, type Cohort } from './analytics.js';
import { DomainError } from './store.js';

const date = z.iso.date().refine((value) => value >= '2000-01-01');
const filters = z
  .object({
    board: z.enum(Object.keys(boardFields) as [Board, ...Board[]]).optional(),
    sort: z.string().min(1).max(32).optional(),
    dir: z.enum(['asc', 'desc']).optional(),
    min: z
      .union([
        z
          .string()
          .regex(/^(0|[1-9][0-9]*)$/)
          .transform(Number),
        z.number(),
      ])
      .pipe(z.number().int().nonnegative())
      .optional(),
    from: date.optional(),
    to: date.optional(),
    mode: z.enum(['classic', 'brawl']).optional(),
    size: z.coerce.number().int().min(5).max(12).optional(),
  })
  .strict();
export function parseRange(input: unknown, now: number) {
  const f = filters.parse(input);
  const today = chinaDay(now),
    to = f.to ?? today;
  if (to > today || (f.from && f.from > to)) throw new DomainError('INVALID_INPUT', 400);
  const from = f.from ? startOfDay(f.from) : 0;
  const end = startOfDay(to) + DAY;
  const window: Window = {
    from,
    until: Math.min(end, now + 1),
    prior: f.from ? from - (end - from) : 0,
    previousUntil: f.from ? from : 0,
    all: !f.from,
    now,
  };
  if (
    !!f.sort !== !!f.dir ||
    (f.min !== undefined && (!f.board || (f.board === 'wins' ? f.min < 1 : !samples.some((v) => v === f.min)))) ||
    (f.sort && (!f.board || !(boardFields[f.board] as readonly string[]).includes(f.sort)))
  ) {
    throw new DomainError('INVALID_INPUT', 400);
  }
  const ranking: BoardQuery | undefined = f.board
    ? {
        board: f.board,
        min: f.min ?? (f.board === 'wins' ? defaultWinMinimum : 0),
        order: f.sort && f.dir ? { sort: f.sort, dir: f.dir } : undefined,
      }
    : undefined;
  return { window, mode: f.mode ?? null, size: f.size ?? null, ranking };
}

// Compute cohort dates over all completed games, before applying report dates.
// The mode/size filter qualifies the first game; subsequent returns can be in any room.
const completed = `g.ended_at IS NOT NULL AND g.state->>'phase'='finished'
 AND g.state#>>'{result,winner}' IN ('blue','red')`;
const mode = `CASE WHEN g.state#>>'{settings,brawlModeEnabled}'='true' OR jsonb_typeof(g.state->'brawlRoles')='object'
 OR g.ruleset_version LIKE 'brawl-%' THEN 'brawl' ELSE 'classic' END`;
const size = `jsonb_array_length(g.state->'players')`;
const match = `($3::text IS NULL OR (${mode})=$3) AND ($4::int IS NULL OR ${size}=$4)`;
const cohortSql = `
WITH finished AS MATERIALIZED (
 SELECT g.id,g.ended_at,${match} AS selected FROM games g WHERE ${completed}
), firsts AS (
 SELECT DISTINCT ON(p.user_id) p.user_id,f.ended_at AS first_at,f.selected,
 (f.ended_at AT TIME ZONE 'Asia/Shanghai')::date AS day
 FROM game_participants p JOIN finished f ON f.id=p.game_id
 ORDER BY p.user_id,f.ended_at,f.id
), returned AS (
 SELECT DISTINCT p.user_id FROM firsts a JOIN game_participants p ON p.user_id=a.user_id
 JOIN finished f ON f.id=p.game_id
 WHERE a.selected AND a.first_at>=$1 AND a.first_at<$2
 AND (f.ended_at AT TIME ZONE 'Asia/Shanghai')::date BETWEEN a.day+1 AND a.day+7
), samples AS (
 SELECT (u.created_at AT TIME ZONE 'Asia/Shanghai')::date AS day,
 count(*) AS registered, count(*) FILTER (WHERE a.selected AND a.first_at>=u.created_at AND a.first_at<u.created_at+interval '24 hours') AS converted,
 0 AS newcomers, 0 AS eligible, 0 AS returned
 FROM users u LEFT JOIN firsts a ON a.user_id=u.id
 WHERE u.created_at>=$1 AND u.created_at<$2 AND u.created_at+interval '24 hours'<=$5::timestamptz GROUP BY 1
 UNION ALL
 SELECT a.day,0,0,count(*),count(*) FILTER (WHERE a.day+8<=($5::timestamptz AT TIME ZONE 'Asia/Shanghai')::date),
 count(r.user_id) FILTER (WHERE a.day+8<=($5::timestamptz AT TIME ZONE 'Asia/Shanghai')::date)
 FROM firsts a LEFT JOIN returned r ON r.user_id=a.user_id
 WHERE a.first_at>=$1 AND a.first_at<$2 AND a.selected GROUP BY 1
)
SELECT to_char(day,'YYYY-MM-DD') AS day,sum(newcomers)::int AS newcomers,sum(registered)::int AS registered,
 sum(converted)::int AS converted,sum(eligible)::int AS eligible,sum(returned)::int AS returned
 FROM samples GROUP BY day`;

// Compute team membership once per seat. Count first meetings independently of
// ranking filters. Only the requested top 50 pairs reach the JS accumulator.
export const classicCamps = Object.fromEntries(roleSchema.options.map((role) => [role, teamOf(role)]));
export const brawlCamps = Object.fromEntries(Object.entries(BRAWL_ROLE_REGISTRY).map(([id, r]) => [id, r.camp]));
const pairOrder: Record<string, [string, string]> = {
  games: ['together+opposed', 'together+opposed'],
  togetherWins: ['won', 'together'],
  together: ['together', 'together'],
  togetherRate: ['won::numeric/nullif(together,0)', 'together'],
  opposed: ['opposed', 'opposed'],
  opposedWins: ['beat', 'opposed'],
  opposedLosses: ['opposed-beat', 'opposed'],
  opposedRate: ['beat::numeric/nullif(opposed,0)', 'opposed'],
};
function pairSql(query?: BoardQuery) {
  const [value, n] = pairOrder[query?.order?.sort ?? 'games'];
  const dir = query?.order?.dir === 'asc' ? 'ASC' : 'DESC';
  return `WITH seats AS MATERIALIZED (
 SELECT g.id,g.ended_at,p.user_id,g.state#>>'{result,winner}' AS winner,
 CASE WHEN g.ended_at >= $1 THEN CASE WHEN (${mode})='brawl'
 THEN $6::jsonb ->> (g.state->'brawlRoles'->>p.user_id::text)
 ELSE $5::jsonb ->> (g.state->'roles'->>p.user_id::text) END END AS camp
 FROM games g JOIN game_participants p ON p.game_id=g.id
 WHERE g.ended_at<$2 AND ${completed} AND ${match}
), firsts AS MATERIALIZED (
 SELECT a.user_id AS left_id,b.user_id AS right_id,min(a.ended_at) AS first_at,
 count(*) FILTER(WHERE a.camp=b.camp) AS together,
 count(*) FILTER(WHERE a.camp=b.camp AND a.camp=a.winner) AS won,
 count(*) FILTER(WHERE a.camp<>b.camp) AS opposed,
 count(*) FILTER(WHERE a.camp<>b.camp AND a.camp=a.winner) AS beat
 FROM seats a JOIN seats b ON a.id=b.id AND b.user_id>a.user_id
 GROUP BY a.user_id,b.user_id HAVING max(a.ended_at)>=$1
), weeks AS (
 SELECT to_char(date_trunc('week',first_at AT TIME ZONE 'Asia/Shanghai'),'YYYY-MM-DD') AS day,count(*)::int AS pairs
 FROM firsts WHERE first_at>=$1 GROUP BY 1
)
SELECT ARRAY(SELECT left_id::text || ':' || right_id::text FROM firsts
 WHERE together+opposed>0 AND ${n} >= $7
 ORDER BY ${value} ${dir} NULLS LAST, ${n} DESC, left_id,right_id LIMIT 50) AS candidates,
 COALESCE((SELECT json_agg(weeks ORDER BY day) FROM weeks),'[]'::json) AS weeks`;
}

const factsSql = `
 SELECT g.id, g.ended_at AS ended,g.created_at AS started,${mode} AS mode,${size} AS size,
 g.state->>'phase' AS phase,g.state#>>'{result,winner}' AS winner,g.state#>>'{result,reason}' AS reason,
 ARRAY(SELECT p.user_id FROM game_participants p WHERE p.game_id=g.id) AS members,
 CASE WHEN g.ended_at >= $5 THEN g.state->'roles' END AS roles,
 CASE WHEN g.ended_at >= $5 THEN g.state->'brawlRoles' END AS actual,
 CASE WHEN g.ended_at >= $5 THEN g.state->'rounds' END AS rounds,
 CASE WHEN g.ended_at >= $5 THEN g.state->'settings' END AS settings,
 CASE WHEN g.ended_at >= $5 THEN g.state#>'{brawl,playerStates}' END AS skills,
 ARRAY(SELECT p.user_id FROM game_participants p WHERE p.game_id=(
  SELECT n.id FROM games n WHERE n.room_id=g.room_id AND n.id<>g.id AND n.created_at>=g.ended_at
  AND n.created_at<=g.ended_at+interval '15 minutes' ORDER BY n.created_at,n.id LIMIT 1
 )) AS "nextSeats"
 FROM games g WHERE g.ended_at>=$1 AND g.ended_at<$2 AND g.state->>'phase' IN ('finished','aborted')
 AND ${match} ORDER BY g.ended_at,g.id`;
const heatSql = `SELECT extract(isodow FROM g.created_at AT TIME ZONE 'Asia/Shanghai')::int-1 AS day,
 extract(hour FROM g.created_at AT TIME ZONE 'Asia/Shanghai')::int AS hour,count(*)::int AS n
 FROM games g WHERE g.created_at>=$1 AND g.created_at<$2 AND ${match} GROUP BY 1,2`;

async function read(client: PoolClient, { window: w, mode, size, ranking }: ReturnType<typeof parseRange>) {
  const current = [new Date(w.from), new Date(w.until), mode, size];
  const both = [new Date(w.prior), ...current.slice(1)];
  const deadline = performance.now() + 10000;
  const pair = ranking?.board === 'pairs' ? ranking : undefined;
  const { candidates, weeks } = (
    await client.query<{ candidates: string[]; weeks: Report['weeks'] }>(pairSql(pair), [
      ...current,
      classicCamps,
      brawlCamps,
      pair?.min ?? 0,
    ])
  ).rows[0];
  const analysis = new Analysis(w, new Set(candidates));
  // Keep one small batch of completed rows in memory and yield between network reads.
  await client.query('DECLARE stats NO SCROLL CURSOR FOR ' + factsSql, [...both, new Date(w.from)]);
  for (;;) {
    // A statement timeout alone would restart at each FETCH.
    if (performance.now() > deadline) throw new DomainError('ANALYTICS_TIMEOUT', 503);
    const { rows } = await client.query<GameFact>('FETCH FORWARD 48 FROM stats');
    for (const row of rows) analysis.add(row);
    if (rows.length < 48) break;
  }
  await client.query('CLOSE stats');
  const cohorts = await client.query<Cohort>(cohortSql, [...both, new Date(w.now)]);
  for (const c of cohorts.rows) analysis.addCohort(c);
  const heat = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const h of (await client.query(heatSql, current)).rows) heat[h.day][h.hour] = h.n;
  const result = analysis.finish(heat, weeks, ranking);
  const ids = result.players.map((p) => p.id);
  if (ids.length)
    result.people = (
      await client.query(
        `SELECT id,nickname AS name,player_code AS code,avatar,
 CASE WHEN avatar_url ~ '^/art/avatars/[A-Za-z0-9_-]+[.]webp$' THEN avatar_url END AS image
 FROM users WHERE id=ANY($1::uuid[])`,
        [ids],
      )
    ).rows;
  return result;
}

// No background polling, database migrations or writes. Allow at most one
// analytics reader per app, sharing concurrent requests for identical filters.
export class AnalyticsReader {
  private running?: { key: string; promise: Promise<Report> };
  constructor(
    private db: Pool,
    private now: () => number,
  ) {}
  async report(input: unknown) {
    const now = this.now(),
      args = parseRange(input, now);
    const key = JSON.stringify([
      args.window.from,
      args.window.until === now + 1 ? 'today' : args.window.until,
      args.mode,
      args.size,
      args.ranking,
    ]);
    if (this.running) {
      if (this.running.key === key) return this.running.promise;
      throw new DomainError('ANALYTICS_BUSY', 429);
    }
    const promise = this.snapshot(args);
    this.running = { key, promise };
    try {
      return await promise;
    } finally {
      this.running = undefined;
    }
  }
  private async snapshot(args: ReturnType<typeof parseRange>) {
    const c = await this.db.connect();
    let broken = false;
    try {
      await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await c.query("SET LOCAL statement_timeout = '5s'");
      await c.query('SET LOCAL max_parallel_workers_per_gather = 0');
      const report = await read(c, args);
      await c.query('COMMIT');
      return report;
    } catch (error) {
      await c.query('ROLLBACK').catch(() => {
        broken = true;
      });
      if ((error as { code?: string }).code === '57014') throw new DomainError('ANALYTICS_TIMEOUT', 503);
      throw error;
    } finally {
      c.release(broken);
    }
  }
}
