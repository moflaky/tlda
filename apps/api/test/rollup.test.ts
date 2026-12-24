import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMPANY_DAILY_SQL, MARKET_DAILY_SQL, rollup, rollupDay } from "../src/cron";
import { LEADERBOARDS_SQL, MOVERS_SQL, OPEN_AGES_SELECT } from "../src/cron/rollup";
import { EVENT_SQL, postingStatements, runBatch } from "../src/crawl/writer";
import { setClock } from "../src/lib/clock";
import { AFTER, DAY, seedMarket } from "./helpers/market";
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

const meta = async (k: string) =>
  (await rows<{ value: string }>("SELECT value FROM meta WHERE key = ?", k))[0]?.value;
const clearPostings = async () => {
  await db.exec("PRAGMA foreign_keys = OFF");
  await db.exec("DELETE FROM posting_events");
  await db.exec("DELETE FROM postings");
  await db.exec("PRAGMA foreign_keys = ON");
};

beforeEach(async () => {
  await seedMarket(db);
});

describe("company_daily", () => {
  it("computes counts, median days open, pay share and pay by role (hand-computed fixture)", async () => {
    await rollup(env, new Date(AFTER));
    const got = await rows("SELECT * FROM company_daily ORDER BY company_id");
    expect(got).toEqual([
      {
        company_id: 1,
        day: DAY,
        open_count: 6, // 1,2,3,4,5,7; 6 closed that day, 8 closed before, 9 is after
        opened: 1, // 7 only: 4 and 5 are baseline
        closed: 1, // 6
        reposted: 1, // 7
        median_days_open: 5, // 0,2,5,10,20 (posting 4 has no known start; baseline 5 uses posted_at)
        pct_with_salary: 66.7, // 1,2,3,7 of 6
        salary_by_role_json: JSON.stringify([
          { role: "software", n: 4, low: 8 * M, median: 10.5 * M, high: 14 * M },
        ]),
      },
      {
        company_id: 2,
        day: DAY,
        open_count: 3,
        opened: 0,
        closed: 0,
        reposted: 0,
        median_days_open: 4,
        pct_with_salary: 66.7,
        salary_by_role_json: null, // software has n = 2 < 3
      },
    ]);
  });
});

describe("postings whose pay is not looked up yet", () => {
  const pct = async (from: string) =>
    (
      await rows<{ open_count: number; pct_with_salary: number | null }>(
        `SELECT open_count, pct_with_salary FROM ${from}`,
      )
    )[0];

  it("stay in the open count but leave the pay share", async () => {
    await db.exec("UPDATE postings SET detail_status = 'pending' WHERE id = 4");
    await rollup(env, new Date(AFTER));
    expect(await pct("company_daily WHERE company_id = 1")).toEqual({
      open_count: 6,
      pct_with_salary: 80, // 1,2,3,7 of the 5 checked
    });
    expect(await pct("market_daily WHERE dimension = 'all'")).toEqual({
      open_count: 9,
      pct_with_salary: 75, // 6 of 8
    });
  });

  it("give no share, not 0%, when none is checked", async () => {
    await db.exec("UPDATE postings SET detail_status = 'pending' WHERE role = 'design'");
    await rollup(env, new Date(AFTER));
    expect(await pct("market_daily WHERE dimension = 'role' AND key = 'design'")).toEqual({
      open_count: 2,
      pct_with_salary: null,
    });
  });

  it("count as checked once pay is known", async () => {
    await db.exec("UPDATE postings SET detail_status = 'pending' WHERE id = 1");
    await rollup(env, new Date(AFTER));
    expect(await pct("company_daily WHERE company_id = 1")).toMatchObject({
      pct_with_salary: 66.7,
    });
  });

  it("keep a company with fewer than 10 checked off the pay leaderboard", async () => {
    const add = async (from: number, to: number, status: string, pay: number | null) => {
      for (let i = from; i <= to; i++)
        await db
          .prepare(
            `INSERT INTO postings (id, company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at,
               detail_status, salary_min, salary_max, salary_currency)
             VALUES (?, 2, ?, 'T', 't', 'https://jobs.test/x', 'h', '2026-12-06T09:00:00.000Z', ?, ?, ?, 'USD')`,
          )
          .bind(i, `x${i}`, status, pay, pay)
          .run();
    };
    const slugs = async () =>
      (
        JSON.parse((await meta("leaderboards"))!) as { pay_transparency: { slug: string }[] }
      ).pay_transparency.map((r) => r.slug);
    await add(100, 105, "done", 9 * M); // bolt: 3 + 6 = 9 checked
    await add(200, 219, "pending", null); // 29 open
    await rollupDay(env, DAY);
    expect(await slugs()).toEqual([]);
    await add(106, 106, "done", 9 * M); // 10 checked
    await rollupDay(env, DAY);
    expect(await slugs()).toEqual(["bolt"]);
  });
});

describe("market_daily", () => {
  const key = (dimension: string, k: string) =>
    rows(
      "SELECT * FROM market_daily WHERE day = ? AND dimension = ? AND key = ?",
      DAY,
      dimension,
      k,
    ).then((r) => r[0]);

  beforeEach(async () => {
    await rollup(env, new Date(AFTER));
  });

  it("writes exactly the expected dimension rows", async () => {
    const keys = await rows<{ dimension: string; key: string }>(
      "SELECT dimension, key FROM market_daily ORDER BY dimension, key",
    );
    expect(keys.map((r) => `${r.dimension}:${r.key}`)).toEqual([
      "all:",
      "remote:not_remote",
      "remote:remote",
      "role:design",
      "role:sales",
      "role:software",
      "role_state:design|CA",
      "role_state:sales|NY",
      "role_state:software|CA",
      "role_state:software|NY",
      "state:CA",
      "state:NY",
    ]);
  });

  it("all: medians, nearest-rank percentiles over range midpoints, pay share", async () => {
    expect(await key("all", "")).toEqual({
      day: DAY,
      dimension: "all",
      key: "",
      open_count: 9,
      opened: 1,
      closed: 1,
      median_days_open: 4, // 0,2,4,4,4,5,10,20 -> mean of the two middle values
      salary_p25: 7 * M, // n = 6: mids 5,7,9,10,11,13 M; ranks 2, 3, 5
      salary_p50: 9.5 * M, // even n: mean of ranks 3 and 4
      salary_p75: 11 * M,
      salary_n: 6,
      pct_with_salary: 66.7,
    });
  });

  it("publishes percentiles at exactly 5 ranges and hides them below that", async () => {
    expect(await key("remote", "not_remote")).toMatchObject({
      open_count: 6,
      opened: 1,
      closed: 1,
      salary_n: 5,
      salary_p25: 7 * M,
      salary_p50: 10 * M,
      salary_p75: 11 * M,
    });
    expect(await key("state", "CA")).toMatchObject({
      open_count: 4,
      median_days_open: 7.5, // 0,5,10,20
      salary_n: 3,
      salary_p25: null,
      salary_p50: null,
      salary_p75: null,
      pct_with_salary: 75,
    });
  });

  it("excludes baseline postings without an ATS date from medians but counts them as open", async () => {
    expect(await key("role", "design")).toMatchObject({
      open_count: 2,
      median_days_open: 20, // posting 5 only; posting 4 has no start
      salary_n: 0,
      pct_with_salary: 0,
    });
  });

  it("splits remote from not remote and leaves unknown out", async () => {
    expect(await key("remote", "remote")).toMatchObject({ open_count: 1, median_days_open: 5 });
  });

  it("is idempotent: a re-run gives the same rows and adds none", async () => {
    const before = await rows("SELECT * FROM market_daily ORDER BY dimension, key, day");
    const beforeCo = await rows("SELECT * FROM company_daily ORDER BY company_id, day");
    await rollup(env, new Date(AFTER));
    expect(await rows("SELECT * FROM market_daily ORDER BY dimension, key, day")).toEqual(before);
    expect(await rows("SELECT * FROM company_daily ORDER BY company_id, day")).toEqual(beforeCo);
  });
});

describe("even counts and empty days", () => {
  it("averages the two middle values for company and market pay medians; p25/p75 stay nearest rank", async () => {
    await seedMarket(db);
    await clearPostings();
    const M = 1_000_000;
    // mids 15M, 25M, 40M, 40M
    // company 2 adds mids 10M and 50M so the market has n = 6
    const ranges: [number, number][] = [
      [10 * M, 20 * M],
      [20 * M, 30 * M],
      [30 * M, 50 * M],
      [30 * M, 50 * M],
    ];
    const other: [number, number][] = [
      [5 * M, 15 * M],
      [45 * M, 55 * M],
    ];
    for (const [i, [lo, hi]] of [...ranges, ...other].entries())
      await db
        .prepare(
          `INSERT INTO postings (company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at, role, state, remote, salary_min, salary_max, salary_currency, salary_period, salary_source)
           VALUES (?, ?, 'T', 't', 'u', 'h', '2026-12-05T00:00:00.000Z', 'software', 'CA', 0, ?, ?, 'USD', 'year', 'structured')`,
        )
        .bind(i < ranges.length ? 1 : 2, `e${i}`, lo, hi)
        .run();
    await rollup(env, new Date(AFTER));
    const co = await rows<{ j: string }>(
      "SELECT salary_by_role_json AS j FROM company_daily WHERE company_id = 1",
    );
    expect(JSON.parse(co[0]!.j)[0]).toMatchObject({ n: 4, median: 32.5 * M });
    const mk = await rows(
      "SELECT salary_p25, salary_p50, salary_p75, salary_n FROM market_daily WHERE dimension = 'all'",
    );
    expect(mk[0]).toEqual({
      salary_p25: 15 * M,
      salary_p50: 32.5 * M,
      salary_p75: 40 * M,
      salary_n: 6,
    });
  });

  it("writes an all-market row of zeros on a day with no open postings", async () => {
    await seedMarket(db);
    await clearPostings();
    await rollup(env, new Date(AFTER));
    expect(await rows("SELECT * FROM market_daily")).toEqual([
      {
        day: DAY,
        dimension: "all",
        key: "",
        open_count: 0,
        opened: 0,
        closed: 0,
        median_days_open: null,
        salary_p25: null,
        salary_p50: null,
        salary_p75: null,
        salary_n: 0,
        pct_with_salary: null,
      },
    ]);
  });
});

describe("meta and movers", () => {
  it("records rollup_day and never moves it backwards", async () => {
    await rollup(env, new Date(AFTER));
    expect(await meta("rollup_day")).toBe(DAY);
    await rollupDay(env, "2026-12-09", { latest: true });
    expect(await meta("rollup_day")).toBe(DAY);
  });

  it("after a 9-day outage rolls up the most recent 7 days and records the skipped range", async () => {
    await db.exec("INSERT INTO meta (key, value) VALUES ('rollup_day', '2026-12-01')");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await rollup(env, new Date(AFTER)); // target 2026-12-10, missing 12-02..12-10 (9 days)
    expect(res.days).toEqual([
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
    ]);
    expect(await meta("rollup_day")).toBe(DAY);
    expect(await meta("rollup_skipped")).toBe("2026-12-02..2026-12-03");
    expect(warn).toHaveBeenCalled();
    await rollup(env, new Date("2026-12-12T00:30:00.000Z")); // next night: no gap, marker cleared
    expect(await meta("rollup_skipped")).toBeUndefined();
  });

  it("catches up missed days, oldest first, up to a week", async () => {
    await db.exec("INSERT INTO meta (key, value) VALUES ('rollup_day', '2026-12-07')");
    const res = await rollup(env, new Date(AFTER));
    expect(res.days).toEqual(["2026-12-08", "2026-12-09", "2026-12-10"]);
    const days = await rows<{ day: string }>("SELECT DISTINCT day FROM company_daily ORDER BY day");
    expect(days.map((d) => d.day)).toEqual(res.days);
  });

  it("derives the 30-day hiring and slowing lists from company_daily", async () => {
    const ins = (co: number, day: string, o: number, c: number) =>
      db
        .prepare(
          "INSERT INTO company_daily (company_id, day, open_count, opened, closed, reposted) VALUES (?, ?, 0, ?, ?, 0)",
        )
        .bind(co, day, o, c)
        .run();
    await ins(2, "2026-12-01", 10, 2); // Bolt: +8 inside the window
    await ins(1, "2026-12-04", 0, 5); // Acme: -5 (+1 -1 on the day itself)
    await ins(2, "2026-11-01", 99, 0); // outside the window: ignored
    await rollup(env, new Date(AFTER));
    const movers = JSON.parse((await meta("pulse_movers"))!);
    expect(movers.as_of).toBe(DAY);
    expect(movers.hiring).toEqual([{ slug: "bolt", name: "Bolt", opened: 10, closed: 2, net: 8 }]);
    expect(movers.slowing).toEqual([{ slug: "acme", name: "Acme", opened: 1, closed: 6, net: -5 }]);
  });

  it("uses the injectable clock for the target day", async () => {
    setClock(AFTER);
    const res = await rollup(env);
    expect(res.days).toEqual([DAY]);
  });
});

describe("scales with open inventory, not closed history", () => {
  const plan = async (sql: string, ...p: unknown[]) =>
    (
      await db
        .prepare(`EXPLAIN QUERY PLAN ${sql}`)
        .bind(...p)
        .all<{ detail: string }>()
    ).results.map((r) => r.detail);

  it("finds postings only through the (company_id, closed_at) index, never a table scan", async () => {
    for (const sql of [COMPANY_DAILY_SQL, MARKET_DAILY_SQL]) {
      const lines = await plan(sql, DAY, "2026-12-11");
      const postings = lines.filter((l) => /\bpostings\b|\bSCAN p\b|\bSEARCH p\b/.test(l));
      expect(postings.length).toBeGreaterThan(0);
      expect(
        postings.every((l) => /SEARCH p USING INDEX idx_postings_company_closed/.test(l)),
      ).toBe(true);
    }
  });

  it("gives identical rollups after 100k old closed postings are added", async () => {
    await rollup(env, new Date(AFTER));
    const snap = async () => ({
      c: await rows("SELECT * FROM company_daily ORDER BY company_id, day"),
      m: await rows("SELECT * FROM market_daily ORDER BY dimension, key, day"),
    });
    const before = await snap();
    await db.exec(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100000)
       INSERT INTO postings (company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at, closed_at, role, state, remote)
       SELECT 1 + i % 2, 'old' || i, 'T', 't', 'u', 'h', '2026-01-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z', 'software', 'CA', 0 FROM n`,
    );
    await rollup(env, new Date(AFTER));
    expect(await snap()).toEqual(before);
  }, 30_000);

  // D1 counts every row a statement steps through; these plans once used up the daily limit (LIMITS.md).
  const count = (lines: string[], re: RegExp) => lines.filter((l) => re.test(l)).length;

  it("uses no window functions, and reads postings twice at most per rollup statement", async () => {
    for (const sql of [COMPANY_DAILY_SQL, MARKET_DAILY_SQL]) {
      expect(sql).not.toMatch(/\bOVER\s*\(/);
      // `base` is the open and the just closed postings, and is used twice.
      expect(count(await plan(sql, DAY, "2026-12-11"), /^SEARCH p /)).toBe(4);
    }
  });

  it("reads the movers window by primary key, never the whole company_daily history", async () => {
    const lines = await plan(MOVERS_SQL, DAY);
    expect(
      count(lines, /^SEARCH d USING PRIMARY KEY \(company_id=\? AND day>\? AND day<\?\)/),
    ).toBe(1);
    expect(count(lines, /^SCAN d\b/)).toBe(0);
  });

  it("builds each leaderboard input once", async () => {
    const lines = await plan(LEADERBOARDS_SQL, DAY);
    expect(count(lines, /^MATERIALIZE [tw]$/)).toBe(2);
    expect(count(lines, /^SEARCH d USING PRIMARY KEY/)).toBe(2);
  });

  it("reads the old open postings once for the open ages", async () => {
    expect(count(await plan(OPEN_AGES_SELECT, DAY), /\bpostings\b/)).toBe(1);
  });
});

describe("medians and percentiles", () => {
  /** The value at rank `r` (from 1) of the sorted list. */
  const rank = (v: number[], r: number) => v[r - 1]!;
  const middle = (v: number[]) =>
    (rank(v, Math.floor((v.length + 1) / 2)) + rank(v, Math.floor((v.length + 2) / 2))) / 2;

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 25, 40])(
    "match a plain computation for %i postings, ties included",
    async (n) => {
      await clearPostings();
      const days: number[] = [];
      const mids: number[] = [];
      for (let i = 0; i < n; i++) {
        const age = (i * 7) % 11; // repeats, so several postings share a value
        const low = 10 * M + ((i * 13) % 5) * M;
        const high = low + 2 * M + (i % 2); // odd sums: the midpoint rounds down
        days.push(age);
        mids.push(Math.floor((low + high) / 2));
        const seen = new Date(Date.parse(`${DAY}T09:00:00.000Z`) - age * 86_400_000).toISOString();
        await db
          .prepare(
            `INSERT INTO postings (company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at,
               role, state, remote, salary_min, salary_max, salary_currency)
             VALUES (1, ?, 'T', 't', 'u', 'h', ?, 'software', 'CA', 0, ?, ?, 'USD')`,
          )
          .bind(`m${i}`, seen, low, high)
          .run();
      }
      days.sort((a, b) => a - b);
      mids.sort((a, b) => a - b);
      await rollupDay(env, DAY);

      const [company] = await rows<{
        median_days_open: number;
        salary_by_role_json: string | null;
      }>("SELECT median_days_open, salary_by_role_json FROM company_daily WHERE company_id = 1");
      expect(company!.median_days_open).toBe(middle(days));
      expect(
        company!.salary_by_role_json &&
          (JSON.parse(company!.salary_by_role_json)[0].median as number),
      ).toBe(n < 3 ? null : Math.round(middle(mids)));

      const market = await rows(
        `SELECT median_days_open, salary_n, salary_p25, salary_p50, salary_p75 FROM market_daily WHERE day = ?`,
        DAY,
      );
      expect(market).toHaveLength(5); // all, role, state, remote, role_state
      for (const row of market)
        expect(row).toEqual({
          median_days_open: middle(days),
          salary_n: n,
          salary_p25: n < 5 ? null : rank(mids, Math.floor((n + 3) / 4)),
          salary_p50: n < 5 ? null : Math.round(middle(mids)),
          salary_p75: n < 5 ? null : rank(mids, Math.floor((3 * n + 3) / 4)),
        });
    },
  );
});

describe("posting events insert", () => {
  const diff = (events: unknown[]) =>
    ({
      inserts: [],
      updates: [],
      markMissing: [],
      clearMissing: [],
      closes: [],
      reopens: [],
      events,
    }) as unknown as Parameters<typeof postingStatements>[2];

  it("finds each posting by (company_id, ats_job_id), events first", async () => {
    const lines = (
      await db.prepare(`EXPLAIN QUERY PLAN ${EVENT_SQL}`).bind("[]", 1).all<{ detail: string }>()
    ).results.map((r) => r.detail);
    expect(lines[0]).toMatch(/^SCAN e VIRTUAL TABLE/);
    expect(lines[1]).toMatch(
      /^SEARCH p USING COVERING INDEX \S+ \(company_id=\? AND ats_job_id=\?\)/,
    );
  });

  it("inserts by job id, keeping one posting's events in order and skipping unknown jobs", async () => {
    await db.exec("DELETE FROM posting_events");
    const ev = (job: string, kind: string) => ({
      job,
      kind,
      at: "2026-12-11T00:00:00.000Z",
      detail: null,
    });
    await runBatch(
      db,
      postingStatements(
        db,
        1,
        diff([ev("j3", "reopened"), ev("j1", "edited"), ev("nope", "opened"), ev("j3", "edited")]),
        "2026-12-11T00:00:00.000Z",
      ),
    );
    expect(await rows("SELECT posting_id, kind FROM posting_events ORDER BY id")).toEqual([
      { posting_id: 1, kind: "edited" },
      { posting_id: 3, kind: "reopened" },
      { posting_id: 3, kind: "edited" },
    ]);
  });
});
