import type { Env } from "../env";
import { now } from "../lib/clock";
import { dayKey } from "../lib/time";

const DAY_MS = 86_400_000;
/** Rate-bucket rows are only needed for the current minute and hour; keep a short tail for debugging. */
const COUNTER_RETENTION_DAYS = 2;

export interface PurgeResult {
  rateBuckets: number;
}

/**
 * Daily purge. Deliberately never touches companies, postings or posting_events: they are the dataset.
 * Only old rate-limit counters go. (Event and description caps arrive with the I2 rollups.)
 */
export async function purge(env: Env, at: Date = now()): Promise<PurgeResult> {
  const counterCutoff = dayKey(new Date(at.getTime() - COUNTER_RETENTION_DAYS * DAY_MS));

  const r = await env.DB.prepare("DELETE FROM rate_buckets WHERE substr(bucket, 3, 10) < ?")
    .bind(counterCutoff)
    .run();
  // bucket = 'm:YYYY-MM-DDTHH:MM' or 'h:YYYY-MM-DDTHH'; the date is characters 3..12
  const result: PurgeResult = { rateBuckets: r.meta?.changes ?? 0 };
  console.log("purge", JSON.stringify(result));
  return result;
}
