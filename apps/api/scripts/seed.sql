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
