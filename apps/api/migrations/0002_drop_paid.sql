-- I0 (Cut): the paid product is gone. Drop every table no code reads any more.
-- Children first: foreign keys are enforced. 0001_init.sql is never edited.
DROP TABLE IF EXISTS status_events;
DROP TABLE IF EXISTS tailors;
DROP TABLE IF EXISTS decodes;
DROP TABLE IF EXISTS refresh_tokens;
DROP TABLE IF EXISTS auth_codes;
DROP TABLE IF EXISTS usage;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS stripe_events;
DROP TABLE IF EXISTS signups_ip;
DROP TABLE IF EXISTS spend;
DROP TABLE IF EXISTS job_cache;
DROP TABLE IF EXISTS users;

-- Kept: rate_buckets, jobs, job_sightings, company_boards, careers_checks.
ALTER TABLE jobs RENAME COLUMN decode_count TO seen_count;
