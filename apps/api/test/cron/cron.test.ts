import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setClock } from "../../src/lib/clock";
import { CRONS, runScheduled } from "../../src/index";
import { collectReport, formatReport, purge, report, runDaily } from "../../src/cron";
import { createTestDb, testEnv } from "../helpers/db";

const NOW = "2026-12-08T00:30:00.000Z";
const YDAY = "2026-12-07";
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
  for (const t of [
    "company_daily",
    "market_daily",
    "meta",
    "posting_events",
    "postings",
    "crawl_runs",
    "companies",
  ])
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
  const event = (posting: number, kind: string, at: string) =>
    run("INSERT INTO posting_events (posting_id, kind, at) VALUES (?, ?, ?)", posting, kind, at);

  beforeEach(async () => {
    await reset();
    await company("acme", "ok", 1);
    for (const j of ["j1", "j2"])
      await run(
        `INSERT INTO postings (company_id, ats_job_id, title, title_norm, url, change_hash, first_seen_at)
         VALUES (1, ?, 'Eng', 'eng', 'https://x.test/1', 'h', '2026-12-01')`,
        j,
      );
    await run("INSERT INTO crawl_runs (started_at) VALUES ('2026-01-01T00:00:00.000Z')"); // > 180 days
    await run("INSERT INTO crawl_runs (started_at) VALUES ('2026-12-07T00:00:00.000Z')");
    await event(1, "opened", "2026-12-01T00:00:00.000Z");
    await event(1, "closed", "2026-12-02T00:00:00.000Z");
    for (let i = 0; i < 53; i++)
      await event(1, "edited", `2026-12-03T00:${String(i).padStart(2, "0")}:00.000Z`);
    for (let i = 0; i < 3; i++) await event(2, "edited", `2026-12-03T01:0${i}:00.000Z`);
  });

  it("drops old crawl runs and edit events beyond the cap, newest kept", async () => {
    expect(await purge(testEnv(db))).toEqual({ crawlRuns: 1, editedEvents: 3 });
    expect(await count("crawl_runs")).toBe(1);
    const kept = await db
      .prepare(
        "SELECT MIN(at) AS first FROM posting_events WHERE posting_id = 1 AND kind = 'edited'",
      )
      .first<{ first: string }>();
    expect(kept!.first).toBe("2026-12-03T00:03:00.000Z"); // the 3 oldest edits went
    expect(await count("posting_events")).toBe(2 + 50 + 3);
  });

  it("never removes opened or closed events, postings, or companies", async () => {
    await purge(testEnv(db));
    expect(await ids("SELECT kind AS k FROM posting_events WHERE kind != 'edited'")).toEqual([
      "closed",
      "opened",
    ]);
    expect(await count("companies")).toBe(1);
    expect(await count("postings")).toBe(2);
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
    "Tagging: 0 tagged, 0 pending, 0 failed, 0 skipped_large",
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
      rollupSkipped: null,
      tags: { tagged: 0, failed: 0, pending: 0, skippedLarge: 0 },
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

describe("report with a rollup gap", () => {
  it("adds a line naming the skipped days", async () => {
    await reset();
    await db.exec(
      "INSERT INTO meta (key, value) VALUES ('rollup_skipped', '2026-11-20..2026-11-28')",
    );
    const data = await collectReport(testEnv(db));
    expect(data.rollupSkipped).toBe("2026-11-20..2026-11-28");
    expect(formatReport(data)).toContain("Rollup skipped days: 2026-11-20..2026-11-28");
  });
});

describe("daily cron", () => {
  const ctx = { waitUntil() {} };

  it("runs rollup, purge and report in order on its one cron", async () => {
    await reset();
    await run("INSERT INTO crawl_runs (started_at) VALUES ('2026-01-01T00:00:00.000Z')");
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", f);
    const env = testEnv(db, { REPORT_WEBHOOK_URL: URL });

    await runScheduled({ cron: CRONS.daily }, env, ctx);
    expect(f).toHaveBeenCalledTimes(1); // report
    expect(await count("crawl_runs")).toBe(0); // purge
    const day = await db
      .prepare("SELECT value FROM meta WHERE key = 'rollup_day'")
      .first<{ value: string }>();
    expect(day!.value).toBe("2026-12-07"); // rollup for the day before NOW
    vi.unstubAllGlobals();
  });

  it("isolates steps: a failing rollup still purges and reports", async () => {
    await reset();
    await run("INSERT INTO crawl_runs (started_at) VALUES ('2026-01-01T00:00:00.000Z')");
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = testEnv(db, { REPORT_WEBHOOK_URL: URL });
    const realPrepare = db.prepare.bind(db);
    broken.DB = {
      ...db,
      prepare: (sql: string) => {
        if (sql.includes("company_daily")) throw new Error("boom");
        return realPrepare(sql);
      },
      batch: db.batch.bind(db),
    } as unknown as D1Database;
    const res = await runDaily(broken, { fetch: f as unknown as typeof fetch });
    expect(res).toEqual({ rollup: false, fit: true, purge: true, report: true });
    expect(f).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(err.mock.calls)).not.toContain("SECRET-TOKEN");
  });

  it("uses the two documented crons", () => {
    expect(Object.values(CRONS)).toEqual(["5 * * * *", "30 0 * * *"]);
  });
});
