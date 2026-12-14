import { z } from "zod";

/** Crawler constants. Sizing reasons are in docs/pivot/LIMITS.md and docs/pivot/I1-DESIGN.md. */
export const CRAWL = {
  /** Parse-time guard: a list body above this many characters is skipped (`too_large`). Set from the I1 dry run, see LIMITS.md. */
  maxBoardBytes: 1_500_000,
  /** Second guard, after parsing: diff cost grows with the number of postings (about 17 us each, Node). */
  maxBoardJobs: 500,
  /** Greenhouse single-job (pay) fetches per queue invocation; the Workers free plan allows 50 subrequests. */
  detailFetchesPerRun: 30,
  /** A successful fetch with 0 postings for a company with at least this many open ones is treated as an error. */
  emptyBoardGuardMin: 5,
  /** A posting missing from this many consecutive successful crawls is closed. */
  closeAfterMisses: 2,
  /** A new id matching a posting closed within this many days is a repost. Also bounds reopen lookups. */
  repostWindowDays: 90,
  /** A company whose board 404s on this many consecutive days is retired (kept, never deleted). */
  retireAfterMissingStreak: 3,
  /** Generic identification. No email, no personal data. */
  userAgent: "tlda-index/1.0 (+https://tlda.app/about)",
  fetchTimeoutMs: 15_000,
  /** Queue consumer: redeliveries after the first attempt, and the delay before each. */
  maxRetries: 2,
  retryDelaySeconds: 600,
  /**
   * Companies never crawled successfully that may be dispatched per UTC day. A first crawl writes about 3 rows
   * per posting (about 280 per board), so this keeps bootstrap writes near 30k a day of the 100k limit.
   */
  maxFirstCrawlsPerDay: 100,
  /** Hours over which one full pass over all active companies is spread (N = ceil(active / this)). */
  passHours: 24,
} as const;

/** One queue message = one board crawl. */
export const CrawlMessageSchema = z.object({
  companyId: z.number().int().positive(),
  runId: z.number().int().positive(),
});
export type CrawlMessage = z.infer<typeof CrawlMessageSchema>;

export const CompanyCrawlStatusSchema = z.enum(["ok", "missing", "error", "too_large"]);
export type CompanyCrawlStatus = z.infer<typeof CompanyCrawlStatusSchema>;

export const PostingEventKindSchema = z.enum([
  "opened",
  "edited",
  "closed",
  "reopened",
  "reposted",
]);
export type PostingEventKind = z.infer<typeof PostingEventKindSchema>;

export const SalarySourceSchema = z.enum(["structured", "parsed", "none"]);
export type SalarySource = z.infer<typeof SalarySourceSchema>;

export const DetailStatusSchema = z.enum(["pending", "done", "n/a"]);
export type DetailStatus = z.infer<typeof DetailStatusSchema>;

/** One entry of data/companies.json. */
export const SeedCompanySchema = z.object({
  slug: z
    .string()
    .min(1)
    .regex(/^[a-z0-9][a-z0-9-]*$/),
  name: z.string().min(1),
  domain: z.string().min(1),
  ats: z.enum(["greenhouse", "lever", "ashby"]),
  board_token: z.string().min(1),
});
export type SeedCompany = z.infer<typeof SeedCompanySchema>;
