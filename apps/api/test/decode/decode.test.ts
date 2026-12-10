import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PLANS, costMicros } from "@tlda/shared";
import { setClock } from "../../src/lib/clock";
import { createTestDb } from "../helpers/db";
import { fixture, GH_STRIPE, mockAts } from "../careers/helpers";
import {
  ANALYSIS,
  MATCH,
  T0,
  eventNames,
  jobReq,
  makeHarness,
  readEvents,
  resumeReq,
} from "./helpers";

let db: D1Database;
let dispose: () => Promise<void>;
beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());
beforeEach(async () => {
  setClock(T0);
  for (const t of [
    "decodes",
    "job_cache",
    "careers_checks",
    "company_boards",
    "job_sightings",
    "jobs",
    "usage",
    "rate_buckets",
    "spend",
    "refresh_tokens",
    "users",
  ])
    await db.prepare(`DELETE FROM ${t}`).run();
});
afterEach(() => setClock());

const n = async (sql: string) => (await db.prepare(sql).first<{ n: number }>())!.n;
const usageCount = async () =>
  (await db
    .prepare("SELECT COALESCE(SUM(count),0) AS n FROM usage WHERE kind='decode'")
    .first<{ n: number }>())!.n;
const spend = async () =>
  (await db
    .prepare("SELECT COALESCE(SUM(free_micros+paid_micros),0) AS n FROM spend")
    .first<{ n: number }>())!.n;
const advance = (sec: number) => setClock(new Date(Date.parse(T0) + sec * 1000));

describe("POST /v1/decode", () => {
  it("cold decode: 2 model calls, SPEC event order, row saved, quota charged once", async () => {
    const h = makeHarness(db);
    const { accessToken } = await h.login();
    const res = await h.decode(accessToken, { job: jobReq(), resume: await resumeReq() });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const evs = await readEvents(res);
    expect(eventNames(evs)).toEqual([
      "meta",
      "section:job",
      "section:requirements",
      "section:flags",
      "section:salary",
      "section:ghost",
      "section:company",
      "section:match",
      "done",
    ]);
    expect(h.model.calls.map((c) => c.kind)).toEqual(["analyze", "match"]);
    expect(h.model.calls.every((c) => c.url.endsWith("/v1/messages"))).toBe(true);
    const meta = evs[0]!;
    if (meta.event !== "meta") throw new Error();
    expect(meta.data.cached).toEqual({ analysis: false, match: false });
    expect(meta.data.models).toEqual({ analysis: "claude-haiku-5-5", match: "claude-haiku-5-5" });
    const done = evs.at(-1)!;
    if (done.event !== "done") throw new Error();
    expect(done.data.usage.used).toBe(1);
    expect(done.data.usage.limit).toBe(PLANS.free.decodesPerDay);

    const row = await db.prepare("SELECT * FROM decodes").first<Record<string, unknown>>();
    expect(row).toMatchObject({
      id: meta.data.decodeId,
      status: "saved",
      company_key: "northwind freight",
      match_tier: "cheap",
      score: MATCH.score,
      ghost_level: expect.any(String),
    });
    expect(row!.expires_at).toBe("2027-06-05T10:00:00.000Z"); // +180 d
    const expected =
      costMicros("claude-haiku-5-5", {
        inputTokens: 1500,
        cachedInputTokens: 0,
        outputTokens: 400,
      }) +
      costMicros("claude-haiku-5-5", { inputTokens: 900, cachedInputTokens: 0, outputTokens: 200 });
    expect(row!.cost_micros).toBe(expected);
    expect(await spend()).toBe(expected);
    expect(await n("SELECT COUNT(*) AS n FROM job_cache")).toBe(1);
    // resume text is never stored
    expect(JSON.stringify(row)).not.toContain("Zebra-sentinel");
  });

  it("P3-00: over-budget and legacy-shaped model output is trimmed before it is streamed or stored", async () => {
    const h = makeHarness(db);
    const long = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
    h.model.output.analysis = {
      ...ANALYSIS,
      summary: ["a", "b", "c"],
      requirements: [{ id: "r1", text: long(30), kind: "must" }],
      flags: Array.from({ length: 6 }, (_, i) => ({
        phrase: `p${i}`,
        meaning: long(30),
        severity: "warn",
      })),
    };
    h.model.output.match = {
      ...MATCH,
      verdict: `Strong fit! ${long(30)}`,
      verdictDetail: "legacy",
      requirements: [
        { id: "r1", met: "yes", evidence: long(30) },
        { id: "r2", met: "no", evidence: null },
        { id: "r3", met: "no", evidence: null },
      ],
      gaps: ["No Kubernetes experience in production"],
    };
    const { accessToken } = await h.login();
    const evs = await readEvents(
      await h.decode(accessToken, { job: jobReq(), resume: await resumeReq() }),
    );
    expect(eventNames(evs)).not.toContain("section:summary");
    const sec = <K extends string>(key: K) => {
      const e = evs.find((x) => x.event === "section" && x.data.key === key);
      if (!e || e.event !== "section") throw new Error(key);
      return e.data.data as never as Record<string, unknown> & unknown[];
    };
    const reqs = sec("requirements") as unknown as { text: string }[];
    expect(reqs[0]!.text.split(" ")).toHaveLength(12);
    const flags = sec("flags") as unknown as { meaning: string }[];
    expect(flags).toHaveLength(4);
    expect(flags[0]!.meaning.split(" ")).toHaveLength(12);
    const m = sec("match") as unknown as {
      verdict: string;
      verdictDetail?: string;
      gaps: string[];
    };
    expect(m.verdict).toBe("Worth applying.");
    expect(m.verdictDetail).toBeUndefined();
    expect(m.gaps).toEqual(["Kubernetes"]);
    const row = await db.prepare("SELECT * FROM decodes").first<Record<string, string>>();
    expect(JSON.stringify(row)).not.toContain("legacy");
  });

  it("second user on a cached job: only step 2 runs, analysis cached, quota charged", async () => {
    const h = makeHarness(db);
    const a = await h.login("a@example.com");
    const b = await h.login("b@example.com");
    const job = jobReq();
    await readEvents(await h.decode(a.accessToken, { job }));
    expect(h.model.calls).toHaveLength(1);
    const res = await h.decode(b.accessToken, {
      job: { ...job, url: `${job.url}?x=1` },
      resume: await resumeReq(),
    });
    const evs = await readEvents(res);
    expect(h.model.calls.map((c) => c.kind)).toEqual(["analyze", "match"]);
    const meta = evs[0]!;
    if (meta.event !== "meta") throw new Error();
    expect(meta.data.cached).toEqual({ analysis: true, match: false });
    const done = evs.at(-1)!;
    if (done.event !== "done") throw new Error();
    expect(done.data.usage.used).toBe(1); // a real match call is a non-cached call: charged
  });

  it("full cache hit (same user, job, resume): zero model calls, $0, quota unchanged", async () => {
    const h = makeHarness(db);
    const { accessToken } = await h.login();
    const job = jobReq();
    const resume = await resumeReq();
    await readEvents(await h.decode(accessToken, { job, resume }));
    const spent = await spend();
    const used = await usageCount();
    h.model.calls.length = 0;
    advance(120);
    const evs = await readEvents(await h.decode(accessToken, { job, resume }));
    expect(h.model.calls).toHaveLength(0);
    const meta = evs[0]!;
    if (meta.event !== "meta") throw new Error();
    expect(meta.data.cached).toEqual({ analysis: true, match: true });
    expect(await spend()).toBe(spent);
    expect(await usageCount()).toBe(used);
    const done = evs.at(-1)!;
    if (done.event !== "done") throw new Error();
    expect(done.data.usage.used).toBe(1);
    const rows = await db
      .prepare("SELECT cost_micros FROM decodes ORDER BY created_at")
      .all<{ cost_micros: number }>();
    expect(rows.results[1]!.cost_micros).toBe(0);
    expect(
      (await db.prepare("SELECT cache_hits FROM spend").first<{ cache_hits: number }>())!
        .cache_hits,
    ).toBe(2);
  });

  it("no resume: one call, no match event, match null in the row", async () => {
    const h = makeHarness(db);
    const { accessToken } = await h.login();
    const evs = await readEvents(await h.decode(accessToken, { job: jobReq() }));
    expect(h.model.calls.map((c) => c.kind)).toEqual(["analyze"]);
    expect(eventNames(evs)).not.toContain("section:match");
    const row = await db
      .prepare("SELECT match_json, score, match_tier FROM decodes")
      .first<Record<string, unknown>>();
    expect(row).toEqual({ match_json: null, score: null, match_tier: null });
  });

  it("pass user matches with the premium model", async () => {
    const h = makeHarness(db);
    const { accessToken } = await h.login("p@example.com", true);
    await readEvents(await h.decode(accessToken, { job: jobReq(), resume: await resumeReq() }));
    expect(h.model.calls.map((c) => c.model)).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5"]);
    expect(
      await db
        .prepare("SELECT match_tier, expires_at FROM decodes")
        .first<Record<string, unknown>>(),
    ).toEqual({
      match_tier: "premium",
      expires_at: null,
    });
  });

  it("careers pending: ghost is sent twice when the check resolves before step 2 finishes", async () => {
    const slowAts = mockAts({ [GH_STRIPE]: fixture("greenhouse-stripe") });
    const slowFetch: typeof slowAts.fetch = async (u, i) => {
      await new Promise((r) => setTimeout(r, 120));
      return slowAts.fetch(u, i);
    };
    const h = makeHarness(db, { careersFetch: slowFetch, inlineMs: 10 });
    h.model.matchDelayMs = 600;
    const { accessToken } = await h.login();
    const evs = await readEvents(
      await h.decode(accessToken, {
        job: jobReq({ company: "Stripe" }),
        resume: await resumeReq(),
      }),
    );
    const names = eventNames(evs);
    expect(names.filter((x) => x === "section:ghost")).toHaveLength(2);
    expect(names.indexOf("section:company")).toBe(names.indexOf("section:ghost") + 1);
    expect(names.lastIndexOf("section:ghost")).toBeLessThan(names.indexOf("section:match"));
    const ghosts = evs.flatMap((e) =>
      e.event === "section" && e.data.key === "ghost" ? [e.data.data] : [],
    );
    expect(ghosts[0]!.careers.status).toBe("pending");
    expect(ghosts[1]!.careers.status).not.toBe("pending");
    // the persisted ghost is the final one
    const row = await db.prepare("SELECT ghost_json FROM decodes").first<{ ghost_json: string }>();
    expect(JSON.parse(row!.ghost_json).careers.status).toBe(ghosts[1]!.careers.status);
  });

  it("careers pending and step 2 finishes first: ghost is sent once, still pending", async () => {
    const hang = mockAts({ [GH_STRIPE]: fixture("greenhouse-stripe") });
    const slow: typeof hang.fetch = async (u, i) => {
      await new Promise((r) => setTimeout(r, 300));
      return hang.fetch(u, i);
    };
    const h = makeHarness(db, { careersFetch: slow, inlineMs: 10 });
    const { accessToken } = await h.login();
    const evs = await readEvents(
      await h.decode(accessToken, {
        job: jobReq({ company: "Stripe" }),
        resume: await resumeReq(),
      }),
    );
    expect(eventNames(evs).filter((x) => x === "section:ghost")).toHaveLength(1);
  });

  it("a Greenhouse-hosted job reports found_open with the plain reason", async () => {
    const h = makeHarness(db);
    const { accessToken } = await h.login();
    const evs = await readEvents(
      await h.decode(accessToken, {
        job: jobReq({
          source: "greenhouse",
          url: "https://boards.greenhouse.io/northwind/jobs/4242424",
          company: "Northwind Freight",
        }),
      }),
    );
    const ghost = evs.flatMap((e) =>
      e.event === "section" && e.data.key === "ghost" ? [e.data.data] : [],
    )[0]!;
    expect(ghost.careers.status).toBe("found_open");
    expect(ghost.signals.map((s) => s.detail)).toContain(
      "Live on Northwind Freight's own careers page",
    );
    expect(h.ats.calls).toHaveLength(0);
  });

  it("uses the request's company for company_key, not the shared jobs row", async () => {
    const h = makeHarness(db);
    const a = await h.login("a@example.com");
    const b = await h.login("b@example.com");
    const text = jobReq().text;
    await readEvents(
      await h.decode(a.accessToken, { job: jobReq({ company: "Acme, Inc." }, text) }),
    );
    await readEvents(
      await h.decode(b.accessToken, { job: jobReq({ company: "Globex LLC" }, text) }),
    );
    const keys = await db
      .prepare("SELECT company_key FROM decodes ORDER BY company_key")
      .all<{ company_key: string }>();
    expect(keys.results.map((r) => r.company_key)).toEqual(["acme", "globex"]);
  });

  describe("company stats", () => {
    const seed = async (count: number, status = "applied") => {
      await db
        .prepare("INSERT INTO users (id, email, created_at) VALUES ('other','o@x.test',?)")
        .bind(T0)
        .run();
      for (let i = 0; i < count; i++)
        await db
          .prepare(
            `INSERT INTO decodes (id,user_id,job_hash,company_key,job_url,source,title,analysis_json,ghost_json,ghost_level,
               model_analysis,status,status_updated_at,applied_at,shared,created_at)
             VALUES (?, 'other', ?, 'northwind freight','https://x.test/${i}','linkedin','t','{}','{}','low','m',?,?,?,1,?)`,
          )
          .bind(`s${i}`, `h${i}`, status, T0, T0, T0)
          .run();
    };
    const stats = (evs: Awaited<ReturnType<typeof readEvents>>) =>
      evs.flatMap((e) =>
        e.event === "section" && e.data.key === "company" ? [e.data.data] : [],
      )[0]!;

    it("below the threshold: numbers are null", async () => {
      await seed(4);
      const h = makeHarness(db);
      const { accessToken } = await h.login("pass@example.com", true);
      const s = stats(await readEvents(await h.decode(accessToken, { job: jobReq() })));
      expect(s).toMatchObject({
        belowThreshold: true,
        locked: false,
        responseRate: null,
        heardBack: null,
        applied: 0,
      });
    });
    it("free non-contributor is locked; pass user sees numbers", async () => {
      await seed(6, "rejected");
      const h = makeHarness(db);
      const free = await h.login("free@example.com");
      const locked = stats(await readEvents(await h.decode(free.accessToken, { job: jobReq() })));
      expect(locked).toMatchObject({
        locked: true,
        belowThreshold: false,
        responseRate: null,
        applied: 0,
      });
      const pass = await h.login("pass@example.com", true);
      const open = stats(await readEvents(await h.decode(pass.accessToken, { job: jobReq() })));
      expect(open).toMatchObject({ locked: false, applied: 6, heardBack: 6, responseRate: 1 });
      expect(JSON.stringify(open)).not.toContain("other");
    });
  });

  it("closes the stream right after done even when the careers check hangs", async () => {
    const hang: typeof fetch = () => new Promise(() => {});
    const h = makeHarness(db, { careersFetch: hang as never, inlineMs: 10 });
    const { accessToken } = await h.login();
    const t = Date.now();
    const evs = await readEvents(
      await h.decode(accessToken, { job: jobReq({ company: "Stripe" }) }),
    );
    expect(eventNames(evs).at(-1)).toBe("done");
    expect(Date.now() - t).toBeLessThan(2_000);
  });

  it("locked viewers do not learn belowThreshold from the real count", async () => {
    const h = makeHarness(db);
    const free = await h.login("free@example.com");
    const evs = await readEvents(await h.decode(free.accessToken, { job: jobReq() }));
    const s = evs.flatMap((e) =>
      e.event === "section" && e.data.key === "company" ? [e.data.data] : [],
    )[0]!;
    expect(s).toMatchObject({ locked: true, belowThreshold: false, applied: 0 });
  });

  describe("blocked before any model call", () => {
    it("two concurrent identical requests: one runs, one is 409, one model run", async () => {
      const h = makeHarness(db);
      const { accessToken } = await h.login();
      const job = jobReq();
      const [a, b] = await Promise.all([
        h.decode(accessToken, { job }),
        h.decode(accessToken, { job }),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      await readEvents(a.status === 200 ? a : b);
      expect(h.model.calls).toHaveLength(1);
      expect(await usageCount()).toBe(1);
    });

    it("a gate rejection releases the claim so a retry is not a duplicate", async () => {
      const h = makeHarness(db);
      const { accessToken } = await h.login();
      const job = jobReq();
      await db.prepare("INSERT INTO spend (day, free_micros) VALUES ('2026-12-07', 2000000)").run();
      expect((await h.decode(accessToken, { job })).status).toBe(503);
      await db.prepare("DELETE FROM spend").run();
      expect((await h.decode(accessToken, { job })).status).toBe(200);
    });

    it("duplicate within 60 s -> 409, then allowed after", async () => {
      const h = makeHarness(db);
      const { accessToken } = await h.login();
      const job = jobReq();
      await readEvents(await h.decode(accessToken, { job }));
      advance(30);
      const dup = await h.decode(accessToken, { job });
      expect(dup.status).toBe(409);
      expect(await dup.json()).toMatchObject({ error: { code: "duplicate" } });
      expect(h.model.calls).toHaveLength(1);
      advance(61);
      expect((await h.decode(accessToken, { job })).status).toBe(200);
    });

    it("free 6th decode of the day -> 402 with zero model calls", async () => {
      const h = makeHarness(db);
      const { accessToken } = await h.login();
      for (let i = 0; i < 5; i++) await readEvents(await h.decode(accessToken, { job: jobReq() }));
      const before = h.model.calls.length;
      const res = await h.decode(accessToken, { job: jobReq() });
      expect(res.status).toBe(402);
      expect(await res.json()).toMatchObject({
        error: { code: "quota_exceeded", resetsAt: "2026-12-08T00:00:00.000Z" },
      });
      expect(h.model.calls).toHaveLength(before);
    });

    it("FREE_DAILY_BUDGET_MICROS=50000 -> 503 free_paused once spent", async () => {
      const h = makeHarness(db);
      const { accessToken } = await h.login();
      const over = { FREE_DAILY_BUDGET_MICROS: "50000" };
      await db.prepare("INSERT INTO spend (day, free_micros) VALUES ('2026-12-07', 50000)").run();
      const res = await h.decode(accessToken, { job: jobReq() }, over);
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ error: { code: "free_paused" } });
      expect(h.model.calls).toHaveLength(0);
    });

    it("rate limit (11th in a minute) -> 429, no model call; flagged -> 403", async () => {
      const h = makeHarness(db);
      const { accessToken, user } = await h.login("pass@example.com", true);
      for (let i = 0; i < 10; i++) await readEvents(await h.decode(accessToken, { job: jobReq() }));
      const calls = h.model.calls.length;
      expect((await h.decode(accessToken, { job: jobReq() })).status).toBe(429);
      expect(h.model.calls).toHaveLength(calls);
      await db.prepare("UPDATE users SET flagged = 1 WHERE id = ?").bind(user.id).run();
      expect((await h.decode(accessToken, { job: jobReq() })).status).toBe(403);
    });

    it("validation: bad body 400, not a job 422, bad resume hash 400, no token 401", async () => {
      const h = makeHarness(db);
      const { accessToken } = await h.login();
      expect((await h.decode(accessToken, { nope: 1 })).status).toBe(400);
      expect((await h.decode(accessToken, { job: jobReq({}, "x".repeat(700)) })).status).toBe(422);
      const resume = { ...(await resumeReq()), hash: "a".repeat(64) };
      expect((await h.decode(accessToken, { job: jobReq(), resume })).status).toBe(400);
      expect((await h.decode("bad", { job: jobReq() })).status).toBe(401);
      expect(h.model.calls).toHaveLength(0);
      expect(await usageCount()).toBe(0);
    });
  });

  it("free history cap: the 51st decode deletes the oldest saved one", async () => {
    const h = makeHarness(db);
    const { accessToken, user } = await h.login();
    for (let i = 0; i < PLANS.free.historyLimit!; i++) {
      await db
        .prepare(
          `INSERT INTO decodes (id,user_id,job_hash,company_key,job_url,source,title,analysis_json,ghost_json,ghost_level,
             model_analysis,status,status_updated_at,created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          `old${String(i).padStart(2, "0")}`,
          user.id,
          `h${i}`,
          "k",
          "https://x.test",
          "linkedin",
          "t",
          "{}",
          "{}",
          "low",
          "m",
          i === 1 ? "applied" : "saved",
          T0,
          `2026-11-${String(1 + (i % 28)).padStart(2, "0")}T00:00:0${i % 10}.000Z`,
        )
        .run();
    }
    const oldest = (await db
      .prepare("SELECT id FROM decodes WHERE status='saved' ORDER BY created_at, id LIMIT 1")
      .first<{ id: string }>())!.id;
    await readEvents(await h.decode(accessToken, { job: jobReq() }));
    expect(await n("SELECT COUNT(*) AS n FROM decodes")).toBe(50);
    expect(await db.prepare("SELECT 1 FROM decodes WHERE id = ?").bind(oldest).first()).toBeNull();
    expect(await db.prepare("SELECT 1 FROM decodes WHERE id = 'old01'").first()).not.toBeNull(); // applied: kept
  });

  describe("model failure after the stream started", () => {
    it("match fails: error event, no decode row, spend recorded, quota not charged", async () => {
      const h = makeHarness(db);
      h.model.fail.match = true;
      const { accessToken } = await h.login();
      const res = await h.decode(accessToken, { job: jobReq(), resume: await resumeReq() });
      expect(res.status).toBe(200);
      const evs = await readEvents(res);
      const names = eventNames(evs);
      expect(names.at(-1)).toBe("error");
      expect(names).toContain("section:salary");
      expect(names).not.toContain("section:match");
      expect(names).not.toContain("done");
      const err = evs.at(-1)!;
      if (err.event !== "error") throw new Error();
      expect(err.data.code).toBe("model_error");
      expect(await n("SELECT COUNT(*) AS n FROM decodes")).toBe(0);
      expect(await usageCount()).toBe(0);
      expect(await spend()).toBeGreaterThan(0);
      // the analysis was still cached for everyone
      expect(await n("SELECT COUNT(*) AS n FROM job_cache")).toBe(1);
    });

    it("analysis fails: error event, quota not charged", async () => {
      const h = makeHarness(db);
      h.model.fail.analyze = true;
      const { accessToken } = await h.login();
      const evs = await readEvents(await h.decode(accessToken, { job: jobReq() }));
      expect(eventNames(evs)).toEqual(["meta", "error"]);
      expect(await usageCount()).toBe(0);
      expect(await spend()).toBeGreaterThan(0);
    });

    it("logs why it failed (code and schema paths), never the job or resume text", async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        const h = makeHarness(db);
        h.model.fail.match = true;
        const { accessToken } = await h.login();
        const job = jobReq();
        const resume = await resumeReq();
        await readEvents(await h.decode(accessToken, { job, resume }));
        const lines = spy.mock.calls.map((c) => c.map(String).join(" "));
        const line = lines.find((l) => l.includes("decode_failed"));
        expect(line).toBeDefined();
        const log = JSON.parse(line!) as { code: string; detail?: string };
        expect(log.code).toBe("model_error");
        expect(log.detail).toMatch(/schema/);
        for (const l of lines) {
          expect(l).not.toContain(job.text.slice(0, 40));
          expect(l).not.toContain(resume.text.slice(0, 40));
        }
      } finally {
        spy.mockRestore();
      }
    });
  });
});

it("fixture sanity", () => expect(ANALYSIS.requirements.length).toBe(3));

describe("GET /v1/decodes/:id cached flags agree with the SSE meta event", () => {
  async function run(h: ReturnType<typeof makeHarness>, token: string, body: unknown) {
    const evs = await readEvents(await h.decode(token, body));
    const meta = evs[0]!;
    if (meta.event !== "meta") throw new Error();
    const res = await h.request(`/decodes/${meta.data.decodeId}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    const detail = (await res.json()) as { cached: { analysis: boolean; match: boolean } };
    return { stream: meta.data.cached, history: detail.cached };
  }

  it("first user, second user on the same job, same user again, and no resume", async () => {
    const h = makeHarness(db);
    const a = await h.login("a@example.com");
    const b = await h.login("b@example.com");
    const job = jobReq();
    const resume = await resumeReq();

    const first = await run(h, a.accessToken, { job, resume });
    expect(first.stream).toEqual({ analysis: false, match: false });
    expect(first.history).toEqual(first.stream);

    advance(1);
    const second = await run(h, b.accessToken, { job, resume });
    expect(second.stream).toEqual({ analysis: true, match: false });
    expect(second.history).toEqual(second.stream);

    advance(120);
    const again = await run(h, b.accessToken, { job, resume });
    expect(again.stream).toEqual({ analysis: true, match: true });
    expect(again.history).toEqual(again.stream);

    advance(240);
    const noResume = await run(h, a.accessToken, { job });
    expect(noResume.history).toEqual(noResume.stream);
    expect(noResume.history).toEqual({ analysis: true, match: false });

    const fresh = await run(h, a.accessToken, { job: jobReq() });
    expect(fresh.history).toEqual({ analysis: false, match: false });
  });

  it("same-millisecond decodes of one job still order by insertion", async () => {
    const h = makeHarness(db);
    const a = await h.login("a@example.com");
    const b = await h.login("b@example.com");
    const job = jobReq();
    const first = await run(h, a.accessToken, { job });
    const second = await run(h, b.accessToken, { job });
    expect(first.history).toEqual({ analysis: false, match: false });
    expect(second.history).toEqual({ analysis: true, match: false });
  });
});
