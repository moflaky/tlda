/** Per-client request limits for the public read API (keyed by hashed IP; see apps/api/src/lib/rateLimit.ts). */
export const RATE_LIMITS = {
  perMinute: 60,
  perHour: 600,
} as const;

/** Careers-board (ATS) fetch behaviour. */
export const CAREERS_CHECK = {
  /** Title match: token Jaccard similarity on normalized titles. */
  titleMatchThreshold: 0.8,
  /** Board slugs to try when nothing reveals the ATS (company-name variants), per provider. */
  maxSlugGuesses: 2,
  /** Re-check cadence for open jobs. */
  recheckHours: 24,
  /** Cache "no supported board" per company for this long. */
  noBoardTtlDays: 30,
  /** Fetches per cron run (Workers free plan allows 50 subrequests per invocation; keep headroom). */
  maxFetchesPerCronRun: 40,
} as const;

/**
 * US states (plus DC) whose laws require a pay range in job postings. VERIFY before relying on it:
 * these laws change and most apply only above an employer-size threshold.
 */
export const PAY_TRANSPARENCY_STATES = [
  "CA",
  "CO",
  "DC",
  "HI",
  "IL",
  "MA",
  "MD",
  "MN",
  "NJ",
  "NY",
  "VT",
  "WA",
] as const;
