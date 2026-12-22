import { Hono } from "hono";
import type { Env } from "./env";
import { apiError, HttpError } from "./lib/errors";
import { nowIso } from "./lib/clock";
import { applyDevClock } from "./lib/devClock";
import { snapshotFor } from "./lib/snapshot";
import { withSecurityHeaders } from "./lib/securityHeaders";
import { handleCrawlBatch, runDispatchCron } from "./crawl";
import { runDaily } from "./cron";
import { registerFitRoutes, registerReadRoutes, type ReadDeps } from "./read";
import { registerSharePreview } from "./share";

export function createApp(deps: ReadDeps = {}) {
  const app = new Hono<{ Bindings: Env }>();

  app.use("*", async (c, next) => {
    applyDevClock(c.env);
    await next();
    c.res = withSecurityHeaders(c.res);
  });

  app.get("/v1/health", (c) => c.json({ ok: true, time: nowIso() }));

  registerReadRoutes(app, deps);
  registerFitRoutes(app, deps);
  registerSharePreview(app, deps);

  app.notFound((c) => apiError(c, "not_found", "Not found", 404));
  app.onError(async (err, c) => {
    if (err instanceof HttpError)
      return apiError(c, err.code, err.message, err.status, err.resetsAt);
    console.error("unhandled", err.name); // never log request bodies
    const saved = await snapshotFor(c.req.raw, c.env);
    if (saved) return saved;
    return apiError(c, "service_paused", "Something went wrong", 503);
  });
  return app;
}

const app = createApp();

export const CRONS = {
  dispatch: "5 * * * *",
  /** Rollup (previous UTC day) -> purge -> crawl-health report. */
  daily: "30 0 * * *",
} as const;

export async function runScheduled(
  event: { cron: string },
  env: Env,
  _ctx: { waitUntil(p: Promise<unknown>): void },
): Promise<void> {
  applyDevClock(env);
  switch (event.cron) {
    case CRONS.dispatch:
      await runDispatchCron(env);
      return;
    case CRONS.daily:
      await runDaily(env);
      return;
    default:
      console.warn("unknown cron", event.cron);
  }
}

export default {
  fetch: app.fetch,
  scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(event, env, ctx));
  },
  async queue(batch: MessageBatch<unknown>, env: Env) {
    applyDevClock(env);
    await handleCrawlBatch(batch, env);
  },
} satisfies ExportedHandler<Env>;
