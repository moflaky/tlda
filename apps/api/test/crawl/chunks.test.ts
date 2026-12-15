/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CRAWL, type CrawlMessage } from "@tlda/shared";
import { crawlCompany, diffBoard, type Board, type CompanyRow } from "../../src/crawl";
import { createTestDb } from "../helpers/db";
import {
  all,
  fixture,
  getCompany,
  insertCompany,
  listUrl,
  mockAts,
  newRun,
  one,
  type Route,
} from "./helpers";

const DAY = 86_400_000;
const T0 = Date.parse("2026-12-01T06:00:00.000Z");
const at = (day: number) => new Date(T0 + day * DAY);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const CHUNK = 15;

const BOARD: Board = { provider: "lever", token: "palantir" };
const { db, dispose } = createTestDb();
afterAll(() => dispose());

let company: CompanyRow;
let base: any[]; // the recorded Lever board: 40 postings
const sortedIds = () => base.map((j) => j.id as string).sort();

beforeEach(async () => {
  await db.exec("PRAGMA foreign_keys = OFF");
  for (const t of ["posting_events", "postings", "crawl_runs", "companies"])
    await db.exec(`DELETE FROM ${t}`);
  await db.exec("PRAGMA foreign_keys = ON");
  company = await insertCompany(db, BOARD);
  base = clone(fixture<any[]>("lever-palantir"));
});

interface Step {
  status: string;
  retry: boolean;
  jobs: number;
  queued: CrawlMessage | null;
  listCalls: number;
}

/** Run ONE chunk the way the queue consumer would. */
async function runChunk(
  runId: number,
  day: number,
  list: unknown,
  i: number,
  after: string | undefined,
  finalAttempt = true,
): Promise<Step> {
  const m = mockAts({ [listUrl(BOARD)]: list as Route });
  const queued: CrawlMessage[] = [];
  const r = await crawlCompany(
    {
      db,
      fetch: m.fetch,
      now: () => at(day),
      chunkJobs: CHUNK,
      enqueue: async (msg) => void queued.push(msg),
    },
    (await getCompany(db, company.slug))!,
    runId,
    { finalAttempt, after, chunk: i },
  );
  return {
    status: r.status,
    retry: r.retry,
    jobs: r.stats.jobs,
    queued: queued[0] ?? null,
    listCalls: m.calls.length,
  };
}

/**
 * One whole crawl as the queue would run it: chunk after chunk, each message built from the previous one.
 * `board(i)` is the list the vendor returns to chunk i (it may change in between). `failAt` makes that
 * chunk's fetch return a 500 on the last attempt, so it is recorded as failed.
 */
async function chain(
  day: number,
  board: (i: number) => any[],
  opts: { failAt?: number } = {},
): Promise<{ steps: Step[]; runId: number }> {
  const runId = await newRun(db, 1, at(day).toISOString());
  const steps: Step[] = [];
  let after: string | undefined;
  for (let i = 0; i < 20; i++) {
    const step = await runChunk(runId, day, opts.failAt === i ? 500 : board(i), i, after);
    steps.push(step);
    if (!step.queued) break;
    after = step.queued.after;
  }
  return { steps, runId };
}

const posting = (id: string) =>
  one<Record<string, any>>(
    db,
    "SELECT * FROM postings WHERE company_id = ? AND ats_job_id = ?",
    company.id,
    id,
  );
const count = async (sql: string) => (await one<{ n: number }>(db, sql, company.id))!.n;
const kinds = async (id: string) =>
  (
    await all<{ kind: string }>(
      db,
      `SELECT e.kind FROM posting_events e JOIN postings p ON p.id = e.posting_id
       WHERE p.company_id = ? AND p.ats_job_id = ? ORDER BY e.id`,
      company.id,
      id,
    )
  ).map((r) => r.kind);
const allRows = () =>
  all(db, "SELECT * FROM postings WHERE company_id = ? ORDER BY id", company.id);

describe("chunked crawl of a board over chunkJobs", () => {
  it("walks the sorted ids in disjoint chunks and finishes with one ok crawl", async () => {
    const { steps, runId } = await chain(0, () => base);

    expect(steps.map((s) => s.jobs)).toEqual([15, 15, 10]);
    expect(steps.map((s) => s.listCalls)).toEqual([1, 1, 1]); // Lever: one list call, no details
    const ids = sortedIds();
    expect(steps[0]!.queued).toEqual({ companyId: company.id, runId, after: ids[14], chunk: 1 });
    expect(steps[1]!.queued).toMatchObject({ after: ids[29], chunk: 2 });
    expect(steps[2]!.queued).toBeNull();
    expect(steps.every((s) => s.status === "ok")).toBe(true);

    expect(await count("SELECT COUNT(*) n FROM postings WHERE company_id = ?")).toBe(40);
    expect(
      await count("SELECT COUNT(*) n FROM postings WHERE company_id = ? AND baseline = 1"),
    ).toBe(40);
    const c = (await one<Record<string, any>>(
      db,
      "SELECT * FROM companies WHERE id = ?",
      company.id,
    ))!;
    expect(c).toMatchObject({ last_status: "ok", open_count: 40 });
    expect(c.first_ok_at).not.toBeNull();
    // one company, counted once, however many chunks it took
    expect(await one(db, "SELECT * FROM crawl_runs WHERE id = ?", runId)).toMatchObject({
      companies_ok: 1,
      companies_failed: 0,
      postings_seen: 40,
      postings_opened: 40,
    });
  });

  it("does not claim success (or first_ok_at) before the last chunk", async () => {
    await chain(0, () => base, { failAt: 1 }); // chunk 0 runs, chunk 1 fails for good
    const c = (await getCompany(db, company.slug))!;
    expect(c.last_status).toBe("error");
    expect(c.first_ok_at).toBeNull();
  });

  it("an unchanged re-crawl changes no posting and writes no events", async () => {
    await chain(0, () => base);
    const before = await allRows();
    const { steps } = await chain(1, () => base);
    expect(steps.every((s) => s.status === "ok")).toBe(true);
    expect(await allRows()).toEqual(before);
    expect(await count("SELECT COUNT(*) n FROM posting_events WHERE ? > 0")).toBe(0);
  });

  it("closes only in the last chunk, and only after two consecutive successful crawls", async () => {
    await chain(0, () => base);
    const gone = sortedIds()[2]!; // in the first chunk's range
    const without = base.filter((j) => j.id !== gone);

    await chain(1, () => without); // first miss
    expect((await posting(gone))!.closed_at).toBeNull();
    expect((await posting(gone))!.missing_since).toBe(at(1).toISOString());

    // second miss: observe the database between chunks
    const runId = await newRun(db, 1, at(2).toISOString());
    const closedAfter: (string | null)[] = [];
    let after: string | undefined;
    for (let i = 0; i < 3; i++) {
      const step = await runChunk(runId, 2, without, i, after);
      closedAfter.push((await posting(gone))!.closed_at);
      after = step.queued?.after;
    }
    expect(closedAfter).toEqual([null, null, at(1).toISOString()]);
    expect(await kinds(gone)).toEqual(["closed"]);
    expect(
      (await one<Record<string, any>>(
        db,
        "SELECT open_count FROM companies WHERE id = ?",
        company.id,
      ))!.open_count,
    ).toBe(39);
  });

  it("a failed middle chunk fails the crawl and closes nothing", async () => {
    await chain(0, () => base);
    const gone = sortedIds()[20]!; // the last chunk would have closed it
    const without = base.filter((j) => j.id !== gone);
    await chain(1, () => without); // first miss recorded
    const snapshot = await allRows();

    const { steps, runId } = await chain(2, () => without, { failAt: 1 });
    expect(steps.map((s) => s.status)).toEqual(["ok", "error"]);
    expect(steps[1]!.queued).toBeNull(); // the chain stops: the last chunk never runs
    expect(await allRows()).toEqual(snapshot);
    expect((await getCompany(db, company.slug))!.last_status).toBe("error");
    expect(
      await one(db, "SELECT companies_ok, companies_failed FROM crawl_runs WHERE id = ?", runId),
    ).toEqual({ companies_ok: 0, companies_failed: 1 });
    expect(await kinds(gone)).toEqual([]);
  });

  it("a retryable failure before the last attempt records nothing and asks for a retry", async () => {
    await chain(0, () => base);
    const runId = await newRun(db, 1, at(1).toISOString());
    const r = await runChunk(runId, 1, 503, 1, sortedIds()[14], false);
    expect(r.retry).toBe(true);
    expect(
      await count("SELECT COUNT(*) n FROM postings WHERE company_id = ? AND closed_at IS NOT NULL"),
    ).toBe(0);
  });

  it("postings that shift between chunks' fetches are neither double-counted nor closed", async () => {
    await chain(0, () => base);
    const ids = sortedIds();
    // Between chunk 0 and chunk 1 a posting that sorts before the cursor is removed and a new one that sorts
    // before it appears. An offset would skip or repeat a posting; the id cursor does neither.
    const removed = ids[3]!;
    const added = clone(base[0]);
    added.id = "00000000-0000-4000-8000-000000000000";
    added.text = "Brand New Role";
    const shifted = [added, ...base.filter((j) => j.id !== removed)];

    const { steps } = await chain(1, (i) => (i === 0 ? base : shifted));
    expect(steps.every((s) => s.status === "ok")).toBe(true);
    // the new low id was behind the cursor: not seen this crawl, picked up by the next one
    expect(await posting(added.id)).toBeNull();
    // the removed one is on its first miss: never closed by this crawl
    expect((await posting(removed))!.closed_at).toBeNull();
    expect((await posting(removed))!.missing_since).toBe(at(1).toISOString());
    expect(await count("SELECT COUNT(*) n FROM postings WHERE company_id = ?")).toBe(40);
    expect(await count("SELECT COUNT(*) n FROM posting_events WHERE ? > 0")).toBe(0);

    await chain(2, () => shifted);
    expect(await kinds(added.id)).toEqual(["opened"]);
    expect(await kinds(removed)).toEqual(["closed"]);
  });

  it("a live swap links the repost in an early chunk but the old posting closes in the last", async () => {
    await chain(0, () => base);
    const old = base.find((j) => j.id === sortedIds()[39])!; // sorts last: the last chunk
    const swapIn = clone(old);
    swapIn.id = "00000000-1111-4000-8000-000000000000"; // sorts first: chunk 0
    const next = [swapIn, ...base.filter((j) => j.id !== old.id)];

    // chunk 0 only, then the chain stops (a later chunk failed)
    const runId = await newRun(db, 1, at(1).toISOString());
    await runChunk(runId, 1, next, 0, undefined);
    expect((await posting(swapIn.id))!.repost_of_id).toBe((await posting(old.id))!.id);
    expect((await posting(old.id))!.closed_at).toBeNull(); // a failed chain must have closed nothing
    expect(await kinds(swapIn.id)).toEqual(["reposted"]);

    // the next crawl: the last chunk closes the old posting at once (it is the swap), no second repost
    const { steps } = await chain(2, () => next);
    expect(steps.every((s) => s.status === "ok")).toBe(true);
    expect((await posting(old.id))!.closed_at).not.toBeNull();
    expect(await kinds(old.id)).toEqual(["closed"]);
    expect(
      await count(
        "SELECT COUNT(*) n FROM postings WHERE company_id = ? AND repost_of_id IS NOT NULL",
      ),
    ).toBe(1);
  });
});

describe("QA: a repost link must not shortcut the two-miss rule", () => {
  // KNOWN BUG (QA): loadSwapped treats any repost_of_id link as a live swap; remove `.fails` once fixed
  it.fails(
    "an open posting that an older repost points at (it was reopened) survives one absent crawl",
    async () => {
      await chain(0, () => base);
      const ids = sortedIds();
      const gone = ids[5]!;
      const goneRow = (await posting(gone))!;
      // another open posting records the first as its repost source (the source was closed, then reopened)
      await db
        .prepare("UPDATE postings SET repost_of_id = ? WHERE company_id = ? AND ats_job_id = ?")
        .bind(goneRow.id, company.id, ids[6]!)
        .run();
      const { steps } = await chain(1, () => base.filter((j) => j.id !== gone));
      expect(steps.every((s) => s.status === "ok")).toBe(true);
      const after = (await posting(gone))!;
      expect(after.closed_at).toBeNull(); // one successful crawl without it only marks it missing
      expect(after.missing_since).toBe(at(1).toISOString());
    },
  );
});

describe("a Greenhouse board over the old 500 cap (recorded shape, 717 postings)", () => {
  it("crawls in 3 chunks with at most 31 subrequests each", async () => {
    const gh: Board = { provider: "greenhouse", token: "bigco" };
    const big = await insertCompany(db, gh, "bigco");
    const proto = fixture<any>("greenhouse-stripe");
    const jobs = Array.from({ length: 717 }, (_, i) => ({
      ...clone(proto.jobs[i % proto.jobs.length]),
      id: 9_000_000 + i,
      title: `Role ${i}`,
    }));
    const runId = await newRun(db, 1, at(0).toISOString());
    let after: string | undefined;
    const calls: number[] = [];
    for (let i = 0; i < 5; i++) {
      const m = mockAts({ [listUrl(gh)]: { jobs } }); // detail calls 404: "gone"
      const queued: CrawlMessage[] = [];
      const r = await crawlCompany(
        { db, fetch: m.fetch, now: () => at(0), enqueue: async (x) => void queued.push(x) },
        (await getCompany(db, "bigco"))!,
        runId,
        { finalAttempt: true, after, chunk: i },
      );
      expect(r.status).toBe("ok");
      calls.push(m.calls.length);
      if (!queued[0]) break;
      after = queued[0].after;
    }
    expect(calls).toHaveLength(3);
    expect(Math.max(...calls)).toBeLessThanOrEqual(1 + CRAWL.detailFetchesPerRun);
    expect(
      (await one<{ n: number }>(
        db,
        "SELECT COUNT(*) n FROM postings WHERE company_id = ?",
        big.id,
      ))!.n,
    ).toBe(717);
  });
});

describe("diffBoard with a chunk", () => {
  const job = (id: string) => ({
    id,
    title: `Role ${id}`,
    department: null,
    locationRaw: null,
    employmentType: null,
    url: `https://x/${id}`,
    postedAt: null,
    remoteHint: null,
    salary: null,
    salaryText: null,
  });
  const row = (id: number, ats: string, miss: string | null = null) => ({
    id,
    ats_job_id: ats,
    title: `Role ${ats}`,
    title_norm: `role ${ats}`,
    department: null,
    location_raw: null,
    location_norm: null,
    employment_type: null,
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    salary_source: "none" as const,
    detail_status: "n/a" as const,
    change_hash: "x",
    missing_since: miss,
    closed_at: null,
    first_seen_at: "2026-11-01T00:00:00.000Z",
  });

  it("a non-final chunk never closes or marks missing", () => {
    const d = diffBoard({
      existing: [row(1, "a", "2026-11-30T00:00:00.000Z"), row(2, "b")],
      fetched: [job("c")],
      allIds: new Set(["c"]),
      final: false,
      now: at(0),
      baselineCrawl: false,
      ats: "lever",
    });
    expect(d.closes).toEqual([]);
    expect(d.markMissing).toEqual([]);
    expect(d.inserts.map((i) => i.ats_job_id)).toEqual(["c"]);
  });

  it("the last chunk judges absence against the whole id set, not its slice", () => {
    const d = diffBoard({
      existing: [
        row(1, "a", "2026-11-30T00:00:00.000Z"),
        row(2, "b", "2026-11-30T00:00:00.000Z"),
        row(3, "z"),
      ],
      fetched: [job("z")], // this chunk's slice
      allIds: new Set(["a", "z"]), // a is on the board (an earlier chunk's range), b is not
      final: true,
      now: at(0),
      baselineCrawl: false,
      ats: "lever",
    });
    expect(d.closes).toEqual([2]);
    expect(d.clearMissing).toEqual([1]);
    expect(d.openCount).toBe(2); // a and z
  });
});
