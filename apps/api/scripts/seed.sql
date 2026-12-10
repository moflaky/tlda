-- Dev seed (local D1 only). Idempotent. Resets nothing; run db:reset first for a clean slate.
INSERT OR IGNORE INTO users (id, email, pass_expires_at, share_outcomes, flagged, created_at) VALUES
  ('01DEVFREE000000000000000A', 'free@example.test', NULL, 1, 0, '2026-12-01T00:00:00.000Z'),
  ('01DEVPASS000000000000000B', 'pass@example.test', '2027-02-01T00:00:00.000Z', 1, 0, '2026-12-01T00:00:00.000Z'),
  ('01DEVFLAG000000000000000C', 'flagged@example.test', NULL, 1, 1, '2026-12-01T00:00:00.000Z');

INSERT OR IGNORE INTO jobs (job_hash, company_key, company_name, title, title_norm, simhash, us_state, first_seen_at, last_seen_at, decode_count) VALUES
  ('seedjob1', 'acme', 'Acme, Inc.', 'Senior Backend Engineer', 'senior backend engineer', '0000000000000000', 'CA', '2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 3),
  ('seedjob2', 'globex', 'Globex Corp', 'Product Designer', 'product designer', '00000000000000ff', 'NY', '2026-11-10T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 1),
  ('seedjob3', 'initech', 'Initech LLC', 'Data Analyst', 'data analyst', 'ffffffffffffffff', NULL, '2026-11-20T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 1);

INSERT OR IGNORE INTO job_sightings (job_hash, url, source, posted_at, reposted_label, first_seen_at) VALUES
  ('seedjob1', 'https://boards.greenhouse.io/acme/jobs/1', 'greenhouse', '2026-11-01', 0, '2026-11-01T00:00:00.000Z'),
  ('seedjob2', 'https://jobs.lever.co/globex/abc', 'lever', NULL, 0, '2026-11-10T00:00:00.000Z'),
  ('seedjob3', 'https://example.test/initech/data-analyst', 'other', NULL, 0, '2026-11-20T00:00:00.000Z');

-- Crowd stats demo (P1-11): five dev users with shared outcomes at Acme (numbers show for the
-- pass user; the free user is locked until they share one), two at Globex (below the threshold).
INSERT OR IGNORE INTO users (id, email, pass_expires_at, share_outcomes, flagged, created_at) VALUES
  ('01DEVCROWD0000000000000D1', 'crowd1@example.test', NULL, 1, 0, '2026-12-01T00:00:00.000Z'),
  ('01DEVCROWD0000000000000D2', 'crowd2@example.test', NULL, 1, 0, '2026-12-01T00:00:00.000Z'),
  ('01DEVCROWD0000000000000D3', 'crowd3@example.test', NULL, 1, 0, '2026-12-01T00:00:00.000Z'),
  ('01DEVCROWD0000000000000D4', 'crowd4@example.test', NULL, 1, 0, '2026-12-01T00:00:00.000Z'),
  ('01DEVCROWD0000000000000D5', 'crowd5@example.test', NULL, 1, 0, '2026-12-01T00:00:00.000Z');

INSERT OR IGNORE INTO decodes
  (id, user_id, job_hash, company_key, job_url, source, title, company, analysis_json, ghost_json, ghost_level,
   model_analysis, status, status_updated_at, applied_at, shared, created_at)
SELECT 'seeddecode-' || c.n, c.uid, 'seedjob1', c.company_key, 'https://boards.greenhouse.io/acme/jobs/1',
       'greenhouse', 'Senior Backend Engineer', c.company, '{}', '{}', 'unknown', 'seed', c.status,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now', c.offset), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', c.offset), 1,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now', c.offset)
FROM (
  SELECT 'acme1' AS n, '01DEVCROWD0000000000000D1' AS uid, 'acme' AS company_key, 'Acme, Inc.' AS company, 'interviewing' AS status, '-20 days' AS offset
  UNION ALL SELECT 'acme2', '01DEVCROWD0000000000000D2', 'acme', 'Acme, Inc.', 'rejected', '-18 days'
  UNION ALL SELECT 'acme3', '01DEVCROWD0000000000000D3', 'acme', 'Acme, Inc.', 'no_response', '-40 days'
  UNION ALL SELECT 'acme4', '01DEVCROWD0000000000000D4', 'acme', 'Acme, Inc.', 'applied', '-5 days'
) AS c;

-- D1 allows at most 5 terms in a compound SELECT, hence the second statement.
INSERT OR IGNORE INTO decodes
  (id, user_id, job_hash, company_key, job_url, source, title, company, analysis_json, ghost_json, ghost_level,
   model_analysis, status, status_updated_at, applied_at, shared, created_at)
SELECT 'seeddecode-' || c.n, c.uid, 'seedjob1', c.company_key, 'https://boards.greenhouse.io/acme/jobs/1',
       'greenhouse', 'Senior Backend Engineer', c.company, '{}', '{}', 'unknown', 'seed', c.status,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now', c.offset), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', c.offset), 1,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now', c.offset)
FROM (
  SELECT 'acme5' AS n, '01DEVCROWD0000000000000D5' AS uid, 'acme' AS company_key, 'Acme, Inc.' AS company, 'applied' AS status, '-3 days' AS offset
  UNION ALL SELECT 'globex1', '01DEVCROWD0000000000000D1', 'globex', 'Globex Corp', 'applied', '-9 days'
  UNION ALL SELECT 'globex2', '01DEVCROWD0000000000000D2', 'globex', 'Globex Corp', 'rejected', '-8 days'
) AS c;
