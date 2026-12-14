export interface Env {
  DB: D1Database;
  // secrets (`wrangler secret put`) or .dev.vars
  IP_HASH_SALT: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  REPORT_WEBHOOK_URL?: string;
  // Dev and e2e only
  ATS_BASE_URL_OVERRIDE?: string;
  /** Fake-clock vars below are honoured only when this is exactly "true" (see lib/devClock.ts). */
  ALLOW_DEV_CLOCK?: string;
  FAKE_NOW?: string;
  CLOCK_OFFSET_DAYS?: string;
}

export type AppBindings = { Bindings: Env };
