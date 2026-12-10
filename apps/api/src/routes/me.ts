import { Hono, type Context } from "hono";
import { PLANS, UpdateMeRequestSchema, type MeResponse, type Usage } from "@tlda/shared";
import type { AuthedEnv, UserRow } from "../env";
import { getUserById, requireUser } from "../auth/middleware";
import { toUser } from "../auth/session";
import { now, nowIso } from "../lib/clock";
import { apiError } from "../lib/errors";
import { planOf } from "../lib/plan";
import { dayKey, nextUtcMidnight } from "../lib/time";

export async function usageFor(
  db: D1Database,
  userId: string,
  kind: "decode" | "tailor",
  limit: number,
  at: Date,
): Promise<Usage> {
  const period = dayKey(at);
  const row = await db
    .prepare("SELECT count FROM usage WHERE user_id = ? AND kind = ? AND period = ?")
    .bind(userId, kind, period)
    .first<{ count: number }>();
  return { used: row?.count ?? 0, limit, period, resetsAt: nextUtcMidnight(at) };
}

export const meRoutes = new Hono<AuthedEnv>();

async function meBody(c: Context<AuthedEnv>, row: UserRow): Promise<MeResponse> {
  const at = now();
  const plan = planOf(row, at);
  const cfg = PLANS[plan];
  const due = await c.env.DB.prepare(
    "SELECT COUNT(*) AS n FROM decodes WHERE user_id = ? AND next_followup_at IS NOT NULL AND next_followup_at <= ?",
  )
    .bind(row.id, nowIso())
    .first<{ n: number }>();
  return {
    user: await toUser(c.env.DB, row, at),
    usage: await usageFor(c.env.DB, row.id, "decode", cfg.decodesPerDay, at),
    tailorUsage:
      cfg.tailorsPerDay > 0
        ? await usageFor(c.env.DB, row.id, "tailor", cfg.tailorsPerDay, at)
        : null,
    followUpsDue: due?.n ?? 0,
  };
}

meRoutes.get("/me", requireUser, async (c) => c.json(await meBody(c, c.var.user)));

meRoutes.patch("/me", requireUser, async (c) => {
  const body = UpdateMeRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return apiError(c, "invalid_request", "Invalid request", 400);
  await c.env.DB.prepare("UPDATE users SET share_outcomes = ? WHERE id = ?")
    .bind(body.data.shareOutcomes ? 1 : 0, c.var.user.id)
    .run();
  const row = (await getUserById(c.env.DB, c.var.user.id))!;
  return c.json(await meBody(c, row));
});
