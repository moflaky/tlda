// Mirrors migrations/0001_init.sql + 0002_drop_paid.sql. The SQL files are the source of truth.
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const rateBuckets = sqliteTable(
  "rate_buckets",
  {
    userId: text("user_id").notNull(),
    bucket: text("bucket").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.bucket] })],
);

export const jobs = sqliteTable(
  "jobs",
  {
    jobHash: text("job_hash").primaryKey(),
    companyKey: text("company_key").notNull(),
    companyName: text("company_name"),
    title: text("title").notNull(),
    titleNorm: text("title_norm").notNull(),
    simhash: text("simhash").notNull(),
    usState: text("us_state"),
    firstSeenAt: text("first_seen_at").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    seenCount: integer("seen_count").notNull().default(0),
  },
  (t) => [index("idx_jobs_company_title").on(t.companyKey, t.titleNorm)],
);

export const jobSightings = sqliteTable(
  "job_sightings",
  {
    jobHash: text("job_hash").notNull(),
    url: text("url").notNull(),
    source: text("source").notNull(),
    postedAt: text("posted_at"),
    repostedLabel: integer("reposted_label").notNull().default(0),
    firstSeenAt: text("first_seen_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.jobHash, t.url] })],
);

export const companyBoards = sqliteTable("company_boards", {
  companyKey: text("company_key").primaryKey(),
  provider: text("provider"),
  boardToken: text("board_token"),
  status: text("status").notNull(),
  resolvedAt: text("resolved_at").notNull(),
  expiresAt: text("expires_at").notNull(),
});

export const careersChecks = sqliteTable(
  "careers_checks",
  {
    jobHash: text("job_hash").primaryKey(),
    companyKey: text("company_key").notNull(),
    provider: text("provider"),
    boardUrl: text("board_url"),
    status: text("status").notNull(),
    matchedJobId: text("matched_job_id"),
    matchedUrl: text("matched_url"),
    firstSeenOpenAt: text("first_seen_open_at"),
    closedAt: text("closed_at"),
    checkedAt: text("checked_at").notNull(),
    nextCheckAt: text("next_check_at"),
  },
  (t) => [index("idx_careers_next").on(t.nextCheckAt)],
);
