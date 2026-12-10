// Mirrors migrations/0001_init.sql. The SQL file is the source of truth.
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  googleSub: text("google_sub").unique(),
  email: text("email").notNull().unique(),
  passExpiresAt: text("pass_expires_at"),
  stripeCustomerId: text("stripe_customer_id").unique(),
  shareOutcomes: integer("share_outcomes").notNull().default(1),
  signupIpHash: text("signup_ip_hash"),
  flagged: integer("flagged").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const refreshTokens = sqliteTable(
  "refresh_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: text("expires_at").notNull(),
    usedAt: text("used_at"),
  },
  (t) => [index("idx_refresh_user").on(t.userId)],
);

export const authCodes = sqliteTable("auth_codes", {
  codeHash: text("code_hash").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
  usedAt: text("used_at"),
});

export const usage = sqliteTable(
  "usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("decode"),
    period: text("period").notNull(),
    count: integer("count").notNull().default(0),
    costMicros: integer("cost_micros").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.period] })],
);

export const rateBuckets = sqliteTable(
  "rate_buckets",
  {
    userId: text("user_id").notNull(),
    bucket: text("bucket").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.bucket] })],
);

export const jobCache = sqliteTable(
  "job_cache",
  {
    jobHash: text("job_hash").primaryKey(),
    url: text("url").notNull(),
    title: text("title").notNull(),
    company: text("company"),
    analysisJson: text("analysis_json").notNull(),
    model: text("model").notNull(),
    costMicros: integer("cost_micros").notNull(),
    hits: integer("hits").notNull().default(0),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
  },
  (t) => [index("idx_job_cache_expires").on(t.expiresAt)],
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
    decodeCount: integer("decode_count").notNull().default(0),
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

export const decodes = sqliteTable(
  "decodes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    jobHash: text("job_hash").notNull(),
    companyKey: text("company_key").notNull(),
    jobUrl: text("job_url").notNull(),
    source: text("source").notNull(),
    title: text("title").notNull(),
    company: text("company"),
    analysisJson: text("analysis_json").notNull(),
    ghostJson: text("ghost_json").notNull(),
    ghostLevel: text("ghost_level").notNull(),
    resumeHash: text("resume_hash"),
    matchJson: text("match_json"),
    score: integer("score"),
    hasHighFlag: integer("has_high_flag").notNull().default(0),
    matchTier: text("match_tier"),
    modelAnalysis: text("model_analysis").notNull(),
    modelMatch: text("model_match"),
    costMicros: integer("cost_micros").notNull().default(0),
    status: text("status", {
      enum: ["saved", "applied", "interviewing", "offer", "rejected", "no_response", "withdrawn"],
    })
      .notNull()
      .default("saved"),
    statusUpdatedAt: text("status_updated_at").notNull(),
    appliedAt: text("applied_at"),
    nextFollowupAt: text("next_followup_at"),
    followupMark: integer("followup_mark"),
    shared: integer("shared").notNull().default(0),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at"),
  },
  (t) => [
    index("idx_decodes_user_created").on(t.userId, t.createdAt),
    index("idx_decodes_user_job").on(t.userId, t.jobHash, t.resumeHash, t.matchTier),
    index("idx_decodes_expires").on(t.expiresAt),
    index("idx_decodes_followup").on(t.userId, t.nextFollowupAt),
    index("idx_decodes_company_shared").on(t.companyKey, t.status),
  ],
);

export const statusEvents = sqliteTable(
  "status_events",
  {
    decodeId: text("decode_id")
      .notNull()
      .references(() => decodes.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    via: text("via").notNull(),
    at: text("at").notNull(),
  },
  (t) => [index("idx_status_events_decode").on(t.decodeId)],
);

export const tailors = sqliteTable(
  "tailors",
  {
    id: text("id").primaryKey(),
    decodeId: text("decode_id")
      .notNull()
      .references(() => decodes.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["bullets", "cover_letter", "interview_qs"] }).notNull(),
    tone: text("tone").notNull(),
    outputJson: text("output_json").notNull(),
    model: text("model").notNull(),
    costMicros: integer("cost_micros").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_tailors_decode").on(t.decodeId)],
);

export const spend = sqliteTable("spend", {
  day: text("day").primaryKey(),
  freeMicros: integer("free_micros").notNull().default(0),
  paidMicros: integer("paid_micros").notNull().default(0),
  calls: integer("calls").notNull().default(0),
  cacheHits: integer("cache_hits").notNull().default(0),
});

export const signupsIp = sqliteTable(
  "signups_ip",
  {
    ipHash: text("ip_hash").notNull(),
    day: text("day").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.ipHash, t.day] })],
);

export const payments = sqliteTable("payments", {
  checkoutSessionId: text("checkout_session_id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  paymentIntentId: text("payment_intent_id").unique(),
  amountCents: integer("amount_cents").notNull(),
  passDays: integer("pass_days").notNull(),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
});

export const stripeEvents = sqliteTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  processedAt: text("processed_at").notNull(),
});
