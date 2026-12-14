import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setClock } from "../../src/lib/clock";
import { CRONS, runScheduled } from "../../src/index";
import { collectReport, formatReport, purge, report } from "../../src/cron";
import { createTestDb, testEnv } from "../helpers/db";

const NOW = "2026-12-08T08:15:00.000Z";
const YDAY = "2026-12-07";
const OLD_DAY = "2026-12-01"; // more than 2 days before NOW
const NEW_DAY = "2026-12-07";
const URL = "https://discord.example/api/webhooks/SECRET-TOKEN";

let db: D1Database;
let dispose: () => Promise<void>;

beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());
beforeEach(() => setClock(NOW));
afterEach(() => {
  setClock();
  vi.restoreAllMocks();
});

const run = (sql: string, ...p: unknown[]) =>
  db
    .prepare(sql)
    .bind(...p)
    .run();
const count = async (table: string) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const ids = async (sql: string) =>
  ((await db.prepare(sql).all<{ k: string }>()).results ?? []).map((r) => r.k).sort();

async function reset() {
  await db.exec("PRAGMA foreign_keys = OFF");
  for (const t of ["rate_buckets", "posting_events", "postings", "crawl_runs", "companies"])
    await db.exec(`DELETE FROM ${t}`);
  await db.exec("PRAGMA foreign_keys = ON");
}

const company = (
  slug: string,
  status: string | null,
  open: number,
  retired: string | null = null,
) =>
  run(
    `INSERT INTO companies (slug, name, ats, board_token, added_at, last_status, open_count, retired_at)
     VALUES (?, ?, 'lever', ?, '2026-12-01', ?, ?, ?)`,
    slug,
    slug,
    slug,
    status,
    open,
    retired,
  );

describe("purge", () => {
  beforeEach(async () => {
    await reset();
    for (const d of [OLD_DAY, NEW_DAY]) {
      await run("INSERT INTO rate_buckets VALUES ('k1',?,1)", `m:${d}T10:00`);
      await run("INSERT INTO rate_buckets VALUES ('k1',?,1)", `h:${d}T10`);
    }
    // the dataset, all old: must survive
    await company("acme", "ok", 1);
    await run(
      `INSERT INTO postings (company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at)
       VALUES (1, 'j1', 'Eng', 'eng', 'https://x.test/1', 'h', '2026-12-01')`,
    );
    await run(
      "INSERT INTO posting_events (posting_id, kind, at) VALUES (1, 'opened', '2026-12-01')",
    );
  });

  it("deletes old rate buckets and keeps everything else", async () => {
    expect(await purge(testEnv(db))).toEqual({ rateBuckets: 2 });
    expect(await ids("SELECT bucket AS k FROM rate_buckets")).toEqual([
      `h:${NEW_DAY}T10`,
      `m:${NEW_DAY}T10:00`,
    ]);
  });

  it("never touches the dataset tables", async () => {
    await purge(testEnv(db));
    expect(await count("companies")).toBe(1);
    expect(await count("postings")).toBe(1);
    expect(await count("posting_events")).toBe(1);
  });

  it("is idempotent", async () => {
    await purge(testEnv(db));
    const again = await purge(testEnv(db));
    expect(Object.values(again).every((n) => n === 0)).toBe(true);
  });
});

describe("report", () => {
  async function seedYesterday() {
    await reset();
    await company("a", "ok", 10);
    await company("b", "too_large", 0);
    await company("c", "ok", 5);
    await company("gone", "missing", 7, "2026-12-05"); // retired: not counted
    const r = (at: string, disp: number, ok: number, failed: number, o: number, c: number) =>
      run(
        `INSERT INTO crawl_runs (started_at, companies_dispatched, companies_ok, companies_failed,
         postings_opened, postings_closed) VALUES (?, ?, ?, ?, ?, ?)`,
        at,
        disp,
        ok,
        failed,
        o,
        c,
      );
    await r(`${YDAY}T08:05:00.000Z`, 13, 12, 1, 20, 4);
    await r(`${YDAY}T09:05:00.000Z`, 13, 13, 0, 2, 1);
    await r("2026-12-06T09:05:00.000Z", 13, 13, 0, 99, 99); // another day
  }

  const EXPECTED = [
    "**tl;da report for 2026-12-07**",
    "Crawl: 2 runs, 26 boards dispatched, 25 ok, 1 failed",
    "Postings: 22 opened, 5 closed (15 open across 3 companies)",
    "Board status: ok 2, too_large 1",
  ].join("\n");

  it("collects counts for the day that just ended", async () => {
    await seedYesterday();
    const data = await collectReport(testEnv(db));
    expect(data).toEqual({
      day: YDAY,
      runs: 2,
      dispatched: 26,
      ok: 25,
      failed: 1,
      opened: 22,
      closed: 5,
      companies: 3,
      openPostings: 15,
      statuses: [
        { status: "ok", n: 2 },
        { status: "too_large", n: 1 },
      ],
    });
    expect(formatReport(data)).toBe(EXPECTED);
  });

  it("POSTs the payload to the webhook", async () => {
    await seedYesterday();
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    const res = await report(testEnv(db, { REPORT_WEBHOOK_URL: URL }), {
      fetch: fetchMock as unknown as typeof fetch,
    });
    expect(res.sent).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(URL);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ username: "tl;da", content: EXPECTED });
  });

  it("is a no-op when REPORT_WEBHOOK_URL is unset or blank", async () => {
    await seedYesterday();
    const f = vi.fn();
    for (const url of [undefined, "", "  "]) {
      const res = await report(testEnv(db, { REPORT_WEBHOOK_URL: url }), {
        fetch: f as unknown as typeof fetch,
      });
      expect(res).toEqual({ sent: false });
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("never throws and never logs the URL when the webhook fails", async () => {
    await seedYesterday();
    const logs = [
      vi.spyOn(console, "error").mockImplementation(() => {}),
      vi.spyOn(console, "log").mockImplementation(() => {}),
    ];
    const env = testEnv(db, { REPORT_WEBHOOK_URL: URL });
    const boom = vi.fn(async () => {
      throw new Error(`connect ${URL}`);
    });
    expect((await report(env, { fetch: boom as unknown as typeof fetch })).sent).toBe(false);
    const bad = vi.fn(async () => new Response("no", { status: 500 }));
    expect((await report(env, { fetch: bad as unknown as typeof fetch })).sent).toBe(false);
    expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toContain("SECRET-TOKEN");
  });

  it("reports zeros on an empty day", async () => {
    await reset();
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    const res = await report(testEnv(db, { REPORT_WEBHOOK_URL: URL }), {
      fetch: f as unknown as typeof fetch,
    });
    expect(res.payload!.content).toContain("Crawl: 0 runs, 0 boards dispatched");
    expect(res.payload!.content).toContain("Board status: none");
  });
});

describe("runScheduled dispatch", () => {
  it("runs purge on its cron and report on its cron", async () => {
    await reset();
    await run("INSERT INTO rate_buckets VALUES ('k1',?,1)", `m:${OLD_DAY}T10:00`);
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", f);
    const env = testEnv(db, { REPORT_WEBHOOK_URL: URL });
    const ctx = { waitUntil() {} };

    await runScheduled({ cron: CRONS.report }, env, ctx);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await count("rate_buckets")).toBe(1); // report does not purge

    await runScheduled({ cron: CRONS.purge }, env, ctx);
    expect(f).toHaveBeenCalledTimes(1); // purge does not report
    expect(await count("rate_buckets")).toBe(0);
    vi.unstubAllGlobals();
  });

  it("uses the three documented crons", () => {
    expect(Object.values(CRONS)).toEqual(["0 8 * * *", "15 8 * * *", "5 * * * *"]);
  });
});
