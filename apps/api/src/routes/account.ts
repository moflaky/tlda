/** Account actions (P2-10): delete account, CSV export (Pass), sign out. */
import { Hono } from "hono";
import { z } from "zod";
import type { AuthedEnv } from "../env";
import { requireUser } from "../auth/middleware";
import { refreshHash } from "../auth/tokens";
import {
  claimWriteSlot,
  deleteAccount,
  deleteAllDecodes,
  exportDecodesCsv,
  revokeRefreshToken,
} from "../account/store";
import { now } from "../lib/clock";
import { apiError } from "../lib/errors";
import { planOf } from "../lib/plan";

const LogoutSchema = z.object({ refreshToken: z.string().min(1) });

// Mounted before the tracker routes so "export.csv" is never read as a decode id.
export const accountRoutes = new Hono<AuthedEnv>();

accountRoutes.get("/decodes/export.csv", requireUser, async (c) => {
  if (planOf(c.var.user, now()) !== "pass") {
    return apiError(c, "plan_required", "CSV export is part of the Job Hunt Pass", 403);
  }
  const csv = await exportDecodesCsv(c.env.DB, c.var.user.id);
  return c.body(csv, 200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="tlda-applications.csv"',
    "Cache-Control": "no-store",
  });
});

/** Clear history. Also retracts shared outcome reports (crowd stats read decodes WHERE shared = 1). */
accountRoutes.delete("/decodes", requireUser, async (c) => {
  const at = now();
  if (!(await claimWriteSlot(c.env.DB, c.var.user.id, at))) {
    const resetsAt = new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
    return apiError(
      c,
      "rate_limited",
      "Too many requests. Try again later.",
      429,
      resetsAt.toISOString(),
    );
  }
  await deleteAllDecodes(c.env.DB, c.var.user.id);
  return c.body(null, 204);
});

accountRoutes.delete("/me", requireUser, async (c) => {
  await deleteAccount(c.env.DB, c.var.user.id);
  return c.body(null, 204);
});

/** Sign out: the refresh token is the credential, so no bearer needed (the access token may be expired). */
accountRoutes.post("/auth/logout", async (c) => {
  const body = LogoutSchema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return apiError(c, "invalid_request", "Invalid request", 400);
  await revokeRefreshToken(c.env.DB, await refreshHash(body.data.refreshToken));
  return c.body(null, 204);
});
