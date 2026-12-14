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
});
export type PostingSummary = z.infer<typeof PostingSummarySchema>;

export const CompanyDailySchema = z.object({
  day: DayKeySchema,
  open_count: z.number().int(),
  opened: z.number().int(),
  closed: z.number().int(),
  reposted: z.number().int(),
  median_days_open: z.number().nullable(),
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

export const PulseSchema = z.object({
  /** Last rolled-up day, or null before the first rollup. */
  as_of: DayKeySchema.nullable(),
  market: MarketDailySchema.nullable(),
  week: z.object({ days: z.number().int(), opened: z.number().int(), closed: z.number().int() }),
  longest_open: z.array(
    z.object({
      id: z.number().int(),
      title: z.string(),
      company_slug: z.string(),
      company_name: z.string(),
      first_seen_at: z.string(),
      days_open: z.number().int(),
      repost_count: z.number().int(),
    }),
  ),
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

export const CompanyPostingsPageSchema = PageSchema(PostingSummarySchema);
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
