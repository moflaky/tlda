import { Hono } from "hono";
import type { Env } from "./env";
import { apiError, HttpError } from "./lib/errors";
import { nowIso } from "./lib/clock";
import { applyDevClock } from "./lib/devClock";
import { handleCrawlBatch, runDispatchCron } from "./crawl";
import { purge, report } from "./cron";

export function createApp() {
  const app = new Hono<{ Bindings: Env }>();

  app.use("*", async (c, next) => {
    applyDevClock(c.env);
    await next();
  });

  app.get("/v1/health", (c) => c.json({ ok: true, time: nowIso() }));

  app.notFound((c) => apiError(c, "not_found", "Not found", 404));
  app.onError((err, c) => {
    if (err instanceof HttpError)
      return apiError(c, err.code, err.message, err.status, err.resetsAt);
    console.error("unhandled", err.name); // never log request bodies
    return apiError(c, "service_paused", "Something went wrong", 503);
  });
  return app;
}

const app = createApp();

export const CRONS = {
  purge: "0 8 * * *",
  report: "15 8 * * *",
  dispatch: "5 * * * *",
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
    case CRONS.purge:
      await purge(env);
      return;
    case CRONS.report:
      await report(env);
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
