/** Hourly dispatcher: pick the stalest active companies and queue one crawl message each. */
import { CRAWL, type CrawlMessage } from "@tlda/shared";
import type { Env } from "../env";
import { now } from "../lib/clock";
import { refreshRecentFeed } from "../read/recent";

export interface DispatchResult {
  runId: number | null;
  dispatched: number;
}

/** N = ceil(active / passHours): a full pass over all active companies takes about a day. */
export function dispatchCount(active: number): number {
  return Math.ceil(active / CRAWL.passHours);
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

  // First crawls (no successful crawl yet) are capped per UTC day; already-crawled companies fill the rest.
  const dayStart = `${nowIso.slice(0, 10)}T00:00:00.000Z`;
  const used = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM companies WHERE retired_at IS NULL AND (first_ok_at >= ?
       OR (first_ok_at IS NULL AND last_dispatched_at >= ?))`,
  )
    .bind(dayStart, dayStart)
    .first<{ n: number }>();
  const firstQuota = Math.min(n, Math.max(0, CRAWL.maxFirstCrawlsPerDay - (used?.n ?? 0)));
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
    n - fresh.length > 0
      ? (
          await env.DB.prepare(
            `SELECT id FROM companies WHERE retired_at IS NULL AND first_ok_at IS NOT NULL ${order}`,
          )
            .bind(n - fresh.length)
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
