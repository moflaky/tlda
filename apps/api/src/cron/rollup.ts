/**
 * Nightly rollup: `company_daily` and `market_daily` for one UTC day, computed entirely inside D1
 * (INSERT OR REPLACE ... SELECT with window functions). The Worker only sends a handful of statements as one
 * atomic batch, so the work does not count against its CPU budget. Re-running a day is idempotent.
 *
 * "Open on day D" is evaluated as of the end of D from first_seen_at / closed_at, so a re-run of an old
 * day gives the same answer unless a posting was reopened since.
 */
import {
  LEADERBOARD_DAYS,
  LEADERBOARD_LIMIT,
  LEADERBOARD_MIN_OPEN_MEDIAN,
  LEADERBOARD_MIN_OPEN_PAY,
  MIN_COMPANY_ROLE_SALARY_N,
  MIN_MARKET_SALARY_N,
} from "@tlda/shared";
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

/**
 * Postings open at the end of day ?1 or closed on or after it (?2 is the next day), found through the
 * (company_id, closed_at) index: one seek per company for the open set, one range for the recently closed,
 * so the cost follows the open inventory, not the ever-growing closed history. `days_open` is set only for open
 * postings with a known start, so the median windows below count exactly those. `pay_checked` is false while a
 * Greenhouse posting's pay lookup is pending: it is unknown, so the share listing pay leaves it out. Shared by both.
 */
const POSTING_COLS =
  "p.id, p.company_id, p.role, p.state, p.remote, p.salary_min, p.salary_max, p.salary_currency, p.detail_status, " +
  "p.baseline, p.first_seen_at, p.posted_at, p.closed_at, p.repost_of_id";
const BASE = `base AS MATERIALIZED (
  SELECT id, company_id, role, state, remote, salary_min, salary_max, salary_currency,
    (closed_at IS NULL OR closed_at >= ?2) AS is_open,
    (baseline = 0 AND first_seen_at >= ?1) AS is_opened,
    coalesce(closed_at >= ?1 AND closed_at < ?2, 0) AS is_closed,
    (first_seen_at >= ?1 AND repost_of_id IS NOT NULL) AS is_reposted,
    (salary_min IS NOT NULL OR salary_max IS NOT NULL) AS has_pay,
    (detail_status <> 'pending' OR salary_min IS NOT NULL OR salary_max IS NOT NULL) AS pay_checked,
    coalesce(salary_currency = 'USD', 0) AND salary_min IS NOT NULL AND salary_max IS NOT NULL AS has_range,
    (salary_min + salary_max) / 2 AS mid,
    CASE WHEN (closed_at IS NULL OR closed_at >= ?2) AND ${START_EXPR} IS NOT NULL
      THEN max(0, CAST(julianday(?1) - julianday(substr(${START_EXPR}, 1, 10)) AS INTEGER)) END AS days_open
  FROM (
    SELECT ${POSTING_COLS} FROM postings p
      WHERE p.company_id IN (SELECT id FROM companies) AND p.closed_at IS NULL
    UNION ALL
    SELECT ${POSTING_COLS} FROM postings p
      WHERE p.company_id IN (SELECT id FROM companies) AND p.closed_at >= ?1
  )
  WHERE first_seen_at < ?2
)`;

/** Open postings with a USD range: the only rows the pay percentiles need. */
const RANGES = `rng AS MATERIALIZED (
  SELECT id, company_id, role, state, remote, mid, salary_min, salary_max FROM base WHERE is_open AND has_range
)`;

/**
 * Counts are grouped into (group, days_open) cells first and the median is read off the running total of
 * the cells, so the sort-heavy window work runs over cells, not over every posting. The value at rank r is
 * the smallest days_open whose running total reaches r; the median averages ranks (n+1)/2 and (n+2)/2
 * (the same value twice when n is odd). Cells with no days_open (closed that day, unknown start) add 0.
 */
const RUNNING = (group: string) => `SELECT *,
    SUM(c) OVER (PARTITION BY ${group} ORDER BY days_open) AS cum,
    SUM(c) OVER (PARTITION BY ${group}) AS n
  FROM cells`;
const MEDIAN = `CASE WHEN MAX(n) > 0 THEN
      (MIN(CASE WHEN cum >= (n + 1) / 2 THEN days_open END) + MIN(CASE WHEN cum >= (n + 2) / 2 THEN days_open END)) / 2.0
    END`;

export const COMPANY_DAILY_SQL = `INSERT OR REPLACE INTO company_daily
  (company_id, day, open_count, opened, closed, reposted, median_days_open, pct_with_salary, salary_by_role_json)
WITH ${BASE},
${RANGES},
cells AS (
  SELECT company_id, days_open,
    SUM(is_open) AS n_open,
    SUM(CASE WHEN is_open AND has_pay THEN 1 ELSE 0 END) AS n_pay,
    SUM(CASE WHEN is_open AND pay_checked THEN 1 ELSE 0 END) AS n_checked,
    SUM(is_opened) AS opened,
    SUM(is_closed) AS closed,
    SUM(is_reposted) AS reposted,
    COUNT(days_open) AS c
  FROM base GROUP BY company_id, days_open
),
running AS (${RUNNING("company_id")}),
agg AS (
  SELECT company_id,
    SUM(n_open) AS open_count,
    SUM(n_pay) AS with_pay,
    SUM(n_checked) AS checked,
    SUM(opened) AS opened,
    SUM(closed) AS closed,
    SUM(reposted) AS reposted,
    ${MEDIAN} AS m
  FROM running GROUP BY company_id
),
sal AS (
  SELECT company_id, role, mid, salary_min, salary_max,
    ROW_NUMBER() OVER (PARTITION BY company_id, role ORDER BY mid, id) AS rn,
    COUNT(*) OVER (PARTITION BY company_id, role) AS n
  FROM rng WHERE role IS NOT NULL
),
sal_role AS (
  SELECT company_id, role, MAX(n) AS n, MIN(salary_min) AS low, MAX(salary_max) AS high,
    CAST(ROUND(AVG(CASE WHEN rn IN ((n + 1) / 2, (n + 2) / 2) THEN mid END)) AS INTEGER) AS median
  FROM sal WHERE n >= ${MIN_COMPANY_ROLE_SALARY_N} GROUP BY company_id, role
),
sal_json AS (
  SELECT company_id,
    json_group_array(json_object('role', role, 'n', n, 'low', low, 'median', median, 'high', high)) AS j
  FROM (SELECT * FROM sal_role ORDER BY company_id, role) GROUP BY company_id
)
SELECT agg.company_id, ?1, agg.open_count, agg.opened, agg.closed, agg.reposted, agg.m,
  CASE WHEN agg.checked > 0 THEN ROUND(100.0 * agg.with_pay / agg.checked, 1) END,
  sal_json.j
FROM agg
LEFT JOIN sal_json ON sal_json.company_id = agg.company_id`;

/** Each row once per dimension it belongs to: all, role, state, remote, role_state. `cols` are the columns carried along. */
const expand = (src: string, cols: string, roleState = true) => `
  SELECT 'all' AS dimension, '' AS k, ${cols} FROM ${src}
  UNION ALL SELECT 'role', role, ${cols} FROM ${src} WHERE role IS NOT NULL
  UNION ALL SELECT 'state', state, ${cols} FROM ${src} WHERE state IS NOT NULL
  UNION ALL SELECT 'remote', CASE remote WHEN 1 THEN 'remote' ELSE 'not_remote' END, ${cols} FROM ${src} WHERE remote IS NOT NULL
${
  roleState
    ? `
  UNION ALL SELECT 'role_state', role || '|' || state, ${cols} FROM ${src} WHERE role IS NOT NULL AND state IS NOT NULL`
    : ""
}`;

/**
 * Market rollup: the same cells, per (dimension, key). The postings are first grouped once into cells of
 * (role, state, remote, days_open), and the five dimensions are expanded from those cells, not from every posting.
 */
export const marketDailySql = (roleState: boolean) => `INSERT OR REPLACE INTO market_daily
  (day, dimension, key, open_count, opened, closed, median_days_open, salary_p25, salary_p50, salary_p75, salary_n, pct_with_salary)
WITH ${BASE},
${RANGES},
c0 AS MATERIALIZED (
  SELECT role, state, remote, days_open,
    SUM(is_open) AS n_open,
    SUM(CASE WHEN is_open AND has_pay THEN 1 ELSE 0 END) AS n_pay,
    SUM(CASE WHEN is_open AND pay_checked THEN 1 ELSE 0 END) AS n_checked,
    SUM(is_opened) AS opened,
    SUM(is_closed) AS closed,
    COUNT(days_open) AS c
  FROM base GROUP BY role, state, remote, days_open
),
cells AS (
  SELECT dimension, k, days_open,
    SUM(n_open) AS n_open, SUM(n_pay) AS n_pay, SUM(n_checked) AS n_checked, SUM(opened) AS opened, SUM(closed) AS closed, SUM(c) AS c
  FROM (${expand("c0", "n_open, n_pay, n_checked, opened, closed, c, days_open", roleState)})
  GROUP BY dimension, k, days_open
),
running AS (${RUNNING("dimension, k")}),
agg AS (
  SELECT dimension, k,
    SUM(n_open) AS open_count,
    SUM(n_pay) AS with_pay,
    SUM(n_checked) AS checked,
    SUM(opened) AS opened,
    SUM(closed) AS closed,
    ${MEDIAN} AS m
  FROM running GROUP BY dimension, k
),
sal AS (
  SELECT dimension, k, mid,
    ROW_NUMBER() OVER (PARTITION BY dimension, k ORDER BY mid, id) AS rn,
    COUNT(*) OVER (PARTITION BY dimension, k) AS n
  FROM (${expand("rng", "id, mid", roleState)})
),
salp AS (
  SELECT dimension, k, MAX(n) AS n,
    MAX(CASE WHEN rn = (n + 3) / 4 THEN mid END) AS p25,
    CAST(ROUND(AVG(CASE WHEN rn IN ((n + 1) / 2, (n + 2) / 2) THEN mid END)) AS INTEGER) AS p50,
    MAX(CASE WHEN rn = (3 * n + 3) / 4 THEN mid END) AS p75
  FROM sal GROUP BY dimension, k
)
SELECT ?1, agg.dimension, agg.k, agg.open_count, agg.opened, agg.closed, agg.m,
  CASE WHEN salp.n >= ${MIN_MARKET_SALARY_N} THEN salp.p25 END,
  CASE WHEN salp.n >= ${MIN_MARKET_SALARY_N} THEN salp.p50 END,
  CASE WHEN salp.n >= ${MIN_MARKET_SALARY_N} THEN salp.p75 END,
  COALESCE(salp.n, 0),
  CASE WHEN agg.checked > 0 THEN ROUND(100.0 * agg.with_pay / agg.checked, 1) END
FROM agg
LEFT JOIN salp ON salp.dimension = agg.dimension AND salp.k = agg.k`;

/** The market rollup with every dimension, and without `role_state` (rolled up less often, see ROLE_STATE_EVERY_DAYS). */
export const MARKET_DAILY_SQL = marketDailySql(true);
const MARKET_DAILY_NO_ROLE_STATE_SQL = marketDailySql(false);

/**
 * `role_state` (the pay checker's role + state cell) is the most expensive market dimension, about 15% of the
 * nightly reads, and only the pay checker reads it, as its latest row. So the cron rolls it up once every this many
 * days (and on the first run); in between, the last row stands. See docs/pivot/LIMITS.md.
 */
export const ROLE_STATE_EVERY_DAYS = 2;

/** Net opened minus closed per company over the last MOVERS_DAYS days up to and including ?1. */
export const MOVERS_SQL = `INSERT OR REPLACE INTO meta (key, value)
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

/**
 * Roles and states that have a market_daily row on day ?1, for the pay checker's pickers (`meta.pay_options`).
 * Reads one (dimension, key) range per dimension of market_daily: a few thousand rows.
 */
export const PAY_OPTIONS_SQL = `INSERT OR REPLACE INTO meta (key, value)
SELECT 'pay_options', json_object(
  'as_of', ?1,
  'roles', (SELECT json_group_array(key) FROM (SELECT key FROM market_daily WHERE dimension = 'role' AND day = ?1 ORDER BY key)),
  'states', (SELECT json_group_array(key) FROM (SELECT key FROM market_daily WHERE dimension = 'state' AND day = ?1 ORDER BY key))
)`;

/**
 * Open postings by age on day ?1 for `meta.open_ages`, the home page headline. A range read on the
 * open-postings start index: only postings 90 days or older are touched.
 */
export const OPEN_AGES_SELECT = `WITH a AS (
  SELECT CAST(julianday(?1) - julianday(substr(${START_EXPR}, 1, 10)) AS INTEGER) AS d
  FROM postings WHERE closed_at IS NULL AND ${START_EXPR} IS NOT NULL AND ${START_EXPR} < date(?1, '-89 days')
)
SELECT 'open_ages', json_object(
  'companies', (SELECT COUNT(*) FROM companies c CROSS JOIN company_daily d ON d.company_id = c.id AND d.day = ?1 WHERE d.open_count > 0),
  'over_90', (SELECT COUNT(*) FROM a),
  'over_year', (SELECT COUNT(*) FROM a WHERE d >= 365),
  'over_year_avg_days', (SELECT CAST(ROUND(AVG(d)) AS INTEGER) FROM a WHERE d >= 365)
) AS value`;
const OPEN_AGES_SQL = `INSERT OR REPLACE INTO meta (key, value) ${OPEN_AGES_SELECT}`;

/** One top-N list as a JSON array: `src` is `t` (day ?1) or `w` (last LEADERBOARD_DAYS days). */
const board = (src: "t" | "w", value: string, where: string) =>
  `(SELECT json_group_array(json_object('slug', slug, 'name', name, 'value', value, 'n', n))
    FROM (SELECT slug, name, ${value} AS value, n FROM ${src} WHERE ${where} ORDER BY value DESC, slug LIMIT ${LEADERBOARD_LIMIT}))`;

/** Open postings of company `t.id` whose pay is not looked up yet, so a share from a few checked postings is not ranked. */
const PAY_PENDING = `(SELECT COUNT(*) FROM postings p WHERE p.company_id = t.id AND p.closed_at IS NULL
      AND p.detail_status = 'pending' AND p.salary_min IS NULL AND p.salary_max IS NULL)`;

/**
 * Company leaderboards for day ?1 into `meta.leaderboards`. Companies are walked first (CROSS JOIN pins the order) and `company_daily` is
 * probed by its (company_id, day) primary key, so only the day's rows and the 30-day window are read (no scan of
 * the full history). `n` is the company's open postings on the day. Retired companies are left out.
 */
export const LEADERBOARDS_SQL = `INSERT OR REPLACE INTO meta (key, value)
WITH t AS (
  SELECT c.id, c.slug, c.name, d.open_count AS n, d.median_days_open, d.pct_with_salary
  FROM companies c CROSS JOIN company_daily d ON d.company_id = c.id AND d.day = ?1
  WHERE c.retired_at IS NULL
),
w AS (
  SELECT c.slug, c.name,
    SUM(d.reposted) AS reposted, SUM(d.opened) - SUM(d.closed) AS net,
    coalesce(MAX(CASE WHEN d.day = ?1 THEN d.open_count END), 0) AS n
  FROM companies c CROSS JOIN company_daily d ON d.company_id = c.id AND d.day > date(?1, '-${LEADERBOARD_DAYS} days') AND d.day <= ?1
  WHERE c.retired_at IS NULL GROUP BY c.id
)
SELECT 'leaderboards', json_object(
  'as_of', ?1,
  'most_open', ${board("t", "n", "n > 0")},
  'longest_median', ${board("t", "median_days_open", `n >= ${LEADERBOARD_MIN_OPEN_MEDIAN} AND median_days_open IS NOT NULL`)},
  'most_reposted', ${board("w", "reposted", "reposted > 0")},
  'pay_transparency', ${board("t", "pct_with_salary", `pct_with_salary IS NOT NULL AND n >= ${LEADERBOARD_MIN_OPEN_PAY} AND n - ${PAY_PENDING} >= ${LEADERBOARD_MIN_OPEN_PAY}`)},
  'fastest_hiring', ${board("w", "net", "net > 0")}
)`;

const ROLLUP_DAY_SQL = `INSERT INTO meta (key, value) VALUES ('rollup_day', ?1)
ON CONFLICT(key) DO UPDATE SET value = MAX(value, excluded.value)`;

const nextDay = (day: string): string => dayKey(new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS));

/** Roll up one UTC day. `latest` also refreshes the pulse movers and moves `rollup_day` forward. */
export async function rollupDay(
  env: Env,
  day: string,
  opts: { latest?: boolean; roleState?: boolean } = {},
): Promise<{ rowsRead: number; rowsWritten: number }> {
  const roleState = opts.roleState ?? true;
  const next = nextDay(day);
  const stmts = [
    env.DB.prepare(COMPANY_DAILY_SQL).bind(day, next),
    env.DB.prepare(roleState ? MARKET_DAILY_SQL : MARKET_DAILY_NO_ROLE_STATE_SQL).bind(day, next),
    // A day with no open postings still gets a whole-market row, so the explore series has no gap.
    env.DB.prepare(
      "INSERT OR IGNORE INTO market_daily (day, dimension, key, open_count, opened, closed, salary_n) VALUES (?1, 'all', '', 0, 0, 0, 0)",
    ).bind(day),
  ];
  if (opts.latest ?? true) {
    stmts.push(env.DB.prepare(MOVERS_SQL).bind(day));
    stmts.push(env.DB.prepare(LEADERBOARDS_SQL).bind(day));
    stmts.push(env.DB.prepare(PAY_OPTIONS_SQL).bind(day));
    stmts.push(env.DB.prepare(OPEN_AGES_SQL).bind(day));
    stmts.push(env.DB.prepare(ROLLUP_DAY_SQL).bind(day));
  }
  if (roleState) {
    stmts.push(
      env.DB.prepare(
        "INSERT INTO meta (key, value) VALUES ('role_state_day', ?1) ON CONFLICT(key) DO UPDATE SET value = MAX(value, excluded.value)",
      ).bind(day),
    );
  }
  const results = await env.DB.batch(stmts);
  const sum = (k: "rows_read" | "rows_written") =>
    results.reduce((n, r) => n + ((r.meta as Record<string, number> | undefined)?.[k] ?? 0), 0);
  return { rowsRead: sum("rows_read"), rowsWritten: sum("rows_written") };
}

export interface RollupResult {
  days: string[];
}

/**
 * The daily cron's first step: roll up the previous UTC day, plus any days missed since the last
 * `rollup_day`. At most MAX_CATCH_UP_DAYS days run, the most recent ones ending at the target (oldest first); an
 * older gap is skipped, logged, and kept in `meta.rollup_skipped` for the crawl-health report.
 */
export async function rollup(env: Env, at: Date = now()): Promise<RollupResult> {
  const target = dayKey(new Date(at.getTime() - DAY_MS));
  const last = await env.DB.prepare("SELECT value FROM meta WHERE key = 'rollup_day'").first<{
    value: string;
  }>();
  let days: string[] = [];
  if (last?.value) for (let d = nextDay(last.value); d < target; d = nextDay(d)) days.push(d);
  days.push(target);
  const skipped =
    days.length > MAX_CATCH_UP_DAYS ? days.slice(0, days.length - MAX_CATCH_UP_DAYS) : [];
  days = days.slice(skipped.length);
  if (skipped.length) {
    const range =
      skipped.length === 1 ? skipped[0]! : `${skipped[0]}..${skipped[skipped.length - 1]}`;
    console.warn("rollup skipped days", range);
    await env.DB.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('rollup_skipped', ?1)")
      .bind(range)
      .run();
  } else {
    await env.DB.prepare("DELETE FROM meta WHERE key = 'rollup_skipped'").run();
  }
  let rowsRead = 0;
  let rowsWritten = 0;
  const lastRoleState = await env.DB.prepare(
    "SELECT value FROM meta WHERE key = 'role_state_day'",
  ).first<{ value: string }>();
  let roleStateDay = lastRoleState?.value ?? null;
  for (const day of days) {
    const roleState =
      roleStateDay === null ||
      Date.parse(day) - Date.parse(roleStateDay) >= ROLE_STATE_EVERY_DAYS * DAY_MS;
    if (roleState) roleStateDay = day;
    const r = await rollupDay(env, day, { latest: true, roleState });
    rowsRead += r.rowsRead;
    rowsWritten += r.rowsWritten;
  }
  console.log("rollup", JSON.stringify({ days: days.length, last: target, rowsRead, rowsWritten }));
  return { days };
}
