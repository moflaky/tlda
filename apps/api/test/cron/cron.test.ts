import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS } from "@tlda/shared";
import { now, setClock } from "../../src/lib/clock";
import { CRONS, runScheduled } from "../../src/index";
import { formatMicros, maskEmail, purge, report } from "../../src/cron";
import { createTestDb, testEnv } from "../helpers/db";

const NOW = "2026-12-08T08:15:00.000Z";
const YDAY = "2026-12-07";
const PAST = "2026-12-01T00:00:00.000Z";
const FUTURE = "2027-01-01T00:00:00.000Z";
const OLD_DAY = "2026-09-01"; // > 60 days before NOW
const NEW_DAY = "2026-11-20";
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
const count = async (table: string, where = "1=1") =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).first<{ n: number }>())!.n;

async function reset() {
  for (const t of [
    "status_events",
    "tailors",
    "decodes",
    "payments",
    "usage",
    "rate_buckets",
    "refresh_tokens",
    "auth_codes",
    "users",
    "job_cache",
    "company_boards",
    "signups_ip",
    "stripe_events",
    "spend",
    "careers_checks",
    "job_sightings",
    "jobs",
  ])
    await db.exec(`DELETE FROM ${t}`);
}

async function user(id: string, email: string, o: { pass?: string; created?: string } = {}) {
  await run(
    "INSERT INTO users (id, email, pass_expires_at, created_at) VALUES (?, ?, ?, ?)",
    id,
    email,
    o.pass ?? null,
    o.created ?? "2026-01-01T00:00:00.000Z",
  );
}

async function decode(id: string, uid: string, status: string, expires: string | null) {
  await run(
    `INSERT INTO decodes (id, user_id, job_hash, company_key, job_url, source, title, analysis_json,
       ghost_json, ghost_level, model_analysis, status, status_updated_at, created_at, expires_at)
     VALUES (?, ?, ?, 'acme', 'https://x.test/1', 'linkedin', 'Eng', '{}', '{}', 'low', 'm', ?, ?, ?, ?)`,
    id,
    uid,
    `h-${id}`,
    status,
    PAST,
    PAST,
    expires,
  );
}

describe("purge", () => {
  beforeEach(async () => {
    await reset();
    await user("u1", "alice@example.test");
    // decodes: expired saved (deleted); unexpired saved, pass/NULL saved, expired-but-applied (kept)
    await decode("d-expired", "u1", "saved", PAST);
    await decode("d-fresh", "u1", "saved", FUTURE);
    await decode("d-null", "u1", "saved", null);
    await decode("d-applied", "u1", "applied", PAST);
    await run("INSERT INTO status_events VALUES ('d-applied','applied','manual',?)", PAST);
    await run("INSERT INTO job_cache VALUES ('c-old','u','t','c','{}','m',1,0,?,?)", PAST, PAST);
    await run("INSERT INTO job_cache VALUES ('c-new','u','t','c','{}','m',1,0,?,?)", PAST, FUTURE);
    await run("INSERT INTO company_boards VALUES ('b-old',NULL,NULL,'none',?,?)", PAST, PAST);
    await run("INSERT INTO company_boards VALUES ('b-new',NULL,NULL,'none',?,?)", PAST, FUTURE);
    for (const d of [OLD_DAY, NEW_DAY]) {
      await run("INSERT INTO usage VALUES ('u1','decode',?,1,5)", d);
      await run("INSERT INTO signups_ip VALUES ('ip',?,1)", d);
      await run("INSERT INTO rate_buckets VALUES ('u1',?,1)", `m:${d}T10:00`);
      await run("INSERT INTO rate_buckets VALUES ('u1',?,1)", `h:${d}T10`);
    }
    // decode in-flight claims: one two days old (purged), one from the current window (kept)
    const win = (ms: number) => Math.floor(ms / (LIMITS.duplicateWindowSeconds * 1000));
    const h64 = "ab".repeat(32);
    await run(
      "INSERT INTO rate_buckets VALUES ('u1',?,1)",
      `dup:${h64}:${win(now().getTime() - 2 * 86_400_000)}`,
    );
    await run("INSERT INTO rate_buckets VALUES ('u1',?,1)", `dup:${h64}:${win(now().getTime())}`);
    await run("INSERT INTO stripe_events VALUES ('e-old','x',?)", "2026-10-01T00:00:00.000Z");
    await run("INSERT INTO stripe_events VALUES ('e-new','x',?)", "2026-12-01T00:00:00.000Z");
    await run("INSERT INTO refresh_tokens VALUES ('r-used','u1',?,?)", FUTURE, PAST);
    await run("INSERT INTO refresh_tokens VALUES ('r-exp','u1',?,NULL)", PAST);
    await run("INSERT INTO refresh_tokens VALUES ('r-live','u1',?,NULL)", FUTURE);
    await run("INSERT INTO auth_codes VALUES ('a-used','u1',?,?)", FUTURE, PAST);
    await run("INSERT INTO auth_codes VALUES ('a-exp','u1',?,NULL)", PAST);
    await run("INSERT INTO auth_codes VALUES ('a-live','u1',?,NULL)", FUTURE);
    // job memory, all old: must survive
    await run(
      "INSERT INTO jobs VALUES ('j1','acme','Acme','Eng','eng','0000',NULL,?,?,1)",
      PAST,
      PAST,
    );
    await run(
      "INSERT INTO job_sightings VALUES ('j1','https://x.test/1','linkedin',NULL,0,?)",
      PAST,
    );
    await run(
      `INSERT INTO careers_checks (job_hash, company_key, status, checked_at, next_check_at)
       VALUES ('j1','acme','found_open',?,NULL)`,
      PAST,
    );
  });

  const ids = async (sql: string) =>
    ((await db.prepare(sql).all<{ k: string }>()).results ?? []).map((r) => r.k).sort();

  it("deletes expired rows and keeps everything else", async () => {
    const r = await purge(testEnv(db));
    expect(r).toEqual({
      decodes: 1,
      jobCache: 1,
      companyBoards: 1,
      usage: 1,
      signupsIp: 1,
      rateBuckets: 3,
      stripeEvents: 1,
      refreshTokens: 2,
      authCodes: 2,
    });
    expect(await ids("SELECT id AS k FROM decodes")).toEqual(["d-applied", "d-fresh", "d-null"]);
    expect(await ids("SELECT job_hash AS k FROM job_cache")).toEqual(["c-new"]);
    expect(await ids("SELECT company_key AS k FROM company_boards")).toEqual(["b-new"]);
    expect(await ids("SELECT period AS k FROM usage")).toEqual([NEW_DAY]);
    expect(await ids("SELECT day AS k FROM signups_ip")).toEqual([NEW_DAY]);
    expect(await ids("SELECT bucket AS k FROM rate_buckets")).toEqual([
      `dup:${"ab".repeat(32)}:${Math.floor(now().getTime() / (LIMITS.duplicateWindowSeconds * 1000))}`,
      `h:${NEW_DAY}T10`,
      `m:${NEW_DAY}T10:00`,
    ]);
    expect(await ids("SELECT id AS k FROM stripe_events")).toEqual(["e-new"]);
    expect(await ids("SELECT token_hash AS k FROM refresh_tokens")).toEqual(["r-live"]);
    expect(await ids("SELECT code_hash AS k FROM auth_codes")).toEqual(["a-live"]);
  });

  it("never touches the job-memory tables or status_events of kept decodes", async () => {
    await purge(testEnv(db));
    expect(await count("jobs")).toBe(1);
    expect(await count("job_sightings")).toBe(1);
    expect(await count("careers_checks")).toBe(1);
    expect(await count("status_events")).toBe(1);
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
    await user("u1", "alice@example.test", { created: `${YDAY}T09:00:00.000Z` });
    await user("u2", "bob@example.test", { pass: FUTURE });
    await user("u3", "carol@example.test"); // free, 16 attempts > 15
    await user("u4", "dave@example.test"); // free, exactly 15: not flagged
    await user("u5", "erin@example.test", { pass: FUTURE }); // pass, 100 attempts < 120: not flagged
    await user("u6", "frank@example.test", { pass: FUTURE }); // pass, 121 > 120
    await user("u7", "gina@example.test"); // already flagged: not newly flagged
    await run("UPDATE users SET flagged = 1 WHERE id = 'u7'");
    await run("INSERT INTO spend VALUES (?, 1500000, 2500000, 30, 10)", YDAY);
    await run("INSERT INTO spend VALUES ('2026-12-06', 9, 9, 9, 9)");
    await run("INSERT INTO usage VALUES ('u1','decode',?,4,800000)", YDAY);
    await run("INSERT INTO usage VALUES ('u2','decode',?,2,2200000)", YDAY);
    await run("INSERT INTO usage VALUES ('u2','tailor',?,1,300000)", YDAY);
    await run("INSERT INTO usage VALUES ('u3','decode',?,5,100000)", YDAY);
    await run("INSERT INTO usage VALUES ('u1','decode','2026-12-06',9,9000000)");
    for (const [u, n] of [
      ["u3", 16],
      ["u4", 15],
      ["u5", 100],
      ["u6", 121],
      ["u7", 500],
    ] as const) {
      await run("INSERT INTO rate_buckets VALUES (?,?,?)", u, `h:${YDAY}T10`, n - 1);
      await run("INSERT INTO rate_buckets VALUES (?,?,1)", u, `h:${YDAY}T11`);
      await run("INSERT INTO rate_buckets VALUES (?,?,?)", u, `m:${YDAY}T10:00`, 99); // minute buckets ignored
      await run("INSERT INTO rate_buckets VALUES (?,?,?)", u, "h:2026-12-06T10", 999); // other day ignored
    }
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
    await decode("d1", "u1", "applied", null);
    const ev = (st: string, via: string, at = `${YDAY}T12:00:00.000Z`) =>
      run("INSERT INTO status_events VALUES ('d1', ?, ?, ?)", st, via, at);
    await ev("saved", "auto");
    await ev("applied", "apply_click_toast");
    await ev("applied", "apply_click_toast");
    await ev("applied", "manual");
    await ev("applied", "manual", "2026-12-06T12:00:00.000Z");
    await ev("interviewing", "followup_card");
    await ev("rejected", "followup_card");
    await ev("applied", "followup_card"); // "Nothing yet"
    await run(
      "INSERT INTO payments VALUES ('cs1','u2','pi1',1900,60,'paid',?)",
      `${YDAY}T10:00:00.000Z`,
    );
    await run(
      "INSERT INTO payments VALUES ('cs2','u5','pi2',1900,60,'refunded',?)",
      `${YDAY}T11:00:00.000Z`,
    );
    await run(
      "INSERT INTO payments VALUES ('cs3','u6','pi3',1900,60,'paid','2026-12-06T11:00:00.000Z')",
    );
  }

  const EXPECTED = [
    "**tl;da report for 2026-12-07**",
    "Spend: free $1.50, paid $2.50",
    "Model calls: 30, cache hit 25%",
    "Decodes: 11, avg cost $0.28",
    "Careers checks: found_open 2, not_found 1",
    "Applications captured: apply_click_toast 2, followup_card 1, manual 1",
    "Follow-ups: 3 answered, 67% reported an outcome",
    "New users: 1",
    "Passes: 2 sold, 1 refunded",
    "Top users by cost: b***@example.test $2.50, a***@example.test $0.80, c***@example.test $0.10",
    "Newly flagged: c***@example.test (16 attempts, limit 5/day), f***@example.test (121 attempts, limit 40/day)",
  ].join("\n");

  it("POSTs the exact Discord payload to the webhook", async () => {
    await seedYesterday();
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    const res = await report(testEnv(db, { REPORT_WEBHOOK_URL: URL }), {
      fetch: fetchMock as unknown as typeof fetch,
    });
    expect(res.sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(URL);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ username: "tl;da", content: EXPECTED });
    expect(init.body as string).not.toMatch(/alice@|bob@|carol@|frank@/);
  });

  it("flags only users over 3x their plan's daily limit, and only once", async () => {
    await seedYesterday();
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    const env = testEnv(db, { REPORT_WEBHOOK_URL: URL });
    await report(env, { fetch: f as unknown as typeof fetch });
    const flagged = (
      await db.prepare("SELECT id FROM users WHERE flagged = 1 ORDER BY id").all<{ id: string }>()
    ).results.map((r) => r.id);
    expect(flagged).toEqual(["u3", "u6", "u7"]);
    // second run: already flagged, so not "newly" flagged
    const second = await report(env, { fetch: f as unknown as typeof fetch });
    expect(second.payload!.content).toContain("Newly flagged: none");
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
    expect(await count("users", "flagged = 1")).toBe(1); // nothing flagged when skipped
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
    const logged = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    expect(logged).not.toContain("SECRET-TOKEN");
    expect(logged).not.toMatch(/@example\.test/);
  });

  it("reports zeros on an empty day", async () => {
    await reset();
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    const res = await report(testEnv(db, { REPORT_WEBHOOK_URL: URL }), {
      fetch: f as unknown as typeof fetch,
    });
    expect(res.payload!.content).toContain("Decodes: 0, avg cost $0.00");
    expect(res.payload!.content).toContain("Top users by cost: none");
  });
});

describe("helpers", () => {
  it("masks emails and formats integer micros", () => {
    expect(maskEmail("matthew@gmail.com")).toBe("m***@gmail.com");
    expect(maskEmail("nonsense")).toBe("***");
    expect(formatMicros(0)).toBe("$0.00");
    expect(formatMicros(1_234_567)).toBe("$1.23");
    expect(formatMicros(999_999)).toBe("$1.00");
  });
});

describe("runScheduled dispatch", () => {
  it("runs purge on its cron and report on its cron", async () => {
    await reset();
    await user("u1", "alice@example.test");
    await decode("d-expired", "u1", "saved", PAST);
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", f);
    const env = testEnv(db, { REPORT_WEBHOOK_URL: URL });
    const ctx = { waitUntil() {} };

    await runScheduled({ cron: CRONS.report }, env, ctx);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await count("decodes")).toBe(1); // report does not purge

    await runScheduled({ cron: CRONS.purge }, env, ctx);
    expect(f).toHaveBeenCalledTimes(1); // purge does not report
    expect(await count("decodes")).toBe(0);
    vi.unstubAllGlobals();
  });
});
