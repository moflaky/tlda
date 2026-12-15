import type { CrawlMessage } from "@tlda/shared";

export interface Env {
  DB: D1Database;
  /** The built site (wrangler.toml `[assets] binding`). Used by the share previews; absent in unit tests. */
  ASSETS?: Fetcher;
  /** Producer for the crawl queue `tlda-crawl` (wrangler.toml). */
  CRAWL_QUEUE: Queue<CrawlMessage>;
  /** Workers Rate Limiting binding for the read API (wrangler.toml `[[ratelimits]]`). Absent in some local setups. */
  API_LIMITER?: RateLimit;
  /** This deploy's version (wrangler.toml `[version_metadata]`). Absent in unit tests. */
  CF_VERSION_METADATA?: WorkerVersionMetadata;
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
