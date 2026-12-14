-- I1 (Ingest): the index schema. The old job-memory and careers-check tables are replaced.
-- Timestamps: ISO-8601 UTC text. Money: integer minor units (cents) per YEAR; the original period is kept.
-- Kept: rate_buckets. 0001 and 0002 are never edited. See docs/pivot/I1-DESIGN.md.
DROP TABLE IF EXISTS careers_checks;
DROP TABLE IF EXISTS company_boards;
DROP TABLE IF EXISTS job_sightings;
DROP TABLE IF EXISTS jobs;

CREATE TABLE companies (
  id                 INTEGER PRIMARY KEY,
  slug               TEXT NOT NULL UNIQUE,
  name               TEXT NOT NULL,
  domain             TEXT,
  ats                TEXT NOT NULL CHECK (ats IN ('greenhouse', 'lever', 'ashby')),
  board_token        TEXT NOT NULL,
  added_at           TEXT NOT NULL,
  retired_at         TEXT,                  -- kept, never deleted; set after repeated 404s
  last_dispatched_at TEXT,                  -- NULL = never dispatched; the dispatcher picks these first
  last_crawled_at    TEXT,                  -- last attempt that reached a final outcome
  last_ok_at         TEXT,                  -- last successful crawl: every open posting was "seen" then
  last_status        TEXT CHECK (last_status IN ('ok', 'missing', 'error', 'too_large')),
  missing_streak     INTEGER NOT NULL DEFAULT 0,
  first_ok_at        TEXT,                  -- NULL until the first successful crawl (postings seen then are baseline)
  open_count         INTEGER NOT NULL DEFAULT 0,
  UNIQUE (ats, board_token)
);

CREATE TABLE postings (
  id              INTEGER PRIMARY KEY,
  company_id      INTEGER NOT NULL REFERENCES companies(id),
  ats_job_id      TEXT NOT NULL,
  title           TEXT NOT NULL,
  title_norm      TEXT NOT NULL,
  department      TEXT,
  location_raw    TEXT,
  location_norm   TEXT,
  remote          INTEGER,                  -- 1 remote, 0 not, NULL unknown
  employment_type TEXT,
  salary_min      INTEGER,                  -- minor units per year
  salary_max      INTEGER,
  salary_currency TEXT,
  salary_period   TEXT CHECK (salary_period IN ('year', 'month', 'hour')),
  salary_source   TEXT NOT NULL DEFAULT 'none' CHECK (salary_source IN ('structured', 'parsed', 'none')),
  detail_status   TEXT NOT NULL DEFAULT 'n/a' CHECK (detail_status IN ('pending', 'done', 'n/a')),
  url             TEXT NOT NULL,
  change_hash     TEXT NOT NULL,            -- hash of the tracked fields only
  posted_at       TEXT,                     -- the ATS's own date, when given
  first_seen_at   TEXT NOT NULL,
  missing_since   TEXT,                     -- set after one missed successful crawl
  closed_at       TEXT,
  repost_of_id    INTEGER REFERENCES postings(id),
  baseline        INTEGER NOT NULL DEFAULT 0, -- 1 = first seen on the company's first successful crawl
  UNIQUE (company_id, ats_job_id)
);
CREATE INDEX idx_postings_company_closed ON postings(company_id, closed_at);

CREATE TABLE posting_events (
  id          INTEGER PRIMARY KEY,
  posting_id  INTEGER NOT NULL REFERENCES postings(id),
  kind        TEXT NOT NULL CHECK (kind IN ('opened', 'edited', 'closed', 'reopened', 'reposted')),
  at          TEXT NOT NULL,
  detail_json TEXT
);
CREATE INDEX idx_posting_events_posting ON posting_events(posting_id);

CREATE TABLE crawl_runs (
  id                   INTEGER PRIMARY KEY,
  started_at           TEXT NOT NULL,
  finished_at          TEXT,
  companies_dispatched INTEGER NOT NULL DEFAULT 0,
  companies_ok         INTEGER NOT NULL DEFAULT 0,
  companies_failed     INTEGER NOT NULL DEFAULT 0,
  postings_seen        INTEGER NOT NULL DEFAULT 0,
  postings_opened      INTEGER NOT NULL DEFAULT 0,
  postings_closed      INTEGER NOT NULL DEFAULT 0,
  notes                TEXT
);
