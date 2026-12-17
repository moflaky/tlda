import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CRAWL, type CrawlMessage } from "@tlda/shared";
import {
  crawlCompany,
  handleCrawlBatch,
  payRowCap,
  runDispatchCron,
  runPayRound,
  setPayBudget,
  type Board,
  type CompanyRow,
  type CrawlDeps,
} from "../../src/crawl";
import { createTestDb, fakeQueue, testEnv } from "../helpers/db";
import { all, detailUrl, insertCompany, listUrl, mockAts, newRun, one } from "./helpers";

const { db, dispose } = createTestDb();
afterAll(() => dispose());

const DAY = "2026-12-17";
const NOW = new Date(`${DAY}T10:00:00.000Z`);
const GH: Board = { provider: "greenhouse", token: "bigco" };
const ASHBY: Board = { provider: "ashby", token: "textco" };

beforeEach(async () => {
  await db.exec("PRAGMA foreign_keys = OFF");
  for (const t of ["posting_events", "postings", "crawl_runs", "companies", "meta"])
    await db.exec(`DELETE FROM ${t}`);
  await db.exec("PRAGMA foreign_keys = ON");
});

const budget = async () =>
  JSON.parse(
    (await one<{ value: string }>(db, "SELECT value FROM meta WHERE key = 'pay_budget'"))!.value,
  );
const unchecked = async () =>
  (await one<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM postings WHERE detail_status = 'pending'",
  ))!.n;

/** A Greenhouse board of `n` postings that all list pay, with a collecting queue. */
function ghBoard(n: number) {
  const jobs = Array.from({ length: n }, (_, i) => ({
    id: 1000 + i,
    title: `Role ${i}`,
    absolute_url: `https://x.test/${i}`,
    location: { name: "New York, NY" },
    first_published: "2026-12-01T00:00:00Z",
  }));
  const pay = {
    pay_input_ranges: [
      { min_cents: 10_000_000, max_cents: 12_000_000, currency_type: "USD", title: "Pay" },
    ],
  };
  const routes: Record<string, unknown> = { [listUrl(GH)]: { jobs } };
  for (const j of jobs) routes[detailUrl(GH.token, j.id)] = { ...j, ...pay };
  return { jobs, ats: mockAts(routes) };
}
const depsFor = (
  fetch: CrawlDeps["fetch"],
  sent: CrawlMessage[],
  over: Partial<CrawlDeps> = {},
): CrawlDeps => ({
  db,
  fetch,
  now: () => NOW,
  enqueue: async (m) => sent.push(m),
  ...over,
});
const firstCrawl = async (deps: CrawlDeps, c: CompanyRow, runId: number) =>
  crawlCompany(deps, c, runId, { finalAttempt: true });

describe("payRowCap", () => {
  it("holds back the whole first-crawl budget while companies wait, then gives pay its share", () => {
    expect(payRowCap(0, true)).toBe(5_000);
    expect(payRowCap(55_000, true)).toBe(5_000);
    expect(payRowCap(0, false)).toBe(CRAWL.payRowsPerDay);
    expect(payRowCap(50_000, false)).toBe(10_000);
    expect(payRowCap(90_000, false)).toBe(0);
  });
});

describe("setPayBudget", () => {
  it("keeps what was used today when the cap changes, and starts a new day at 0", async () => {
    await setPayBudget(db, DAY, 100);
    await db.exec(`UPDATE meta SET value = json_set(value, '$.used', 40) WHERE key = 'pay_budget'`);
    await setPayBudget(db, DAY, 200);
    expect(await budget()).toEqual({ day: DAY, cap: 200, used: 40 });
    await setPayBudget(db, "2026-12-18", 300);
    expect(await budget()).toEqual({ day: "2026-12-18", cap: 300, used: 0 });
  });
});

describe("Greenhouse pay rounds", () => {
  it("a crawl that leaves pay unchecked chains rounds until the whole board is done", async () => {
    await setPayBudget(db, DAY, 1000);
    const c = await insertCompany(db, GH);
    const runId = await newRun(db);
    const { ats } = ghBoard(70);
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent);
    await firstCrawl(deps, c, runId);
    expect(await unchecked()).toBe(40);
    expect(sent).toEqual([{ companyId: c.id, runId, pay: 1 }]);

    const run = await one(db, "SELECT * FROM crawl_runs WHERE id = ?", runId);
    expect(await runPayRound(deps, c, runId, 1)).toEqual({ checked: 30, queued: true });
    expect(sent[1]).toEqual({ companyId: c.id, runId, pay: 2 });
    expect(await runPayRound(deps, c, runId, 2)).toEqual({ checked: 10, queued: false });
    expect(await unchecked()).toBe(0);
    expect(sent).toHaveLength(2);
    expect((await budget()).used).toBe(31 + 31); // every round reserves a full round
    // only pay changed: no events, and the run counters are as the crawl left them
    expect(await all(db, "SELECT * FROM posting_events")).toEqual([]);
    expect(await one(db, "SELECT * FROM crawl_runs WHERE id = ?", runId)).toEqual(run);
    // the stored hash matches, so the next crawl sees nothing new
    const again = await crawlCompany(deps, { ...c, first_ok_at: NOW.toISOString() }, runId, {
      finalAttempt: true,
    });
    expect(again.stats).toMatchObject({ edited: 0, enriched: 0, rowsWritten: 2, detailFetches: 0 });
  });

  it("queues nothing without budget, on another day, or past the cap", async () => {
    const c = await insertCompany(db, GH);
    const runId = await newRun(db);
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ghBoard(70).ats.fetch, sent);
    const first = await firstCrawl(deps, c, runId); // no budget row at all
    expect(first.status).toBe("ok");
    await setPayBudget(db, "2026-12-16", 1000);
    await runPayRound(deps, c, runId, 1);
    await setPayBudget(db, DAY, 10);
    await runPayRound(deps, c, runId, 1);
    expect(sent).toEqual([]);
    expect((await budget()).used).toBe(0);
  });

  it("backs off on a 429: keeps what it has, queues no further round", async () => {
    await setPayBudget(db, DAY, 1000);
    const c = await insertCompany(db, GH);
    const runId = await newRun(db);
    const { jobs, ats } = ghBoard(70);
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent, { detailConcurrency: 1 });
    await firstCrawl(deps, c, runId);
    const before = await unchecked();
    // rounds go newest id first: 1039 is next, 1037 is throttled
    ats.routes[detailUrl(GH.token, jobs[37]!.id)] = 429;
    expect(await runPayRound(deps, c, runId, 1)).toEqual({ checked: 2, queued: false });
    expect(await unchecked()).toBe(before - 2);
    expect(sent).toHaveLength(1);
  });

  it("stops when a round settles nothing, and after maxPayRounds", async () => {
    await setPayBudget(db, DAY, 100_000);
    const c = await insertCompany(db, GH);
    const runId = await newRun(db);
    const { jobs, ats } = ghBoard(70);
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent);
    await firstCrawl(deps, c, runId);
    expect((await runPayRound(deps, c, runId, CRAWL.maxPayRounds)).queued).toBe(false);
    for (const j of jobs) ats.routes[detailUrl(GH.token, j.id)] = 403;
    expect(await runPayRound(deps, c, runId, 1)).toEqual({ checked: 0, queued: false });
  });
});

describe("Ashby pay rounds", () => {
  const board = (n: number) => ({
    jobs: Array.from({ length: n }, (_, i) => ({
      id: `job-${String(i).padStart(3, "0")}`,
      title: `Role ${i}`,
      jobUrl: `https://x.test/${i}`,
      isListed: true,
      publishedAt: "2026-12-01T00:00:00Z",
      descriptionPlain: `${"About us. ".repeat(10)} Pay: $100,000 - $120,000`,
      compensation: { compensationTiers: [], summaryComponents: [] },
    })),
  });

  it("reads descriptions up to the text budget, then finishes in rounds", async () => {
    await setPayBudget(db, DAY, 1000);
    const c = await insertCompany(db, ASHBY);
    const runId = await newRun(db);
    const sent: CrawlMessage[] = [];
    const body = board(8);
    const size = body.jobs[0]!.descriptionPlain.length;
    const deps = depsFor(mockAts({ [listUrl(ASHBY)]: body }).fetch, sent, { textChars: size * 3 });
    await firstCrawl(deps, c, runId);
    expect(await unchecked()).toBe(5); // shown as "not checked yet", not as "no pay"
    expect(sent).toEqual([{ companyId: c.id, runId, pay: 1 }]);
    expect(await runPayRound(deps, c, runId, 1)).toEqual({ checked: 3, queued: true });
    expect(await runPayRound(deps, c, runId, 2)).toEqual({ checked: 2, queued: false });
    const rows = await all(
      db,
      "SELECT DISTINCT salary_min, salary_max, salary_source, detail_status FROM postings",
    );
    expect(rows).toEqual([
      {
        salary_min: 10_000_000,
        salary_max: 12_000_000,
        salary_source: "parsed",
        detail_status: "done",
      },
    ]);
  });

  it("a posting that left the board does not keep the chain alive", async () => {
    await setPayBudget(db, DAY, 1000);
    const c = await insertCompany(db, ASHBY);
    const runId = await newRun(db);
    const sent: CrawlMessage[] = [];
    const body = board(4);
    const ats = mockAts({ [listUrl(ASHBY)]: body });
    const deps = depsFor(ats.fetch, sent, { textChars: 1 }); // one description per run
    await firstCrawl(deps, c, runId);
    ats.routes[listUrl(ASHBY)] = { jobs: body.jobs.slice(0, 2) };
    expect(await runPayRound(deps, c, runId, 1)).toEqual({ checked: 1, queued: false });
  });
});

describe("a crawl and a round on the same row", () => {
  it("a change the crawl made after the round read the row wins", async () => {
    await setPayBudget(db, DAY, 1000);
    const c = await insertCompany(db, GH);
    const runId = await newRun(db);
    const { ats } = ghBoard(31);
    const sent: CrawlMessage[] = [];
    const deps = depsFor(ats.fetch, sent);
    await firstCrawl(deps, c, runId);
    const [row] = await all<{ id: number }>(
      db,
      "SELECT id FROM postings WHERE detail_status = 'pending'",
    );
    // the round reads the row, then a crawl edits it before the round writes
    const fetch: CrawlDeps["fetch"] = async (u, i) => {
      await db.exec(
        `UPDATE postings SET title = 'Edited', change_hash = 'by-crawl' WHERE id = ${row!.id}`,
      );
      return ats.fetch(u, i);
    };
    await runPayRound({ ...deps, fetch }, c, runId, 1);
    expect(
      await one(db, "SELECT title, change_hash, detail_status FROM postings WHERE id = ?", row!.id),
    ).toEqual({
      title: "Edited",
      change_hash: "by-crawl",
      detail_status: "pending",
    });
  });
});

describe("wiring", () => {
  it("the consumer runs a pay message as a round: acked, and the run is not counted again", async () => {
    await setPayBudget(db, DAY, 1000);
    const c = await insertCompany(db, GH);
    const runId = await newRun(db);
    const { ats } = ghBoard(70);
    const q = fakeQueue();
    const go = async (body: CrawlMessage) => {
      const m = { body, attempts: 1, acks: 0, ack: () => void m.acks++, retry: () => {} };
      await handleCrawlBatch(
        { messages: [m], queue: "tlda-crawl" } as unknown as MessageBatch<unknown>,
        testEnv(db, { CRAWL_QUEUE: q.queue }),
        { fetch: ats.fetch, now: () => NOW },
      );
      expect(m.acks).toBe(1);
    };
    await go({ companyId: c.id, runId });
    while (q.sent.length) await go(q.sent.shift()!);
    expect(await unchecked()).toBe(0);
    expect(
      await one(db, "SELECT companies_ok, postings_seen FROM crawl_runs WHERE id = ?", runId),
    ).toEqual({
      companies_ok: 1,
      postings_seen: 70,
    });
  });

  it("the hourly dispatch sets the cap: held back while a first crawl waits, open once none does", async () => {
    await insertCompany(db, GH);
    const env = testEnv(db, { CRAWL_QUEUE: fakeQueue().queue });
    await runDispatchCron(env, NOW);
    expect(await budget()).toMatchObject({ day: DAY, cap: 5_000 });
    // a board that can never load (too_large) is not "waiting" and must not hold the budget for ever
    await db.exec(
      "UPDATE companies SET last_status = 'too_large', last_dispatched_at = '2026-12-01T00:00:00.000Z'",
    );
    await runDispatchCron(env, NOW);
    expect(await budget()).toMatchObject({ day: DAY, cap: CRAWL.payRowsPerDay });
  });
});
