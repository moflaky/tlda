/** Tracker routes (SPEC §7): status, follow-ups, history list/detail/delete, company stats. */
import { Hono } from "hono";
import { z } from "zod";
import {
  ApplicationStatusSchema,
  GhostRiskSchema,
  LIMITS,
  SetStatusRequestSchema,
} from "@tlda/shared";
import type { AuthedEnv } from "../env";
import { requireUser } from "../auth/middleware";
import { normalizeCompany } from "../jobs";
import { now } from "../lib/clock";
import { apiError } from "../lib/errors";
import { planOf } from "../lib/plan";
import { getCompanyStats } from "../stats/companyStats";
import {
  decodeCursor,
  deleteDecode,
  dueFollowUps,
  getDecodeResult,
  listDecodes,
  setStatus,
} from "../tracker";

const IdParam = z.string().min(1).max(64);

const ListQuerySchema = z.object({
  status: ApplicationStatusSchema.optional(),
  ghost: GhostRiskSchema.shape.level.optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(LIMITS.historyPageSize),
});

const notFound = (c: Parameters<typeof apiError>[0]) => apiError(c, "not_found", "Not found", 404); // same answer for missing and not yours
const invalid = (c: Parameters<typeof apiError>[0], what: string) =>
  apiError(c, "invalid_request", `Invalid ${what}`, 400);

export const trackerRoutes = new Hono<AuthedEnv>();
trackerRoutes.use("/decodes/*", requireUser);
trackerRoutes.use("/followups", requireUser);
trackerRoutes.use("/companies/*", requireUser);

trackerRoutes.get("/decodes", async (c) => {
  const parsed = ListQuerySchema.safeParse(c.req.query());
  if (!parsed.success) return invalid(c, "query");
  const { cursor: rawCursor, ...q } = parsed.data;
  const cursor = rawCursor ? decodeCursor(rawCursor) : null;
  if (rawCursor && !cursor) return invalid(c, "cursor");
  // exactOptionalPropertyTypes-safe: zod leaves absent keys absent.
  return c.json(await listDecodes(c.env.DB, c.var.user.id, q, cursor));
});

trackerRoutes.get("/decodes/:id", async (c) => {
  const id = IdParam.safeParse(c.req.param("id"));
  if (!id.success) return notFound(c);
  const at = now();
  const result = await getDecodeResult(c.env, c.var.user, planOf(c.var.user, at), id.data, at);
  return result ? c.json(result) : notFound(c);
});

trackerRoutes.delete("/decodes/:id", async (c) => {
  const id = IdParam.safeParse(c.req.param("id"));
  if (!id.success || !(await deleteDecode(c.env.DB, c.var.user.id, id.data))) return notFound(c);
  return c.body(null, 204);
});

trackerRoutes.post("/decodes/:id/status", async (c) => {
  const id = IdParam.safeParse(c.req.param("id"));
  if (!id.success) return notFound(c);
  const body: unknown = await c.req.json().catch(() => null);
  const req = SetStatusRequestSchema.safeParse(body);
  if (!req.success) return invalid(c, "status request");
  const summary = await setStatus(c.env.DB, c.var.user, id.data, req.data, now());
  return summary ? c.json(summary) : notFound(c);
});

trackerRoutes.get("/followups", async (c) =>
  c.json(await dueFollowUps(c.env.DB, c.var.user.id, now())),
);

trackerRoutes.get("/companies/:key/stats", async (c) => {
  const key = normalizeCompany(c.req.param("key"));
  if (!key || key.length > 200) return invalid(c, "company key");
  const at = now();
  const name = await c.env.DB.prepare(
    "SELECT company_name FROM jobs WHERE company_key = ? AND company_name IS NOT NULL ORDER BY last_seen_at DESC LIMIT 1",
  )
    .bind(key)
    .first<{ company_name: string }>();
  return c.json(
    await getCompanyStats(c.env.DB, {
      companyKey: key,
      companyName: name?.company_name ?? key,
      viewer: { id: c.var.user.id, plan: planOf(c.var.user, at) },
      at,
    }),
  );
});
