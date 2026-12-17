/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { CRAWL, normalizeLocation, roleFamily } from "@tlda/shared";
import { crawlCompany, type Board, type CompanyRow, type CrawlDeps } from "../../src/crawl";
import { createTestDb } from "../helpers/db";
import {
  ASHBY,
  LEVER,
  all,
  detailUrl,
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

const { db, batches, dispose } = createTestDb();
afterAll(() => dispose());

async function reset() {
  await db.exec("PRAGMA foreign_keys = OFF");
  for (const t of ["posting_events", "postings", "crawl_runs", "companies"])
    await db.exec(`DELETE FROM ${t}`);
  await db.exec("PRAGMA foreign_keys = ON");
  batches.length = 0;
}

/** Crawl `board` as of day `day` against `routes`. Reloads the company row like the consumer does. */
async function crawl(
  company: CompanyRow,
  routes: Record<string, Route>,
  day: number,
  over: Partial<CrawlDeps> & { finalAttempt?: boolean; runId?: number } = {},
) {
  const m = mockAts(routes);
  const fresh = (await getCompany(db, company.slug))!;
  const runId = over.runId ?? (await newRun(db, 1, at(day).toISOString()));
  const { finalAttempt = true, runId: _r, ...deps } = over;
  const before = batches.length;
  const result = await crawlCompany(
    { db, fetch: m.fetch, now: () => at(day), ...deps },
    fresh,
    runId,
    { finalAttempt },
  );
  return { result, calls: m.calls, runId, batchSizes: batches.slice(before) };
}

const postings = (slug: string) =>
  all<Record<string, any>>(
    db,
    "SELECT p.* FROM postings p JOIN companies c ON c.id = p.company_id WHERE c.slug = ? ORDER BY p.ats_job_id",
    slug,
  );
const events = (slug: string) =>
  all<{ kind: string; at: string; detail_json: string | null; ats_job_id: string }>(
    db,
    `SELECT e.kind, e.at, e.detail_json, p.ats_job_id FROM posting_events e
     JOIN postings p ON p.id = e.posting_id JOIN companies c ON c.id = p.company_id
     WHERE c.slug = ? ORDER BY e.id`,
    slug,
  );
const posting = (slug: string, jobId: string) =>
  one<Record<string, any>>(
    db,
    `SELECT p.* FROM postings p JOIN companies c ON c.id = p.company_id WHERE c.slug = ? AND p.ats_job_id = ?`,
    slug,
    jobId,
  );

describe("Lever board, day by day (recorded fixture)", () => {
  const base = fixture<{ id: string; text: string }[]>("lever-outreach");
  const url = listUrl(LEVER);
  let company: CompanyRow;
  const withJobs = (jobs: unknown[]) => ({ [url]: jobs });

  beforeEach(async () => {
    await reset();
    company = await insertCompany(db, LEVER);
  });

  it("day 1 inserts everything as baseline, with no opened events, and updates company and run", async () => {
    const { result, runId, batchSizes } = await crawl(company, withJobs(base), 0);
    expect(result.status).toBe("ok");
    expect(result.stats).toMatchObject({ jobs: base.length, opened: base.length });
    const rows = await postings("outreach");
    expect(rows).toHaveLength(base.length);
    expect(rows.every((r) => r.baseline === 1 && r.closed_at === null)).toBe(true);
    expect(rows.every((r) => r.first_seen_at === at(0).toISOString())).toBe(true);
    expect(await events("outreach")).toEqual([]);

    const c = await getCompany(db, "outreach");
    expect(c).toMatchObject({
      last_status: "ok",
      first_ok_at: at(0).toISOString(),
      missing_streak: 0,
    });
    const full = await one<{ open_count: number; last_ok_at: string }>(
      db,
      "SELECT open_count, last_ok_at FROM companies WHERE slug = 'outreach'",
    );
    expect(full).toEqual({ open_count: base.length, last_ok_at: at(0).toISOString() });
    expect(await one(db, "SELECT * FROM crawl_runs WHERE id = ?", runId)).toMatchObject({
      companies_ok: 1,
      companies_failed: 0,
      postings_seen: base.length,
      postings_opened: base.length,
      finished_at: at(0).toISOString(),
    });
    // one batch: postings insert, company, run (no events on a baseline crawl)
    expect(batchSizes).toEqual([3]);
  });

  it("stores pay: structured from salaryRange, parsed from text for new postings", async () => {
    await crawl(company, withJobs(base), 0);
    const rows = await postings("outreach");
    const structured = rows.filter((r) => r.salary_source === "structured");
    expect(structured.length).toBeGreaterThan(0);
    expect(structured[0]).toMatchObject({ salary_currency: "USD", salary_period: "year" });
    expect(rows.every((r) => Number.isInteger(r.salary_min ?? 0))).toBe(true);
    // "done" once the description was read; "n/a" when the pay field made reading it unnecessary
    for (const r of rows) {
      expect(r.detail_status).toBe(r.salary_source === "structured" ? "n/a" : "done");
    }
  });

  it("an unchanged re-crawl writes only the company row and the run counter", async () => {
    await crawl(company, withJobs(base), 0);
    const { result, batchSizes } = await crawl(company, withJobs(base), 1);
    expect(result.status).toBe("ok");
    expect(batchSizes).toEqual([2]);
    expect(result.stats).toMatchObject({ opened: 0, closed: 0, edited: 0 });
    // at most the company row and the run row changed
    expect(result.stats.rowsWritten).toBeLessThanOrEqual(2);
    expect(await events("outreach")).toEqual([]);
    expect((await getCompany(db, "outreach"))!.first_ok_at).toBe(at(0).toISOString());
  });

  it("a new posting after day 1 is opened (not baseline) with an event", async () => {
    await crawl(company, withJobs(base), 0);
    const added = { ...clone(base[0]!), id: "new-posting-1", text: "Brand New Role" };
    await crawl(company, withJobs([...base, added]), 1);
    expect(await posting("outreach", "new-posting-1")).toMatchObject({
      baseline: 0,
      first_seen_at: at(1).toISOString(),
      title: "Brand New Role",
    });
    expect(await events("outreach")).toEqual([
      { kind: "opened", at: at(1).toISOString(), detail_json: null, ats_job_id: "new-posting-1" },
    ]);
  });

  it("an edit updates the row, the hash and writes an edited event naming the change", async () => {
    await crawl(company, withJobs(base), 0);
    const before = await posting("outreach", base[2]!.id);
    const edited = clone(base);
    edited[2]!.text = "Renamed Role";
    const { batchSizes } = await crawl(company, withJobs(edited), 1);
    const after = await posting("outreach", base[2]!.id);
    expect(after).toMatchObject({ title: "Renamed Role" });
    expect(after!.change_hash).not.toBe(before!.change_hash);
    expect(batchSizes).toEqual([4]); // update, event, company, run
    const ev = await events("outreach");
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ kind: "edited", ats_job_id: base[2]!.id });
    const d = JSON.parse(ev[0]!.detail_json!);
    expect(d.fields).toEqual(["title"]);
    expect(d.changes.title).toEqual([before!.title, "Renamed Role"]);
  });

  it("sets role, city and state from the shared rules at insert and again on an edit", async () => {
    await crawl(company, withJobs(base), 0);
    const rows = await postings("outreach");
    for (const r of rows) {
      const loc = r.location_raw ? normalizeLocation(r.location_raw) : null;
      expect(r.role).toBe(roleFamily(r.title_norm));
      expect(r.city).toBe(loc?.city ?? null);
      expect(r.state).toBe(loc?.state ?? null);
    }
    expect(rows.some((r) => r.state !== null)).toBe(true);
    const edited = clone(base);
    edited[2]!.text = "Senior Product Designer";
    await crawl(company, withJobs(edited), 1);
    expect((await posting("outreach", base[2]!.id))!.role).toBe("design");
  });

  it("missing once is not closed; seen again clears it; missing twice closes at the first miss", async () => {
    await crawl(company, withJobs(base), 0);
    const gone = base[4]!.id;
    const without = base.filter((j) => j.id !== gone);

    await crawl(company, withJobs(without), 1);
    expect(await posting("outreach", gone)).toMatchObject({
      missing_since: at(1).toISOString(),
      closed_at: null,
    });
    expect(await events("outreach")).toEqual([]);
    expect(
      (await one<{ open_count: number }>(
        db,
        "SELECT open_count FROM companies WHERE slug='outreach'",
      ))!.open_count,
    ).toBe(base.length);

    // seen again: cleared, still no event
    await crawl(company, withJobs(base), 2);
    expect(await posting("outreach", gone)).toMatchObject({ missing_since: null, closed_at: null });

    // two consecutive misses
    await crawl(company, withJobs(without), 3);
    await crawl(company, withJobs(without), 4);
    expect(await posting("outreach", gone)).toMatchObject({
      closed_at: at(3).toISOString(),
      missing_since: at(3).toISOString(),
    });
    expect(await events("outreach")).toEqual([
      { kind: "closed", at: at(3).toISOString(), detail_json: null, ats_job_id: gone },
    ]);
    expect(
      (await one<{ open_count: number }>(
        db,
        "SELECT open_count FROM companies WHERE slug='outreach'",
      ))!.open_count,
    ).toBe(base.length - 1);
    const run = await one<{ postings_closed: number }>(
      db,
      "SELECT postings_closed FROM crawl_runs ORDER BY id DESC LIMIT 1",
    );
    expect(run!.postings_closed).toBe(1);
  });

  it("a failed crawl closes nothing and changes no posting, even with a miss pending", async () => {
    await crawl(company, withJobs(base), 0);
    const without = base.slice(1);
    await crawl(company, withJobs(without), 1); // base[0] missing once
    const snapshot = await postings("outreach");

    for (const [i, status] of [500, 429, 503].entries()) {
      const { result } = await crawl(company, { [url]: status }, 2 + i);
      expect(result.status).toBe("error");
    }
    // a thrown network error too
    await crawl(company, { [url]: new Error("boom") }, 5);
    // an empty-looking success is NOT a failure, so exclude it; but a broken body is
    await crawl(company, { [url]: () => new Response("<html>", { status: 200 }) }, 6);

    expect(await postings("outreach")).toEqual(snapshot);
    expect(await events("outreach")).toEqual([]);
    expect(await getCompany(db, "outreach")).toMatchObject({ last_status: "error" });
    // and a later good crawl still needs the SECOND miss to close it
    await crawl(company, withJobs(without), 7);
    expect((await posting("outreach", base[0]!.id))!.closed_at).toBe(at(1).toISOString());
  });

  it("a retryable failure before the final attempt records nothing at all", async () => {
    await crawl(company, withJobs(base), 0);
    const nBatches = batches.length;
    const { result } = await crawl(company, { [url]: 503 }, 1, { finalAttempt: false });
    expect(result).toMatchObject({ status: "error", retry: true });
    expect(batches.length).toBe(nBatches);
    expect((await getCompany(db, "outreach"))!.last_status).toBe("ok");
    // a non-retryable failure is recorded at once
    const r = await crawl(company, { [url]: 403 }, 1, { finalAttempt: false });
    expect(r.result).toMatchObject({ status: "error", retry: false });
    expect((await getCompany(db, "outreach"))!.last_status).toBe("error");
  });

  it("too_large closes nothing, parses nothing, and is recorded", async () => {
    await crawl(company, withJobs(base), 0);
    await crawl(company, withJobs(base.slice(1)), 1); // one miss pending
    const snapshot = await postings("outreach");
    const { result, runId } = await crawl(company, withJobs(base), 2, { maxBytes: 100 });
    expect(result.status).toBe("too_large");
    expect(result.stats.bytes).toBeGreaterThan(100);
    expect(await postings("outreach")).toEqual(snapshot);
    expect((await getCompany(db, "outreach"))!.last_status).toBe("too_large");
    expect(
      await one(db, "SELECT companies_failed, companies_ok FROM crawl_runs WHERE id = ?", runId),
    ).toEqual({
      companies_failed: 1,
      companies_ok: 0,
    });
  });

  it("a closed posting that reappears is reopened", async () => {
    await crawl(company, withJobs(base), 0);
    const gone = base[1]!.id;
    const without = base.filter((j) => j.id !== gone);
    await crawl(company, withJobs(without), 1);
    await crawl(company, withJobs(without), 2);
    expect((await posting("outreach", gone))!.closed_at).not.toBeNull();
    await crawl(company, withJobs(base), 3);
    expect(await posting("outreach", gone)).toMatchObject({ closed_at: null, missing_since: null });
    const kinds = (await events("outreach")).map((e) => e.kind);
    expect(kinds).toEqual(["closed", "reopened"]);
    expect(await postings("outreach")).toHaveLength(base.length); // no duplicate row
  });

  it("a posting closed long ago (past the repost window) that comes back is still a reopen", async () => {
    await crawl(company, withJobs(base), 0);
    const gone = base[1]!.id;
    const without = base.filter((j) => j.id !== gone);
    await crawl(company, withJobs(without), 1);
    await crawl(company, withJobs(without), 2);
    await crawl(company, withJobs(without), 200);
    await crawl(company, withJobs(base), 201);
    expect(await posting("outreach", gone)).toMatchObject({ closed_at: null });
    expect((await events("outreach")).map((e) => e.kind)).toEqual(["closed", "reopened"]);
    expect(await postings("outreach")).toHaveLength(base.length);
  });

  it("the same role under a new id within 90 days is reposted and linked", async () => {
    await crawl(company, withJobs(base), 0);
    const old = base[3]!;
    const without = base.filter((j) => j.id !== old.id);
    await crawl(company, withJobs(without), 1); // missing
    await crawl(company, withJobs(without), 2); // closed (closed_at = day 1)
    const oldRow = await posting("outreach", old.id);

    const repost = { ...clone(old), id: "repost-new-id" };
    await crawl(company, withJobs([...without, repost]), 11);
    const row = await posting("outreach", "repost-new-id");
    expect(row).toMatchObject({ repost_of_id: oldRow!.id, baseline: 0 });
    const ev = (await events("outreach")).filter((e) => e.ats_job_id === "repost-new-id");
    expect(ev.map((e) => e.kind)).toEqual(["reposted"]);
    expect(JSON.parse(ev[0]!.detail_json!)).toEqual({
      previous_id: oldRow!.id,
      days_since_close: 10,
    });
  });
});

describe("live swap through D1", () => {
  it("old id vanishes and a new id appears in the same crawl: linked, old closed in one batch", async () => {
    await reset();
    const company = await insertCompany(db, LEVER);
    const base = fixture<{ id: string; text: string }[]>("lever-outreach");
    const url = listUrl(LEVER);
    await crawl(company, { [url]: base }, 0);
    const old = base[3]!;
    const swapped = base.map((j) => (j.id === old.id ? { ...clone(old), id: "swap-new-id" } : j));
    await crawl(company, { [url]: swapped }, 1);
    const oldRow = await posting("outreach", old.id);
    const newRow = await posting("outreach", "swap-new-id");
    expect(oldRow).toMatchObject({ closed_at: at(1).toISOString() });
    expect(newRow).toMatchObject({ repost_of_id: oldRow!.id, baseline: 0 });
    expect(
      (await events("outreach"))
        .map((e) => `${e.ats_job_id === old.id ? "old" : "new"}:${e.kind}`)
        .sort(),
    ).toEqual(["new:reposted", "old:closed"]);
    expect(
      (await one<{ open_count: number }>(
        db,
        "SELECT open_count FROM companies WHERE slug='outreach'",
      ))!.open_count,
    ).toBe(base.length);
  });
});

describe("empty board guard", () => {
  beforeEach(reset);
  const url = listUrl(LEVER);

  it("0 postings from a board with >= 5 open: error, noted, no retry, nothing changes", async () => {
    const company = await insertCompany(db, LEVER);
    const base = fixture<{ id: string }[]>("lever-outreach");
    await crawl(company, { [url]: base }, 0);
    const snapshot = await postings("outreach");
    const { result, runId } = await crawl(company, { [url]: [] }, 1);
    expect(result).toMatchObject({ status: "error", retry: false });
    expect(await postings("outreach")).toEqual(snapshot);
    expect(await getCompany(db, "outreach")).toMatchObject({ last_status: "error" });
    expect(
      await one(db, "SELECT notes, companies_failed FROM crawl_runs WHERE id = ?", runId),
    ).toEqual({
      notes: "empty board: outreach",
      companies_failed: 1,
    });
    // twice in a row still closes nothing
    await crawl(company, { [url]: [] }, 2);
    expect(
      (await postings("outreach")).every((r) => r.missing_since === null && r.closed_at === null),
    ).toBe(true);
  });

  it("with fewer than 5 open postings an empty list follows the normal close rule", async () => {
    const company = await insertCompany(db, LEVER);
    const base = fixture<{ id: string }[]>("lever-outreach").slice(0, 4);
    await crawl(company, { [url]: base }, 0);
    await crawl(company, { [url]: [] }, 1);
    expect((await postings("outreach")).every((r) => r.missing_since !== null)).toBe(true);
    await crawl(company, { [url]: [] }, 2);
    expect((await postings("outreach")).every((r) => r.closed_at !== null)).toBe(true);
    expect(await getCompany(db, "outreach")).toMatchObject({ last_status: "ok" });
  });
});

describe("repost window boundary", () => {
  it("does not link when the previous posting closed more than 90 days earlier", async () => {
    await reset();
    const company = await insertCompany(db, LEVER);
    const base = fixture<{ id: string; text: string }[]>("lever-outreach");
    const url = listUrl(LEVER);
    await crawl(company, { [url]: base }, 0);
    const old = base[3]!;
    const without = base.filter((j) => j.id !== old.id);
    await crawl(company, { [url]: without }, 1);
    await crawl(company, { [url]: without }, 2); // closed_at = day 1
    const late = { ...clone(old), id: "late-new-id" };
    await crawl(company, { [url]: [...without, late] }, 1 + CRAWL.repostWindowDays + 5);
    const row = await posting("outreach", "late-new-id");
    expect(row!.repost_of_id).toBeNull();
    const ev = (await events("outreach")).filter((e) => e.ats_job_id === "late-new-id");
    expect(ev.map((e) => e.kind)).toEqual(["opened"]);
  });
});

describe("a missing board", () => {
  beforeEach(reset);

  it("404 -> missing; retired after 3 consecutive missing crawls on different days; postings untouched", async () => {
    const company = await insertCompany(db, LEVER);
    const base = fixture<{ id: string }[]>("lever-outreach");
    await crawl(company, { [listUrl(LEVER)]: base }, 0);
    const snapshot = await postings("outreach");

    await crawl(company, {}, 1);
    expect(await getCompany(db, "outreach")).toMatchObject({
      last_status: "missing",
      missing_streak: 1,
      retired_at: null,
    });
    // a second attempt the same day does not count again
    await crawl(company, {}, 1);
    expect((await getCompany(db, "outreach"))!.missing_streak).toBe(1);
    await crawl(company, {}, 2);
    expect(await getCompany(db, "outreach")).toMatchObject({ missing_streak: 2, retired_at: null });
    await crawl(company, {}, 3);
    expect(await getCompany(db, "outreach")).toMatchObject({
      missing_streak: 3,
      retired_at: at(3).toISOString(),
    });
    expect(await postings("outreach")).toEqual(snapshot); // a missing board closes nothing
    expect((await getCompany(db, "outreach"))!.last_status).toBe("missing");
  });

  it("a good crawl in between resets the streak", async () => {
    const company = await insertCompany(db, LEVER);
    const base = fixture<{ id: string }[]>("lever-outreach");
    await crawl(company, {}, 0);
    await crawl(company, {}, 1);
    await crawl(company, { [listUrl(LEVER)]: base }, 2);
    expect(await getCompany(db, "outreach")).toMatchObject({
      missing_streak: 0,
      last_status: "ok",
    });
    await crawl(company, {}, 3);
    expect((await getCompany(db, "outreach"))!.missing_streak).toBe(1);
  });
});

describe("Ashby", () => {
  beforeEach(reset);
  it("stores structured pay, department and the ATS publish date", async () => {
    const company = await insertCompany(db, ASHBY);
    const body = fixture("ashby-ramp");
    await crawl(company, { [listUrl(ASHBY)]: body }, 0);
    const rows = await postings("ramp");
    expect(rows).toHaveLength(body.jobs.length);
    const first = rows.find((r) => r.ats_job_id === body.jobs[0].id)!;
    expect(first).toMatchObject({
      salary_min: 21_140_000,
      salary_max: 29_060_000,
      salary_currency: "USD",
      salary_period: "year",
      salary_source: "structured",
      department: body.jobs[0].department,
      posted_at: new Date(body.jobs[0].publishedAt).toISOString(),
      title: body.jobs[0].title.trim(),
      location_norm: "new york, ny",
    });
  });

  it("pay removed from the list clears a structured salary and records an edit", async () => {
    const company = await insertCompany(db, ASHBY);
    const body = fixture("ashby-ramp");
    await crawl(company, { [listUrl(ASHBY)]: body }, 0);
    const edited = clone(body);
    edited.jobs[0].compensation = { summaryComponents: [], compensationTiers: [] };
    await crawl(company, { [listUrl(ASHBY)]: edited }, 1);
    expect(await posting("ramp", body.jobs[0].id)).toMatchObject({
      salary_min: null,
      salary_source: "none",
    });
    const ev = await events("ramp");
    expect(ev).toHaveLength(1);
    expect(JSON.parse(ev[0]!.detail_json!).fields).toEqual(["salary"]);
  });
});

describe("Greenhouse pay details", () => {
  beforeEach(reset);
  const board: Board = { provider: "greenhouse", token: "airbnb" };

  function routesFor(listBody: { jobs: { id: number }[] }) {
    const recorded = fixture<Record<string, unknown>>("greenhouse-airbnb-details");
    const routes: Record<string, Route> = { [listUrl(board)]: listBody };
    for (const j of listBody.jobs) {
      routes[detailUrl("airbnb", j.id)] = recorded[String(j.id)] ?? {
        id: j.id,
        pay_input_ranges: [],
        content: "",
      };
    }
    return routes;
  }

  it("fetches details for new postings within the budget, newest first; the rest stay pending", async () => {
    const company = await insertCompany(db, board);
    const list = fixture("greenhouse-airbnb");
    const routes = routesFor(list);
    const { result, calls } = await crawl(company, routes, 0, { detailBudget: 5 });
    expect(result.stats.detailFetches).toBe(5);
    expect(calls.filter((c) => c.url.includes("pay_transparency"))).toHaveLength(5);
    expect(calls).toHaveLength(6); // one list + five details: well under 50 subrequests
    const rows = await postings("airbnb");
    expect(rows.filter((r) => r.detail_status === "done")).toHaveLength(5);
    expect(rows.filter((r) => r.detail_status === "pending")).toHaveLength(list.jobs.length - 5);
    // the five newest by first_published were the ones fetched
    const newest = [...list.jobs]
      .sort((a, b) => Date.parse(b.first_published) - Date.parse(a.first_published))
      .slice(0, 5)
      .map((j: { id: number }) => String(j.id));
    expect(
      rows
        .filter((r) => r.detail_status === "done")
        .map((r) => r.ats_job_id)
        .sort(),
    ).toEqual(newest.sort());
  });

  it("later crawls pick up pending postings; enrichment is not an edit; unchanged rows stay unwritten", async () => {
    const company = await insertCompany(db, board);
    const list = fixture("greenhouse-airbnb");
    const routes = routesFor(list);
    await crawl(company, routes, 0, { detailBudget: 12 });
    await crawl(company, routes, 1, { detailBudget: 12 });
    await crawl(company, routes, 2, { detailBudget: 12 });
    await crawl(company, routes, 3, { detailBudget: 12 });
    const rows = await postings("airbnb");
    expect(rows.every((r) => r.detail_status === "done")).toBe(true);
    expect(await events("airbnb")).toEqual([]); // no edited events from enrichment
    // pay from the recorded detail with pay_input_ranges
    const paid = rows.find((r) => r.ats_job_id === "8381807");
    expect(paid).toMatchObject({
      salary_min: 16_800_000,
      salary_max: 20_300_000,
      salary_currency: "USD",
      salary_source: "structured",
    });
    const month = rows.find((r) => r.ats_job_id === "8336590");
    expect(month).toMatchObject({ salary_period: "month", salary_currency: "MXN" });
    // nothing pending: the next crawl makes no detail calls and writes only company + run
    const last = await crawl(company, routes, 4, { detailBudget: 12 });
    expect(last.calls).toHaveLength(1);
    expect(last.batchSizes).toEqual([2]);
  });

  it("a 429 on a detail call stops further detail calls this run but the crawl still succeeds", async () => {
    const company = await insertCompany(db, board);
    const list = fixture("greenhouse-airbnb");
    const routes = routesFor(list);
    for (const j of list.jobs) routes[detailUrl("airbnb", j.id)] = 429;
    const { result, calls } = await crawl(company, routes, 0, {
      detailConcurrency: 1,
      detailBudget: 10,
    });
    expect(result.status).toBe("ok");
    expect(calls.filter((c) => c.url.includes("pay_transparency"))).toHaveLength(1);
    expect((await postings("airbnb")).every((r) => r.detail_status === "pending")).toBe(true);
  });

  it("a posting whose detail 404s is marked n/a", async () => {
    const company = await insertCompany(db, board);
    const list = fixture("greenhouse-airbnb");
    const routes = routesFor(list);
    delete routes[detailUrl("airbnb", list.jobs[0].id)];
    await crawl(company, routes, 0, { detailBudget: 100 });
    expect((await posting("airbnb", String(list.jobs[0].id)))!.detail_status).toBe("n/a");
  });
});
