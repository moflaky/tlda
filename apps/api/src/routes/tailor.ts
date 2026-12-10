import { Hono } from "hono";
import {
  LIMITS,
  PLANS,
  TailorRequestSchema,
  TailorResultSchema,
  type TailorResult,
} from "@tlda/shared";
import type { AuthedEnv } from "../env";
import { requireUser } from "../auth/middleware";
import { guardedModelCall } from "../gate";
import { checkResume } from "../jobs";
import { now } from "../lib/clock";
import { apiError, HttpError } from "../lib/errors";
import { ulid } from "../lib/ids";
import { planOf } from "../lib/plan";
import { anchorBullets } from "../tailor/anchor";
import { guardTailorResult, pruneHighlights, stripRequirementIds } from "../tailor/guard";
import { buildTailorUser, tailorSystem } from "../tailor/prompts";
import { getRecentTailor, loadDecodeInputs, saveTailor } from "../tailor/store";

export interface TailorDeps {
  /** Model provider fetch (tests). Production uses the global fetch. */
  modelFetch?: typeof fetch;
}

export function tailorRoutes(deps: TailorDeps = {}) {
  const routes = new Hono<AuthedEnv>();

  routes.post("/decodes/:id/tailor", requireUser, async (c) => {
    const user = c.var.user;
    const at = now();
    const plan = planOf(user, at);
    const body: unknown = await c.req.json().catch(() => null);
    const parsed = TailorRequestSchema.safeParse(body);
    if (!parsed.success) return apiError(c, "invalid_request", "Invalid tailor request", 400);
    const req = parsed.data;

    if (PLANS[plan].tailorsPerDay === 0) {
      return apiError(c, "plan_required", "Tailoring is part of the Job Hunt Pass", 403);
    }
    if (user.flagged)
      return apiError(c, "account_flagged", "This account has been restricted.", 403);

    const decodeId = c.req.param("id");
    const inputs =
      decodeId.length <= 64 ? await loadDecodeInputs(c.env.DB, user.id, decodeId) : null;
    if (!inputs) return apiError(c, "not_found", "Not found", 404);

    const resumeErr = await checkResume(req.resume);
    if (resumeErr) return apiError(c, resumeErr.code, resumeErr.message, resumeErr.status);

    // A saved result is served without the gate: no model call, no quota, and a user who has
    // used today's 15 can still re-open what they already generated.
    if (!req.regenerate) {
      const saved = await getRecentTailor(
        c.env.DB,
        user.id,
        decodeId,
        req.kind,
        req.tone,
        at,
        req.resume,
      );
      if (saved) return c.json(saved);
    }

    // In-flight claim (same rate_buckets pattern as decode): a double click or second tab must not
    // generate twice. Held only while the call runs; costs no quota.
    const claim = `tl:${decodeId}:${req.kind}:${req.tone}:${Math.floor(at.getTime() / (LIMITS.duplicateWindowSeconds * 1000))}`;
    const claimed = await c.env.DB.prepare(
      `INSERT INTO rate_buckets (user_id, bucket, count) VALUES (?, ?, 1)
       ON CONFLICT(user_id, bucket) DO UPDATE SET count = count + 1 RETURNING count`,
    )
      .bind(user.id, claim)
      .first<{ count: number }>();
    if ((claimed?.count ?? 1) > 1) {
      return apiError(c, "duplicate", "That is already being generated.", 409);
    }

    try {
      const result = await guardedModelCall(
        { env: c.env, ...(deps.modelFetch ? { fetch: deps.modelFetch } : {}) },
        {
          user,
          kind: "tailor",
          run: async (call) => {
            const r = await call.model({
              kind: req.kind,
              model: c.env.MODEL_PREMIUM,
              system: tailorSystem(req.kind, req.tone),
              user: buildTailorUser({
                analysis: inputs.analysis,
                match: inputs.match,
                resumeText: req.resume.text,
              }),
              schema: TailorResultSchema.refine((v) => v.kind === req.kind, {
                message: `kind must be "${req.kind}"`,
              }),
            });
            const guarded = guardTailorResult(
              pruneHighlights(stripRequirementIds(r.data)),
              req.resume.text,
            );
            let shown: TailorResult = guarded.result;
            let stored: object = guarded.result;
            let notVerbatim = 0;
            if (guarded.result.kind === "bullets") {
              const a = anchorBullets(guarded.result, req.resume.text);
              shown = a.result;
              stored = a.stored;
              notVerbatim = a.dropped;
            }
            await saveTailor(c.env.DB, {
              id: ulid(at),
              decodeId,
              userId: user.id,
              kind: req.kind,
              tone: req.tone,
              stored,
              resumeHash: req.resume.hash,
              model: r.model,
              costMicros: r.costMicros,
              at,
            });
            if (guarded.dropped > 0 || notVerbatim > 0) {
              console.warn(
                JSON.stringify({
                  event: "tailor_bullets_dropped",
                  invented_number: guarded.dropped,
                  not_verbatim: notVerbatim,
                }),
              );
            }
            return { result: shown, chargeQuota: true };
          },
        },
      );
      return c.json(result);
    } catch (e) {
      // Codes and schema paths only: never job, resume or model text.
      const detail = (e as { detail?: unknown } | null)?.detail;
      console.error(
        JSON.stringify({
          event: "tailor_failed",
          code: e instanceof HttpError ? e.code : "unexpected",
          error: (e as Error)?.name ?? "unknown",
          ...(typeof detail === "string" && detail
            ? { detail: detail.replace(/received ['"][^'"]*['"]/g, "received …") }
            : {}),
        }),
      );
      if (e instanceof HttpError) return apiError(c, e.code, e.message, e.status, e.resetsAt);
      return apiError(c, "service_paused", "Something went wrong", 503);
    } finally {
      await c.env.DB.prepare("DELETE FROM rate_buckets WHERE user_id = ? AND bucket = ?")
        .bind(user.id, claim)
        .run()
        .catch(() => undefined);
    }
  });

  return routes;
}
