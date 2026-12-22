import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIT_INDEX_MODE,
  FIT_PART_MAX_BYTES,
  FitIndexManifestSchema,
  FitIndexPartSchema,
  type FitIndexPart,
} from "@tlda/shared";
import { createApp } from "../src/index";
import { buildFitIndex, planParts, runDaily } from "../src/cron";
import { setClock } from "../src/lib/clock";
import { createTestDb, testEnv } from "./helpers/db";

const SKILLS = (r: string[], n: string[] = []) =>
  JSON.stringify({ r, o: [["python", "go"]], n, y: 3 });

interface P {
  id: number;
  co: number;
  title: string;
  role: string;
  remote: 0 | 1 | null;
  loc: string | null;
  skills: string | null;
  baseline?: 0 | 1;
  closed?: string | null;
  repostOf?: number | null;
  pay?: [number, number] | null;
}

async function seed(d: D1Database, postings: P[]) {
  for (const [id, slug] of [
    [1, "acme"],
    [2, "bolt"],
  ] as const) {
    await d
      .prepare(
        `INSERT OR IGNORE INTO companies (id, slug, name, ats, board_token, added_at, last_ok_at)
         VALUES (?1, ?2, ?3, 'greenhouse', ?2, '2026-01-01T00:00:00.000Z', ?4)`,
      )
      .bind(id, slug, slug.toUpperCase(), `2026-12-1${id}T03:00:00.000Z`)
      .run();
  }
  for (const p of postings) {
    await d
      .prepare(
        `INSERT INTO postings (id, company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at,
           baseline, role, remote, location_raw, skills, skills_version, closed_at, repost_of_id, posted_at,
           salary_min, salary_max, salary_currency, salary_period)
         VALUES (?1, ?2, ?3, ?4, lower(?4), ?5, 'h', '2026-12-01T09:00:00.000Z', ?6, ?7, ?8, ?9, ?10, 1, ?11, ?12,
           '2026-11-28T00:00:00.000Z', ?13, ?14, ?15, ?16)`,
      )
      .bind(
        p.id,
        p.co,
        `j${p.id}`,
        p.title,
        `https://jobs.test/${p.id}`,
        p.baseline ?? 0,
        p.role,
        p.remote,
        p.loc,
        p.skills,
        p.closed ?? null,
        p.repostOf ?? null,
        p.pay ? p.pay[0] : null,
        p.pay ? p.pay[1] : null,
        p.pay ? "USD" : null,
        p.pay ? "year" : null,
      )
      .run();
  }
}

const FIXTURE: P[] = [
  {
    id: 1,
    co: 1,
    title: "Senior .NET Engineer",
    role: "software",
    remote: 1,
    loc: "Remote - US",
    skills: SKILLS(["csharp", "azure"]),
    baseline: 1,
    pay: [15_000_000, 18_000_000],
  },
  {
    id: 2,
    co: 1,
    title: "Backend Engineer",
    role: "software",
    remote: 0,
    loc: "Austin, TX",
    skills: SKILLS(["python"]),
  },
  {
    id: 3,
    co: 2,
    title: "Data Engineer",
    role: "data",
    remote: 1,
    loc: "Remote - Germany",
    skills: SKILLS(["sql"], ["python"]),
    repostOf: 2,
  },
  {
    id: 4,
    co: 2,
    title: "Platform Engineer",
    role: "infra",
    remote: null,
    loc: null,
    skills: SKILLS(["kubernetes"]),
  },
  // Not in the index: closed, untagged, a role that is not tagged.
  {
    id: 5,
    co: 1,
    title: "Old Engineer",
    role: "software",
    remote: 1,
    loc: "Remote",
    skills: SKILLS(["java"]),
    closed: "2026-12-05T00:00:00.000Z",
  },
  {
    id: 6,
    co: 1,
    title: "Engineer, not tagged yet",
    role: "software",
    remote: 1,
    loc: "Remote",
    skills: null,
  },
  {
    id: 7,
    co: 2,
    title: "Account Executive",
    role: "sales",
    remote: 1,
    loc: "Remote",
    skills: SKILLS(["sql"]),
  },
];

const NOW = "2026-12-12T00:40:00.000Z";
const part = async (d: D1Database, name: string): Promise<FitIndexPart> => {
  const row = await d
    .prepare("SELECT json FROM fit_index_parts WHERE name = ?1")
    .bind(name)
    .first<{ json: string }>();
  return FitIndexPartSchema.parse(JSON.parse(row!.json));
};

beforeEach(() => {
  setClock(NOW);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => {
  setClock();
  vi.restoreAllMocks();
});

describe("buildFitIndex", () => {
  it("builds valid parts from open, tagged postings, remote and not remote apart", async () => {
    const t = createTestDb();
    await seed(t.db, FIXTURE);
    const res = await buildFitIndex(testEnv(t.db));
    expect(res.wrote).toBe(true);
    expect(res.parts.map((p) => p.name)).toEqual(["remote-1", "onsite-1"]);
    expect(
      vi
        .mocked(console.log)
        .mock.calls.map((c) => String(c[0]))
        .join("\n"),
    ).toMatch(/fit part remote-1 bytes=\d+ entries=2/);

    const remote = await part(t.db, "remote-1");
    expect(remote.entries.map((e) => e.i)).toEqual([1, 3]);
    expect(remote.companies).toEqual([
      { name: "ACME", slug: "acme", lc: "2026-12-11T03:00:00.000Z" },
      { name: "BOLT", slug: "bolt", lc: "2026-12-12T03:00:00.000Z" },
    ]);
    const [dotnet, data] = remote.entries;
    expect(dotnet).toMatchObject({
      c: 0,
      r: true,
      k: "us",
      fc: true,
      rp: 0,
      l: "Remote - US",
      p: { lo: 15_000_000, hi: 18_000_000, cur: "USD", per: "year" },
      s: { r: ["csharp", "azure"], y: 3 },
      pa: "2026-11-28T00:00:00.000Z",
    });
    expect(data).toMatchObject({ c: 1, k: "other", fc: false, rp: 1, p: null });

    const onsite = await part(t.db, "onsite-1");
    expect(onsite.entries.map((e) => [e.i, e.r, e.k, e.l])).toEqual([
      [2, false, "us", "Austin, TX"],
      [4, false, "unstated", null],
    ]);
    expect(onsite.companies.map((c) => c.slug)).toEqual(["acme", "bolt"]);

    const mrow = await t.db
      .prepare("SELECT json FROM fit_index_parts WHERE name = 'manifest'")
      .first<{ json: string }>();
    const manifest = FitIndexManifestSchema.parse(JSON.parse(mrow!.json));
    expect(manifest.mode).toBe(FIT_INDEX_MODE);
    expect(manifest.mode).toBe("asks");
    expect(manifest.builtAt).toBe(NOW);
    expect(manifest.parts).toEqual([
      { name: "remote-1", remote: true, bytes: res.parts[0]!.bytes, count: 2 },
      { name: "onsite-1", remote: false, bytes: res.parts[1]!.bytes, count: 2 },
    ]);
    for (const p of manifest.parts) expect(p.bytes).toBeLessThan(FIT_PART_MAX_BYTES);
    await t.dispose();
  });

  it("writes no rows when nothing changed, and only the changed part when something did", async () => {
    const t = createTestDb();
    await seed(t.db, FIXTURE);
    const env = testEnv(t.db);
    await buildFitIndex(env);
    setClock("2026-12-13T00:40:00.000Z");
    const again = await buildFitIndex(env);
    expect(again.wrote).toBe(false);
    expect(again.parts.every((p) => !p.changed)).toBe(true);
    const row = await t.db
      .prepare("SELECT built_at FROM fit_index_parts WHERE name = 'remote-1'")
      .first<{ built_at: string }>();
    expect(row!.built_at).toBe(NOW);

    await t.db.exec("UPDATE postings SET closed_at = '2026-12-12T00:00:00.000Z' WHERE id = 4");
    const changed = await buildFitIndex(env);
    expect(changed.parts.map((p) => [p.name, p.changed])).toEqual([
      ["remote-1", false],
      ["onsite-1", true],
    ]);
    expect((await part(t.db, "onsite-1")).entries.map((e) => e.i)).toEqual([2]);
    await t.dispose();
  });

  // A repeated scan per part once used up the daily D1 row reads (LIMITS.md, "Rows-read outage").
  it("scans postings at most once per statement", async () => {
    const t = createTestDb();
    await seed(t.db, FIXTURE);
    const statements = new Set<string>();
    const db = {
      prepare: (sql: string) => {
        statements.add(sql);
        return t.db.prepare(sql);
      },
      batch: (l: D1PreparedStatement[]) => t.db.batch(l),
    } as unknown as D1Database;
    await buildFitIndex({ ...testEnv(t.db), DB: db });
    let scanned = 0;
    for (const sql of statements) {
      const plan = await t.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all<{ detail: string }>();
      const scans = plan.results.filter((r) => /^(SCAN|SEARCH) p\b/.test(r.detail)).length;
      expect(scans, sql.slice(0, 80)).toBeLessThanOrEqual(1);
      scanned += scans;
    }
    expect(scanned).toBeGreaterThanOrEqual(4); // the plan format still matches the pattern
    await t.dispose();
  });

  it("removes parts that no longer exist", async () => {
    const t = createTestDb();
    await seed(t.db, FIXTURE);
    const env = testEnv(t.db);
    await buildFitIndex(env);
    await t.db.exec("UPDATE postings SET closed_at = '2026-12-12T00:00:00.000Z'");
    const res = await buildFitIndex(env);
    expect(res.parts).toEqual([]);
    const names = await t.db.prepare("SELECT name FROM fit_index_parts").all<{ name: string }>();
    expect(names.results.map((r) => r.name)).toEqual(["manifest"]);
    await t.dispose();
  });

  it("splits by role and by id under a small limit: every part within it, every entry once", async () => {
    const t = createTestDb();
    const rows: P[] = [];
    for (let i = 1; i <= 40; i++)
      rows.push({
        id: i,
        co: 1 + (i % 2),
        title: `Engineer ${i}`,
        role: i <= 30 ? "software" : "data",
        remote: 1,
        loc: "Remote - US",
        skills: SKILLS(["python"]),
      });
    await seed(t.db, rows);
    const limit = 5_000;
    const res = await buildFitIndex(testEnv(t.db), { maxBytes: limit });
    expect(res.parts.length).toBeGreaterThan(2);
    for (const p of res.parts) expect(p.bytes).toBeLessThanOrEqual(limit);
    const ids: number[] = [];
    for (const p of res.parts) ids.push(...(await part(t.db, p.name)).entries.map((e) => e.i));
    expect(ids.sort((a, b) => a - b)).toEqual(rows.map((r) => r.id));
    await t.dispose();
  });
});

describe("planParts", () => {
  const g = (remote: boolean, role: string, bytes: number) => ({ remote, role, count: 10, bytes });

  it("keeps a side in one part when it fits", () => {
    const plans = planParts(
      [g(true, "software", 400), g(true, "data", 300), g(false, "infra", 100)],
      () => 1000,
    );
    expect(plans.map((p) => [p.name, p.slices.map((s) => s.role)])).toEqual([
      ["remote-1", ["software", "data"]],
      ["onsite-1", ["infra"]],
    ]);
  });

  it("splits by role when the side is over, every part within the limit", () => {
    const groups = [
      g(true, "software", 700),
      g(true, "data", 600),
      g(true, "infra", 300),
      g(true, "mobile", 200),
    ];
    const plans = planParts(groups, () => 1000);
    expect(plans.map((p) => p.name)).toEqual(["remote-1", "remote-2"]);
    const size = new Map(groups.map((x) => [x.role, x.bytes]));
    for (const p of plans)
      expect(p.slices.reduce((n, s) => n + size.get(s.role)! / s.k, 0)).toBeLessThanOrEqual(1000);
    expect(plans.flatMap((p) => p.slices.map((s) => s.role)).sort()).toEqual([
      "data",
      "infra",
      "mobile",
      "software",
    ]);
  });

  it("cuts one role that is over the limit by id, into slices in different parts", () => {
    const plans = planParts([g(true, "software", 2500)], () => 1000);
    expect(plans).toHaveLength(3);
    expect(plans.flatMap((p) => p.slices)).toEqual([
      { role: "software", k: 3, j: 0 },
      { role: "software", k: 3, j: 1 },
      { role: "software", k: 3, j: 2 },
    ]);
  });
});

describe("GET /v1/fit/index", () => {
  /** A db wrapper that counts the rows every `.all()` and `.first()` returns. */
  async function setup() {
    const t = createTestDb();
    await seed(t.db, FIXTURE);
    await buildFitIndex(testEnv(t.db));
    let rows = 0;
    const counting = {
      ...t.db,
      prepare: (sql: string) => {
        type St = {
          bind: (...a: unknown[]) => St;
          all: () => Promise<{ results: unknown[] }>;
        };
        const wrap = (st: St): St => ({
          ...st,
          bind: (...a: unknown[]) => wrap(st.bind(...a)),
          all: async () => {
            const r = await st.all();
            rows += r.results.length;
            return r;
          },
        });
        return wrap(t.db.prepare(sql) as unknown as St);
      },
    } as unknown as D1Database;
    return { t, rows: () => rows, env: testEnv(counting) };
  }

  it("returns the stored manifest and parts; a cold request reads under 10 rows", async () => {
    const { t, rows, env } = await setup();
    const app = createApp({ cache: null, limiter: null });
    const res = await app.request("/v1/fit/index", {}, env);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    const manifest = FitIndexManifestSchema.parse(await res.json());
    expect(manifest.parts.map((p) => p.name)).toEqual(["remote-1", "onsite-1"]);
    expect(rows()).toBeLessThan(10);

    const before = rows();
    const p = await app.request("/v1/fit/index/remote-1", {}, env);
    expect(p.status).toBe(200);
    const body = await p.text();
    expect(FitIndexPartSchema.parse(JSON.parse(body)).entries).toHaveLength(2);
    expect(rows() - before).toBeLessThan(10);
    // The Worker returns the stored string untouched.
    const stored = await t.db
      .prepare("SELECT json FROM fit_index_parts WHERE name = 'remote-1'")
      .first<{ json: string }>();
    expect(body).toBe(stored!.json);
    await t.dispose();
  });

  it("is 404 for an unknown part, the manifest row name, a bad name, and before the first build", async () => {
    const { t, env } = await setup();
    const app = createApp({ cache: null, limiter: null });
    for (const path of [
      "/v1/fit/index/remote-9",
      "/v1/fit/index/manifest",
      "/v1/fit/index/Bad_Name",
    ])
      expect((await app.request(path, {}, env)).status).toBe(404);
    const empty = createTestDb();
    expect((await app.request("/v1/fit/index", {}, testEnv(empty.db))).status).toBe(404);
    await empty.dispose();
    await t.dispose();
  });

  it("is cached like the other rollup reads", async () => {
    const { t, env } = await setup();
    const store = new Map<string, Response>();
    const app = createApp({
      cache: {
        match: async (r) => store.get(r.url)?.clone(),
        put: async (r, res) => void store.set(r.url, res),
      },
      limiter: null,
    });
    const first = await app.request("/v1/fit/index", {}, env);
    expect(first.headers.get("x-cache")).toBe("miss");
    expect(first.headers.get("cache-control")).toContain("s-maxage=3600");
    const second = await app.request("/v1/fit/index", {}, env);
    expect(second.headers.get("x-cache")).toBe("hit");
    await t.dispose();
  });
});

describe("runDaily", () => {
  it("builds the fit index in the daily cron", async () => {
    const t = createTestDb();
    await seed(t.db, FIXTURE);
    const res = await runDaily(testEnv(t.db), {
      fetch: vi.fn(async () => new Response("{}")) as unknown as typeof fetch,
    });
    expect(res.fit).toBe(true);
    const m = await t.db
      .prepare("SELECT 1 AS x FROM fit_index_parts WHERE name = 'manifest'")
      .first();
    expect(m).not.toBeNull();
    await t.dispose();
  });
});
