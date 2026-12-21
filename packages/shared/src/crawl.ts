import { z } from "zod";

/** Crawler constants. Sizing reasons are in docs/pivot/LIMITS.md and docs/pivot/I1-DESIGN.md. */
export const CRAWL = {
  /**
   * Parse-time guard for Lever and Ashby lists, in characters: a body above it is skipped (`too_large`). Their
   * parse costs about 2-3 ms per MB and one invocation re-parses the whole list per chunk. Raised from 1.5 M to 3 M
   * so cohere (2.1 MB) and the Ashby boards of 1.5-2.8 MB fit; crusoe (4.5 MB) and openai (15 MB) stay over it.
   */
  maxBoardBytes: 3_000_000,
  /** Same guard for Greenhouse lists: many small objects, so parsing costs 10-12 ms per MB (LIMITS.md). */
  maxBoardBytesGreenhouse: 1_500_000,
  /**
   * Ceiling on postings per board (after parsing). Boards up to this many are crawled in chunks of `chunkJobs`;
   * above it (spacex, 3,484) the board is `too_large`. 1,200 postings is about 0.8 MB of Greenhouse list: parsing
   * it costs about 7 ms (Node), which with a 250-posting slice is about the most one invocation can do in 10 ms.
   */
  maxBoardJobs: 1_200,
  /**
   * Postings diffed per queue invocation. Each invocation re-fetches and parses the whole list (that cost is
   * fixed) but normalizes and diffs only its slice (about 7 us steady, 25-30 us new each, Node), so a slice of
   * 250 keeps the diff near 2 ms steady / 7 ms on a first crawl. 717 postings (anthropic) = 3 chunks.
   */
  chunkJobs: 250,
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
   * First crawls (companies never crawled successfully) are limited per UTC day by rows written, not boards.
   * Budget 55,000 of the 100,000 rows/day D1 limit: the rest is 5k pay rounds (below), about 12k pay checked inside
   * the daily crawls, about 10k steady-state edits and closes at 1,000 boards, about 1k rollups and feeds, and on
   * the deploy day 8k of older Ashby / Lever postings read once: 91k.
   */
  firstCrawlRowBudgetPerDay: 55_000,
  /** Estimated rows written by a first crawl: about 80 postings x 4 rows + company and run rows. */
  firstCrawlRowsEstimate: 322,
  /**
   * Rows written per posting on a finished first crawl, used to charge the budget from `open_count`: the row and
   * three indexes (company + ATS id, company + closed_at, open start). It was 3 until 2026-12-17, which let a
   * bootstrap day reach the 100,000 limit.
   */
  firstCrawlRowsPerPosting: 4,
  /** Hard cap on first crawls per UTC day whatever the row estimate says (55,000 / 322 = 170 at the estimate). */
  maxFirstCrawlsPerDay: 300,
  /** At most this many first crawls per dispatch run, so a day's budget is spread over several hours. */
  maxFirstCrawlsPerRun: 60,
  /** Hours over which one full pass over all active companies is spread (N = ceil(active / this)). */
  passHours: 24,
  /**
   * Pay rounds: extra messages that check pay on a board the daily crawl could not finish (30 Greenhouse detail
   * calls, or `payTextChars` of Ashby / Lever descriptions, per message). At most this many rows per UTC day, so at
   * most about 1,000 messages (3,000 of the 10,000 queue operations).
   */
  payRowsPerDay: 30_000,
  /**
   * First crawls and pay rounds together. First crawls come first: while any company waits for its first crawl,
   * their full budget is held back and pay rounds get the remaining 5,000.
   */
  firstCrawlAndPayRowsPerDay: 60_000,
  /** Postings settled per round at most: what a round reserves from the budget. Equals `detailFetchesPerRun`. */
  payPostingsPerRound: 30,
  /** Rounds in a row for one board: covers `maxBoardJobs` at 30 a round, and stops a chain that cannot finish. */
  maxPayRounds: 40,
  /**
   * Description characters read for pay per queue invocation (Ashby, Lever). Reading costs about 15-20 ms per
   * million characters (Node), so this is about 3-4 ms of the 10 ms of CPU; the list parse takes the rest.
   */
  payTextChars: 200_000,
  /**
   * Tag rounds (stack fit, SF-10): extra messages that read descriptions and store the skills a posting asks for.
   * Their own daily budget, held at 0 while any board waits for its first crawl. 6,000 rows is one row per
   * tagged posting plus two bookkeeping rows per message; 500 messages is 1,500 queue operations.
   */
  tagRowsPerDay: 6_000,
  tagMessagesPerDay: 500,
  /** CPU ms a tag round may spend (the Worker limit is 10) and what tagging one posting costs (LIMITS.md spike). */
  tagCpuBudgetMs: 8,
  tagMsPerPosting: 0.4,
  /** Hard cap on postings per Lever / Ashby round, whatever the formula says. Also what a round reserves. */
  tagPostingsPerRoundMax: 20,
  /** Greenhouse: one detail call each, about 0.96 ms per posting. */
  tagGreenhousePerRound: 6,
  /** Lever / Ashby boards whose list is over this many characters are not tagged in the Worker (local backfill). */
  tagMaxListBytes: 400_000,
  /** Description characters read per posting. */
  tagTextChars: 8_000,
  /** Rounds in a row for one board; a chain that stops resumes after the board's next daily crawl. */
  maxTagRounds: 200,
} as const;

/** One queue message = one board crawl, or one chunk of a big board's crawl (`after`). */
export const CrawlMessageSchema = z.object({
  companyId: z.number().int().positive(),
  runId: z.number().int().positive(),
  /**
   * Chunk cursor for boards over `chunkJobs`: the last ATS id the previous chunk processed. Lists are sorted by
   * ATS id (string order), the chunk is the next `chunkJobs` ids after this one. Absent = the first chunk.
   */
  after: z.string().min(1).optional(),
  /** Chunk index (0-based), for logs and the run notes. */
  chunk: z.number().int().min(0).optional(),
  /** A pay round (1 = the first): check pay only, change nothing else about the board or the run. */
  pay: z.number().int().min(1).optional(),
  /** A tag round (1 = the first): read descriptions and store skills only, change nothing else. */
  tag: z.number().int().min(1).optional(),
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
