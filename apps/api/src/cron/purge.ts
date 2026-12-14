import type { Env } from "../env";
import { now } from "../lib/clock";
import { dayKey } from "../lib/time";

const DAY_MS = 86_400_000;
/** Rate-bucket rows are only needed for the current minute and hour; keep a short tail for debugging. */
const COUNTER_RETENTION_DAYS = 2;

export interface PurgeResult {
  companyBoards: number;
  rateBuckets: number;
}

/**
 * Daily purge. Deliberately never touches jobs, job_sightings or careers_checks: they are the dataset.
 * Only expired board-resolution cache rows and old rate-limit counters go.
 */
export async function purge(env: Env, at: Date = now()): Promise<PurgeResult> {
  const counterCutoff = dayKey(new Date(at.getTime() - COUNTER_RETENTION_DAYS * DAY_MS));

  const del = async (sql: string, ...params: string[]): Promise<number> => {
    const r = await env.DB.prepare(sql)
      .bind(...params)
      .run();
    return r.meta?.changes ?? 0;
  };

  const result: PurgeResult = {
    companyBoards: await del("DELETE FROM company_boards WHERE expires_at < ?", at.toISOString()),
    // bucket = 'm:YYYY-MM-DDTHH:MM' or 'h:YYYY-MM-DDTHH'; the date is characters 3..12
    rateBuckets: await del(
      "DELETE FROM rate_buckets WHERE substr(bucket, 3, 10) < ?",
      counterCutoff,
    ),
  };
  console.log("purge", JSON.stringify(result));
  return result;
}
