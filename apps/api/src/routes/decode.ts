import { Hono } from "hono";
import { DecodeRequestSchema, LIMITS, PLANS } from "@tlda/shared";
import type { AuthedEnv } from "../env";
import { requireUser } from "../auth/middleware";
import { runDecodePipeline, type PipelineDeps } from "../decode/pipeline";
import { createEventStream } from "../decode/sse";
import { isDuplicate } from "../decode/store";
import { guardedModelCall } from "../gate";
import { ModelCallError } from "../gate/guardedModelCall";
import { checkJob, checkResume, jobHash } from "../jobs";
import { now } from "../lib/clock";
import { apiError, errorBody, HttpError } from "../lib/errors";
import { ulid } from "../lib/ids";
import { planOf } from "../lib/plan";
import { usageFor } from "./me";

export interface DecodeDeps extends PipelineDeps {
  /** Model provider fetch (tests). Production uses the global fetch. */
  modelFetch?: typeof fetch;
}

function httpErrorResponse(c: Parameters<typeof apiError>[0], e: unknown): Response {
  if (e instanceof HttpError) return apiError(c, e.code, e.message, e.status, e.resetsAt);
  return apiError(c, "service_paused", "Something went wrong", 503);
}

export function decodeRoutes(deps: DecodeDeps = {}) {
  const routes = new Hono<AuthedEnv>();

  routes.post("/decode", requireUser, async (c) => {
    const user = c.var.user;
    const body: unknown = await c.req.json().catch(() => null);
    const parsed = DecodeRequestSchema.safeParse(body);
    if (!parsed.success) return apiError(c, "invalid_request", "Invalid decode request", 400);
    const req = parsed.data;

    // Layer 2 validation, all before the gate (no rate-limit or quota is consumed).
    const jobErr = checkJob(req.job);
    if (jobErr) return httpErrorResponse(c, jobErr);
    if (req.resume) {
      const resumeErr = await checkResume(req.resume);
      if (resumeErr) return httpErrorResponse(c, resumeErr);
    }
    const hash = await jobHash(req.job.text);
    const at = now();
    if (await isDuplicate(c.env.DB, user.id, hash, at)) {
      return apiError(c, "duplicate", "You just decoded this job. Open it from your history.", 409);
    }

    // Atomic in-flight claim: a double click or second tab passes isDuplicate together, so
    // only the first request to bump this window's counter may proceed. Costs no quota.
    const claim = `dup:${hash}:${Math.floor(at.getTime() / (LIMITS.duplicateWindowSeconds * 1000))}`;
    const claimed = await c.env.DB.prepare(
      `INSERT INTO rate_buckets (user_id, bucket, count) VALUES (?, ?, 1)
       ON CONFLICT(user_id, bucket) DO UPDATE SET count = count + 1 RETURNING count`,
    )
      .bind(user.id, claim)
      .first<{ count: number }>();
    if ((claimed?.count ?? 1) > 1) {
      return apiError(c, "duplicate", "You just decoded this job. Open it from your history.", 409);
    }
    // Nothing was saved when the request fails, so give the claim back and let the user retry.
    const release = () =>
      c.env.DB.prepare("DELETE FROM rate_buckets WHERE user_id = ? AND bucket = ?")
        .bind(user.id, claim)
        .run()
        .catch(() => undefined);

    const plan = planOf(user, at);
    const decodeId = ulid(at);
    const stream = createEventStream();
    let entered!: () => void;
    const started = new Promise<"started">((resolve) => {
      entered = () => resolve("started");
    });

    // The whole pipeline is the gate's callback: no model call can happen outside it.
    const outcome = guardedModelCall(
      { env: c.env, ...(deps.modelFetch ? { fetch: deps.modelFetch } : {}) },
      {
        user,
        kind: "decode",
        run: async (call) => {
          entered(); // the gate passed: from here on failures are stream events
          return runDecodePipeline(call, stream.emit, {
            env: c.env,
            user,
            plan,
            req,
            jobHash: hash,
            decodeId,
            deps,
          });
        },
      },
    ).then(
      (r) => ({ ok: true as const, r }),
      (e: unknown) => ({ ok: false as const, e }),
    );

    const first = await Promise.race([started, outcome]);
    if (first !== "started") {
      await release();
      // Gate rejected before the callback ran: a normal JSON error with its status code.
      return first.ok
        ? apiError(c, "service_paused", "Something went wrong", 503)
        : httpErrorResponse(c, first.e);
    }

    const finish = outcome.then(async (o) => {
      let background: Promise<unknown> = Promise.resolve();
      try {
        if (!o.ok) throw o.e;
        // Quota was charged by the gate, so the usage reported here is the post-charge value.
        const usage = await usageFor(c.env.DB, user.id, "decode", PLANS[plan].decodesPerDay, now());
        stream.emit({ event: "done", data: { usage } });
        background = o.r.background;
      } catch (e) {
        await release();
        // Codes and schema paths only: never job, resume or model text.
        console.error(
          JSON.stringify({
            event: "decode_failed",
            code: e instanceof HttpError ? e.code : "unexpected",
            error: (e as Error)?.name ?? "unknown",
            ...(e instanceof ModelCallError && e.detail
              ? { detail: e.detail.replace(/received ['"][^'"]*['"]/g, "received …") }
              : {}),
          }),
        );
        const body =
          e instanceof HttpError
            ? errorBody(e.code, e.message, e.resetsAt).error
            : errorBody("service_paused", "Something went wrong").error;
        stream.emit({ event: "error", data: body });
      } finally {
        stream.close(); // EOF right after done/error; late careers work must not hold the stream
      }
      await background.catch(() => undefined);
    });
    try {
      c.executionCtx.waitUntil(finish);
    } catch {
      /* no ExecutionContext (tests, app.request) */
    }

    return new Response(stream.readable, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        "x-accel-buffering": "no",
      },
    });
  });

  return routes;
}
