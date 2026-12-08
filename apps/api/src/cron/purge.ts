import type { Env } from "../env";
import { LIMITS } from "@tlda/shared";
import { now } from "../lib/clock";
import { dayKey } from "../lib/time";

const DAY_MS = 86_400_000;
/** Retention windows from SPEC §9. */
const COUNTER_RETENTION_DAYS = 60;
const STRIPE_EVENT_RETENTION_DAYS = 30;

export interface PurgeResult {
  decodes: number;
  jobCache: number;
  companyBoards: number;
  usage: number;
  signupsIp: number;
  rateBuckets: number;
  stripeEvents: number;
  refreshTokens: number;
  authCodes: number;
}

/**
 * Daily purge (SPEC §9). Deliberately never touches jobs, job_sightings, careers_checks or
 * status_events: they are the dataset. Only `saved` free decodes expire; applied+ rows have
 * expires_at NULL and are also excluded by status.
 * Note: status_events has ON DELETE CASCADE to decodes (0001_init.sql), so events of an expired
 * `saved` decode go with it; nothing else in the dataset is deleted.
 */
export async function purge(env: Env, at: Date = now()): Promise<PurgeResult> {
  const nowIso = at.toISOString();
  const counterCutoff = dayKey(new Date(at.getTime() - COUNTER_RETENTION_DAYS * DAY_MS));
  const stripeCutoff = new Date(at.getTime() - STRIPE_EVENT_RETENTION_DAYS * DAY_MS).toISOString();

  const del = async (sql: string, ...params: string[]): Promise<number> => {
    const r = await env.DB.prepare(sql)
      .bind(...params)
      .run();
    return r.meta?.changes ?? 0;
  };

  const result: PurgeResult = {
    decodes: await del(
      "DELETE FROM decodes WHERE status = 'saved' AND expires_at IS NOT NULL AND expires_at < ?",
      nowIso,
    ),
    jobCache: await del("DELETE FROM job_cache WHERE expires_at < ?", nowIso),
    companyBoards: await del("DELETE FROM company_boards WHERE expires_at < ?", nowIso),
    usage: await del("DELETE FROM usage WHERE period < ?", counterCutoff),
    signupsIp: await del("DELETE FROM signups_ip WHERE day < ?", counterCutoff),
    // bucket = 'm:YYYY-MM-DDTHH:MM' or 'h:YYYY-MM-DDTHH'; the date is characters 3..12
    // Plus decode in-flight claims 'dup:<hash>:<window>' (window = floor(ms / duplicate window)),
    // only needed for one window; anything older than a day goes.
    rateBuckets:
      (await del(
        "DELETE FROM rate_buckets WHERE bucket NOT LIKE 'dup:%' AND substr(bucket, 3, 10) < ?",
        counterCutoff,
      )) +
      (await del(
        `DELETE FROM rate_buckets WHERE bucket LIKE 'dup:%'
           AND CAST(substr(bucket, length(rtrim(bucket, '0123456789')) + 1) AS INTEGER) < ?`,
        String(Math.floor((at.getTime() - DAY_MS) / (LIMITS.duplicateWindowSeconds * 1000))),
      )),
    stripeEvents: await del("DELETE FROM stripe_events WHERE processed_at < ?", stripeCutoff),
    refreshTokens: await del(
      "DELETE FROM refresh_tokens WHERE used_at IS NOT NULL OR expires_at < ?",
      nowIso,
    ),
    authCodes: await del(
      "DELETE FROM auth_codes WHERE used_at IS NOT NULL OR expires_at < ?",
      nowIso,
    ),
  };
  console.log("purge", JSON.stringify(result));
  return result;
}
