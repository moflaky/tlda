-- I2 (Read API + rollups): derived posting columns, the two rollup tables, a meta table.
-- Timestamps: ISO-8601 UTC text; `day` is 'YYYY-MM-DD'. Money stays integer minor units per year.
-- Rows written before this migration get role/city/state from `pnpm --filter api backfill:derived`.
-- See docs/pivot/I2-DESIGN.md. 0001-0003 are never edited.

-- Derived from title_norm / location_raw by the shared rules (roleFamily, normalizeLocation), set by the writer.
ALTER TABLE postings ADD COLUMN role TEXT;  -- software | data | ml_ai | infra | security | mobile | design | product | sales | marketing | support | operations | finance | people | legal | other
ALTER TABLE postings ADD COLUMN city TEXT;  -- lowercase; only when exactly one US "city, st" location was recognized
ALTER TABLE postings ADD COLUMN state TEXT; -- 2-letter US state, uppercase

-- One row per company per day with any open posting or opened/closed event. WITHOUT ROWID: the primary key IS
-- the table, so a (company_id, day) range read costs one row read per day, not two.
CREATE TABLE company_daily (
  company_id          INTEGER NOT NULL REFERENCES companies(id),
  day                 TEXT NOT NULL,
  open_count          INTEGER NOT NULL,
  opened              INTEGER NOT NULL,   -- non-baseline postings first seen that day
  closed              INTEGER NOT NULL,
  reposted            INTEGER NOT NULL,   -- postings first seen that day with repost_of_id set
  median_days_open    REAL,               -- NULL when no open posting has a known start
  pct_with_salary     REAL,               -- 0..100, one decimal; share of open postings that list pay
  salary_by_role_json TEXT,               -- JSON [{role,n,low,median,high}] for roles with n >= 3 USD ranges; NULL if none
  PRIMARY KEY (company_id, day)
) WITHOUT ROWID;

-- dimension 'all' (key ''), 'role' (role family), 'state' (US state code), 'remote' ('remote' | 'not_remote').
-- The key is (dimension, key, day), not day-first: /v1/explore reads one series, a single contiguous range.
CREATE TABLE market_daily (
  day              TEXT NOT NULL,
  dimension        TEXT NOT NULL CHECK (dimension IN ('all', 'role', 'state', 'remote')),
  key              TEXT NOT NULL,
  open_count       INTEGER NOT NULL,
  opened           INTEGER NOT NULL,
  closed           INTEGER NOT NULL,
  median_days_open REAL,
  salary_p25       INTEGER,               -- minor units per year, nearest rank over range midpoints; NULL when salary_n < 5
  salary_p50       INTEGER,
  salary_p75       INTEGER,
  salary_n         INTEGER NOT NULL DEFAULT 0,
  pct_with_salary  REAL,
  PRIMARY KEY (dimension, key, day)
) WITHOUT ROWID;

-- Small key/value state. `rollup_day` = last rolled-up day; `pulse_movers` = JSON written by the rollup.
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;

-- The D1 rate limiter is replaced by the Workers Rate Limiting binding (no D1 writes).
DROP TABLE IF EXISTS rate_buckets;

-- Indexes. Each one costs a row written per posting write, so only these, each for one query:

-- GET /v1/pulse "longest open": open postings ordered by when we know they started, oldest first.
--   WHERE closed_at IS NULL AND <expr> IS NOT NULL ORDER BY <expr> LIMIT 10   (expression must match exactly)
-- Postings with no known start (baseline without an ATS date) are left out, so the scan never walks them.
CREATE INDEX idx_postings_open_start
  ON postings (coalesce(CASE WHEN baseline = 0 THEN first_seen_at END, posted_at))
  WHERE closed_at IS NULL AND coalesce(CASE WHEN baseline = 0 THEN first_seen_at END, posted_at) IS NOT NULL;

-- GET /v1/postings/:id repost chain, forward direction: WHERE repost_of_id = ?  (partial: only reposts pay for it)
CREATE INDEX idx_postings_repost_of ON postings (repost_of_id) WHERE repost_of_id IS NOT NULL;

-- GET /v1/companies keyset page: WHERE retired_at IS NULL ORDER BY name COLLATE NOCASE, id (companies is tiny,
-- the index keeps the cursor seek from reading the whole table).
CREATE INDEX idx_companies_name ON companies (name COLLATE NOCASE, id);

-- Already covered by existing indexes, no new ones:
--   /v1/companies/:slug            companies.slug UNIQUE; company_daily PK range; postings via idx_postings_company_closed
--   /v1/companies/:slug/postings   idx_postings_company_closed (company_id, closed_at) for open and closed lists
--   /v1/postings/:id               postings PK; idx_posting_events_posting
--   /v1/explore                    market_daily PK range
--   /v1/feeds/companies/:slug.atom idx_postings_company_closed, then idx_posting_events_posting
