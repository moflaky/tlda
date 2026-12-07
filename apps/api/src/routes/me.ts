import { Hono } from "hono";
import { PLANS, type MeResponse, type Usage } from "@tlda/shared";
import type { AuthedEnv } from "../env";
import { requireUser } from "../auth/middleware";
import { toUser } from "../auth/session";
import { now, nowIso } from "../lib/clock";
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

meRoutes.get("/me", requireUser, async (c) => {
  const row = c.var.user;
  const at = now();
  const plan = planOf(row, at);
  const cfg = PLANS[plan];
  const due = await c.env.DB.prepare(
    "SELECT COUNT(*) AS n FROM decodes WHERE user_id = ? AND next_followup_at IS NOT NULL AND next_followup_at <= ?",
  )
    .bind(row.id, nowIso())
    .first<{ n: number }>();
  const body: MeResponse = {
    user: await toUser(c.env.DB, row, at),
    usage: await usageFor(c.env.DB, row.id, "decode", cfg.decodesPerDay, at),
    tailorUsage:
      cfg.tailorsPerDay > 0
        ? await usageFor(c.env.DB, row.id, "tailor", cfg.tailorsPerDay, at)
        : null,
    followUpsDue: due?.n ?? 0,
  };
  return c.json(body);
});
