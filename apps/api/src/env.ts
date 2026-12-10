export interface Env {
  DB: D1Database;
  // vars (wrangler.toml)
  MODEL_CHEAP: string;
  MODEL_PREMIUM: string;
  FREE_DAILY_BUDGET_MICROS: string;
  PAID_DAILY_BUDGET_MICROS: string;
  ALLOW_DEV_AUTH: string;
  // .dev.vars / secrets
  ANTHROPIC_API_KEY: string;
  JWT_SECRET: string;
  IP_HASH_SALT: string;
  MODEL_BASE_URL?: string; // defaults to https://api.anthropic.com
  ATS_BASE_URL_OVERRIDE?: string;
  // Dev only, honoured only when ALLOW_DEV_AUTH === "true" (see lib/devClock.ts)
  FAKE_NOW?: string;
  CLOCK_OFFSET_DAYS?: string;
  // Phase 2
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  EXTENSION_ID?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_PASS?: string;
  REPORT_WEBHOOK_URL?: string;
}

export type AppBindings = { Bindings: Env };

export interface UserRow {
  id: string;
  email: string;
  pass_expires_at: string | null;
  share_outcomes: number;
  flagged: number;
  created_at: string;
}

/** Hono generic for routes behind the auth middleware. */
export type AuthedEnv = { Bindings: Env; Variables: { user: UserRow } };
