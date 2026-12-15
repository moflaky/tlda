import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  LEADERBOARD_KEYS,
  LeaderboardsSchema,
  PaySchema,
  RECENT_FEED_SIZE,
  RecentSchema,
} from "@tlda/shared";
import { createApp } from "../src/index";
import { LEADERBOARDS_SQL, rollup } from "../src/cron";
import { runDispatchCron } from "../src/crawl/dispatch";
import { CLOSED_SQL, OPENED_SQL, refreshRecentFeed } from "../src/read/recent";
import { setClock } from "../src/lib/clock";
import { AFTER, API_NOW, DAY, seedMarket } from "./helpers/market";
import { createTestDb, testEnv } from "./helpers/db";

const { db, dispose } = createTestDb();
const env = testEnv(db);
afterAll(() => dispose());
afterEach(() => setClock());

const M = 1_000_000;
const rows = async <T = Record<string, unknown>>(sql: string, ...p: unknown[]) =>
  (
    await db
      .prepare(sql)
      .bind(...p)
      .all<T>()
  ).results;
const metaJson = async (k: string) =>
  JSON.parse((await rows<{ value: string }>("SELECT value FROM meta WHERE key = ?", k))[0]!.value);
const app = () => createApp({ cache: null, limiter: null });
const get = async (path: string) => {
  const res = await app().request(path, {}, env);
  return { res, body: (await res.json()) as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const ids = (list: { id: number }[]) => list.map((i) => i.id);

beforeEach(async () => {
  await seedMarket(db);
  setClock(API_NOW);
});

describe("0005 migration", () => {
  it("accepts the role_state dimension and still rejects unknown ones", async () => {
    const ins = (d: string) =>
      db.exec(
        `INSERT INTO market_daily (day, dimension, key, open_count, opened, closed, salary_n) VALUES ('2026-01-01', '${d}', 'x', 0, 0, 0, 0)`,
      );
    await ins("role_state");
    await expect(ins("city")).rejects.toThrow();
    await db.exec("DELETE FROM market_daily");
  });
});

describe("role_state rollup", () => {
  it("writes '<role>|<STATE>' rows and publishes percentiles only from 5 ranges", async () => {
    // Three more software|CA ranges so the combination reaches n = 6.
    for (let i = 0; i < 3; i++)
      await db
        .prepare(
          `INSERT INTO postings (company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at, role, state, remote, salary_min, salary_max, salary_currency, salary_period, salary_source)
           VALUES (2, ?, 'T', 't', 'u', 'h', '2026-12-05T00:00:00.000Z', 'software', 'CA', 0, ?, ?, 'USD', 'year', 'structured')`,
        )
        .bind(`x${i}`, (20 + i) * M, (30 + i) * M)
        .run();
    await rollup(env, new Date(AFTER));
    const one = (k: string) =>
      rows(
        "SELECT * FROM market_daily WHERE dimension = 'role_state' AND key = ? AND day = ?",
        k,
        DAY,
      ).then((r) => r[0]);
    // software|CA open on DAY with a range: 1 (mid 11M), 2 (9M), 7 (10M), plus 25M, 26M, 27M -> sorted 9, 10, 11, 25, 26, 27
    expect(await one("software|CA")).toMatchObject({
      open_count: 6,
      salary_n: 6,
      salary_p25: 10 * M, // rank (6+3)/4 = 2
      salary_p50: 18 * M, // mean of ranks 3 and 4 (11M, 25M)
      salary_p75: 26 * M, // rank (18+3)/4 = 5
    });
    expect(await one("software|NY")).toMatchObject({
      salary_n: 3,
      salary_p25: null,
      salary_p50: null,
      salary_p75: null,
    });
    expect(await one("design|CA")).toMatchObject({ open_count: 1 });
  });

  it("is idempotent and only writes well-formed keys for postings with both a role and a state", async () => {
    await rollup(env, new Date(AFTER));
    const first = await rows("SELECT * FROM market_daily ORDER BY dimension, key");
    await rollup(env, new Date(AFTER));
    expect(await rows("SELECT * FROM market_daily ORDER BY dimension, key")).toEqual(first);
    const keys = (
      await rows<{ key: string }>("SELECT key FROM market_daily WHERE dimension = 'role_state'")
    ).map((r) => r.key);
    expect(keys.sort()).toEqual(["design|CA", "sales|NY", "software|CA", "software|NY"]);
  });

  it("writes meta.pay_options with the roles and states that have rows on the day", async () => {
    await rollup(env, new Date(AFTER));
    expect(await metaJson("pay_options")).toEqual({
      as_of: DAY,
      roles: ["design", "sales", "software"],
      states: ["CA", "NY"],
    });
  });
});

describe("leaderboards rollup", () => {
  it("ranks the hand-computed fixture", async () => {
    await rollup(env, new Date(AFTER));
    expect(await metaJson("leaderboards")).toEqual({
      as_of: DAY,
      most_open: [
        { slug: "acme", name: "Acme", value: 6, n: 6 },
        { slug: "bolt", name: "Bolt", value: 3, n: 3 },
      ],
      longest_median: [{ slug: "acme", name: "Acme", value: 5, n: 6 }], // bolt has 3 open < 5
      most_reposted: [{ slug: "acme", name: "Acme", value: 1, n: 6 }],
      pay_transparency: [], // nobody has 10 open
      fastest_hiring: [], // net 0 for both
    });
  });

  it("applies thresholds, the 30-day window, ordering, the top-10 cap and skips retired companies", async () => {
    await db.exec("DELETE FROM company_daily");
    await db.exec("PRAGMA foreign_keys = OFF");
    await db.exec("DELETE FROM companies");
    await db.exec("PRAGMA foreign_keys = ON");
    const ins = db.prepare(
      "INSERT INTO companies (id, slug, name, ats, board_token, added_at, retired_at) VALUES (?, ?, ?, 'lever', ?, '2026-01-01', ?)",
    );
    const cd = db.prepare(
      `INSERT INTO company_daily (company_id, day, open_count, opened, closed, reposted, median_days_open, pct_with_salary)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (let i = 1; i <= 13; i++) {
      await ins
        .bind(i, `c${String(i).padStart(2, "0")}`, `C${i}`, `c${i}`, i === 13 ? "2026-06-01" : null)
        .run();
      await cd.bind(i, DAY, 10 + i, i, 0, i % 2, i === 1 ? null : i * 2, i * 5).run();
      // 31 days back: outside the 30-day window, must not count
      await cd.bind(i, "2026-11-09", 5, 100, 0, 100, 1, 1).run();
    }
    await db.prepare(LEADERBOARDS_SQL).bind(DAY).run();
    const lb = await metaJson("leaderboards");
    const slugs = (l: { slug: string }[]) => l.map((r) => r.slug);
    expect(slugs(lb.most_open)).toEqual([
      "c12",
      "c11",
      "c10",
      "c09",
      "c08",
      "c07",
      "c06",
      "c05",
      "c04",
      "c03",
    ]);
    expect(lb.most_open[0]).toEqual({ slug: "c12", name: "C12", value: 22, n: 22 });
    expect(lb.longest_median[0]).toMatchObject({ slug: "c12", value: 24 });
    expect(slugs(lb.longest_median)).not.toContain("c01"); // null median
    expect(lb.pay_transparency[0]).toMatchObject({ slug: "c12", value: 60 });
    // odd i reposted once; the 100 reposted 31 days ago is outside the window; ties by slug
    expect(slugs(lb.most_reposted)).toEqual(["c01", "c03", "c05", "c07", "c09", "c11"]);
    expect(lb.fastest_hiring[0]).toMatchObject({ slug: "c12", value: 12, n: 22 });
    expect(lb.fastest_hiring).toHaveLength(10);
  });

  it("probes company_daily by primary key instead of scanning its history", async () => {
    const plan = await rows<{ detail: string }>(
      `EXPLAIN QUERY PLAN SELECT c.slug FROM companies c CROSS JOIN company_daily d ON d.company_id = c.id AND d.day = '2026-12-10' WHERE c.retired_at IS NULL`,
    );
    expect(plan.map((p) => p.detail).join("\n")).toMatch(
      /SEARCH d USING PRIMARY KEY \(company_id=\? AND day=\?\)/,
    );
  });
});

describe("GET /v1/leaderboards", () => {
  it("is a valid set of empty, labelled lists before the first rollup", async () => {
    const { res, body } = await get("/v1/leaderboards");
    expect(res.status).toBe(200);
    const lb = LeaderboardsSchema.parse(body);
    expect(lb.as_of).toBeNull();
    for (const k of LEADERBOARD_KEYS) {
      expect(lb[k].items).toEqual([]);
      expect(lb[k].label.length).toBeGreaterThan(0);
    }
  });

  it("returns the rolled-up lists with labels", async () => {
    await rollup(env, new Date(AFTER));
    const lb = LeaderboardsSchema.parse((await get("/v1/leaderboards")).body);
    expect(lb.as_of).toBe(DAY);
    expect(lb.most_open.items[0]).toEqual({ slug: "acme", name: "Acme", value: 6, n: 6 });
    expect(lb.most_open.label).toBe("Most open roles");
    expect(lb.pay_transparency.items).toEqual([]);
  });

  it("treats a malformed row as empty lists", async () => {
    await db.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('leaderboards', '{nope')");
    const { res, body } = await get("/v1/leaderboards");
    expect(res.status).toBe(200);
    expect(body.most_open.items).toEqual([]);
  });
});

describe("GET /v1/pay", () => {
  beforeEach(async () => {
    await rollup(env, new Date(AFTER));
  });

  it("returns the whole market with neither filter, with picker options", async () => {
    const pay = PaySchema.parse((await get("/v1/pay")).body);
    expect(pay).toMatchObject({
      role: null,
      state: null,
      day: DAY,
      open_count: 9,
      salary_n: 6,
      salary_p25: 7 * M,
      salary_p50: 9.5 * M,
      salary_p75: 11 * M,
      pct_with_salary: 66.7,
      options: { roles: ["design", "sales", "software"], states: ["CA", "NY"] },
    });
  });

  it("answers role alone, state alone (any case) and both", async () => {
    expect((await get("/v1/pay?role=software")).body).toMatchObject({
      role: "software",
      state: null,
      salary_n: 6,
    });
    expect((await get("/v1/pay?state=ny")).body).toMatchObject({
      role: null,
      state: "NY",
      open_count: 4,
    });
    expect((await get("/v1/pay?role=software&state=CA")).body).toMatchObject({
      role: "software",
      state: "CA",
      day: DAY,
      open_count: 3,
      salary_n: 3,
    });
  });

  it("returns null percentiles under 5 ranges but still the sample size", async () => {
    expect((await get("/v1/pay?role=software&state=NY")).body).toMatchObject({
      salary_n: 3,
      salary_p25: null,
      salary_p50: null,
      salary_p75: null,
    });
  });

  it("answers a combination with no rows as a valid empty result", async () => {
    const { res, body } = await get("/v1/pay?role=legal&state=WY");
    expect(res.status).toBe(200);
    expect(PaySchema.parse(body)).toMatchObject({
      day: null,
      salary_n: 0,
      open_count: 0,
      salary_p50: null,
      pct_with_salary: null,
    });
    expect(body.options.states).toEqual(["CA", "NY"]);
  });

  it("rejects an unknown role or a malformed state", async () => {
    expect((await get("/v1/pay?role=wizard")).res.status).toBe(400);
    expect((await get("/v1/pay?state=California")).res.status).toBe(400);
  });

  it("leaves /v1/explore unchanged", async () => {
    expect((await get("/v1/explore?role=software&state=CA")).res.status).toBe(400);
    expect((await get("/v1/explore?role=design")).body.dimension).toBe("role");
  });
});

describe("recent feed", () => {
  it("lists non-baseline opens and closes, newest first, with days open on closes", async () => {
    await refreshRecentFeed(env, new Date(API_NOW));
    const stored = await metaJson("recent_feed");
    expect(stored.as_of).toBe(API_NOW);
    // 4 and 5 are baseline and never listed; ties at the same instant go by id descending
    expect(ids(stored.opened)).toEqual([9, 7, 3, 12, 11, 10, 2, 6, 8, 1]);
    expect(stored.opened[0]).toEqual({
      id: 9,
      title: "Future Engineer",
      company_slug: "acme",
      company_name: "Acme",
      at: "2026-12-11T00:10:00.000Z",
    });
    expect(stored.closed).toEqual([
      {
        id: 6,
        title: "Backend Engineer II",
        company_slug: "acme",
        company_name: "Acme",
        at: "2026-12-10T05:00:00.000Z",
        days_open: 8,
      },
      {
        id: 8,
        title: "Old Engineer",
        company_slug: "acme",
        company_name: "Acme",
        at: "2026-12-09T05:00:00.000Z",
        days_open: 8,
      },
    ]);
  });

  it("caps each side at 25, newest first", async () => {
    for (let i = 0; i < 40; i++)
      await db
        .prepare(
          `INSERT INTO postings (id, company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at, closed_at)
           VALUES (?, 1, ?, 'T', 't', 'u', 'h', ?, ?)`,
        )
        .bind(
          100 + i,
          `m${i}`,
          `2026-12-0${1 + (i % 9)}T10:00:00.000Z`,
          `2026-12-0${1 + (i % 9)}T12:00:00.000Z`,
        )
        .run();
    await refreshRecentFeed(env, new Date(API_NOW));
    const stored = await metaJson("recent_feed");
    expect(stored.opened).toHaveLength(RECENT_FEED_SIZE);
    expect(stored.closed).toHaveLength(RECENT_FEED_SIZE);
    const at = stored.opened.map((i: { at: string }) => i.at);
    expect(at).toEqual([...at].sort().reverse());
  });

  it("seeks the two partial indexes: no table scan, no sort", async () => {
    for (const sql of [OPENED_SQL, CLOSED_SQL]) {
      const plan = (await rows<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`))
        .map((p) => p.detail)
        .join("\n");
      expect(plan).toMatch(
        /(SCAN|SEARCH) postings USING INDEX idx_postings_recent_(opened|closed)/,
      );
      expect(plan).not.toMatch(/SCAN (c|companies)\b/);
      expect(plan).not.toMatch(/TEMP B-TREE/);
    }
  });

  it("is written by the hourly dispatch cron, even when there is nothing to dispatch", async () => {
    await db.exec("PRAGMA foreign_keys = OFF");
    await db.exec("DELETE FROM companies");
    await db.exec("PRAGMA foreign_keys = ON");
    setClock("2026-12-11T05:05:00.000Z");
    await runDispatchCron(env);
    expect((await metaJson("recent_feed")).as_of).toBe("2026-12-11T05:05:00.000Z");
  });

  it("never lets a feed failure break dispatch", async () => {
    const broken = testEnv({
      ...db,
      prepare: (sql: string) => {
        if (sql.includes("FROM postings")) throw new Error("boom");
        return db.prepare(sql);
      },
    } as unknown as D1Database);
    await expect(runDispatchCron(broken)).resolves.toBeDefined();
  });
});

describe("GET /v1/recent", () => {
  it("is an empty feed before the first dispatch", async () => {
    const { res, body } = await get("/v1/recent");
    expect(res.status).toBe(200);
    expect(RecentSchema.parse(body)).toEqual({ as_of: null, opened: [], closed: [] });
  });

  it("serves meta.recent_feed without querying postings", async () => {
    await refreshRecentFeed(env, new Date(API_NOW));
    const seen: string[] = [];
    const spy = testEnv({
      ...db,
      prepare: (sql: string) => (seen.push(sql), db.prepare(sql)),
    } as unknown as D1Database);
    const res = await app().request("/v1/recent", {}, spy);
    const body = RecentSchema.parse(await res.json());
    expect(body.opened.length).toBeGreaterThan(0);
    expect(body.closed[0]).toMatchObject({ id: 6, days_open: 8 });
    expect(seen.some((s) => /FROM postings/.test(s))).toBe(false);
  });

  it("treats a malformed row as an empty feed", async () => {
    await db.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('recent_feed', '[]')");
    expect((await get("/v1/recent")).body).toEqual({ as_of: null, opened: [], closed: [] });
  });
});
