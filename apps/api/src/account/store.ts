/** Account actions: full deletion, tracker export rows, sign-out. */
import { toCsv } from "./csv";

export const EXPORT_MAX_ROWS = 5000;

const EXPORT_HEADER = [
  "saved_at",
  "title",
  "company",
  "job_url",
  "status",
  "applied_at",
  "status_updated_at",
  "ghost_level",
  "score",
  "next_followup_at",
] as const;

interface ExportRow {
  created_at: string;
  title: string;
  company: string | null;
  job_url: string;
  status: string;
  applied_at: string | null;
  status_updated_at: string;
  ghost_level: string;
  score: number | null;
  next_followup_at: string | null;
}

export async function exportDecodesCsv(db: D1Database, userId: string): Promise<string> {
  const { results } = await db
    .prepare(
      `SELECT created_at, title, company, job_url, status, applied_at, status_updated_at,
              ghost_level, score, next_followup_at
       FROM decodes WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .bind(userId, EXPORT_MAX_ROWS)
    .all<ExportRow>();
  return toCsv(
    EXPORT_HEADER,
    results.map((r) => [
      r.created_at,
      r.title,
      r.company,
      r.job_url,
      r.status,
      r.applied_at,
      r.status_updated_at,
      r.ghost_level,
      r.score,
      r.next_followup_at,
    ]),
  );
}

/**
 * Deletes every row tied to the user in one atomic batch. Explicit about every table (does not
 * rely on ON DELETE CASCADE; rate_buckets has no FK). The anonymous job-memory tables, spend,
 * signups_ip and stripe_events carry no user id. Payments: only Stripe keeps the record now.
 */
export async function deleteAccount(db: D1Database, userId: string): Promise<void> {
  const q = (sql: string) => db.prepare(sql).bind(userId);
  await db.batch([
    q("DELETE FROM status_events WHERE decode_id IN (SELECT id FROM decodes WHERE user_id = ?)"),
    q("DELETE FROM tailors WHERE user_id = ?"),
    q("DELETE FROM decodes WHERE user_id = ?"),
    q("DELETE FROM payments WHERE user_id = ?"),
    q("DELETE FROM usage WHERE user_id = ?"),
    q("DELETE FROM rate_buckets WHERE user_id = ?"),
    q("DELETE FROM refresh_tokens WHERE user_id = ?"),
    q("DELETE FROM auth_codes WHERE user_id = ?"),
    q("DELETE FROM users WHERE id = ?"),
  ]);
}

export async function revokeRefreshToken(db: D1Database, tokenHash: string): Promise<void> {
  await db.prepare("DELETE FROM refresh_tokens WHERE token_hash = ?").bind(tokenHash).run();
}

/**
 * Deletes every decode the user owns (status_events and tailors cascade). Strictly scoped by
 * user_id. Crowd stats read decodes WHERE shared = 1, so this also retracts the user's outcome
 * reports. Idempotent: zero rows is fine. Returns the number of decodes removed.
 */
export async function deleteAllDecodes(db: D1Database, userId: string): Promise<number> {
  const r = await db.prepare("DELETE FROM decodes WHERE user_id = ?").bind(userId).run();
  return r.meta.changes ?? 0;
}

export const CLEAR_HISTORY_PER_HOUR = 10;

/** Write-route rate limit on its own bucket ('w:<hour>'), so it never eats decode/tailor budget. */
export async function claimWriteSlot(db: D1Database, userId: string, at: Date): Promise<boolean> {
  const row = await db
    .prepare(
      `INSERT INTO rate_buckets (user_id, bucket, count) VALUES (?, ?, 1)
       ON CONFLICT(user_id, bucket) DO UPDATE SET count = count + 1 RETURNING count`,
    )
    .bind(userId, `w:${at.toISOString().slice(0, 13)}`)
    .first<{ count: number }>();
  return (row?.count ?? 1) <= CLEAR_HISTORY_PER_HOUR;
}
