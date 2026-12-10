import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { careersCheck, matchJob, type BoardFetchResult } from "../../src/careers";
import { fetchBoard } from "../../src/careers/clients";
import { setClock } from "../../src/lib/clock";
import { createTestDb, testEnv } from "../helpers/db";
import { ASHBY_RAMP, GH_STRIPE, LEVER_PALANTIR, fixture, job, mockAts, row } from "./helpers";

const T0 = "2026-12-07T10:00:00.000Z";
let db: D1Database;
let dispose: () => Promise<void>;
let env: ReturnType<typeof testEnv>;

beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());
beforeEach(async () => {
  setClock(T0);
  env = testEnv(db);
  await db.exec("DELETE FROM careers_checks; DELETE FROM company_boards;");
});
afterEach(() => setClock());

const opts = (fetch: ReturnType<typeof mockAts>["fetch"], timeoutMs = 2_500) => ({
  fetch,
  timeoutMs,
});

describe("careersCheck: found", () => {
  it("found by exact id from the apply URL (one fetch)", async () => {
    const ats = mockAts({ [GH_STRIPE]: fixture("greenhouse-stripe") });
    const j = job({
      title: "Whatever the aggregator calls it",
      company: "Stripe, Inc.",
      meta: { applyUrl: "https://boards.greenhouse.io/stripe/jobs/8238731" },
    });
    const res = await careersCheck(env, j, opts(ats.fetch));
    expect(res).toMatchObject({
      status: "found_open",
      provider: "greenhouse",
      boardUrl: "https://boards.greenhouse.io/stripe",
      matchedUrl: "https://stripe.com/jobs/search?gh_jid=8238731",
      firstSeenOpenAt: T0,
      closedAt: null,
      checkedAt: T0,
    });
    expect(ats.calls).toEqual([GH_STRIPE]);
    const saved = await row<{ next_check_at: string; matched_job_id: string }>(
      db,
      "SELECT * FROM careers_checks",
    );
    expect(saved).toMatchObject({
      matched_job_id: "8238731",
      next_check_at: "2026-12-08T10:00:00.000Z",
    });
    // the apply URL also taught us the board
    expect(
      await row(db, "SELECT status, board_token FROM company_boards WHERE company_key = 'stripe'"),
    ).toMatchObject({ status: "found", board_token: "stripe" });
  });

  it("an ATS page is found_open with no fetch", async () => {
    const ats = mockAts();
    const j = job({
      title: "Software Engineer, iOS",
      company: "Ramp",
      source: "ashby",
      url: "https://jobs.ashbyhq.com/ramp/4859cd5e-f2a9-44d7-81f7-8bfc0e62369f",
    });
    const res = await careersCheck(env, j, opts(ats.fetch));
    expect(res).toMatchObject({ status: "found_open", provider: "ashby", matchedUrl: j.url });
    expect(ats.calls).toEqual([]);
  });

  it("found by title with location tie-break (two same-title roles on the Lever board)", async () => {
    const ats = mockAts({ [LEVER_PALANTIR]: fixture("lever-palantir") });
    const res = await careersCheck(
      env,
      job({
        title: "Backend Software Engineer – Application Development",
        company: "Palantir",
        location: "New York, NY",
      }),
      opts(ats.fetch),
    );
    expect(res.status).toBe("found_open");
    expect(res.matchedUrl).toContain("ab7e3425-81d5-4705-a7b5-cd60c8a45cdb");
    // greenhouse guess missed first, lever hit
    expect(ats.calls).toEqual([
      "https://boards-api.greenhouse.io/v1/boards/palantir/jobs",
      LEVER_PALANTIR,
    ]);
  });

  it("not found when the board exists but has no such role", async () => {
    const ats = mockAts({ [ASHBY_RAMP]: fixture("ashby-ramp") });
    const res = await careersCheck(
      env,
      job({ title: "Chief Underwater Welder", company: "Ramp" }),
      opts(ats.fetch),
    );
    expect(res).toMatchObject({ status: "not_found", provider: "ashby", firstSeenOpenAt: null });
    expect(
      (await row<{ next_check_at: string | null }>(db, "SELECT next_check_at FROM careers_checks"))
        ?.next_check_at,
    ).toBeNull();
  });
});

describe("careersCheck: no board and caching", () => {
  it("Workday is no_board without any fetch", async () => {
    const ats = mockAts();
    const res = await careersCheck(
      env,
      job({
        title: "Analyst",
        company: "Contoso",
        source: "workday",
        url: "https://contoso.wd5.myworkdayjobs.com/en-US/careers/job/Analyst_R1",
      }),
      opts(ats.fetch),
    );
    expect(res).toMatchObject({ status: "no_board", provider: null, boardUrl: null });
    expect(ats.calls).toEqual([]);
  });

  it("a slug-guess miss is cached: 6 guesses once, none the second time", async () => {
    const ats = mockAts();
    const first = await careersCheck(
      env,
      job({ title: "Dispatcher", company: "Acme Logistics" }),
      opts(ats.fetch),
    );
    expect(first.status).toBe("no_board");
    expect(ats.calls).toHaveLength(6);
    expect(ats.calls.filter((u) => u.includes("acme-logistics"))).toHaveLength(3);

    ats.calls.length = 0;
    const second = await careersCheck(
      env,
      job({ title: "Driver", company: "ACME Logistics LLC" }),
      opts(ats.fetch),
    );
    expect(second.status).toBe("no_board");
    expect(ats.calls).toEqual([]);
    expect(
      await row(db, "SELECT status FROM company_boards WHERE company_key = 'acme logistics'"),
    ).toEqual({
      status: "none",
    });
  });

  it("a slug-guess hit is cached: the second job fetches only the board", async () => {
    const ats = mockAts({ [ASHBY_RAMP]: fixture("ashby-ramp") });
    await careersCheck(
      env,
      job({ title: "Software Engineer, iOS", company: "Ramp" }),
      opts(ats.fetch),
    );
    expect(ats.calls).toHaveLength(3); // greenhouse miss, lever miss, ashby hit (its list is reused)

    ats.calls.length = 0;
    const res = await careersCheck(
      env,
      job({ title: "Software Engineer, Android", company: "Ramp" }),
      opts(ats.fetch),
    );
    expect(res.status).toBe("found_open");
    expect(ats.calls).toEqual([ASHBY_RAMP]);
  });

  it("an expired negative cache entry is retried after 30 days", async () => {
    const ats = mockAts();
    await careersCheck(env, job({ title: "A", company: "Zed Corp" }), opts(ats.fetch));
    ats.calls.length = 0;
    setClock("2027-01-07T10:00:00.000Z");
    await careersCheck(env, job({ title: "B", company: "Zed Corp" }), opts(ats.fetch));
    expect(ats.calls.length).toBeGreaterThan(0);
  });
});

describe("careersCheck: failure and override", () => {
  it("timeout -> pending, due for the cron immediately, nothing cached", async () => {
    const hang = (_: string, init?: RequestInit) =>
      new Promise<Response>((_res, rej) =>
        init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))),
      );
    const res = await careersCheck(env, job({ title: "Dispatcher", company: "Slowco" }), {
      fetch: hang,
      timeoutMs: 20,
    });
    expect(res).toMatchObject({ status: "pending", provider: null, checkedAt: T0 });
    expect(await row(db, "SELECT next_check_at FROM careers_checks")).toEqual({
      next_check_at: T0,
    });
    expect(await row(db, "SELECT 1 AS n FROM company_boards")).toBeNull();
  });

  it("a 5xx from the ATS is pending, and keeps the known board", async () => {
    const ats = mockAts({ [GH_STRIPE]: 503 });
    const res = await careersCheck(
      env,
      job({
        title: "x",
        company: "Stripe",
        meta: { applyUrl: "https://boards.greenhouse.io/stripe/jobs/8238731" },
      }),
      opts(ats.fetch),
    );
    expect(res).toMatchObject({ status: "pending", provider: "greenhouse" });
  });

  it("ATS_BASE_URL_OVERRIDE routes every call to the mock", async () => {
    const url = "http://127.0.0.1:9/lever/v0/postings/palantir?mode=json";
    const ats = mockAts({ [url]: fixture("lever-palantir") });
    const res = await careersCheck(
      testEnv(db, { ATS_BASE_URL_OVERRIDE: "http://127.0.0.1:9" }),
      job({
        title: "Backend Software Engineer - Application Development",
        company: "Palantir",
        location: "London",
      }),
      opts(ats.fetch),
    );
    expect(res.status).toBe("found_open");
    expect(ats.calls.every((c) => c.startsWith("http://127.0.0.1:9/"))).toBe(true);
  });
});

describe("careersCheck: board 404", () => {
  it("drops the stale cache entry instead of leaving it", async () => {
    const ats = mockAts({ [GH_STRIPE]: fixture("greenhouse-stripe") });
    const j = job({
      title: "x",
      company: "Stripe",
      meta: { applyUrl: "https://boards.greenhouse.io/stripe/jobs/8238731" },
    });
    await careersCheck(env, j, opts(ats.fetch));
    expect(
      await row(db, "SELECT 1 AS n FROM company_boards WHERE company_key = 'stripe'"),
    ).not.toBeNull();
    const gone = mockAts(); // board now 404s
    const res = await careersCheck(env, { ...j, text: j.text + " v2" }, opts(gone.fetch));
    expect(res.status).toBe("no_board");
    expect(
      await row(db, "SELECT 1 AS n FROM company_boards WHERE company_key = 'stripe'"),
    ).toBeNull();
  });
});

describe("clients against the recorded fixtures", () => {
  const cases = [
    ["greenhouse", "stripe", GH_STRIPE, "greenhouse-stripe", "8332467"],
    ["lever", "palantir", LEVER_PALANTIR, "lever-palantir", "6ed76ce8-4156-4b60-b120-403538bd66cd"],
    ["ashby", "ramp", ASHBY_RAMP, "ashby-ramp", "34413f8d-26bf-4bbc-8ade-eb309a0e2245"],
  ] as const;
  it.each(cases)("%s parses 5 jobs", async (provider, token, url, file, firstId) => {
    const ats = mockAts({ [url]: fixture(file) });
    const res: BoardFetchResult = await fetchBoard({ provider, token }, { fetch: ats.fetch });
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(res.jobs).toHaveLength(5);
    expect(res.jobs[0]).toMatchObject({ id: firstId });
    expect(res.jobs.every((j) => j.title && j.url.startsWith("https://"))).toBe(true);
  });

  it("an oversized body is an error before parsing", async () => {
    const fetch = async () => new Response("x".repeat(26_000_000), { status: 200 });
    expect(await fetchBoard({ provider: "lever", token: "big" }, { fetch })).toEqual({
      status: "error",
    });
  });

  it("a 404 is `missing`, junk JSON is `error`", async () => {
    const ats = mockAts({ [GH_STRIPE]: { unexpected: true } });
    expect(
      await fetchBoard({ provider: "greenhouse", token: "nope" }, { fetch: ats.fetch }),
    ).toEqual({ status: "missing" });
    expect(
      await fetchBoard({ provider: "greenhouse", token: "stripe" }, { fetch: ats.fetch }),
    ).toEqual({ status: "error" });
  });
});

describe("matchJob", () => {
  const jobs = [
    { id: "1", title: "Senior Data Engineer", location: "Berlin, Germany", url: "https://x/1" },
    { id: "2", title: "Senior Data Engineer", location: "Austin, TX", url: "https://x/2" },
    { id: "3", title: "Data Engineer", location: "Austin, TX", url: "https://x/3" },
  ];
  it("exact id wins and never falls back to title", () => {
    expect(matchJob(jobs, { id: "3", title: "Senior Data Engineer" })?.id).toBe("3");
    expect(matchJob(jobs, { id: "99", title: "Senior Data Engineer" })).toBeNull();
  });
  it("title Jaccard threshold 0.8, ties broken by location", () => {
    expect(matchJob(jobs, { title: "Sr. Data Engineer", location: "Austin, Texas" })?.id).toBe("2");
    expect(matchJob(jobs, { title: "Data Engineer" })?.id).toBe("3");
    expect(matchJob(jobs, { title: "Senior Data Engineer, Platform Infrastructure" })).toBeNull();
  });
});
