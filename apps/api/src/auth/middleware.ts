import { createMiddleware } from "hono/factory";
import type { AuthedEnv, UserRow } from "../env";
import { apiError } from "../lib/errors";
import { verifyAccessToken } from "./tokens";

export async function getUserById(db: D1Database, id: string): Promise<UserRow | null> {
  return db
    .prepare(
      "SELECT id, email, pass_expires_at, share_outcomes, flagged, created_at FROM users WHERE id = ?",
    )
    .bind(id)
    .first<UserRow>();
}

/** Verifies the bearer JWT, then re-reads the user row so plan/flag changes apply immediately. */
export const requireUser = createMiddleware<AuthedEnv>(async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const userId = token ? await verifyAccessToken(token, c.env.JWT_SECRET) : null;
  if (!userId) return apiError(c, "unauthorized", "Sign in again", 401);
  const user = await getUserById(c.env.DB, userId);
  if (!user) return apiError(c, "unauthorized", "Sign in again", 401);
  if (user.flagged === 1) return apiError(c, "account_flagged", "This account is restricted", 403);
  c.set("user", user);
  await next();
});
