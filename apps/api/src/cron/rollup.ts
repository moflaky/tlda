/**
 * Nightly rollup: `company_daily` and `market_daily` for one UTC day, computed entirely inside D1
 * (INSERT OR REPLACE ... SELECT with window functions). The Worker only sends four statements as one
 * atomic batch, so the work does not count against its CPU budget. Re-running a day is idempotent.
 *
 * "Open on day D" is evaluated as of the end of D from first_seen_at / closed_at, so a re-run of an old
 * day gives the same answer unless a posting was reopened since.
 */
import { MIN_COMPANY_ROLE_SALARY_N, MIN_MARKET_SALARY_N } from "@tlda/shared";
import type { Env } from "../env";
import { now } from "../lib/clock";
import { dayKey } from "../lib/time";

const DAY_MS = 86_400_000;
/** Most missed days a single run will catch up (each is a full scan of postings). */
const MAX_CATCH_UP_DAYS = 7;
/** Window for the hiring / slowing lists on the pulse. */
export const MOVERS_DAYS = 30;
export const MOVERS_LIMIT = 10;

/** The day a posting's duration starts: our first sighting, or the ATS date for a posting that was already open at baseline. */
export const START_EXPR = "coalesce(CASE WHEN baseline = 0 THEN first_seen_at END, posted_at)";

/** Postings open at the end of day ?1 or with an event on it (?2 is the next day). Shared by both rollups. */
const BASE = `base AS (
  SELECT id, company_id, role, state, remote, salary_min, salary_max, salary_currency,
    (closed_at IS NULL OR closed_at >= ?2) AS is_open,
    (baseline = 0 AND first_seen_at >= ?1) AS is_opened,
    coalesce(closed_at >= ?1 AND closed_at < ?2, 0) AS is_closed,
    (first_seen_at >= ?1 AND repost_of_id IS NOT NULL) AS is_reposted,
    (salary_min IS NOT NULL OR salary_max IS NOT NULL) AS has_pay,
    coalesce(salary_currency = 'USD', 0) AND salary_min IS NOT NULL AND salary_max IS NOT NULL AS has_range,
    (salary_min + salary_max) / 2 AS mid,
    CASE WHEN ${START_EXPR} IS NULL THEN NULL
      ELSE max(0, CAST(julianday(?1) - julianday(substr(${START_EXPR}, 1, 10)) AS INTEGER)) END AS days_open
  FROM postings
  WHERE first_seen_at < ?2 AND (closed_at IS NULL OR closed_at >= ?1)
)`;

const COMPANY_DAILY_SQL = `INSERT OR REPLACE INTO company_daily
  (company_id, day, open_count, opened, closed, reposted, median_days_open, pct_with_salary, salary_by_role_json)
WITH ${BASE},
agg AS (
  SELECT company_id,
    SUM(is_open) AS open_count,
    SUM(CASE WHEN is_open AND has_pay THEN 1 ELSE 0 END) AS with_pay,
    SUM(is_opened) AS opened,
    SUM(is_closed) AS closed,
    SUM(is_reposted) AS reposted
  FROM base GROUP BY company_id
),
dmed AS (
  SELECT company_id, days_open,
    ROW_NUMBER() OVER (PARTITION BY company_id ORDER BY days_open) AS rn,
    COUNT(*) OVER (PARTITION BY company_id) AS n
  FROM base WHERE is_open AND days_open IS NOT NULL
),
med AS (SELECT company_id, AVG(days_open) AS m FROM dmed WHERE rn IN ((n + 1) / 2, (n + 2) / 2) GROUP BY company_id),
sal AS (
  SELECT company_id, role, mid, salary_min, salary_max,
    ROW_NUMBER() OVER (PARTITION BY company_id, role ORDER BY mid, id) AS rn,
    COUNT(*) OVER (PARTITION BY company_id, role) AS n
  FROM base WHERE is_open AND has_range AND role IS NOT NULL
),
sal_role AS (
  SELECT company_id, role, MAX(n) AS n, MIN(salary_min) AS low, MAX(salary_max) AS high,
    MAX(CASE WHEN rn = (n + 1) / 2 THEN mid END) AS median
  FROM sal WHERE n >= ${MIN_COMPANY_ROLE_SALARY_N} GROUP BY company_id, role
),
sal_json AS (
  SELECT company_id,
    json_group_array(json_object('role', role, 'n', n, 'low', low, 'median', median, 'high', high)) AS j
  FROM (SELECT * FROM sal_role ORDER BY company_id, role) GROUP BY company_id
)
SELECT agg.company_id, ?1, agg.open_count, agg.opened, agg.closed, agg.reposted, med.m,
  CASE WHEN agg.open_count > 0 THEN ROUND(100.0 * agg.with_pay / agg.open_count, 1) END,
  sal_json.j
FROM agg
LEFT JOIN med ON med.company_id = agg.company_id
LEFT JOIN sal_json ON sal_json.company_id = agg.company_id`;

const MARKET_DAILY_SQL = `INSERT OR REPLACE INTO market_daily
  (day, dimension, key, open_count, opened, closed, median_days_open, salary_p25, salary_p50, salary_p75, salary_n, pct_with_salary)
WITH ${BASE},
expanded AS (
  SELECT 'all' AS dimension, '' AS k, base.* FROM base
  UNION ALL SELECT 'role', role, base.* FROM base WHERE role IS NOT NULL
  UNION ALL SELECT 'state', state, base.* FROM base WHERE state IS NOT NULL
  UNION ALL SELECT 'remote', CASE remote WHEN 1 THEN 'remote' ELSE 'not_remote' END, base.* FROM base WHERE remote IS NOT NULL
),
agg AS (
  SELECT dimension, k,
    SUM(is_open) AS open_count,
    SUM(CASE WHEN is_open AND has_pay THEN 1 ELSE 0 END) AS with_pay,
    SUM(is_opened) AS opened,
    SUM(is_closed) AS closed
  FROM expanded GROUP BY dimension, k
),
dmed AS (
  SELECT dimension, k, days_open,
    ROW_NUMBER() OVER (PARTITION BY dimension, k ORDER BY days_open) AS rn,
    COUNT(*) OVER (PARTITION BY dimension, k) AS n
  FROM expanded WHERE is_open AND days_open IS NOT NULL
),
med AS (SELECT dimension, k, AVG(days_open) AS m FROM dmed WHERE rn IN ((n + 1) / 2, (n + 2) / 2) GROUP BY dimension, k),
sal AS (
  SELECT dimension, k, mid,
    ROW_NUMBER() OVER (PARTITION BY dimension, k ORDER BY mid, id) AS rn,
    COUNT(*) OVER (PARTITION BY dimension, k) AS n
  FROM expanded WHERE is_open AND has_range
),
salp AS (
  SELECT dimension, k, MAX(n) AS n,
    MAX(CASE WHEN rn = (n + 3) / 4 THEN mid END) AS p25,
    MAX(CASE WHEN rn = (n + 1) / 2 THEN mid END) AS p50,
    MAX(CASE WHEN rn = (3 * n + 3) / 4 THEN mid END) AS p75
  FROM sal GROUP BY dimension, k
)
SELECT ?1, agg.dimension, agg.k, agg.open_count, agg.opened, agg.closed, med.m,
  CASE WHEN salp.n >= ${MIN_MARKET_SALARY_N} THEN salp.p25 END,
  CASE WHEN salp.n >= ${MIN_MARKET_SALARY_N} THEN salp.p50 END,
  CASE WHEN salp.n >= ${MIN_MARKET_SALARY_N} THEN salp.p75 END,
  COALESCE(salp.n, 0),
  CASE WHEN agg.open_count > 0 THEN ROUND(100.0 * agg.with_pay / agg.open_count, 1) END
FROM agg
LEFT JOIN med ON med.dimension = agg.dimension AND med.k = agg.k
LEFT JOIN salp ON salp.dimension = agg.dimension AND salp.k = agg.k`;

/** Net opened minus closed per company over the last MOVERS_DAYS days up to and including ?1. */
const MOVERS_SQL = `INSERT OR REPLACE INTO meta (key, value)
WITH net AS (
  SELECT c.slug, c.name, SUM(d.opened) AS opened, SUM(d.closed) AS closed, SUM(d.opened) - SUM(d.closed) AS net
  FROM company_daily d JOIN companies c ON c.id = d.company_id
  WHERE d.day > date(?1, '-${MOVERS_DAYS} days') AND d.day <= ?1
  GROUP BY d.company_id
)
SELECT 'pulse_movers', json_object(
  'as_of', ?1,
  'hiring', (SELECT json_group_array(json_object('slug', slug, 'name', name, 'opened', opened, 'closed', closed, 'net', net))
             FROM (SELECT * FROM net WHERE net > 0 ORDER BY net DESC, slug LIMIT ${MOVERS_LIMIT})),
  'slowing', (SELECT json_group_array(json_object('slug', slug, 'name', name, 'opened', opened, 'closed', closed, 'net', net))
              FROM (SELECT * FROM net WHERE net < 0 ORDER BY net, slug LIMIT ${MOVERS_LIMIT}))
)`;

const ROLLUP_DAY_SQL = `INSERT INTO meta (key, value) VALUES ('rollup_day', ?1)
ON CONFLICT(key) DO UPDATE SET value = MAX(value, excluded.value)`;

const nextDay = (day: string): string => dayKey(new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS));

/** Roll up one UTC day. `latest` also refreshes the pulse movers and moves `rollup_day` forward. */
export async function rollupDay(
  env: Env,
  day: string,
  opts: { latest?: boolean } = {},
): Promise<void> {
  const next = nextDay(day);
  const stmts = [
    env.DB.prepare(COMPANY_DAILY_SQL).bind(day, next),
    env.DB.prepare(MARKET_DAILY_SQL).bind(day, next),
  ];
  if (opts.latest ?? true) {
    stmts.push(env.DB.prepare(MOVERS_SQL).bind(day));
    stmts.push(env.DB.prepare(ROLLUP_DAY_SQL).bind(day));
  }
  await env.DB.batch(stmts);
}

export interface RollupResult {
  days: string[];
}

/**
 * The daily cron's first step: roll up the previous UTC day, plus any days missed since the last
 * `rollup_day` (at most MAX_CATCH_UP_DAYS, oldest first).
 */
export async function rollup(env: Env, at: Date = now()): Promise<RollupResult> {
  const target = dayKey(new Date(at.getTime() - DAY_MS));
  const last = await env.DB.prepare("SELECT value FROM meta WHERE key = 'rollup_day'").first<{
    value: string;
  }>();
  const days: string[] = [];
  if (last?.value) {
    for (let d = nextDay(last.value); d < target && days.length < MAX_CATCH_UP_DAYS; d = nextDay(d))
      days.push(d);
  }
  days.push(target);
  for (const day of days) await rollupDay(env, day, { latest: true });
  console.log("rollup", JSON.stringify({ days: days.length, last: target }));
  return { days };
}
