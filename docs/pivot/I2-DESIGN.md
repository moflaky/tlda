# I2 · Read API + rollups — design decisions

Orchestrator decisions (2026-12-13) refining INDEX-SPEC §4–5. Free-tier reasons in LIMITS.md.

## Crons (2 of 5 used after I2)

- `5 * * * *` dispatch (I1).
- `30 0 * * *` **daily**: rollup for the previous UTC day → purge → crawl-health report, sequentially,
  each step isolated (a failure logs and moves on). Replaces the separate purge/report crons.

## Derived fields (migration `0004_rollups.sql`)

- `postings.role` (TEXT, set at insert/edit by `roleFamily(title_norm)` in `packages/shared`): rules
  taxonomy `software | data | ml_ai | infra | security | mobile | design | product | sales | marketing |
  support | operations | finance | people | legal | other`. Keyword rules with ordered precedence and
  tests over ≥ 60 real-looking titles. No AI.
- `postings.state` (2-letter US state or NULL) and `postings.city` from `normalizeLocation`, set by the
  I1 writer at insert/edit. Rows written before 0004 are fixed by a one-off local script
  `pnpm --filter api backfill:derived` (rules run in JS, not SQL).
- `days open` of a posting on day D: `D - coalesce(CASE WHEN baseline = 0 THEN first_seen_at END,
  posted_at)`; NULL when neither (baseline without an ATS date) → excluded from medians.

## Rollup tables

- `company_daily` (company_id, day, open_count, opened, closed, reposted, median_days_open,
  pct_with_salary, PRIMARY KEY (company_id, day))
- `market_daily` (day, dimension [all|role|state|remote], key, open_count, opened, closed,
  median_days_open, salary_p25, salary_p50, salary_p75, salary_n, pct_with_salary,
  PRIMARY KEY (day, dimension, key))
  - Salary percentiles over open postings with an annual USD range, using the range midpoint; NULL when
    `salary_n < 5` (don't publish thin numbers).
  - City is not a dimension in v1 (cardinality); `explore` filters role × state × remote.
- All computed with `INSERT OR REPLACE … SELECT … GROUP BY` and window functions (`ROW_NUMBER` /
  `COUNT` per partition) for medians/percentiles **inside D1**. No per-row work in the Worker.
- `meta` table (key, value): `rollup_day` = last rolled-up day. Re-running a day is idempotent.
- Retention: keep daily rows forever (small: ~312 + ~40 rows/day).

## API (`/v1`, GET only, JSON, Zod schemas in `packages/shared`)

- `GET /v1/pulse` → latest `market_daily` 'all' row + 7-day sums (opened/closed), top 10 longest-open
  roles (open postings ordered by days open, not baseline-without-date), companies hiring (largest 30-day
  net opened − closed) and slowing (largest 30-day net decline), and `pct_with_salary` among open
  postings located in `PAY_TRANSPARENCY_STATES`.
- `GET /v1/companies?q=&cursor=` (name prefix/substring on a small table; ≤ 50 per page, cursor =
  opaque base64 of last `(name, id)`).
- `GET /v1/companies/:slug` → company + last 90 days of `company_daily` + salary by role (open postings,
  n ≥ 3 per role).
- `GET /v1/companies/:slug/postings?status=open|closed&cursor=` (open: ordered by days open desc;
  closed: closed_at desc; ≤ 50 per page) with `repost_count` (chain length via repost_of_id) per row.
- `GET /v1/postings/:id` → posting + events timeline + repost chain (ids, first_seen, closed_at).
- `GET /v1/explore?role=&state=&remote=` → `market_daily` series (last 180 days) for one key of the
  most specific dimension given (if several filters: v1 supports one dimension at a time; 400 otherwise
  with a clear message), plus current percentiles.
- `GET /v1/feeds/companies/:slug.atom` → Atom 1.0 of the last 50 opened/closed/reposted events for
  that company. Proper XML escaping. `application/atom+xml`.
- Errors use the shared `ApiError` shape; unknown slug/id → 404; bad params → 400 (Zod).
- Responses never use the words fake / real / ghost. Field names are factual (`days_open`,
  `repost_count`, `closed_at`).

## Caching and limits

- Cache API (`caches.default`) on every GET: cache key = request URL + `rv=<rollup_day>` (read from
  `meta`, 1 D1 row; memoized per isolate for 60 s). TTL: `s-maxage=3600` for rollup-backed endpoints,
  `s-maxage=600` for postings lists/detail and feeds. A new rollup day changes the key, so no purge
  needed. `Cache-Control: public, max-age=300` to browsers.
- Rate limit with the Workers **Rate Limiting binding** (`[[ratelimits]]`, `API_LIMITER`, 120 req / 60 s
  per IP key), checked **only on cache misses**. It writes nothing to D1. The old D1 `rate_buckets`
  limiter is removed for reads (keep `lib/rateLimit.ts` only if something still uses it; else delete it
  and drop `rate_buckets` in 0004). If the binding is unavailable locally, tests inject a fake.
- Every query hits an index: add only the indexes these queries need, and list each with its query in
  a comment in 0004. Budget check: a cold `/v1/pulse` ≤ ~5k rows read; document reads per endpoint.

## Tests

- Rollup: fixture postings across days → exact `company_daily` / `market_daily` values (medians,
  percentiles with n ≥ 5 cut-off, baseline exclusion, pay-transparency share), idempotent re-run.
- Every endpoint via `app.request()`: happy path, 404, 400, pagination (cursor round-trip, stable
  order), cache hit on second call (fake cache), rate-limit 429 on a miss, Atom feed validity (parse it
  back, escape `<&>` in titles).
- `roleFamily` table tests.
