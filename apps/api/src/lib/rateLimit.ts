import { RATE_LIMITS } from "@tlda/shared";
import { HttpError } from "./errors";
import { sha256Hex } from "./hash";

/** sha256(ip + IP_HASH_SALT). The raw address is never stored or logged. */
export function ipHash(ip: string | undefined | null, salt: string): Promise<string> {
  return sha256Hex((ip ?? "") + salt);
}

export const minuteBucket = (d: Date): string => `m:${d.toISOString().slice(0, 16)}`;
export const hourBucket = (d: Date): string => `h:${d.toISOString().slice(0, 13)}`;
const nextMinute = (d: Date): string =>
  new Date(Math.floor(d.getTime() / 60_000) * 60_000 + 60_000).toISOString();
const nextHour = (d: Date): string =>
  new Date(Math.floor(d.getTime() / 3_600_000) * 3_600_000 + 3_600_000).toISOString();

/**
 * Atomic increment-and-read: a single upsert with RETURNING, so concurrent requests never lose a count.
 * `key` is a hashed client id (see ipHash); it is stored in rate_buckets.user_id.
 */
async function bump(db: D1Database, key: string, bucket: string): Promise<number> {
  const row = await db
    .prepare(
      `INSERT INTO rate_buckets (user_id, bucket, count) VALUES (?, ?, 1)
       ON CONFLICT(user_id, bucket) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(key, bucket)
    .first<{ count: number }>();
  return row?.count ?? 1;
}

/** Counts this request against the minute and hour buckets; throws a 429 HttpError past either limit. */
export async function checkRateLimit(db: D1Database, key: string, at: Date): Promise<void> {
  const perMinute = await bump(db, key, minuteBucket(at));
  if (perMinute > RATE_LIMITS.perMinute)
    throw new HttpError(
      "rate_limited",
      "Too many requests. Try again in a minute.",
      429,
      nextMinute(at),
    );
  const perHour = await bump(db, key, hourBucket(at));
  if (perHour > RATE_LIMITS.perHour)
    throw new HttpError(
      "rate_limited",
      "Too many requests this hour. Try again later.",
      429,
      nextHour(at),
    );
}
