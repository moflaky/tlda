import type { Env } from "../env";
import { now } from "../lib/clock";
import { dayKey } from "../lib/time";

const DAY_MS = 86_400_000;
/** Crawl-run rows are one per hourly dispatch; the report only reads the last day. */
export const CRAWL_RUN_RETENTION_DAYS = 180;
/** Edit events kept per posting (newest first). Opened, closed, reopened and reposted events are always kept. */
export const EDITED_EVENT_CAP = 50;

export interface PurgeResult {
  crawlRuns: number;
  editedEvents: number;
}

/**
 * Daily purge. Never touches companies, postings or the rollup tables: they are the dataset. Descriptions are
 * never stored (the crawler parses pay in memory), so there is nothing to drop there.
 */
export async function purge(env: Env, at: Date = now()): Promise<PurgeResult> {
  const cutoff = dayKey(new Date(at.getTime() - CRAWL_RUN_RETENTION_DAYS * DAY_MS));
  const runs = await env.DB.prepare("DELETE FROM crawl_runs WHERE started_at < ?")
    .bind(cutoff)
    .run();
  // Only postings over the cap are visited: the inner GROUP BY reads the covering posting_id index.
  const edits = await env.DB.prepare(
    `DELETE FROM posting_events
     WHERE kind = 'edited'
       AND posting_id IN (SELECT posting_id FROM posting_events WHERE kind = 'edited'
                          GROUP BY posting_id HAVING COUNT(*) > ?1)
       AND id NOT IN (SELECT e.id FROM posting_events e WHERE e.posting_id = posting_events.posting_id
                      AND e.kind = 'edited' ORDER BY e.at DESC, e.id DESC LIMIT ?1)`,
  )
    .bind(EDITED_EVENT_CAP)
    .run();
  const result: PurgeResult = {
    crawlRuns: runs.meta?.changes ?? 0,
    editedEvents: edits.meta?.changes ?? 0,
  };
  console.log("purge", JSON.stringify(result));
  return result;
}
