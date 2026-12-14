// Mirrors migrations/0001_init.sql + 0002_drop_paid.sql + 0003_index.sql. The SQL files are the source of truth.
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  unique,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

export const rateBuckets = sqliteTable(
  "rate_buckets",
  {
    userId: text("user_id").notNull(),
    bucket: text("bucket").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.bucket] })],
);

export const companies = sqliteTable(
  "companies",
  {
    id: integer("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    domain: text("domain"),
    ats: text("ats", { enum: ["greenhouse", "lever", "ashby"] }).notNull(),
    boardToken: text("board_token").notNull(),
    addedAt: text("added_at").notNull(),
    retiredAt: text("retired_at"),
    lastDispatchedAt: text("last_dispatched_at"),
    lastCrawledAt: text("last_crawled_at"),
    lastOkAt: text("last_ok_at"),
    lastStatus: text("last_status", { enum: ["ok", "missing", "error", "too_large"] }),
    missingStreak: integer("missing_streak").notNull().default(0),
    firstOkAt: text("first_ok_at"),
    openCount: integer("open_count").notNull().default(0),
  },
  (t) => [unique().on(t.ats, t.boardToken)],
);

export const postings = sqliteTable(
  "postings",
  {
    id: integer("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id),
    atsJobId: text("ats_job_id").notNull(),
    title: text("title").notNull(),
    titleNorm: text("title_norm").notNull(),
    department: text("department"),
    locationRaw: text("location_raw"),
    locationNorm: text("location_norm"),
    remote: integer("remote"),
    employmentType: text("employment_type"),
    salaryMin: integer("salary_min"),
    salaryMax: integer("salary_max"),
    salaryCurrency: text("salary_currency"),
    salaryPeriod: text("salary_period", { enum: ["year", "month", "hour"] }),
    salarySource: text("salary_source", { enum: ["structured", "parsed", "none"] })
      .notNull()
      .default("none"),
    detailStatus: text("detail_status", { enum: ["pending", "done", "n/a"] })
      .notNull()
      .default("n/a"),
    url: text("url").notNull(),
    changeHash: text("change_hash").notNull(),
    postedAt: text("posted_at"),
    firstSeenAt: text("first_seen_at").notNull(),
    missingSince: text("missing_since"),
    closedAt: text("closed_at"),
    repostOfId: integer("repost_of_id").references((): AnySQLiteColumn => postings.id),
    baseline: integer("baseline").notNull().default(0),
  },
  (t) => [
    unique().on(t.companyId, t.atsJobId),
    index("idx_postings_company_closed").on(t.companyId, t.closedAt),
  ],
);

export const postingEvents = sqliteTable(
  "posting_events",
  {
    id: integer("id").primaryKey(),
    postingId: integer("posting_id")
      .notNull()
      .references(() => postings.id),
    kind: text("kind", { enum: ["opened", "edited", "closed", "reopened", "reposted"] }).notNull(),
    at: text("at").notNull(),
    detailJson: text("detail_json"),
  },
  (t) => [index("idx_posting_events_posting").on(t.postingId)],
);

export const crawlRuns = sqliteTable("crawl_runs", {
  id: integer("id").primaryKey(),
  startedAt: text("started_at").notNull(),
  finishedAt: text("finished_at"),
  companiesDispatched: integer("companies_dispatched").notNull().default(0),
  companiesOk: integer("companies_ok").notNull().default(0),
  companiesFailed: integer("companies_failed").notNull().default(0),
  postingsSeen: integer("postings_seen").notNull().default(0),
  postingsOpened: integer("postings_opened").notNull().default(0),
  postingsClosed: integer("postings_closed").notNull().default(0),
  notes: text("notes"),
});
