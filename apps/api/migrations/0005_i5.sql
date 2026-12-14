-- I5: pay checker (role x state in market_daily) and the recent-feed indexes. See docs/pivot/I5-DESIGN.md.
-- 0001-0004 are never edited.

-- SQLite cannot alter a CHECK, so market_daily is rebuilt with 'role_state' allowed. Rows and primary key are kept.
-- dimension 'role_state' has key '<role>|<STATE>', e.g. 'software|CA'.
CREATE TABLE market_daily_new (
  day              TEXT NOT NULL,
  dimension        TEXT NOT NULL CHECK (dimension IN ('all', 'role', 'state', 'remote', 'role_state')),
  key              TEXT NOT NULL,
  open_count       INTEGER NOT NULL,
  opened           INTEGER NOT NULL,
  closed           INTEGER NOT NULL,
  median_days_open REAL,
  salary_p25       INTEGER,
  salary_p50       INTEGER,
  salary_p75       INTEGER,
  salary_n         INTEGER NOT NULL DEFAULT 0,
  pct_with_salary  REAL,
  PRIMARY KEY (dimension, key, day)
) WITHOUT ROWID;
INSERT INTO market_daily_new SELECT day, dimension, key, open_count, opened, closed, median_days_open,
  salary_p25, salary_p50, salary_p75, salary_n, pct_with_salary FROM market_daily;
DROP TABLE market_daily;
ALTER TABLE market_daily_new RENAME TO market_daily;

-- GET /v1/recent: the hourly dispatch reads the newest 25 of each with an index seek and LIMIT.
-- Newly opened: non-baseline postings by first_seen_at. Neither column changes after insert, so this index
-- costs exactly one extra row written per non-baseline posting insert, and nothing on later updates.
CREATE INDEX idx_postings_recent_opened ON postings (first_seen_at) WHERE baseline = 0;
-- Recently closed: closed_at is set once on close (one extra row written) and cleared on reopen (one more).
CREATE INDEX idx_postings_recent_closed ON postings (closed_at) WHERE closed_at IS NOT NULL;
