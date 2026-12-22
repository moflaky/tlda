/** Hourly dispatcher: pick the stalest active companies and queue one crawl message each. */
import { CRAWL, type CrawlMessage } from "@tlda/shared";
import type { Env } from "../env";
import { now } from "../lib/clock";
import { refreshRecentFeed } from "../read/recent";
import { payRowCap, setPayBudget } from "./pay";
import { setTagBudget, tagRowCap } from "./tag";

export interface DispatchResult {
  runId: number | null;
  dispatched: number;
}

/** N = ceil(active / passHours): a full pass over all active companies takes about a day (first crawls come on top). */
export function dispatchCount(active: number): number {
  return Math.ceil(active / CRAWL.passHours);
}

/** Rows today's first crawls are charged: finished ones by their postings, the rest at the estimate. */
export function firstCrawlRows(done: number, postings: number, pending: number): number {
  return (
    postings * CRAWL.firstCrawlRowsPerPosting +
    done * 2 + // company and run rows
    pending * CRAWL.firstCrawlRowsEstimate
  );
}

/**
 * How many never-crawled companies this run may start, given today's first crawls so far: `done` finished
 * ones holding `postings` open postings, and `pending` dispatched but not finished (or failed). Limited by the
 * day's row budget, the per-day board cap and the per-run cap.
 */
export function firstCrawlQuota(done: number, postings: number, pending: number): number {
  const rows = firstCrawlRows(done, postings, pending);
  const byRows = Math.floor(
    (CRAWL.firstCrawlRowBudgetPerDay - rows) / CRAWL.firstCrawlRowsEstimate,
  );
  const byBoards = CRAWL.maxFirstCrawlsPerDay - done - pending;
  return Math.max(0, Math.min(CRAWL.maxFirstCrawlsPerRun, byRows, byBoards));
}

/** Dispatch, then refresh `meta.recent_feed` (one row written, ~150 rows read) whatever dispatch did. */
export async function runDispatchCron(env: Env, at: Date = now()): Promise<DispatchResult> {
  const result = await dispatch(env, at);
  await refreshRecentFeed(env, at);
  return result;
}

async function dispatch(env: Env, at: Date): Promise<DispatchResult> {
  const nowIso = at.toISOString();
  const active = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM companies WHERE retired_at IS NULL",
  ).first<{ n: number }>();
  const n = dispatchCount(active?.n ?? 0);
  if (n === 0) return { runId: null, dispatched: 0 };

  // First crawls (no successful crawl yet) are limited per UTC day by estimated rows written, not by boards:
  // a finished one is charged by its postings, one still in flight (or failed today) at the measured mean.
  // Already-crawled companies are dispatched on top of them, the stalest N, as always.
  const dayStart = `${nowIso.slice(0, 10)}T00:00:00.000Z`;
  const today = await env.DB.prepare(
    `SELECT COALESCE(SUM(CASE WHEN first_ok_at >= ?1 THEN 1 ELSE 0 END), 0) AS done,
            COALESCE(SUM(CASE WHEN first_ok_at >= ?1 THEN open_count ELSE 0 END), 0) AS postings,
            COALESCE(SUM(CASE WHEN first_ok_at IS NULL AND last_dispatched_at >= ?1 THEN 1 ELSE 0 END), 0) AS pending,
            COALESCE(SUM(CASE WHEN first_ok_at IS NULL AND retired_at IS NULL AND last_status IS NULL
                         THEN 1 ELSE 0 END), 0) AS waiting
     FROM companies`,
  )
    .bind(dayStart)
    .first<{ done: number; postings: number; pending: number; waiting: number }>();
  await setPayBudget(
    env.DB,
    nowIso.slice(0, 10),
    payRowCap(
      firstCrawlRows(today?.done ?? 0, today?.postings ?? 0, today?.pending ?? 0),
      (today?.waiting ?? 0) > 0,
    ),
  );
  await setTagBudget(env.DB, nowIso.slice(0, 10), tagRowCap((today?.waiting ?? 0) > 0), nowIso);
  const firstQuota = firstCrawlQuota(today?.done ?? 0, today?.postings ?? 0, today?.pending ?? 0);
  const order = "ORDER BY last_dispatched_at IS NOT NULL, last_dispatched_at, id LIMIT ?";
  const fresh = firstQuota
    ? (
        await env.DB.prepare(
          `SELECT id FROM companies WHERE retired_at IS NULL AND first_ok_at IS NULL ${order}`,
        )
          .bind(firstQuota)
          .all<{ id: number }>()
      ).results
    : [];
  const seasoned =
    n > 0
      ? (
          await env.DB.prepare(
            `SELECT id FROM companies WHERE retired_at IS NULL AND first_ok_at IS NOT NULL ${order}`,
          )
            .bind(n)
            .all<{ id: number }>()
        ).results
      : [];
  const results = [...fresh, ...seasoned];
  if (results.length === 0) return { runId: null, dispatched: 0 };

  const run = await env.DB.prepare(
    "INSERT INTO crawl_runs (started_at, companies_dispatched) VALUES (?, ?) RETURNING id",
  )
    .bind(nowIso, results.length)
    .first<{ id: number }>();
  const runId = run!.id;

  const msgs = results.map((r) => ({ body: { companyId: r.id, runId } satisfies CrawlMessage }));
  try {
    for (let i = 0; i < msgs.length; i += 100) {
      await env.CRAWL_QUEUE.sendBatch(msgs.slice(i, i + 100));
    }
  } catch (e) {
    await env.DB.prepare("UPDATE crawl_runs SET finished_at = ?, notes = ? WHERE id = ?")
      .bind(nowIso, `dispatch_failed: ${(e as Error)?.name ?? "error"}`, runId)
      .run();
    return { runId, dispatched: 0 };
  }
  await env.DB.prepare(
    "UPDATE companies SET last_dispatched_at = ? WHERE id IN (SELECT value FROM json_each(?))",
  )
    .bind(nowIso, JSON.stringify(results.map((r) => r.id)))
    .run();
  return { runId, dispatched: results.length };
}
