-- Dev seed (local D1 only). Idempotent. Three tiny companies; the real list is `pnpm --filter api seed:load`.
INSERT OR IGNORE INTO companies (slug, name, domain, ats, board_token, added_at) VALUES
  ('stripe', 'Stripe', 'stripe.com', 'greenhouse', 'stripe', '2026-12-01T00:00:00.000Z'),
  ('palantir', 'Palantir', 'palantir.com', 'lever', 'palantir', '2026-12-01T00:00:00.000Z'),
  ('ramp', 'Ramp', 'ramp.com', 'ashby', 'ramp', '2026-12-01T00:00:00.000Z');
