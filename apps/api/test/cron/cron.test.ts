import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setClock } from "../../src/lib/clock";
import { CRONS, runScheduled } from "../../src/index";
import { collectReport, formatReport, purge, report } from "../../src/cron";
import { createTestDb, testEnv } from "../helpers/db";

const NOW = "2026-12-08T08:15:00.000Z";
const YDAY = "2026-12-07";
const PAST = "2026-12-01T00:00:00.000Z";
const FUTURE = "2027-01-01T00:00:00.000Z";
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
  for (const t of ["rate_buckets", "company_boards", "careers_checks", "job_sightings", "jobs"])
    await db.exec(`DELETE FROM ${t}`);
}

const job = (hash: string, title: string, lastSeen: string) =>
  run(
    "INSERT INTO jobs VALUES (?, 'acme', 'Acme', ?, ?, '0000', NULL, ?, ?, 1)",
    hash,
    title,
    title.toLowerCase(),
    PAST,
    lastSeen,
  );

describe("purge", () => {
  beforeEach(async () => {
    await reset();
    await run("INSERT INTO company_boards VALUES ('b-old',NULL,NULL,'none',?,?)", PAST, PAST);
    await run("INSERT INTO company_boards VALUES ('b-new',NULL,NULL,'none',?,?)", PAST, FUTURE);
    for (const d of [OLD_DAY, NEW_DAY]) {
      await run("INSERT INTO rate_buckets VALUES ('k1',?,1)", `m:${d}T10:00`);
      await run("INSERT INTO rate_buckets VALUES ('k1',?,1)", `h:${d}T10`);
    }
    // job memory, all old: must survive
    await job("j1", "Eng", PAST);
    await run("INSERT INTO job_sightings VALUES ('j1','https://x.test/1','lever',NULL,0,?)", PAST);
    await run(
      `INSERT INTO careers_checks (job_hash, company_key, status, checked_at, next_check_at)
       VALUES ('j1','acme','found_open',?,NULL)`,
      PAST,
    );
  });

  it("deletes expired boards and old rate buckets, and keeps everything else", async () => {
    expect(await purge(testEnv(db))).toEqual({ companyBoards: 1, rateBuckets: 2 });
    expect(await ids("SELECT company_key AS k FROM company_boards")).toEqual(["b-new"]);
    expect(await ids("SELECT bucket AS k FROM rate_buckets")).toEqual([
      `h:${NEW_DAY}T10`,
      `m:${NEW_DAY}T10:00`,
    ]);
  });

  it("never touches the job-memory tables", async () => {
    await purge(testEnv(db));
    expect(await count("jobs")).toBe(1);
    expect(await count("job_sightings")).toBe(1);
    expect(await count("careers_checks")).toBe(1);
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
    await job("j1", "Eng", `${YDAY}T08:00:00.000Z`);
    await job("j2", "Eng 2", `${YDAY}T09:00:00.000Z`);
    await job("j3", "Eng 3", "2026-12-06T09:00:00.000Z");
    const cc = (h: string, s: string, at: string) =>
      run(
        "INSERT INTO careers_checks (job_hash, company_key, status, checked_at) VALUES (?, 'acme', ?, ?)",
        h,
        s,
        at,
      );
    await cc("j1", "found_open", `${YDAY}T08:00:00.000Z`);
    await cc("j2", "found_open", `${YDAY}T09:00:00.000Z`);
    await cc("j3", "not_found", `${YDAY}T10:00:00.000Z`);
    await cc("j4", "closed", "2026-12-06T10:00:00.000Z");
  }

  const EXPECTED = [
    "**tl;da report for 2026-12-07**",
    "Postings seen: 2 (of 3 remembered)",
    "Board checks: found_open 2, not_found 1",
  ].join("\n");

  it("collects counts for the day that just ended", async () => {
    await seedYesterday();
    const data = await collectReport(testEnv(db));
    expect(data).toEqual({
      day: YDAY,
      jobsSeen: 2,
      jobsTotal: 3,
      careers: [
        { status: "found_open", n: 2 },
        { status: "not_found", n: 1 },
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
    expect(res.payload!.content).toContain("Postings seen: 0 (of 0 remembered)");
    expect(res.payload!.content).toContain("Board checks: none");
  });
});

describe("runScheduled dispatch", () => {
  it("runs purge on its cron and report on its cron", async () => {
    await reset();
    await run("INSERT INTO company_boards VALUES ('b-old',NULL,NULL,'none',?,?)", PAST, PAST);
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", f);
    const env = testEnv(db, { REPORT_WEBHOOK_URL: URL });
    const ctx = { waitUntil() {} };

    await runScheduled({ cron: CRONS.report }, env, ctx);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await count("company_boards")).toBe(1); // report does not purge

    await runScheduled({ cron: CRONS.purge }, env, ctx);
    expect(f).toHaveBeenCalledTimes(1); // purge does not report
    expect(await count("company_boards")).toBe(0);
    vi.unstubAllGlobals();
  });
});
