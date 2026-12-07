-- tl;da initial schema (Cloudflare D1 / SQLite)
-- Timestamps: ISO-8601 UTC text. Money: integer micro-dollars (cost) or cents (payments). IDs: ULID text.
-- company_key = lowercase company name with punctuation, "inc", "llc", "corp" etc. removed (see SPEC §4.4).

CREATE TABLE users (
  id                  TEXT PRIMARY KEY,
  google_sub          TEXT UNIQUE,            -- NULL for dev-auth users (Phase 1)
  email               TEXT NOT NULL UNIQUE,
  pass_expires_at     TEXT,                   -- plan = 'pass' while this is in the future
  stripe_customer_id  TEXT UNIQUE,
  share_outcomes      INTEGER NOT NULL DEFAULT 1,
  signup_ip_hash      TEXT,
  flagged             INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL
);

CREATE TABLE refresh_tokens (
  token_hash  TEXT PRIMARY KEY,               -- sha256 of the token; raw token never stored
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);
CREATE INDEX idx_refresh_user ON refresh_tokens(user_id);

CREATE TABLE auth_codes (                     -- one-time codes from /auth/google/callback (Phase 2)
  code_hash   TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL,
  used_at     TEXT
);

-- Quota counters. period = 'YYYY-MM-DD' (UTC); kind = 'decode' | 'tailor'
CREATE TABLE usage (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL DEFAULT 'decode',
  period      TEXT NOT NULL,
  count       INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kind, period)
);

-- Rate limiting. bucket = 'm:2026-12-07T05:31' or 'h:2026-12-07T05'
CREATE TABLE rate_buckets (
  user_id  TEXT NOT NULL,
  bucket   TEXT NOT NULL,
  count    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, bucket)
);

-- Step 1 results, shared across all users. Short-lived (14 days).
CREATE TABLE job_cache (
  job_hash      TEXT PRIMARY KEY,             -- sha256 of normalized job text
  url           TEXT NOT NULL,
  title         TEXT NOT NULL,
  company       TEXT,
  analysis_json TEXT NOT NULL,                -- JobAnalysis
  model         TEXT NOT NULL,
  cost_micros   INTEGER NOT NULL,
  hits          INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL
);
CREATE INDEX idx_job_cache_expires ON job_cache(expires_at);

-- Long-lived memory of every job anyone decoded: the repost detector and the network effect.
CREATE TABLE jobs (
  job_hash      TEXT PRIMARY KEY,
  company_key   TEXT NOT NULL,
  company_name  TEXT,
  title         TEXT NOT NULL,
  title_norm    TEXT NOT NULL,                -- lowercase, punctuation stripped, seniority words kept
  simhash       TEXT NOT NULL,                -- 64-bit simhash of normalized text, hex; near-duplicate detection
  us_state      TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at  TEXT NOT NULL,
  decode_count  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_jobs_company_title ON jobs(company_key, title_norm);

-- Every URL / posted date we saw a job under. A new (url or posted_at) for a near-duplicate job = a repost.
CREATE TABLE job_sightings (
  job_hash      TEXT NOT NULL,
  url           TEXT NOT NULL,
  source        TEXT NOT NULL,
  posted_at     TEXT,                         -- from the page, if shown
  reposted_label INTEGER NOT NULL DEFAULT 0,
  first_seen_at TEXT NOT NULL,
  PRIMARY KEY (job_hash, url)
);

-- Which ATS board a company uses. status: 'found' | 'none' (cache negative results too).
CREATE TABLE company_boards (
  company_key   TEXT PRIMARY KEY,
  provider      TEXT,                         -- 'greenhouse' | 'lever' | 'ashby' | NULL
  board_token   TEXT,
  status        TEXT NOT NULL,
  resolved_at   TEXT NOT NULL,
  expires_at    TEXT NOT NULL
);

-- Careers-page check per job, refreshed by cron. status mirrors CareersCheck.status.
CREATE TABLE careers_checks (
  job_hash          TEXT PRIMARY KEY,
  company_key       TEXT NOT NULL,
  provider          TEXT,
  board_url         TEXT,
  status            TEXT NOT NULL,
  matched_job_id    TEXT,                     -- the ATS's own id for the role
  matched_url       TEXT,
  first_seen_open_at TEXT,
  closed_at         TEXT,
  checked_at        TEXT NOT NULL,
  next_check_at     TEXT                      -- NULL once closed or no longer watched
);
CREATE INDEX idx_careers_next ON careers_checks(next_check_at) WHERE next_check_at IS NOT NULL;

CREATE TABLE decodes (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_hash      TEXT NOT NULL,
  company_key   TEXT NOT NULL,
  job_url       TEXT NOT NULL,
  source        TEXT NOT NULL,
  title         TEXT NOT NULL,
  company       TEXT,
  analysis_json TEXT NOT NULL,                -- copy, so history survives cache expiry
  ghost_json    TEXT NOT NULL,                -- GhostRisk at decode time (recomputed on read if older than 24 h)
  ghost_level   TEXT NOT NULL,
  resume_hash   TEXT,                         -- hash only, never the text
  match_json    TEXT,                         -- ResumeMatch or NULL
  score         INTEGER,
  has_high_flag INTEGER NOT NULL DEFAULT 0,
  match_tier    TEXT,                         -- 'cheap' | 'premium'
  model_analysis TEXT NOT NULL,
  model_match   TEXT,
  cost_micros   INTEGER NOT NULL DEFAULT 0,   -- what THIS decode cost (0 if fully cached)
  -- Application tracking (the tracker is the decodes list)
  status        TEXT NOT NULL DEFAULT 'saved' CHECK (status IN ('saved','applied','interviewing','offer','rejected','no_response','withdrawn')),
  status_updated_at TEXT NOT NULL,
  applied_at    TEXT,
  next_followup_at TEXT,                      -- applied_at + 7d, then + 21d; NULL when answered or done
  followup_mark INTEGER,                      -- 7 or 21: which prompt is due next
  shared        INTEGER NOT NULL DEFAULT 0,   -- outcome counts toward company stats
  created_at    TEXT NOT NULL,
  expires_at    TEXT                          -- free history TTL; NULL for pass users and for applied+ statuses
);
CREATE INDEX idx_decodes_user_created ON decodes(user_id, created_at DESC);
CREATE INDEX idx_decodes_user_job ON decodes(user_id, job_hash, resume_hash, match_tier);
CREATE INDEX idx_decodes_expires ON decodes(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX idx_decodes_followup ON decodes(user_id, next_followup_at) WHERE next_followup_at IS NOT NULL;
CREATE INDEX idx_decodes_company_shared ON decodes(company_key, status) WHERE shared = 1;

-- Status history, for measuring time-to-response and which prompts work.
CREATE TABLE status_events (
  decode_id   TEXT NOT NULL REFERENCES decodes(id) ON DELETE CASCADE,
  status      TEXT NOT NULL,
  via         TEXT NOT NULL,                  -- apply_click_toast | copy_toast | followup_card | manual | auto
  at          TEXT NOT NULL
);
CREATE INDEX idx_status_events_decode ON status_events(decode_id);

CREATE TABLE tailors (
  id           TEXT PRIMARY KEY,
  decode_id    TEXT NOT NULL REFERENCES decodes(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('bullets','cover_letter','interview_qs')),
  tone         TEXT NOT NULL,
  output_json  TEXT NOT NULL,                 -- TailorResult
  model        TEXT NOT NULL,
  cost_micros  INTEGER NOT NULL,
  created_at   TEXT NOT NULL
);
CREATE INDEX idx_tailors_decode ON tailors(decode_id);

-- Daily spend for the circuit breaker and the report. day = 'YYYY-MM-DD' (UTC)
CREATE TABLE spend (
  day          TEXT PRIMARY KEY,
  free_micros  INTEGER NOT NULL DEFAULT 0,
  paid_micros  INTEGER NOT NULL DEFAULT 0,
  calls        INTEGER NOT NULL DEFAULT 0,
  cache_hits   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE signups_ip (
  ip_hash  TEXT NOT NULL,                     -- sha256(ip + IP_HASH_SALT)
  day      TEXT NOT NULL,
  count    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ip_hash, day)
);

-- Job Hunt Pass purchases (Stripe Checkout, mode = payment)
CREATE TABLE payments (
  checkout_session_id TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payment_intent_id TEXT UNIQUE,
  amount_cents   INTEGER NOT NULL,
  pass_days      INTEGER NOT NULL,
  status         TEXT NOT NULL,               -- 'paid' | 'refunded'
  created_at     TEXT NOT NULL
);

CREATE TABLE stripe_events (
  id            TEXT PRIMARY KEY,
  type          TEXT NOT NULL,
  processed_at  TEXT NOT NULL
);
