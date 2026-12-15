/**
 * `/v1` read routes. All GET, public, JSON. Aggregates come from `company_daily` / `market_daily` / `meta`
 * (filled by the daily rollup); the only raw-row reads are single-company, index-bound, LIMITed pages.
 * Facts only: days_open, repost_count, closed_at. Row counts per endpoint are in docs/pivot/LIMITS.md.
 */
import type { Context, Hono } from "hono";
import { z } from "zod";
import {
  COMPANY_SERIES_DAYS,
  CompaniesQuerySchema,
  CompanyPostingsQuerySchema,
  CompanySalaryByRoleSchema,
  EXPLORE_SERIES_DAYS,
  ExploreQuerySchema,
  FEED_ENTRIES,
  IdParamSchema,
  LEADERBOARD_KEYS,
  LEADERBOARD_LABELS,
  MIN_MARKET_SALARY_N,
  PayQuerySchema,
  RecentSchema,
  StoredLeaderboardsSchema,
  PAGE_SIZE,
  PAY_TRANSPARENCY_STATES,
  PulseMoverSchema,
  SlugParamSchema,
  type CompaniesPage,
  type CompanyDaily,
  type CompanyDetail,
  type CompanyPostingsPage,
  type Explore,
  type Leaderboards,
  type Pay,
  type Recent,
  type MarketDaily,
  type PostingDetail,
  type PostingSummary,
  type Pulse,
} from "@tlda/shared";
import type { AppBindings } from "../env";
import { now } from "../lib/clock";
import { HttpError } from "../lib/errors";
import { dayKey } from "../lib/time";
import { START_EXPR } from "../cron/rollup";
import { renderAtom } from "./atom";
import { makeCached, TTL_LIVE, TTL_ROLLUP, type ReadDeps } from "./cache";
import { decodeCursor, encodeCursor } from "./cursor";
import type { Reader } from "./db";

const DAY_MS = 86_400_000;
/** Pulse "Open the longest": list size, per-company cap, and the keyset paging bound (reads <= pages x page). */
const LONGEST_LIMIT = 10;
const LONGEST_PER_COMPANY = 2;
const LONGEST_PAGE = 40;
const LONGEST_MAX_PAGES = 5;
type Ctx = Context<AppBindings>;

/* ───────────── helpers ───────────── */

/** Query parameters through a Zod schema; empty values count as absent. A failure is a 400. */
function parse<S extends z.ZodType>(schema: S, input: Record<string, unknown>): z.infer<S> {
  return check(
    schema,
    Object.fromEntries(Object.entries(input).filter(([, v]) => v !== "" && v != null)),
  );
}

/** Any single value (a path parameter) through a Zod schema. A failure is a 400. */
function check<S extends z.ZodType>(schema: S, input: unknown, friendly?: string): z.infer<S> {
  const r = schema.safeParse(input);
  if (!r.success) {
    if (friendly) throw new HttpError("bad_request", friendly, 400);
    const issue = r.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    throw new HttpError("bad_request", `${where}${issue?.message ?? "Invalid request"}`, 400);
  }
  return r.data;
}

const daysAgo = (days: number): string => dayKey(new Date(now().getTime() - days * DAY_MS));

/** Whole UTC days from `from` to `to` (ISO timestamps or dates), never negative. */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.max(0, Math.round((b - a) / DAY_MS));
}

interface PostingRow {
  id: number;
  title: string;
  url: string;
  department: string | null;
  location_raw: string | null;
  remote: number | null;
  role: string | null;
  state: string | null;
  first_seen_at: string;
  baseline: number;
  posted_at: string | null;
  closed_at: string | null;
  start_at: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: "year" | "month" | "hour" | null;
  salary_source: "structured" | "parsed" | "none";
  detail_status: "pending" | "done" | "n/a";
}

const POSTING_COLS = `id, title, url, department, location_raw, remote, role, state, first_seen_at, posted_at,
  closed_at, baseline, salary_min, salary_max, salary_currency, salary_period, salary_source, detail_status, ${START_EXPR} AS start_at`;

function summarize(row: PostingRow, repostCount: number): PostingSummary {
  const hasPay = row.salary_min !== null || row.salary_max !== null;
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    department: row.department,
    location: row.location_raw,
    remote: row.remote === null ? null : row.remote === 1,
    role: row.role as PostingSummary["role"],
    state: row.state,
    first_seen_at: row.first_seen_at,
    posted_at: row.posted_at,
    baseline: row.baseline === 1,
    days_open: row.start_at
      ? daysBetween(row.start_at, row.closed_at ?? now().toISOString())
      : null,
    closed_at: row.closed_at,
    repost_count: repostCount,
    salary: hasPay
      ? {
          min: row.salary_min,
          max: row.salary_max,
          currency: row.salary_currency,
          period: row.salary_period,
          source: row.salary_source,
        }
      : null,
    pay_checked: hasPay || row.detail_status !== "pending",
  };
}

/** Number of earlier postings each given posting repeats (length of its repost_of_id chain). */
async function repostCounts(rd: Reader, ids: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (ids.length === 0) return out;
  const rows = await rd.all<{ root: number; n: number }>(
    `WITH RECURSIVE chain(root, id) AS (
       SELECT id, repost_of_id FROM postings WHERE id IN (SELECT value FROM json_each(?1)) AND repost_of_id IS NOT NULL
       UNION
       SELECT chain.root, x.repost_of_id FROM chain JOIN postings x ON x.id = chain.id WHERE x.repost_of_id IS NOT NULL
     )
     SELECT root, COUNT(*) AS n FROM chain GROUP BY root`,
    JSON.stringify(ids),
  );
  for (const r of rows) out.set(r.root, r.n);
  return out;
}

interface CompanyRow {
  id: number;
  slug: string;
  name: string;
  domain: string | null;
  ats: "greenhouse" | "lever" | "ashby";
  open_count: number;
  added_at: string;
  first_ok_at: string | null;
  last_ok_at: string | null;
  last_status: string | null;
}
const COMPANY_COLS =
  "id, slug, name, domain, ats, open_count, added_at, first_ok_at, last_ok_at, last_status";

async function companyBySlug(rd: Reader, slug: string): Promise<CompanyRow> {
  const row = await rd.first<CompanyRow>(
    `SELECT ${COMPANY_COLS} FROM companies WHERE slug = ?1 LIMIT 1`,
    slug,
  );
  if (!row) throw new HttpError("not_found", "Company not found", 404);
  return row;
}

const MARKET_COLS = `day, open_count, opened, closed, median_days_open, salary_p25, salary_p50, salary_p75,
  salary_n, pct_with_salary`;

const round1 = (n: number): number => Math.round(n * 10) / 10;

/* ───────────── routes ───────────── */

export function registerReadRoutes(app: Hono<AppBindings>, deps: ReadDeps = {}): void {
  const cached = makeCached(deps);

  /* pulse */
  app.get("/v1/pulse", cached(TTL_ROLLUP), async (c) => {
    const rd = c.var.reader;
    const meta = await rd.all<{ key: string; value: string }>(
      "SELECT key, value FROM meta WHERE key IN ('rollup_day', 'pulse_movers')",
    );
    const asOf = meta.find((m) => m.key === "rollup_day")?.value ?? null;
    const body: Pulse = {
      as_of: asOf,
      market: null,
      week: { days: 7, opened: 0, closed: 0 },
      longest_open: [],
      hiring: [],
      slowing: [],
      pay_transparency: {
        states: [...PAY_TRANSPARENCY_STATES],
        open_count: 0,
        pct_with_salary: null,
      },
    };
    if (asOf) {
      const from = dayKey(new Date(Date.parse(`${asOf}T00:00:00Z`) - 6 * DAY_MS));
      const week = await rd.all<MarketDaily>(
        `SELECT ${MARKET_COLS} FROM market_daily
         WHERE dimension = 'all' AND key = '' AND day >= ?1 AND day <= ?2 ORDER BY day`,
        from,
        asOf,
      );
      body.market = week.find((r) => r.day === asOf) ?? null;
      body.week.opened = week.reduce((s, r) => s + r.opened, 0);
      body.week.closed = week.reduce((s, r) => s + r.closed, 0);

      // Each state's share covers its checked postings; states are weighted by their open postings.
      const states = [...PAY_TRANSPARENCY_STATES];
      const pay = await rd.first<{ open_count: number | null; weighted: number | null }>(
        `SELECT SUM(open_count) AS open_count, SUM(open_count * pct_with_salary) AS weighted
         FROM market_daily WHERE dimension = 'state' AND day = ?1 AND pct_with_salary IS NOT NULL AND key IN (${states.map((_, i) => `?${i + 2}`).join(",")})`,
        asOf,
        ...states,
      );
      if (pay?.open_count) {
        body.pay_transparency.open_count = pay.open_count;
        body.pay_transparency.pct_with_salary = round1((pay.weighted ?? 0) / pay.open_count);
      }
    }
    const movers = meta.find((m) => m.key === "pulse_movers")?.value;
    if (movers) {
      try {
        const parsed = z
          .object({
            hiring: z.array(PulseMoverSchema).nullable(),
            slowing: z.array(PulseMoverSchema).nullable(),
          })
          .parse(JSON.parse(movers));
        body.hiring = parsed.hiring ?? [];
        body.slowing = parsed.slowing ?? [];
      } catch {
        /* a malformed movers row is skipped, not fatal */
      }
    }
    // Longest open: the expression index on open postings, no sort, no scan. At most PULSE_PER_COMPANY per
    // company so one employer with many old postings cannot fill the list: walk the index in small keyset
    // pages (oldest first) and keep the first rows that pass, for a bounded number of pages.
    type Longest = {
      id: number;
      title: string;
      first_seen_at: string;
      start_at: string;
      slug: string;
      name: string;
    };
    const longest: Longest[] = [];
    const perCompany = new Map<string, number>();
    let after: { start: string; id: number } | null = null;
    for (let page = 0; page < LONGEST_MAX_PAGES && longest.length < LONGEST_LIMIT; page++) {
      const rows: Longest[] = await rd.all<Longest>(
        `SELECT p.id, p.title, p.first_seen_at, ${START_EXPR} AS start_at, c.slug, c.name
         FROM postings p JOIN companies c ON c.id = p.company_id
         WHERE p.closed_at IS NULL AND ${START_EXPR} IS NOT NULL AND c.retired_at IS NULL
           ${after ? `AND (${START_EXPR} > ?1 OR (${START_EXPR} = ?1 AND p.id > ?2))` : ""}
         ORDER BY ${START_EXPR} ASC, p.id ASC LIMIT ${LONGEST_PAGE}`,
        ...(after ? [after.start, after.id] : []),
      );
      for (const r of rows) {
        const n = perCompany.get(r.slug) ?? 0;
        if (n >= LONGEST_PER_COMPANY || longest.length >= LONGEST_LIMIT) continue;
        perCompany.set(r.slug, n + 1);
        longest.push(r);
      }
      const last = rows[rows.length - 1];
      if (rows.length < LONGEST_PAGE || !last) break;
      after = { start: last.start_at, id: last.id };
    }
    const today = now().toISOString();
    const reposts = await repostCounts(
      rd,
      longest.map((r) => r.id),
    );
    body.longest_open = longest.map((r) => ({
      id: r.id,
      title: r.title,
      company_slug: r.slug,
      company_name: r.name,
      first_seen_at: r.first_seen_at,
      days_open: daysBetween(r.start_at, today),
      repost_count: reposts.get(r.id) ?? 0,
    }));
    return c.json(body);
  });

  /* companies list */
  app.get("/v1/companies", cached(TTL_LIVE, ["q", "cursor"]), async (c) => {
    const rd = c.var.reader;
    const q = parse(CompaniesQuerySchema, c.req.query());
    const where = ["retired_at IS NULL"];
    const args: unknown[] = [];
    if (q.q) {
      args.push(q.q.toLowerCase());
      where.push(`(instr(lower(name), ?${args.length}) > 0 OR instr(slug, ?${args.length}) > 0)`);
    }
    if (q.cursor) {
      const [name, id] = decodeCursor("c", q.cursor);
      args.push(name, id);
      const n = args.length;
      where.push(
        `(name COLLATE NOCASE > ?${n - 1} OR (name COLLATE NOCASE = ?${n - 1} AND id > ?${n}))`,
      );
    }
    const rows = await rd.all<CompanyRow>(
      `SELECT ${COMPANY_COLS} FROM companies WHERE ${where.join(" AND ")}
       ORDER BY name COLLATE NOCASE, id LIMIT ${PAGE_SIZE + 1}`,
      ...args,
    );
    const page = rows.slice(0, PAGE_SIZE);
    const last = page[page.length - 1];
    const body: CompaniesPage = {
      items: page.map((r) => ({
        slug: r.slug,
        name: r.name,
        domain: r.domain,
        ats: r.ats,
        open_count: r.open_count,
      })),
      next_cursor: rows.length > PAGE_SIZE && last ? encodeCursor("c", [last.name, last.id]) : null,
    };
    return c.json(body);
  });

  /* company detail */
  app.get("/v1/companies/:slug", cached(TTL_ROLLUP), async (c) => {
    const rd = c.var.reader;
    const company = await companyBySlug(rd, parseSlug(c));
    const series = await rd.all<CompanyDaily>(
      `SELECT day, open_count, opened, closed, reposted, median_days_open, pct_with_salary
       FROM company_daily WHERE company_id = ?1 AND day > ?2 ORDER BY day`,
      company.id,
      daysAgo(COMPANY_SERIES_DAYS),
    );
    const latest = await rd.first<{ salary_by_role_json: string | null }>(
      `SELECT salary_by_role_json FROM company_daily WHERE company_id = ?1 ORDER BY day DESC LIMIT 1`,
      company.id,
    );
    let salaryByRole: CompanyDetail["salary_by_role"] = [];
    if (latest?.salary_by_role_json) {
      try {
        salaryByRole = z
          .array(CompanySalaryByRoleSchema)
          .parse(JSON.parse(latest.salary_by_role_json));
      } catch {
        /* skip a malformed rollup cell */
      }
    }
    const body: CompanyDetail = {
      company: {
        slug: company.slug,
        name: company.name,
        domain: company.domain,
        ats: company.ats,
        open_count: company.open_count,
        last_ok_at: company.last_ok_at,
        last_status: company.last_status,
        tracked_since: company.first_ok_at ?? company.added_at,
      },
      series,
      salary_by_role: salaryByRole,
      feed_url: `/v1/feeds/companies/${company.slug}.atom`,
    };
    return c.json(body);
  });

  /* company postings */
  app.get(
    "/v1/companies/:slug/postings",
    cached(TTL_LIVE, ["status", "age", "cursor"]),
    async (c) => {
      const rd = c.var.reader;
      const q = parse(CompanyPostingsQuerySchema, c.req.query());
      const company = await companyBySlug(rd, parseSlug(c));
      let rows: (PostingRow & { sort_key: string })[];
      let overYear: number | null = null;
      if (q.status === "open") {
        // Oldest start first; postings with no known start sort last. Keyset on (sort_key, id).
        const after = q.cursor ? decodeCursor("o", q.cursor) : null;
        // Open 365 days or more = started before the day 364 days ago.
        const yearAgo = daysAgo(364);
        const age = q.age ? `AND sort_key ${q.age === "over_year" ? "<" : ">="} ?4` : "";
        rows = await rd.all(
          `SELECT * FROM (
           SELECT ${POSTING_COLS}, coalesce(${START_EXPR}, '9999') AS sort_key
           FROM postings WHERE company_id = ?1 AND closed_at IS NULL
         ) WHERE (?2 IS NULL OR sort_key > ?2 OR (sort_key = ?2 AND id > ?3)) ${age}
         ORDER BY sort_key, id LIMIT ${PAGE_SIZE + 1}`,
          company.id,
          after?.[0] ?? null,
          after?.[1] ?? 0,
          ...(q.age ? [yearAgo] : []),
        );
        if (q.age === "under_year" && !after) {
          const r = await rd.first<{ n: number }>(
            `SELECT COUNT(*) AS n FROM postings WHERE company_id = ?1 AND closed_at IS NULL AND ${START_EXPR} < ?2`,
            company.id,
            yearAgo,
          );
          overYear = r?.n ?? 0;
        }
      } else {
        const after = q.cursor ? decodeCursor("x", q.cursor) : null;
        rows = await rd.all(
          `SELECT ${POSTING_COLS}, closed_at AS sort_key FROM postings
         WHERE company_id = ?1 AND closed_at IS NOT NULL
           AND (?2 IS NULL OR closed_at < ?2 OR (closed_at = ?2 AND id < ?3))
         ORDER BY closed_at DESC, id DESC LIMIT ${PAGE_SIZE + 1}`,
          company.id,
          after?.[0] ?? null,
          after?.[1] ?? 0,
        );
      }
      const page = rows.slice(0, PAGE_SIZE);
      const counts = await repostCounts(
        rd,
        page.map((r) => r.id),
      );
      const last = page[page.length - 1];
      const body: CompanyPostingsPage = {
        items: page.map((r) => summarize(r, counts.get(r.id) ?? 0)),
        next_cursor:
          rows.length > PAGE_SIZE && last
            ? encodeCursor(q.status === "open" ? "o" : "x", [last.sort_key, last.id])
            : null,
        over_year_count: overYear,
      };
      return c.json(body);
    },
  );

  /* posting detail */
  app.get("/v1/postings/:id", cached(TTL_LIVE), async (c) => {
    const rd = c.var.reader;
    const postingId = parseId(c);
    const row = await rd.first<
      PostingRow & {
        employment_type: string | null;
        missing_since: string | null;
        company_slug: string;
        company_name: string;
      }
    >(
      `SELECT x.*, c.slug AS company_slug, c.name AS company_name
       FROM (SELECT ${POSTING_COLS}, company_id, employment_type, missing_since FROM postings WHERE id = ?1) x
       JOIN companies c ON c.id = x.company_id LIMIT 1`,
      postingId,
    );
    if (!row) throw new HttpError("not_found", "Posting not found", 404);

    const events = await rd.all<{ kind: string; at: string; detail_json: string | null }>(
      "SELECT kind, at, detail_json FROM posting_events WHERE posting_id = ?1 ORDER BY at, id",
      postingId,
    );
    const chain = await rd.all<{
      id: number;
      first_seen_at: string;
      closed_at: string | null;
      rel: "up" | "self" | "down";
    }>(
      `WITH RECURSIVE
         up(id, prev) AS (
           SELECT id, repost_of_id FROM postings WHERE id = ?1
           UNION ALL SELECT p.id, p.repost_of_id FROM up JOIN postings p ON p.id = up.prev
         ),
         down(id) AS (
           SELECT id FROM postings WHERE repost_of_id = ?1
           UNION ALL SELECT p.id FROM down JOIN postings p ON p.repost_of_id = down.id
         )
       SELECT p.id, p.first_seen_at, p.closed_at,
         CASE WHEN p.id = ?1 THEN 'self' WHEN p.id IN (SELECT id FROM down) THEN 'down' ELSE 'up' END AS rel
       FROM postings p WHERE p.id IN (SELECT id FROM up UNION SELECT id FROM down)
       ORDER BY p.first_seen_at, p.id`,
      postingId,
    );
    const repostCount = chain.filter((l) => l.rel === "up").length;
    const body: PostingDetail = {
      posting: {
        ...summarize(row, repostCount),
        company_slug: row.company_slug,
        company_name: row.company_name,
        employment_type: row.employment_type,
        missing_since: row.missing_since,
      },
      events: events.map((e) => ({
        kind: e.kind as PostingDetail["events"][number]["kind"],
        at: e.at,
        detail: parseDetail(e.detail_json),
      })),
      repost_chain:
        chain.length > 1
          ? chain.map((l) => ({ id: l.id, first_seen_at: l.first_seen_at, closed_at: l.closed_at }))
          : [],
    };
    return c.json(body);
  });

  /* explore */
  app.get("/v1/explore", cached(TTL_ROLLUP, ["role", "state", "remote"]), async (c) => {
    const rd = c.var.reader;
    const q = parse(ExploreQuerySchema, c.req.query());
    const given = [q.role, q.state, q.remote].filter((v) => v !== undefined).length;
    if (given > 1)
      throw new HttpError(
        "bad_request",
        "Use one filter at a time: role, state or remote (combinations are not supported yet)",
        400,
      );
    let dimension: Explore["dimension"] = "all";
    let key = "";
    if (q.role) [dimension, key] = ["role", q.role];
    else if (q.state) [dimension, key] = ["state", q.state];
    else if (q.remote) [dimension, key] = ["remote", q.remote === "true" ? "remote" : "not_remote"];
    const series = await rd.all<MarketDaily>(
      `SELECT ${MARKET_COLS} FROM market_daily
       WHERE dimension = ?1 AND key = ?2 AND day > ?3 ORDER BY day`,
      dimension,
      key,
      daysAgo(EXPLORE_SERIES_DAYS),
    );
    const body: Explore = { dimension, key, series, current: series[series.length - 1] ?? null };
    return c.json(body);
  });

  /* leaderboards: one meta row written by the rollup */
  app.get("/v1/leaderboards", cached(TTL_ROLLUP), async (c) => {
    const row = await c.var.reader.first<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'leaderboards'",
    );
    const body = Object.fromEntries(
      LEADERBOARD_KEYS.map((k) => [k, { label: LEADERBOARD_LABELS[k], items: [] }]),
    ) as unknown as Leaderboards;
    body.as_of = null;
    if (row) {
      try {
        const stored = StoredLeaderboardsSchema.parse(JSON.parse(row.value));
        body.as_of = stored.as_of;
        for (const k of LEADERBOARD_KEYS) body[k].items = stored[k] ?? [];
      } catch {
        /* a malformed row reads as empty lists, not an error */
      }
    }
    return c.json(body);
  });

  /* pay checker: latest market_daily row for the role and/or state, plus picker options */
  app.get("/v1/pay", cached(TTL_ROLLUP, ["role", "state"]), async (c) => {
    const rd = c.var.reader;
    const q = parse(PayQuerySchema, c.req.query());
    const [dimension, key] =
      q.role && q.state
        ? ["role_state", `${q.role}|${q.state}`]
        : q.role
          ? ["role", q.role]
          : q.state
            ? ["state", q.state]
            : ["all", ""];
    const [latest, opts] = await Promise.all([
      rd.first<MarketDaily>(
        `SELECT ${MARKET_COLS} FROM market_daily WHERE dimension = ?1 AND key = ?2 ORDER BY day DESC LIMIT 1`,
        dimension,
        key,
      ),
      rd.first<{ value: string }>("SELECT value FROM meta WHERE key = 'pay_options'"),
    ]);
    const options: Pay["options"] = { roles: [], states: [] };
    if (opts) {
      try {
        const parsed = z
          .object({ roles: z.array(z.string()).nullable(), states: z.array(z.string()).nullable() })
          .parse(JSON.parse(opts.value));
        options.roles = parsed.roles ?? [];
        options.states = parsed.states ?? [];
      } catch {
        /* skipped */
      }
    }
    // No stored options yet (the first hours after a deploy): list the keys of the latest rolled-up day.
    if (options.roles.length === 0 && options.states.length === 0) {
      const keys = await rd.all<{ dimension: string; key: string }>(
        `SELECT dimension, key FROM market_daily
         WHERE dimension IN ('role', 'state')
           AND day = (SELECT value FROM meta WHERE key = 'rollup_day') ORDER BY key`,
      );
      options.roles = keys.filter((k) => k.dimension === "role").map((k) => k.key);
      options.states = keys.filter((k) => k.dimension === "state").map((k) => k.key);
    }
    const enough = !!latest && latest.salary_n >= MIN_MARKET_SALARY_N;
    const body: Pay = {
      role: q.role ?? null,
      state: q.state ?? null,
      day: latest?.day ?? null,
      salary_p25: enough ? latest.salary_p25 : null,
      salary_p50: enough ? latest.salary_p50 : null,
      salary_p75: enough ? latest.salary_p75 : null,
      salary_n: latest?.salary_n ?? 0,
      pct_with_salary: latest?.pct_with_salary ?? null,
      open_count: latest?.open_count ?? 0,
      options,
    };
    return c.json(body);
  });

  /* recent feed: one meta row written by the hourly dispatch cron */
  app.get("/v1/recent", cached(TTL_LIVE), async (c) => {
    const row = await c.var.reader.first<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'recent_feed'",
    );
    let body: Recent = { as_of: null, opened: [], closed: [] };
    if (row) {
      try {
        body = RecentSchema.parse(JSON.parse(row.value));
      } catch {
        /* a malformed row reads as an empty feed */
      }
    }
    return c.json(body);
  });

  /* Atom feed */
  app.get("/v1/feeds/companies/:file", cached(TTL_LIVE), async (c) => {
    const rd = c.var.reader;
    const file = c.req.param("file");
    if (!file.endsWith(".atom")) throw new HttpError("not_found", "Not found", 404);
    const slug = check(SlugParamSchema, file.slice(0, -".atom".length), "Invalid company slug");
    const company = await companyBySlug(rd, slug);
    const events = await rd.all<{
      id: number;
      posting_id: number;
      kind: string;
      at: string;
      detail_json: string | null;
    }>(
      `SELECT id, posting_id, kind, at, detail_json FROM posting_events
       WHERE posting_id IN (SELECT id FROM postings WHERE company_id = ?1)
         AND kind IN ('opened', 'closed', 'reposted')
       ORDER BY at DESC, id DESC LIMIT ${FEED_ENTRIES}`,
      company.id,
    );
    const titles = new Map<number, { title: string; location: string | null }>();
    if (events.length) {
      const rows = await rd.all<{ id: number; title: string; location_raw: string | null }>(
        "SELECT id, title, location_raw FROM postings WHERE id IN (SELECT value FROM json_each(?1))",
        JSON.stringify([...new Set(events.map((e) => e.posting_id))]),
      );
      for (const r of rows) titles.set(r.id, { title: r.title, location: r.location_raw });
    }
    const origin = new URL(c.req.url).origin;
    const verb: Record<string, string> = {
      opened: "Opened",
      closed: "Closed",
      reposted: "Reposted",
    };
    const xml = renderAtom({
      id: `tag:tlda.app,2026:company/${company.slug}`,
      title: `${company.name} postings on tl;da`,
      updated: events[0]?.at ?? company.last_ok_at ?? company.added_at,
      selfLink: `${origin}/v1/feeds/companies/${company.slug}.atom`,
      alternateLink: `${origin}/company/${company.slug}`,
      entries: events.map((e) => {
        const p = titles.get(e.posting_id);
        const detail = parseDetail(e.detail_json) as { days_since_close?: number } | null;
        const facts = [p?.location ?? null];
        if (e.kind === "reposted" && typeof detail?.days_since_close === "number")
          facts.push(`reposted ${detail.days_since_close} days after the earlier posting closed`);
        return {
          id: `tag:tlda.app,2026:posting/${e.posting_id}/event/${e.id}`,
          title: `${verb[e.kind] ?? e.kind}: ${p?.title ?? `posting ${e.posting_id}`}`,
          updated: e.at,
          link: `${origin}/posting/${e.posting_id}`,
          summary: facts.filter(Boolean).join(" · ") || verb[e.kind] || e.kind,
        };
      }),
    });
    return c.body(xml, 200, { "content-type": "application/atom+xml; charset=utf-8" });
  });
}

function parseSlug(c: Ctx): string {
  return check(SlugParamSchema, c.req.param("slug"), "Invalid company slug");
}

function parseId(c: Ctx): number {
  return check(IdParamSchema, c.req.param("id"), "Invalid posting id");
}

function parseDetail(json: string | null): unknown {
  if (!json) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}
