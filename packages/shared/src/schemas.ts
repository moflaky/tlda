import { z } from "zod";

/* ───────────── Job input (what the crawler and the repost memory read) ───────────── */

export const JobSourceSchema = z.enum([
  "greenhouse",
  "lever",
  "ashby",
  "workday", // a known ATS we do not read
  "jsonld", // a JobPosting block on a company page
  "other",
]);
export type JobSource = z.infer<typeof JobSourceSchema>;

/** Facts a source states about the posting itself. All optional. */
export const JobPageMetaSchema = z.object({
  /** ISO date the source says the posting went up. */
  postedAt: z.string().optional(),
  /** ISO date the posting says it is valid through, if present. */
  validThrough: z.string().optional(),
  /** Link to apply on the company's own site. */
  applyUrl: z.string().url().optional(),
});
export type JobPageMeta = z.infer<typeof JobPageMetaSchema>;

export const JobInputSchema = z.object({
  url: z.string().url(),
  source: JobSourceSchema,
  title: z.string().min(1).max(200),
  company: z.string().max(200).optional(),
  location: z.string().max(200).optional(),
  /** Cleaned description text. */
  text: z.string().min(1).max(12_000),
  meta: JobPageMetaSchema.default({}),
});
export type JobInput = z.infer<typeof JobInputSchema>;

/* ───────────── Careers boards ───────────── */

export const AtsProviderSchema = z.enum(["greenhouse", "lever", "ashby"]);
export type AtsProvider = z.infer<typeof AtsProviderSchema>;

/** Result of looking for a posting on the company's own job board via the ATS's public API. */
export const CareersCheckSchema = z.object({
  status: z.enum([
    "found_open", // the role is live on the company's own board
    "not_found", // board exists, role isn't on it
    "closed", // we saw it on the board before; it's gone now
    "no_board", // couldn't identify a supported board for this company
    "pending", // check still running (filled in by cron)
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

/* ───────────── Errors ───────────── */

export const ErrorCodeSchema = z.enum([
  "not_found",
  "rate_limited",
  "bad_request",
  "service_paused",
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
