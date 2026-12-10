import type { GhostSignalKey, Plan } from "./schemas";

export type ModelTier = "cheap" | "premium";

/**
 * Pricing model: a generous free plan, plus a one-time "Job Hunt Pass" (no subscription).
 * Buying a pass while one is active extends it by another PASS.days.
 */
export const PASS = {
  priceCents: 1900,
  days: 60,
  /** Stripe Checkout runs in "payment" mode. Price ID lives in env (STRIPE_PRICE_PASS). */
} as const;

export interface PlanConfig {
  /** Daily (UTC) decode limit. Periods are always "YYYY-MM-DD". */
  decodesPerDay: number;
  matchModel: ModelTier;
  tailorsPerDay: number; // 0 = not allowed
  historyLimit: number | null; // null = unlimited
  historyTtlDays: number | null; // null = kept
  csvExport: boolean;
  /** Company response-rate stats: "always", or "contributors" (shared ≥ 1 outcome in the last 30 days). */
  companyStats: "always" | "contributors";
  affectedByFreeBreaker: boolean;
}

export const PLANS: Record<Plan, PlanConfig> = {
  free: {
    decodesPerDay: 5,
    matchModel: "cheap",
    tailorsPerDay: 0,
    historyLimit: 50, // the tracker must hold a real job hunt, or nobody reports outcomes
    historyTtlDays: 180,
    csvExport: false,
    companyStats: "contributors",
    affectedByFreeBreaker: true,
  },
  pass: {
    decodesPerDay: 40, // fair use; nobody serious hits this
    matchModel: "premium",
    tailorsPerDay: 15,
    historyLimit: null,
    historyTtlDays: null,
    csvExport: true,
    companyStats: "always",
    affectedByFreeBreaker: false,
  },
};

/** Input caps, enforced in the extension (UX) and again in the Worker (security). */
export const LIMITS = {
  jobTextMinChars: 600,
  jobTextMaxChars: 12_000,
  resumeMaxChars: 8_000,
  duplicateWindowSeconds: 60,
  ratePerMinute: 10,
  ratePerHour: 60,
  signupsPerIpPerDay: 3,
  jobCacheTtlDays: 14,
  historyPageSize: 20,
} as const;

/** max_tokens per call type. */
export const MAX_OUTPUT_TOKENS = {
  analyze_job: 2_000,
  match_resume: 1_500,
  bullets: 1_400,
  cover_letter: 1_200,
  interview_qs: 1_000,
} as const;
export type CallKind = keyof typeof MAX_OUTPUT_TOKENS;

/* ───────────── Ghost risk scoring ───────────── */

/** Points per signal. Positive raises risk. Tune with real data; keep in one place. */
export const GHOST_POINTS: Record<GhostSignalKey, number> = {
  posted_recently: -10,
  posted_long_ago: 15, // > 30 days; doubled (30) when > 60 days
  reposted_label: 15,
  reposted_seen: 20, // per repost we observed, capped at 2
  on_company_board: -30,
  not_on_company_board: 35,
  closed_on_company_board: 45,
  missing_required_salary: 10,
  evergreen_language: 20,
  long_open: 15,
  low_company_response: 10,
};

export const GHOST_LEVELS = {
  /** points < medium → low; < high → medium; else high. "unknown" when there is no post age, repost or careers-page evidence and points < medium. */
  medium: 25,
  high: 50,
} as const;

/** Careers-page check behaviour. */
export const CAREERS_CHECK = {
  /** Max wait inside /decode before streaming ghost with careers.status = "pending". */
  inlineTimeoutMs: 2_500,
  /** Title match: token Jaccard similarity on normalized titles. */
  titleMatchThreshold: 0.8,
  /** Board slugs to try when no apply URL reveals the ATS (company-name variants), per provider. */
  maxSlugGuesses: 2,
  /** Re-check cadence for open jobs someone decoded in the last 30 days. */
  recheckHours: 24,
  /** Cache "no supported board" per company for this long. */
  noBoardTtlDays: 30,
  /** Fetches per cron run (Workers free plan allows 50 subrequests per invocation; keep headroom). */
  maxFetchesPerCronRun: 40,
} as const;

/** Crowd stats privacy and freshness. */
export const CROWD = {
  /** Don't show numbers until at least this many shared "applied" reports for the company. */
  minReports: 5,
  windowDays: 180,
  /** Follow-up prompts after "applied". */
  followUpDays: [7, 21] as const,
  /** Auto-mark "no_response" this long after applied with no update (counts as no response in stats). */
  autoNoResponseDays: 30,
  /** Free users unlock company stats by sharing ≥ 1 outcome in this window. */
  contributorWindowDays: 30,
} as const;

/**
 * US states (plus DC) whose laws require a pay range in job postings, for the
 * "missing_required_salary" signal. VERIFY before launch: these laws change and
 * most apply only above an employer-size threshold, so the UI says "usually required".
 */
export const PAY_TRANSPARENCY_STATES = [
  "CA", "CO", "DC", "HI", "IL", "MA", "MD", "MN", "NJ", "NY", "VT", "WA",
] as const;
