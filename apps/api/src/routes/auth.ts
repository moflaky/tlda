import { Hono } from "hono";
import { z } from "zod";
import type { AppBindings, UserRow } from "../env";
import { getUserById } from "../auth/middleware";
import { issueSession } from "../auth/session";
import { refreshHash } from "../auth/tokens";
import { now, nowIso } from "../lib/clock";
import { apiError } from "../lib/errors";
import { ulid } from "../lib/ids";
import { PASS } from "@tlda/shared";

const DevAuthSchema = z.object({ email: z.string().email(), pass: z.boolean().optional() });
const RefreshSchema = z.object({ refreshToken: z.string().min(1) });

export const authRoutes = new Hono<AppBindings>();

authRoutes.post("/auth/dev", async (c) => {
  if (c.env.ALLOW_DEV_AUTH !== "true") return apiError(c, "not_found", "Not found", 404);
  const body = DevAuthSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return apiError(c, "invalid_request", "Invalid request", 400);
  const email = body.data.email.trim().toLowerCase();
  const at = now();
  const passExpires = body.data.pass
    ? new Date(at.getTime() + PASS.days * 86_400_000).toISOString()
    : null;
  await c.env.DB.prepare(
    `INSERT INTO users (id, email, pass_expires_at, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET pass_expires_at = COALESCE(excluded.pass_expires_at, users.pass_expires_at)`,
  )
    .bind(ulid(at), email, passExpires, nowIso())
    .run();
  const user = (await c.env.DB.prepare(
    "SELECT id, email, pass_expires_at, share_outcomes, flagged, created_at FROM users WHERE email = ?",
  )
    .bind(email)
    .first<UserRow>())!;
  if (user.flagged === 1) return apiError(c, "account_flagged", "This account is restricted", 403);
  return c.json(await issueSession(c.env, user));
});

authRoutes.post("/auth/refresh", async (c) => {
  const body = RefreshSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return apiError(c, "invalid_request", "Invalid request", 400);
  const hash = await refreshHash(body.data.refreshToken);
  const row = await c.env.DB.prepare(
    "SELECT user_id, expires_at, used_at FROM refresh_tokens WHERE token_hash = ?",
  )
    .bind(hash)
    .first<{ user_id: string; expires_at: string; used_at: string | null }>();
  if (!row) return apiError(c, "unauthorized", "Sign in again", 401);

  const revokeAll = () =>
    c.env.DB.prepare("DELETE FROM refresh_tokens WHERE user_id = ?").bind(row.user_id).run();

  if (row.used_at) {
    await revokeAll(); // a consumed token came back: assume theft
    return apiError(c, "unauthorized", "Sign in again", 401);
  }
  if (Date.parse(row.expires_at) <= now().getTime()) {
    return apiError(c, "unauthorized", "Sign in again", 401);
  }
  // Atomic single-use claim: a concurrent second use loses and is treated as reuse.
  const claim = await c.env.DB.prepare(
    "UPDATE refresh_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL",
  )
    .bind(nowIso(), hash)
    .run();
  if (claim.meta.changes !== 1) {
    await revokeAll();
    return apiError(c, "unauthorized", "Sign in again", 401);
  }
  const user = await getUserById(c.env.DB, row.user_id);
  if (!user) return apiError(c, "unauthorized", "Sign in again", 401);
  if (user.flagged === 1) return apiError(c, "account_flagged", "This account is restricted", 403);
  return c.json(await issueSession(c.env, user));
});
