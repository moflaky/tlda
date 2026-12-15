import { z } from "zod";
import { AtsProviderSchema } from "./schemas";
import { PostingEventKindSchema, SalarySourceSchema } from "./crawl";
import { ROLE_FAMILIES } from "./role";

/**
 * Public read API (`/v1`): request and response shapes. All GET, JSON, snake_case.
 * Facts only: days_open, repost_count, closed_at. No verdict fields. Money is integer minor units per YEAR
 * (`salary.period` keeps the period the posting was written in).
 */

/** Rows per page on every paginated route. */
export const PAGE_SIZE = 50;
/** How many days of `company_daily` / `market_daily` the detail routes return. */
export const COMPANY_SERIES_DAYS = 90;
export const EXPLORE_SERIES_DAYS = 180;
/** A role needs this many annual USD ranges at a company before its pay is shown. */
export const MIN_COMPANY_ROLE_SALARY_N = 3;
/** Market percentiles are published only from at least this many annual USD ranges. */
export const MIN_MARKET_SALARY_N = 5;
/** Atom feed length. */
export const FEED_ENTRIES = 50;

/* ───────────── Params ───────────── */

export const RoleFamilySchema = z.enum(ROLE_FAMILIES);
export const DayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const SlugParamSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,80}$/, "Invalid slug");
export const IdParamSchema = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const CursorSchema = z.string().min(1).max(400);

export const CompaniesQuerySchema = z.object({
  q: z.string().trim().min(1).max(60).optional(),
  cursor: CursorSchema.optional(),
});
export type CompaniesQuery = z.infer<typeof CompaniesQuerySchema>;

export const CompanyPostingsQuerySchema = z.object({
  status: z.enum(["open", "closed"]).default("open"),
  /** Open postings only: `over_year` is open 365 days or more; `under_year` is the rest, unknown start included. */
  age: z.enum(["under_year", "over_year"]).optional(),
  cursor: CursorSchema.optional(),
});
export type CompanyPostingsQuery = z.infer<typeof CompanyPostingsQuerySchema>;

/** One dimension at a time in v1; the route answers 400 when more than one is given. */
export const ExploreQuerySchema = z.object({
  role: RoleFamilySchema.optional(),
  state: z
    .string()
    .regex(/^[A-Za-z]{2}$/, "state must be a 2-letter US state code")
    .transform((s) => s.toUpperCase())
    .optional(),
  remote: z.enum(["true", "false"]).optional(),
});
export type ExploreQuery = z.infer<typeof ExploreQuerySchema>;

/* ───────────── Shared pieces ───────────── */

export const PageSchema = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next_cursor: z.string().nullable() });

export const SalarySchema = z.object({
  min: z.number().int().nullable(),
  max: z.number().int().nullable(),
  currency: z.string().nullable(),
  /** The period the posting used; min and max are always per year. */
  period: z.enum(["year", "month", "hour"]).nullable(),
  source: SalarySourceSchema,
});
export type Salary = z.infer<typeof SalarySchema>;

export const CompanySummarySchema = z.object({
  slug: z.string(),
  name: z.string(),
  domain: z.string().nullable(),
  ats: AtsProviderSchema,
  open_count: z.number().int(),
});
export type CompanySummary = z.infer<typeof CompanySummarySchema>;

export const PostingSummarySchema = z.object({
  id: z.number().int(),
  title: z.string(),
  url: z.string(),
  department: z.string().nullable(),
  location: z.string().nullable(),
  remote: z.boolean().nullable(),
  role: RoleFamilySchema.nullable(),
  state: z.string().nullable(),
  first_seen_at: z.string(),
  posted_at: z.string().nullable(),
  /** True when the posting was already open on our first successful check of the company, so first_seen_at is not when it opened. */
  baseline: z.boolean(),
  /** Whole UTC days from the start we know of (first seen, or the ATS date for a baseline posting) to closed_at or today. NULL when unknown. */
  days_open: z.number().int().nullable(),
  closed_at: z.string().nullable(),
  /** How many earlier postings this one is a repost of (chain length). */
  repost_count: z.number().int(),
  salary: SalarySchema.nullable(),
  /** False while the posting's pay has not been looked up yet (Greenhouse). Then `salary: null` says nothing about what it lists. */
  pay_checked: z.boolean(),
});
export type PostingSummary = z.infer<typeof PostingSummarySchema>;

export const CompanyDailySchema = z.object({
  day: DayKeySchema,
  open_count: z.number().int(),
  opened: z.number().int(),
  closed: z.number().int(),
  reposted: z.number().int(),
  median_days_open: z.number().nullable(),
  /** Share of the open postings already checked for pay that list any. Null when none is checked. */
  pct_with_salary: z.number().nullable(),
});
export type CompanyDaily = z.infer<typeof CompanyDailySchema>;

export const MarketDailySchema = z.object({
  day: DayKeySchema,
  open_count: z.number().int(),
  opened: z.number().int(),
  closed: z.number().int(),
  median_days_open: z.number().nullable(),
  salary_p25: z.number().int().nullable(),
  salary_p50: z.number().int().nullable(),
  salary_p75: z.number().int().nullable(),
  salary_n: z.number().int(),
  pct_with_salary: z.number().nullable(),
});
export type MarketDaily = z.infer<typeof MarketDailySchema>;

/* ───────────── Responses ───────────── */

export const PulseMoverSchema = z.object({
  slug: z.string(),
  name: z.string(),
  opened: z.number().int(),
  closed: z.number().int(),
  net: z.number().int(),
});
export type PulseMover = z.infer<typeof PulseMoverSchema>;

export const OpenAgesSchema = z.object({
  /** Companies with at least one open posting. */
  companies: z.number().int(),
  /** Postings open 90 days or more. */
  over_90: z.number().int(),
  /** Postings open 365 days or more, and their mean age in whole days (null when there are none). */
  over_year: z.number().int(),
  over_year_avg_days: z.number().int().nullable(),
});
export type OpenAges = z.infer<typeof OpenAgesSchema>;

export const PulseSchema = z.object({
  /** Last rolled-up day, or null before the first rollup. */
  as_of: DayKeySchema.nullable(),
  market: MarketDailySchema.nullable(),
  /** Opened and closed over the last `days` days. `since` is the first day counted when tracking is younger than that. */
  week: z.object({
    days: z.number().int(),
    opened: z.number().int(),
    closed: z.number().int(),
    since: DayKeySchema.nullable(),
  }),
  /** Open postings by age, from the daily rollup. Null until it has run. */
  ages: OpenAgesSchema.nullable(),
  /** Median of software engineering range midpoints, minor units per year. Null below the publishing minimum. */
  software_salary_p50: z.number().int().nullable(),
  /** 30-day net (opened minus closed). */
  hiring: z.array(PulseMoverSchema),
  slowing: z.array(PulseMoverSchema),
  pay_transparency: z.object({
    states: z.array(z.string()),
    open_count: z.number().int(),
    pct_with_salary: z.number().nullable(),
  }),
});
export type Pulse = z.infer<typeof PulseSchema>;

export const CompaniesPageSchema = PageSchema(CompanySummarySchema);
export type CompaniesPage = z.infer<typeof CompaniesPageSchema>;

export const CompanySalaryByRoleSchema = z.object({
  role: RoleFamilySchema,
  n: z.number().int(),
  low: z.number().int(),
  median: z.number().int(),
  high: z.number().int(),
});

export const CompanyDetailSchema = z.object({
  company: CompanySummarySchema.extend({
    last_ok_at: z.string().nullable(),
    last_status: z.string().nullable(),
    /** First successful check of the board, or the day the company was added when there has been none. */
    tracked_since: z.string(),
  }),
  series: z.array(CompanyDailySchema),
  salary_by_role: z.array(CompanySalaryByRoleSchema),
  feed_url: z.string(),
});
export type CompanyDetail = z.infer<typeof CompanyDetailSchema>;

export const CompanyPostingsPageSchema = PageSchema(PostingSummarySchema).extend({
  /** How many postings `age=under_year` left out. Set on its first page only, otherwise null. */
  over_year_count: z.number().int().nullable(),
});
export type CompanyPostingsPage = z.infer<typeof CompanyPostingsPageSchema>;

export const PostingEventSchema = z.object({
  kind: PostingEventKindSchema,
  at: z.string(),
  detail: z.unknown().nullable(),
});

export const RepostChainLinkSchema = z.object({
  id: z.number().int(),
  first_seen_at: z.string(),
  closed_at: z.string().nullable(),
});

export const PostingDetailSchema = z.object({
  posting: PostingSummarySchema.extend({
    company_slug: z.string(),
    company_name: z.string(),
    employment_type: z.string().nullable(),
    missing_since: z.string().nullable(),
  }),
  events: z.array(PostingEventSchema),
  /** Oldest first: earlier postings this one repeats, then this posting, then later reposts of it. */
  repost_chain: z.array(RepostChainLinkSchema),
});
export type PostingDetail = z.infer<typeof PostingDetailSchema>;

export const ExploreSchema = z.object({
  dimension: z.enum(["all", "role", "state", "remote"]),
  key: z.string(),
  series: z.array(MarketDailySchema),
  /** Latest row of the series (carries the current percentiles), or null for an unknown key. */
  current: MarketDailySchema.nullable(),
});
export type Explore = z.infer<typeof ExploreSchema>;

/* ───────────── I5: leaderboards, pay checker, recent feed ───────────── */

/** Rows per leaderboard list. */
export const LEADERBOARD_LIMIT = 10;
/** Window for the 30-day lists (most reposted, fastest hiring). */
export const LEADERBOARD_DAYS = 30;
/** Minimum open postings for a company to rank on a median or pay-share list. */
export const LEADERBOARD_MIN_OPEN_MEDIAN = 5;
export const LEADERBOARD_MIN_OPEN_PAY = 10;
/** Items per side of the recent feed. */
export const RECENT_FEED_SIZE = 25;

export const LEADERBOARD_KEYS = [
  "most_open",
  "longest_median",
  "most_reposted",
  "pay_transparency",
  "fastest_hiring",
] as const;
export type LeaderboardKey = (typeof LEADERBOARD_KEYS)[number];

/** Short factual list titles; the route attaches them, the rollup stores only items. */
export const LEADERBOARD_LABELS: Record<LeaderboardKey, string> = {
  most_open: "Most open roles",
  longest_median: "Longest median days open",
  most_reposted: "Most reposted roles, last 30 days",
  pay_transparency: "Share of open roles listing pay",
  fastest_hiring: "Net new roles, last 30 days",
};

export const LeaderboardItemSchema = z.object({
  slug: z.string(),
  name: z.string(),
  /** The ranked number: count, days, percent (0..100) or net, depending on the list. */
  value: z.number(),
  /** Sample size: the company's open postings on the rollup day. */
  n: z.number().int(),
});
export type LeaderboardItem = z.infer<typeof LeaderboardItemSchema>;

export const LeaderboardListSchema = z.object({
  label: z.string(),
  items: z.array(LeaderboardItemSchema),
});
export type LeaderboardList = z.infer<typeof LeaderboardListSchema>;

export const LeaderboardsSchema = z.object({
  /** Last rolled-up day the lists were computed for, or null before the first rollup. */
  as_of: DayKeySchema.nullable(),
  most_open: LeaderboardListSchema,
  longest_median: LeaderboardListSchema,
  most_reposted: LeaderboardListSchema,
  pay_transparency: LeaderboardListSchema,
  fastest_hiring: LeaderboardListSchema,
});
export type Leaderboards = z.infer<typeof LeaderboardsSchema>;

/** What the rollup stores in `meta.leaderboards` (no labels). */
export const StoredLeaderboardsSchema = z.object({
  as_of: DayKeySchema,
  most_open: z.array(LeaderboardItemSchema).nullable(),
  longest_median: z.array(LeaderboardItemSchema).nullable(),
  most_reposted: z.array(LeaderboardItemSchema).nullable(),
  pay_transparency: z.array(LeaderboardItemSchema).nullable(),
  fastest_hiring: z.array(LeaderboardItemSchema).nullable(),
});

/** Role and state together are the one place two filters combine. Both optional. */
export const PayQuerySchema = z.object({
  role: RoleFamilySchema.optional(),
  state: z
    .string()
    .regex(/^[A-Za-z]{2}$/, "state must be a 2-letter US state code")
    .transform((s) => s.toUpperCase())
    .optional(),
});
export type PayQuery = z.infer<typeof PayQuerySchema>;

export const PaySchema = z.object({
  /** Echo of the filters; null = not filtered. */
  role: RoleFamilySchema.nullable(),
  state: z.string().nullable(),
  /** Rollup day of the figures, or null when there is no row for this combination. */
  day: DayKeySchema.nullable(),
  /** Minor units per year, nearest rank over posted-range midpoints. Null when salary_n < 5. */
  salary_p25: z.number().int().nullable(),
  salary_p50: z.number().int().nullable(),
  salary_p75: z.number().int().nullable(),
  /** Annual USD ranges the percentiles come from. */
  salary_n: z.number().int(),
  pct_with_salary: z.number().nullable(),
  open_count: z.number().int(),
  /** Keys that have rows on the latest rollup day, for building pickers. */
  options: z.object({ roles: z.array(z.string()), states: z.array(z.string()) }),
});
export type Pay = z.infer<typeof PaySchema>;

export const RecentItemSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  company_slug: z.string(),
  company_name: z.string(),
  /** first_seen_at for opened, closed_at for closed. ISO UTC. */
  at: z.string(),
  /** Closed items only: whole UTC days from the known start to closed_at. Absent when the start is unknown. */
  days_open: z.number().int().optional(),
});
export type RecentItem = z.infer<typeof RecentItemSchema>;

export const RecentSchema = z.object({
  /** When the hourly dispatch last wrote the feed, or null before the first write. */
  as_of: z.string().nullable(),
  /** Newest first, up to RECENT_FEED_SIZE. Baseline postings are never listed as opened. */
  opened: z.array(RecentItemSchema),
  closed: z.array(RecentItemSchema),
});
export type Recent = z.infer<typeof RecentSchema>;
