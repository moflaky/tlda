import { Hono } from "hono";
import type { Env } from "./env";
import { apiError } from "./lib/errors";
import { nowIso } from "./lib/clock";
import { applyDevClock } from "./lib/devClock";
import { authRoutes, type AuthDeps } from "./routes/auth";
import { runCareersCron } from "./careers";
import { purge, report } from "./cron";
import { meRoutes } from "./routes/me";
import { accountRoutes } from "./routes/account";
import { decodeRoutes, type DecodeDeps } from "./routes/decode";
import { tailorRoutes } from "./routes/tailor";
import { trackerRoutes } from "./routes/tracker";
import { demoRoutes } from "./routes/demo";
import { billingRoutes, type BillingDeps } from "./routes/billing";

export interface AppDeps {
  decode?: DecodeDeps;
  auth?: AuthDeps;
  billing?: BillingDeps;
}

export function createApp(deps: AppDeps = {}) {
  const app = new Hono<{ Bindings: Env }>();

  app.use("*", async (c, next) => {
    applyDevClock(c.env);
    await next();
  });

  app.get("/v1/health", (c) => c.json({ ok: true, time: nowIso() }));

  app.route("/v1", authRoutes(deps.auth));
  app.route("/v1", meRoutes);
  app.route("/v1", decodeRoutes(deps.decode));
  app.route(
    "/v1",
    tailorRoutes(deps.decode?.modelFetch ? { modelFetch: deps.decode.modelFetch } : {}),
  );
  app.route("/v1", accountRoutes); // before trackerRoutes: /decodes/export.csv vs /decodes/:id
  app.route("/v1", trackerRoutes);
  app.route("/v1", demoRoutes);
  app.route("/v1", billingRoutes(deps.billing));

  app.notFound((c) => apiError(c, "not_found", "Not found", 404));
  app.onError((err, c) => {
    console.error("unhandled", err.name); // never log request bodies
    return apiError(c, "service_paused", "Something went wrong", 503);
  });
  return app;
}

const app = createApp();

export const CRONS = {
  purge: "0 8 * * *",
  report: "15 8 * * *",
  careers: "20 * * * *",
} as const;

export async function runScheduled(
  event: { cron: string },
  env: Env,
  _ctx: { waitUntil(p: Promise<unknown>): void },
): Promise<void> {
  applyDevClock(env);
  switch (event.cron) {
    case CRONS.careers:
      await runCareersCron(env);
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
} satisfies ExportedHandler<Env>;
