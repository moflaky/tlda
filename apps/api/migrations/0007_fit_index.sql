-- SF-11: the stack-fit search index. The nightly build writes one row per downloadable part (name like 'remote-1',
-- 'onsite-2') plus one row named 'manifest'. `json` is the exact body the read routes return, so the Worker never
-- parses it. `bytes` is the UTF-8 length of `json`, `count` the number of entries (parts) or parts (manifest),
-- `built_at` the time the row last changed. 0001-0006 are never edited.
CREATE TABLE fit_index_parts (
  name     TEXT PRIMARY KEY,
  json     TEXT NOT NULL,
  bytes    INTEGER NOT NULL,
  count    INTEGER NOT NULL,
  built_at TEXT NOT NULL
) WITHOUT ROWID;

-- Country of a posting's location text (remoteCountry in @tlda/shared), cached so the build can do it in SQL and a
-- night only classifies locations it has not seen. Cleared when the rules change (meta.fit_country_rules).
CREATE TABLE fit_country (
  location TEXT PRIMARY KEY,
  country  TEXT NOT NULL CHECK (country IN ('us', 'other', 'unstated'))
) WITHOUT ROWID;
