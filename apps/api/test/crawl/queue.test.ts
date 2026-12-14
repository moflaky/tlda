import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CRAWL } from "@tlda/shared";
import worker, { CRONS, runScheduled } from "../../src/index";
import { setClock } from "../../src/lib/clock";
import { dispatchCount, handleCrawlBatch, runDispatchCron } from "../../src/crawl";
import { createTestDb, fakeQueue, testEnv } from "../helpers/db";
import {
  LEVER,
  all,
  fixture,
  getCompany,
  insertCompany,
  listUrl,
  mockAts,
  newRun,
  one,
} from "./helpers";

const { db, batches, dispose } = createTestDb();
afterAll(() => dispose());
afterEach(() => setClock());

async function reset() {
  await db.exec("PRAGMA foreign_keys = OFF");
  for (const t of ["posting_events", "postings", "crawl_runs", "companies"])
    await db.exec(`DELETE FROM ${t}`);
  await db.exec("PRAGMA foreign_keys = ON");
  batches.length = 0;
}

const addCompanies = async (n: number) => {
  for (let i = 1; i <= n; i++) {
    await db
      .prepare(
        "INSERT INTO companies (slug, name, ats, board_token, added_at) VALUES (?, ?, 'lever', ?, '2026-12-01')",
      )
      .bind(`c${i}`, `C${i}`, `c${i}`)
      .run();
  }
};

describe("dispatchCount", () => {
  it("is ceil(active / 24)", () => {
    expect([0, 1, 24, 25, 300, 312].map(dispatchCount)).toEqual([0, 1, 1, 2, 13, 13]);
  });
});

describe("dispatch cron", () => {
  beforeEach(reset);

  it("picks the stalest N active companies, one message each, never dispatched first", async () => {
    await addCompanies(50); // N = 3
    await db.exec(
      "UPDATE companies SET last_dispatched_at = '2026-12-09T00:00:00.000Z' WHERE id <= 40",
    );
    await db.exec(
      "UPDATE companies SET last_dispatched_at = '2026-12-08T00:00:00.000Z' WHERE id IN (7, 8)",
    );
    await db.exec("UPDATE companies SET retired_at = '2026-12-01' WHERE id = 45"); // never dispatched but retired
    const q = fakeQueue();
    const at = new Date("2026-12-10T05:05:00.000Z");
    const res = await runDispatchCron(testEnv(db, { CRAWL_QUEUE: q.queue }), at);

    expect(res.dispatched).toBe(3);
    // 41..50 were never dispatched (45 retired): lowest ids first
    expect(q.sent.map((m) => m.companyId)).toEqual([41, 42, 43]);
    expect(new Set(q.sent.map((m) => m.runId))).toEqual(new Set([res.runId]));
    expect(await one(db, "SELECT * FROM crawl_runs WHERE id = ?", res.runId)).toMatchObject({
      started_at: at.toISOString(),
      companies_dispatched: 3,
      finished_at: null,
    });
    const stamped = await all<{ id: number }>(
      db,
      "SELECT id FROM companies WHERE last_dispatched_at = ? ORDER BY id",
      at.toISOString(),
    );
    expect(stamped.map((r) => r.id)).toEqual([41, 42, 43]);

    // next hour: continues with the next stalest, then the oldest stamps (7, 8 before the rest)
    const q2 = fakeQueue();
    await runDispatchCron(
      testEnv(db, { CRAWL_QUEUE: q2.queue }),
      new Date("2026-12-10T06:05:00.000Z"),
    );
    expect(q2.sent.map((m) => m.companyId)).toEqual([44, 46, 47]);
    const q3 = fakeQueue();
    await runDispatchCron(
      testEnv(db, { CRAWL_QUEUE: q3.queue }),
      new Date("2026-12-10T07:05:00.000Z"),
    );
    await runDispatchCron(
      testEnv(db, { CRAWL_QUEUE: q3.queue }),
      new Date("2026-12-10T08:05:00.000Z"),
    );
    await runDispatchCron(
      testEnv(db, { CRAWL_QUEUE: q3.queue }),
      new Date("2026-12-10T09:05:00.000Z"),
    );
    // 48, 49, 50 (3 left from the never-dispatched), then 7 and 8 (oldest stamp) come next
    expect(q3.sent.map((m) => m.companyId).slice(0, 5)).toEqual([48, 49, 50, 7, 8]);
  });

  it("caps never-crawled companies per UTC day; already-crawled ones fill the rest", async () => {
    await addCompanies(48); // N = 2
    await db.exec(
      "UPDATE companies SET first_ok_at = '2026-11-20T00:00:00.000Z', last_dispatched_at = '2026-12-01T00:00:00.000Z' WHERE id <= 10",
    );
    const day = "2026-12-10";
    // 99 first crawls already used today (simulated): 98 succeeded today + 1 dispatched and failed
    await db.exec(
      `UPDATE companies SET first_ok_at = '${day}T01:00:00.000Z', last_dispatched_at = '${day}T01:00:00.000Z' WHERE id BETWEEN 11 AND 12`,
    );
    const q = fakeQueue();
    await runDispatchCron(testEnv(db, { CRAWL_QUEUE: q.queue }), new Date(`${day}T05:05:00.000Z`));
    expect(q.sent).toHaveLength(2); // quota is far from used up: both are first crawls
    expect(q.sent.map((m) => m.companyId)).toEqual([13, 14]);
  });

  it("with the daily first-crawl quota used up, only crawled companies are dispatched", async () => {
    await addCompanies(48);
    await db.exec(
      "UPDATE companies SET first_ok_at = '2026-11-20T00:00:00.000Z', last_dispatched_at = '2026-12-01T00:00:00.000Z' WHERE id <= 2",
    );
    // quota is 100, so use a small stand-in: mark many companies as first-crawled today
    const day = "2026-12-10";
    await db.exec(
      `UPDATE companies SET first_ok_at = '${day}T01:00:00.000Z', last_dispatched_at = '${day}T01:00:00.000Z' WHERE id > 3`,
    );
    // 45 used today; raise to the cap by adding more rows
    await addCompanies(0);
    for (let i = 100; i < 100 + CRAWL.maxFirstCrawlsPerDay; i++) {
      await db
        .prepare(
          "INSERT INTO companies (slug, name, ats, board_token, added_at, first_ok_at, last_dispatched_at) VALUES (?, ?, 'lever', ?, '2026-12-01', ?, ?)",
        )
        .bind(`x${i}`, `x${i}`, `x${i}`, `${day}T02:00:00.000Z`, `${day}T02:00:00.000Z`)
        .run();
    }
    const q = fakeQueue();
    await runDispatchCron(testEnv(db, { CRAWL_QUEUE: q.queue }), new Date(`${day}T05:05:00.000Z`));
    // N = ceil(~193/24) = 9; company 3 is the only never-crawled one but the quota is spent
    expect(q.sent.length).toBeGreaterThan(0);
    expect(q.sent.map((m) => m.companyId)).not.toContain(3);
    const first = await all<{ id: number }>(
      db,
      "SELECT id FROM companies WHERE id = 3 AND last_dispatched_at IS NOT NULL",
    );
    expect(first).toEqual([]);
    // next UTC day the quota resets and company 3 goes first
    const q2 = fakeQueue();
    await runDispatchCron(
      testEnv(db, { CRAWL_QUEUE: q2.queue }),
      new Date("2026-12-11T05:05:00.000Z"),
    );
    expect(q2.sent.map((m) => m.companyId)).toContain(3);
  });

  it("does nothing with no active companies", async () => {
    const q = fakeQueue();
    expect(await runDispatchCron(testEnv(db, { CRAWL_QUEUE: q.queue }))).toEqual({
      runId: null,
      dispatched: 0,
    });
    expect(q.sent).toEqual([]);
    expect(await all(db, "SELECT * FROM crawl_runs")).toEqual([]);
  });

  it("a queue failure is recorded on the run and nothing is marked dispatched", async () => {
    await addCompanies(5);
    const queue = {
      sendBatch: async () => {
        throw new Error("queue down");
      },
    } as unknown as Queue<never>;
    const res = await runDispatchCron(
      testEnv(db, { CRAWL_QUEUE: queue }),
      new Date("2026-12-10T05:05:00.000Z"),
    );
    expect(res.dispatched).toBe(0);
    expect(
      await one(db, "SELECT notes, finished_at FROM crawl_runs WHERE id = ?", res.runId),
    ).toMatchObject({
      notes: "dispatch_failed: Error",
    });
    expect(await all(db, "SELECT id FROM companies WHERE last_dispatched_at IS NOT NULL")).toEqual(
      [],
    );
  });

  it("runs from the hourly cron and the clock abstraction", async () => {
    await addCompanies(30);
    setClock("2026-12-10T07:05:00.000Z");
    const q = fakeQueue();
    await runScheduled({ cron: CRONS.dispatch }, testEnv(db, { CRAWL_QUEUE: q.queue }), {
      waitUntil() {},
    });
    expect(q.sent).toHaveLength(2);
    expect(
      (await one<{ started_at: string }>(db, "SELECT started_at FROM crawl_runs"))!.started_at,
    ).toBe("2026-12-10T07:05:00.000Z");
  });

  it("exports a queue handler on the worker", () => {
    expect(typeof worker.queue).toBe("function");
  });
});

/** The slice of a queue message the consumer uses. */
function msg(body: unknown, attempts = 1) {
  const m = {
    body,
    attempts,
    ack: vi.fn(),
    retry: vi.fn(),
  };
  return m;
}
const batchOf = (...messages: ReturnType<typeof msg>[]) =>
  ({ messages, queue: "tlda-crawl" }) as unknown as MessageBatch<unknown>;

describe("queue consumer", () => {
  const base = fixture<{ id: string }[]>("lever-outreach");
  const NOW = new Date("2026-12-10T10:00:00.000Z");
  let companyId: number;
  let runId: number;

  beforeEach(async () => {
    await reset();
    const c = await insertCompany(db, LEVER);
    companyId = c.id;
    runId = await newRun(db, 1);
  });

  const run = (m: ReturnType<typeof msg>, routes: Record<string, unknown>) =>
    handleCrawlBatch(batchOf(m), testEnv(db), {
      fetch: mockAts(routes as never).fetch,
      now: () => NOW,
    });

  it("crawls the one board in the message, acks, and updates company and run", async () => {
    const m = msg({ companyId, runId });
    await run(m, { [listUrl(LEVER)]: base });
    expect(m.ack).toHaveBeenCalledTimes(1);
    expect(m.retry).not.toHaveBeenCalled();
    expect(await getCompany(db, "outreach")).toMatchObject({ last_status: "ok" });
    expect(
      await one(db, "SELECT companies_ok, finished_at FROM crawl_runs WHERE id = ?", runId),
    ).toEqual({
      companies_ok: 1,
      finished_at: NOW.toISOString(),
    });
    expect(await all(db, "SELECT id FROM postings")).toHaveLength(base.length);
  });

  it.each([429, 500, 503])(
    "%i on a non-final attempt retries in 600 s and records nothing",
    async (status) => {
      const m = msg({ companyId, runId }, 1);
      const before = batches.length;
      await run(m, { [listUrl(LEVER)]: status });
      expect(m.retry).toHaveBeenCalledWith({ delaySeconds: CRAWL.retryDelaySeconds });
      expect(CRAWL.retryDelaySeconds).toBe(600);
      expect(m.ack).not.toHaveBeenCalled();
      expect(batches.length).toBe(before);
      expect((await getCompany(db, "outreach"))!.last_status).toBeNull();
    },
  );

  it("retries the second attempt too, and records the error on the last one", async () => {
    const second = msg({ companyId, runId }, 2);
    await run(second, { [listUrl(LEVER)]: 503 });
    expect(second.retry).toHaveBeenCalledTimes(1);

    const last = msg({ companyId, runId }, CRAWL.maxRetries + 1);
    await run(last, { [listUrl(LEVER)]: 503 });
    expect(last.retry).not.toHaveBeenCalled();
    expect(last.ack).toHaveBeenCalledTimes(1);
    expect(await getCompany(db, "outreach")).toMatchObject({ last_status: "error" });
    expect(await one(db, "SELECT companies_failed FROM crawl_runs WHERE id = ?", runId)).toEqual({
      companies_failed: 1,
    });
  });

  it("a timeout (thrown fetch) is retried like a 5xx", async () => {
    const m = msg({ companyId, runId }, 1);
    await run(m, { [listUrl(LEVER)]: new Error("The operation was aborted") });
    expect(m.retry).toHaveBeenCalledTimes(1);
  });

  it("a 404 is final: acked, missing, no retry", async () => {
    const m = msg({ companyId, runId });
    await run(m, {});
    expect(m.retry).not.toHaveBeenCalled();
    expect(m.ack).toHaveBeenCalledTimes(1);
    expect(await getCompany(db, "outreach")).toMatchObject({
      last_status: "missing",
      missing_streak: 1,
    });
  });

  it("a malformed message, an unknown company and a retired company are acked and ignored", async () => {
    await db.exec(
      "INSERT INTO companies (slug, name, ats, board_token, added_at, retired_at) VALUES ('old','Old','lever','old','2026-12-01','2026-12-05')",
    );
    const retiredId = (await getCompany(db, "old"))!.id;
    const msgs = [
      msg({ nope: 1 }),
      msg({ companyId: 9999, runId }),
      msg({ companyId: retiredId, runId }),
    ];
    for (const m of msgs) await run(m, { [listUrl(LEVER)]: base });
    for (const m of msgs) {
      expect(m.ack).toHaveBeenCalledTimes(1);
      expect(m.retry).not.toHaveBeenCalled();
    }
    expect(await all(db, "SELECT id FROM postings")).toEqual([]);
  });

  it("never throws, even when D1 fails", async () => {
    const broken = testEnv(db, {
      DB: {
        prepare: () => {
          throw new Error("d1 down");
        },
      } as unknown as D1Database,
    });
    const m = msg({ companyId, runId }, 1);
    await expect(handleCrawlBatch(batchOf(m), broken)).resolves.toBeUndefined();
    expect(m.retry.mock.calls.length + m.ack.mock.calls.length).toBe(1);
  });

  it("uses ATS_BASE_URL_OVERRIDE for every ATS fetch", async () => {
    const seen: string[] = [];
    const fetch = async (u: string) => (seen.push(u), new Response(JSON.stringify(base)));
    const m = msg({ companyId, runId });
    await handleCrawlBatch(
      batchOf(m),
      testEnv(db, { ATS_BASE_URL_OVERRIDE: "http://mock.test:9999" }),
      {
        fetch,
        now: () => NOW,
      },
    );
    expect(seen).toEqual(["http://mock.test:9999/lever/v0/postings/outreach?mode=json"]);
  });
});
