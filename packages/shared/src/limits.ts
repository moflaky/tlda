/** Per-client request limits for the public read API (keyed by hashed IP; see apps/api/src/lib/rateLimit.ts). */
export const RATE_LIMITS = {
  perMinute: 60,
  perHour: 600,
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
