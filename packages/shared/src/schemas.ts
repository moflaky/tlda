import { z } from "zod";

/* ───────────── Inputs ───────────── */

export const JobSourceSchema = z.enum([
  "linkedin",
  "indeed",
  "greenhouse",
  "lever",
  "ashby",
  "workday",
  "jsonld",
  "readability",
]);
export type JobSource = z.infer<typeof JobSourceSchema>;

/** Facts the adapter reads off the page itself. All optional: adapters fill what the site shows. */
export const JobPageMetaSchema = z.object({
  /** ISO date from JSON-LD datePosted or the site's "posted N days ago" label (resolved to a date). */
  postedAt: z.string().optional(),
  /** Site says "Reposted" (LinkedIn) or similar. */
  repostedLabel: z.boolean().optional(),
  /** JSON-LD validThrough, if present. */
  validThrough: z.string().optional(),
  /** Applicant count shown by the site ("Over 200 applicants" → 200). */
  applicantCount: z.number().int().optional(),
  /** External apply link (LinkedIn "Apply" → company ATS). Used for the careers-page check. */
  applyUrl: z.string().url().optional(),
  /** LinkedIn Easy Apply / Indeed Apply: no external link. */
  easyApply: z.boolean().optional(),
});
export type JobPageMeta = z.infer<typeof JobPageMetaSchema>;

export const JobInputSchema = z.object({
  url: z.string().url(),
  source: JobSourceSchema,
  title: z.string().min(1).max(200),
  company: z.string().max(200).optional(),
  location: z.string().max(200).optional(),
  /** Cleaned description text. Boilerplate already stripped by the extension. */
  text: z.string().min(1).max(12_000),
  meta: JobPageMetaSchema.default({}),
});
export type JobInput = z.infer<typeof JobInputSchema>;

export const ResumeInputSchema = z.object({
  text: z.string().min(1).max(8_000),
  /** sha256 hex of the normalized resume text, computed client-side; the server recomputes and compares. */
  hash: z.string().regex(/^[a-f0-9]{64}$/),
});
export type ResumeInput = z.infer<typeof ResumeInputSchema>;

export const DecodeRequestSchema = z.object({
  job: JobInputSchema,
  resume: ResumeInputSchema.optional(),
});
export type DecodeRequest = z.infer<typeof DecodeRequestSchema>;

/* ───────────── Model outputs ───────────── */

/**
 * Step 1 output: identical for every user, cached by job hash.
 * P3-00: copy fields are bounded in WORDS (WORD_BUDGETS), enforced by the server-side guard that
 * trims after parsing. The character caps here are only sanity bounds, kept loose on purpose so an
 * over-long model reply is trimmed instead of failing validation and burning a retry.
 */
export const JobAnalysisSchema = z.object({
  job: z.object({
    title: z.string(),
    company: z.string().nullable(),
    location: z.string().nullable(),
    /** Two-letter US state code when the job is located in (or remote-restricted to) one state, else null. */
    usState: z.string().length(2).nullable(),
    remote: z.enum(["onsite", "hybrid", "remote", "unknown"]),
    seniority: z.enum(["intern", "junior", "mid", "senior", "staff", "principal", "unknown"]),
  }),
  /**
   * DEPRECATED (P3-00): no longer produced. Optional so decodes stored before P3-00 still parse.
   * Do not read it in new code.
   */
  summary: z.array(z.string().max(200)).length(3).optional(),
  requirements: z
    .array(
      z.object({
        id: z.string(), // "r1", "r2", … referenced by ResumeMatch
        text: z.string().max(400),
        kind: z.enum(["must", "nice"]),
      }),
    )
    .min(1)
    .max(15),
  flags: z
    .array(
      z.object({
        phrase: z.string().max(300), // quoted from the post; guard caps it at 8 words
        meaning: z.string().max(400),
        severity: z.enum(["positive", "info", "warn", "high"]),
      }),
    )
    .max(15), // guard keeps the 4 most severe
  salary: z.object({
    listed: z.boolean(),
    low: z.number().int().nullable(),
    high: z.number().int().nullable(),
    currency: z.string().length(3).nullable(),
    period: z.enum(["year", "hour"]).nullable(),
    basis: z.enum(["listed", "inferred", "unknown"]),
    note: z.string().max(400),
  }),
  /** Ghost-job language: talent pools, "always hiring", "future opportunities", no concrete team or start. */
  evergreen: z.object({
    detected: z.boolean(),
    phrases: z.array(z.string().max(300)).max(6), // exact quotes; guard keeps 2
  }),
});
export type JobAnalysis = z.infer<typeof JobAnalysisSchema>;

/** Step 2 output: per user. */
export const ResumeMatchSchema = z.object({
  score: z.number().int().min(0).max(100),
  /** P3-00: at most VERDICT_WORDS words, starts with a VERDICT_STANCES entry (enforced server-side by the budget guard). */
  verdict: z.string().max(400),
  /** DEPRECATED (P3-00): no longer produced; the client builds the gist from requirements and gaps. Optional so old stored matches still parse. */
  verdictDetail: z.string().max(200).optional(),
  requirements: z.array(
    z.object({
      id: z.string(), // matches JobAnalysis.requirements[].id
      met: z.enum(["yes", "partial", "no"]),
      evidence: z.string().max(400).nullable(),
    }),
  ),
  gaps: z.array(z.string().max(200)).max(10), // guard keeps 5
});
export type ResumeMatch = z.infer<typeof ResumeMatchSchema>;

/* ───────────── Ghost risk (rules, not the model) ───────────── */

export const AtsProviderSchema = z.enum(["greenhouse", "lever", "ashby"]);
export type AtsProvider = z.infer<typeof AtsProviderSchema>;

/** Result of looking for this job on the company's own job board via the ATS's public API. */
export const CareersCheckSchema = z.object({
  status: z.enum([
    "found_open", // same role is live on the company's own board
    "not_found", // board exists, role isn't on it
    "closed", // we saw it on the board before; it's gone now
    "no_board", // couldn't identify a supported board for this company
    "pending", // check still running (streamed later or filled by cron)
  ]),
  provider: AtsProviderSchema.nullable(),
  boardUrl: z.string().url().nullable(),
  matchedUrl: z.string().url().nullable(),
  /** When we first saw the role open on the board, from our own history. */
  firstSeenOpenAt: z.string().nullable(),
  closedAt: z.string().nullable(),
  checkedAt: z.string(),
});
export type CareersCheck = z.infer<typeof CareersCheckSchema>;

export const GhostSignalKeySchema = z.enum([
  "posted_recently", // < 7 days            (lowers risk)
  "posted_long_ago", // > 30 / > 60 days
  "reposted_label", // site shows "Reposted"
  "reposted_seen", // tl;da saw the same text posted again under a new URL/date
  "on_company_board", // careers check: found_open (lowers risk)
  "not_on_company_board", // careers check: not_found
  "closed_on_company_board", // careers check: closed
  "missing_required_salary", // no pay range in a pay-transparency location
  "evergreen_language", // talent-pool / always-hiring wording
  "long_open", // open on the company board for > 90 days
  "low_company_response", // crowd: company response rate < 10% with n ≥ 20
]);
export type GhostSignalKey = z.infer<typeof GhostSignalKeySchema>;

export const GhostSignalSchema = z.object({
  key: GhostSignalKeySchema,
  /** Positive = raises risk, negative = lowers it. */
  points: z.number().int(),
  /** Human sentence shown in the UI, e.g. "Not listed on Acme's careers page (Greenhouse)". */
  detail: z.string().max(160),
});
export type GhostSignal = z.infer<typeof GhostSignalSchema>;

export const GhostRiskSchema = z.object({
  /** unknown = fewer than 2 signals could be evaluated. */
  level: z.enum(["low", "medium", "high", "unknown"]),
  points: z.number().int(),
  signals: z.array(GhostSignalSchema),
  careers: CareersCheckSchema,
  computedAt: z.string(),
});
export type GhostRisk = z.infer<typeof GhostRiskSchema>;

/* ───────────── Application tracking & crowd stats ───────────── */

export const ApplicationStatusSchema = z.enum([
  "saved", // decoded and kept, not applied
  "applied",
  "interviewing",
  "offer",
  "rejected",
  "no_response", // user said "nothing yet" at the day-21 follow-up, or 30 days passed with no update
  "withdrawn",
]);
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;

export const SetStatusRequestSchema = z.object({
  status: ApplicationStatusSchema,
  /** Share this outcome anonymously in company stats. Defaults to the user's setting. */
  share: z.boolean().optional(),
  /** How the status was captured, for measuring prompt effectiveness. */
  via: z.enum(["apply_click_toast", "copy_toast", "followup_card", "manual"]).default("manual"),
});
export type SetStatusRequest = z.infer<typeof SetStatusRequestSchema>;

export const CompanyStatsSchema = z.object({
  companyKey: z.string(),
  companyName: z.string(),
  /** Counts only from shared outcomes. Null fields when below the privacy threshold. */
  applied: z.number().int(),
  heardBack: z.number().int().nullable(), // interviewing + offer + rejected
  interviews: z.number().int().nullable(),
  noResponse: z.number().int().nullable(),
  responseRate: z.number().min(0).max(1).nullable(),
  /** True when applied < CROWD.minReports: show "not enough data yet". */
  belowThreshold: z.boolean(),
  /** True when the viewer hasn't unlocked crowd stats (give-to-get or Pass): numbers are null. */
  locked: z.boolean(),
  window: z.literal("180d"),
});
export type CompanyStats = z.infer<typeof CompanyStatsSchema>;

export const FollowUpSchema = z.object({
  decodeId: z.string(),
  title: z.string(),
  company: z.string().nullable(),
  appliedAt: z.string(),
  dayMark: z.union([z.literal(7), z.literal(21)]),
});
export type FollowUp = z.infer<typeof FollowUpSchema>;

/* ───────────── Decode result ───────────── */

export const DecodeResultSchema = z.object({
  id: z.string(),
  jobUrl: z.string().url(),
  source: JobSourceSchema,
  analysis: JobAnalysisSchema,
  match: ResumeMatchSchema.nullable(),
  ghost: GhostRiskSchema,
  companyStats: CompanyStatsSchema.nullable(),
  status: ApplicationStatusSchema,
  models: z.object({ analysis: z.string(), match: z.string().nullable() }),
  cached: z.object({ analysis: z.boolean(), match: z.boolean() }),
  createdAt: z.string(),
});
export type DecodeResult = z.infer<typeof DecodeResultSchema>;

export const DecodeSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string().nullable(),
  /** Optional (backwards compatible): the posting's location from the stored analysis, for "Company - Location" rows. */
  location: z.string().nullable().optional(),
  score: z.number().int().nullable(),
  ghostLevel: GhostRiskSchema.shape.level,
  hasHighFlag: z.boolean(),
  status: ApplicationStatusSchema,
  statusUpdatedAt: z.string(),
  createdAt: z.string(),
});
export type DecodeSummary = z.infer<typeof DecodeSummarySchema>;

/* ───────────── Tailoring (Pass) ───────────── */

export const TailorKindSchema = z.enum(["bullets", "cover_letter", "interview_qs"]);
export const ToneSchema = z.enum(["direct", "formal", "warm"]);

export const TailorRequestSchema = z.object({
  kind: TailorKindSchema,
  tone: ToneSchema.default("direct"),
  resume: ResumeInputSchema,
  /** false → return the saved result for this kind + tone if one exists from the last 24 h (no model call, no quota). */
  regenerate: z.boolean().default(false),
});
export type TailorRequest = z.infer<typeof TailorRequestSchema>;

export const TailorResultSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("bullets"),
    bullets: z
      .array(
        z.object({
          original: z.string(),
          rewritten: z.string(), // unknown numbers as [X], [N], [TEAM]; never invented
          highlights: z.array(z.string()), // phrases from the job to highlight in the UI
        }),
      )
      .max(8),
  }),
  z.object({ kind: z.literal("cover_letter"), letter: z.string().max(3_000) }),
  z.object({
    kind: z.literal("interview_qs"),
    questions: z.array(z.object({ question: z.string(), why: z.string() })).max(8),
  }),
]);
export type TailorResult = z.infer<typeof TailorResultSchema>;

/* ───────────── Account ───────────── */

/** "pass" while pass_expires_at is in the future; derived on the server, never stored as a column. */
export const PlanSchema = z.enum(["free", "pass"]);
export type Plan = z.infer<typeof PlanSchema>;

export const UserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  plan: PlanSchema,
  passExpiresAt: z.string().nullable(),
  /** Default for sharing outcomes anonymously. On by default; user can turn off in Settings. */
  shareOutcomes: z.boolean(),
  /** Has shared ≥ 1 outcome in the last 30 days, which unlocks company stats on the free plan. */
  contributor: z.boolean(),
});
export type User = z.infer<typeof UserSchema>;

export const UsageSchema = z.object({
  used: z.number().int(),
  limit: z.number().int(),
  period: z.string(), // "2026-12-07" (UTC day)
  resetsAt: z.string(),
});
export type Usage = z.infer<typeof UsageSchema>;

export const MeResponseSchema = z.object({
  user: UserSchema,
  usage: UsageSchema,
  tailorUsage: UsageSchema.nullable(), // null on the free plan
  followUpsDue: z.number().int(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const UpdateMeRequestSchema = z.object({ shareOutcomes: z.boolean() });
export type UpdateMeRequest = z.infer<typeof UpdateMeRequestSchema>;

export const AuthResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  user: UserSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

/* ───────────── Errors & SSE ───────────── */

export const ErrorCodeSchema = z.enum([
  "unauthorized",
  "account_flagged",
  "not_a_job",
  "job_too_long",
  "duplicate",
  "rate_limited",
  "quota_exceeded",
  "plan_required",
  "free_paused",
  "service_paused",
  "model_error",
  "invalid_request",
  "not_found",
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    resetsAt: z.string().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export type DecodeEvent =
  | {
      event: "meta";
      data: {
        decodeId: string;
        cached: { analysis: boolean; match: boolean };
        models: { analysis: string; match: string | null };
      };
    }
  | {
      event: "section";
      data:
        | { key: "job"; data: JobAnalysis["job"] }
        | { key: "summary"; data: NonNullable<JobAnalysis["summary"]> } // legacy: only sent for old cached analyses
        | { key: "requirements"; data: JobAnalysis["requirements"] }
        | { key: "flags"; data: JobAnalysis["flags"] }
        | { key: "salary"; data: JobAnalysis["salary"] }
        | { key: "ghost"; data: GhostRisk } // may be sent twice: first with careers.status "pending", then final
        | { key: "company"; data: CompanyStats }
        | { key: "match"; data: ResumeMatch };
    }
  | { event: "done"; data: { usage: Usage } }
  | { event: "error"; data: ApiError["error"] };
