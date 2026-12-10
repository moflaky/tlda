import type { AuthResponse, User } from "@tlda/shared";
import type { Env, UserRow } from "../env";
import { now } from "../lib/clock";
import { planOf } from "../lib/plan";
import { newRefreshToken, refreshExpiry, refreshHash, signAccessToken } from "./tokens";

export async function isContributor(db: D1Database, userId: string, at: Date): Promise<boolean> {
  const since = new Date(at.getTime() - 30 * 86_400_000).toISOString();
  const row = await db
    .prepare(
      `SELECT 1 AS x FROM decodes WHERE user_id = ? AND shared = 1 AND status != 'saved' AND status_updated_at >= ? LIMIT 1`,
    )
    .bind(userId, since)
    .first();
  return row !== null;
}

export async function toUser(db: D1Database, row: UserRow, at: Date = now()): Promise<User> {
  const plan = planOf(row, at);
  return {
    id: row.id,
    email: row.email,
    plan,
    passExpiresAt: plan === "pass" ? row.pass_expires_at : null,
    shareOutcomes: row.share_outcomes === 1,
    contributor: await isContributor(db, row.id, at),
  };
}

/** Mint an access JWT and a fresh single-use refresh token (stored hashed). */
export async function issueSession(env: Env, row: UserRow): Promise<AuthResponse> {
  const refreshToken = newRefreshToken();
  await env.DB.prepare(
    "INSERT INTO refresh_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
  )
    .bind(await refreshHash(refreshToken), row.id, refreshExpiry())
    .run();
  return {
    accessToken: await signAccessToken(row.id, env.JWT_SECRET),
    refreshToken,
    user: await toUser(env.DB, row),
  };
}
