import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CAREERS_CHECK } from "@tlda/shared";
import { careersCheck, runCareersCron } from "../../src/careers";
import { setClock } from "../../src/lib/clock";
import { runScheduled, CRONS } from "../../src/index";
import { createTestDb, testEnv } from "../helpers/db";
import { GH_STRIPE, fixture, job, mockAts, row, seedDecode, seedUser } from "./helpers";

const T0 = "2026-12-07T10:00:00.000Z";
const H = 3_600_000;
const D = 24 * H;
const at = (ms: number) => new Date(Date.parse(T0) + ms);
let db: D1Database;
let dispose: () => Promise<void>;
let env: ReturnType<typeof testEnv>;

beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());
beforeEach(async () => {
  setClock(T0);
  env = testEnv(db);
  await db.exec(
    "DELETE FROM status_events; DELETE FROM decodes; DELETE FROM careers_checks; DELETE FROM company_boards;",
  );
});
afterEach(() => setClock());

const stripeJob = (id: string) =>
  job({
    title: `Stripe role ${id}`,
    company: "Stripe",
    meta: { applyUrl: `https://boards.greenhouse.io/stripe/jobs/${id}` },
  });

/** careersCheck at T0 + a decodes row, like /decode will do. */
async function decode(j: ReturnType<typeof job>, routes: Record<string, unknown>) {
  const ats = mockAts(routes);
  await careersCheck(env, j, { fetch: ats.fetch, timeoutMs: 2_500 });
  await seedDecode(db, j, { createdAt: T0 });
}

describe("runCareersCron: re-checks", () => {
  it("keeps open jobs open, advancing next_check_at by 24 h", async () => {
    await decode(stripeJob("8238731"), { [GH_STRIPE]: fixture("greenhouse-stripe") });
    setClock(at(25 * H));
    const ats = mockAts({ [GH_STRIPE]: fixture("greenhouse-stripe") });
    const s = await runCareersCron(env, at(25 * H), { fetch: ats.fetch });
    expect(s).toMatchObject({ fetches: 1, rechecked: 1, closed: 0 });
    expect(
      await row(
        db,
        "SELECT status, first_seen_open_at, next_check_at, checked_at FROM careers_checks",
      ),
    ).toEqual({
      status: "found_open",
      first_seen_open_at: T0,
      next_check_at: at(49 * H).toISOString(),
      checked_at: at(25 * H).toISOString(),
    });
  });

  it("closed on a later run when the matched job disappears", async () => {
    const j = stripeJob("8238731");
    await decode(j, { [GH_STRIPE]: fixture("greenhouse-stripe") });
    const board = fixture("greenhouse-stripe") as { jobs: { id: number }[] };
    board.jobs = board.jobs.filter((j) => j.id !== 8238731);
    const ats = mockAts({ [GH_STRIPE]: board });
    const s = await runCareersCron(env, at(25 * H), { fetch: ats.fetch });
    expect(s.closed).toBe(1);
    expect(
      await row(
        db,
        "SELECT status, closed_at, next_check_at, first_seen_open_at FROM careers_checks",
      ),
    ).toEqual({
      status: "closed",
      closed_at: at(25 * H).toISOString(),
      next_check_at: null,
      first_seen_open_at: T0,
    });
    // re-decoding the same post later reports closed (our history), not merely not_found
    setClock(at(26 * H));
    const again = await careersCheck(env, j, { fetch: ats.fetch, timeoutMs: 2_500 });
    expect(again).toMatchObject({ status: "closed", firstSeenOpenAt: T0 });
  });

  it("a 5xx or a timeout leaves a found_open job open and due", async () => {
    await decode(stripeJob("8238731"), { [GH_STRIPE]: fixture("greenhouse-stripe") });
    const before = await row(db, "SELECT * FROM careers_checks");
    const flaky = mockAts({ [GH_STRIPE]: 503 });
    await runCareersCron(env, at(25 * H), { fetch: flaky.fetch });
    // what AbortSignal.timeout does to fetch when the deadline passes
    const timedOut = () => Promise.reject(new DOMException("timed out", "TimeoutError"));
    await runCareersCron(env, at(26 * H), { fetch: timedOut });
    expect(await row(db, "SELECT * FROM careers_checks")).toEqual(before);
  });

  it("a board 404 never closes jobs: clears the cache and re-queues them as pending", async () => {
    await decode(stripeJob("8238731"), { [GH_STRIPE]: fixture("greenhouse-stripe") });
    expect(await row(db, "SELECT 1 AS n FROM company_boards")).not.toBeNull();
    const gone = mockAts(); // 404
    const s = await runCareersCron(env, at(25 * H), { fetch: gone.fetch });
    expect(s.closed).toBe(0);
    expect(await row(db, "SELECT 1 AS n FROM company_boards")).toBeNull();
    expect(
      await row(
        db,
        "SELECT status, closed_at, provider, board_url, first_seen_open_at, next_check_at FROM careers_checks",
      ),
    ).toEqual({
      status: "pending",
      closed_at: null,
      provider: null,
      board_url: null,
      first_seen_open_at: T0,
      next_check_at: at(25 * H).toISOString(),
    });
  });

  it("reuses the listing a slug guess just fetched (one fetch, not two)", async () => {
    const j = job({ title: "Account Executive - Bridge", company: "Stripe" });
    await careersCheck(env, j, { fetch: () => Promise.reject(new Error("down")), timeoutMs: 50 });
    await seedDecode(db, j, { createdAt: T0 });
    const ats = mockAts({ [GH_STRIPE]: fixture("greenhouse-stripe") });
    await runCareersCron(env, at(H), { fetch: ats.fetch });
    expect(ats.calls).toEqual([GH_STRIPE]);
  });

  it("does nothing for checks that are not due yet", async () => {
    await decode(stripeJob("8238731"), { [GH_STRIPE]: fixture("greenhouse-stripe") });
    const ats = mockAts();
    const s = await runCareersCron(env, at(2 * H), { fetch: ats.fetch });
    expect(s.fetches).toBe(0);
    expect(ats.calls).toEqual([]);
  });

  it("stops re-checking jobs nobody decoded in the last 30 days", async () => {
    await decode(stripeJob("8238731"), { [GH_STRIPE]: fixture("greenhouse-stripe") });
    const ats = mockAts({ [GH_STRIPE]: fixture("greenhouse-stripe") });
    setClock(at(31 * D));
    const s = await runCareersCron(env, at(31 * D), { fetch: ats.fetch });
    expect(s).toMatchObject({ fetches: 0, unwatched: 1 });
    expect(
      (await row<{ next_check_at: null }>(db, "SELECT next_check_at FROM careers_checks"))
        ?.next_check_at,
    ).toBeNull();
  });

  it("fills a pending check: resolves the board via slug guesses and settles it", async () => {
    const j = job({ title: "Account Executive - Bridge", company: "Stripe" });
    const hang = () => Promise.reject(new Error("down"));
    await careersCheck(env, j, { fetch: hang, timeoutMs: 50 });
    await seedDecode(db, j, { createdAt: T0 });
    expect((await row<{ status: string }>(db, "SELECT status FROM careers_checks"))?.status).toBe(
      "pending",
    );
    const ats = mockAts({ [GH_STRIPE]: fixture("greenhouse-stripe") });
    await runCareersCron(env, at(H), { fetch: ats.fetch });
    expect(await row(db, "SELECT status, provider FROM careers_checks")).toEqual({
      status: "found_open",
      provider: "greenhouse",
    });
  });
});

describe("runCareersCron: fetch budget", () => {
  it("one board fetch serves every watched job at that company", async () => {
    for (const id of ["8332467", "8138044", "8238731"]) {
      await decode(stripeJob(id), { [GH_STRIPE]: fixture("greenhouse-stripe") });
    }
    const ats = mockAts({ [GH_STRIPE]: fixture("greenhouse-stripe") });
    const s = await runCareersCron(env, at(25 * H), { fetch: ats.fetch });
    expect(ats.calls).toEqual([GH_STRIPE]);
    expect(s.rechecked).toBe(3);
  });

  it("stops at maxFetchesPerCronRun, oldest due first", async () => {
    await seedUser(db);
    const total = CAREERS_CHECK.maxFetchesPerCronRun + 5;
    for (let i = 0; i < total; i++) {
      const j = job({ title: `Role ${i}`, company: `Co${i}` });
      const hash = `hash${String(i).padStart(3, "0")}`;
      await seedDecode(db, j, { createdAt: T0, hash });
      await db
        .prepare(
          `INSERT INTO careers_checks (job_hash, company_key, provider, board_url, status, matched_job_id,
             first_seen_open_at, checked_at, next_check_at) VALUES (?, ?, 'greenhouse', ?, 'found_open', 'x', ?, ?, ?)`,
        )
        .bind(
          hash,
          `co${i}`,
          `https://boards.greenhouse.io/co${i}`,
          T0,
          T0,
          at((i + 1) * 60_000).toISOString(),
        )
        .run();
    }
    const ats = mockAts(
      Object.fromEntries(
        Array.from({ length: total }, (_, i) => [
          `https://boards-api.greenhouse.io/v1/boards/co${i}/jobs`,
          { jobs: [] },
        ]),
      ),
    );
    const s = await runCareersCron(env, at(2 * D), { fetch: ats.fetch });
    expect(s.fetches).toBe(CAREERS_CHECK.maxFetchesPerCronRun);
    expect(ats.calls).toHaveLength(CAREERS_CHECK.maxFetchesPerCronRun);
    expect(ats.calls[0]).toContain("/co0/");
    const untouched = await db
      .prepare("SELECT COUNT(*) AS n FROM careers_checks WHERE status = 'found_open'")
      .first<{ n: number }>();
    expect(untouched?.n).toBe(5); // the five newest are still waiting
  });
});

describe("no_response auto-mark", () => {
  it("marks applications 30 days after the last update, with a status_events row", async () => {
    const old = job({ title: "Old", company: "A" });
    const fresh = job({ title: "Fresh", company: "B" });
    const saved = job({ title: "Saved", company: "C" });
    await seedDecode(db, old, {
      id: "old",
      createdAt: at(-60 * D).toISOString(),
      status: "applied",
      statusUpdatedAt: at(-30 * D).toISOString(),
    });
    await seedDecode(db, fresh, {
      id: "fresh",
      createdAt: at(-60 * D).toISOString(),
      status: "applied",
      statusUpdatedAt: at(-29 * D).toISOString(),
    });
    await seedDecode(db, saved, {
      id: "saved",
      createdAt: at(-60 * D).toISOString(),
      status: "saved",
    });
    await db.exec(
      "UPDATE decodes SET next_followup_at = '2026-12-01T00:00:00.000Z', followup_mark = 21 WHERE id = 'old'",
    );

    const s = await runCareersCron(env, at(0), { fetch: mockAts().fetch });
    expect(s.noResponse).toBe(1);
    const statuses = await db
      .prepare("SELECT id, status, next_followup_at FROM decodes ORDER BY id")
      .all();
    expect(statuses.results).toEqual([
      { id: "fresh", status: "applied", next_followup_at: null },
      { id: "old", status: "no_response", next_followup_at: null },
      { id: "saved", status: "saved", next_followup_at: null },
    ]);
    expect(
      await db
        .prepare("SELECT * FROM status_events")
        .all()
        .then((r) => r.results),
    ).toEqual([{ decode_id: "old", status: "no_response", via: "auto", at: T0 }]);
    // idempotent
    expect((await runCareersCron(env, at(0), { fetch: mockAts().fetch })).noResponse).toBe(0);
  });
});

describe("wiring", () => {
  it("runScheduled('20 * * * *') runs the careers cron using the clock", async () => {
    const old = job({ title: "Old", company: "A" });
    await seedDecode(db, old, {
      id: "old",
      createdAt: at(-60 * D).toISOString(),
      status: "applied",
      statusUpdatedAt: at(-31 * D).toISOString(),
    });
    await runScheduled({ cron: CRONS.careers }, env, { waitUntil() {} });
    expect(
      (await row<{ status: string }>(db, "SELECT status FROM decodes WHERE id = 'old'"))?.status,
    ).toBe("no_response");
  });
});
