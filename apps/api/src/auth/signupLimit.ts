import { LIMITS } from "@tlda/shared";
import { now } from "../lib/clock";
import { sha256Hex } from "../lib/hash";
import { dayKey } from "../lib/time";

export const SIGNUP_LIMIT_MESSAGE = "Too many new accounts from this network today";

/** sha256(ip + IP_HASH_SALT). The raw address is never stored or logged. */
export function ipHash(ip: string | undefined | null, salt: string): Promise<string> {
  return sha256Hex((ip ?? "") + salt);
}

/**
 * Atomically claims one of today's sign-up slots for this IP hash. A single conditional upsert,
 * so two concurrent sign-ups cannot both take the last slot. Returns false when the limit is hit.
 */
export async function claimSignupSlot(db: D1Database, hash: string): Promise<boolean> {
  const r = await db
    .prepare(
      `INSERT INTO signups_ip (ip_hash, day, count) VALUES (?, ?, 1)
       ON CONFLICT(ip_hash, day) DO UPDATE SET count = count + 1 WHERE count < ?`,
    )
    .bind(hash, dayKey(now()), LIMITS.signupsPerIpPerDay)
    .run();
  return r.meta.changes === 1;
}

/** Gives a claimed slot back (the user row turned out to exist already). */
export async function releaseSignupSlot(db: D1Database, hash: string): Promise<void> {
  await db
    .prepare("UPDATE signups_ip SET count = count - 1 WHERE ip_hash = ? AND day = ? AND count > 0")
    .bind(hash, dayKey(now()))
    .run();
}
