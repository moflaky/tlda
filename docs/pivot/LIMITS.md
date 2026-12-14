# Cloudflare free-tier limits and crawl sizing

Checked 2026-12-13 against developers.cloudflare.com (Workers limits and pricing, D1 pricing and limits,
Queues pricing, changelog 2026-02-04 "Queues on Workers Free", 2026-02-11 "subrequests",
2026-09-01 "D1 enforces free tier daily limits"). Re-check before raising any number below.

## Limits that apply to us (Workers Free)

| Resource | Free limit | Notes |
|---|---|---|
| Worker requests | 100,000 / day | Static asset requests are free and unlimited. |
| CPU time | **10 ms per invocation** | Same for HTTP, Cron Triggers and queue consumers. Waiting on fetch/D1 does not count. Small occasional overruns are tolerated; consistent overruns are killed. |
| Wall time | 15 min per cron invocation | Not the bottleneck. |
| Subrequests | **50 external** + 1,000 to Cloudflare services (D1, Cache, Queues) per invocation | |
| Open connections | 6 simultaneous per invocation | Bounded fetch concurrency ≤ 6. |
| Memory | 128 MB per isolate | |
| Cron Triggers | 5 per account | |
| D1 rows read | 5,000,000 / day | Enforced since 2026-09-01: queries fail until 00:00 UTC. |
| D1 rows written | **100,000 / day** | Each index touched by a write adds a row written. Enforced. |
| D1 storage | 500 MB per database, 5 GB per account, 10 databases | |
| D1 Time Travel | 7 days | Our only automatic backup on free. |
| Queues | 10,000 operations / day, 24 h retention | ~3 ops per delivered message (write, read, delete); each retry +1 read. |
| KV | 100,000 reads, 1,000 writes / day | Not used. |
| Workers AI | Free daily allowance | Not used in v1 (spec §8). |

Local `wrangler dev` does not enforce CPU or subrequest limits: measure, don't trust local success.

## What this forces in the design

1. **One board per invocation.** A single cron invocation cannot parse several job boards in 10 ms
   CPU. The hourly cron only *dispatches*: it picks the stalest companies and sends one queue message
   per company. A queue consumer (`max_batch_size = 1`) crawls one board per invocation, each with its
   own 10 ms CPU and 50 subrequests.
2. **Fetch the lightest listing each ATS offers.** JSON parse cost scales with body size, and full
   descriptions are most of it. Greenhouse: list endpoint without `content=true` (it carries
   `updated_at`, used as the edit signal). Lever and Ashby have no light mode: measure their body sizes
   in the I1 dry run. A board whose parse + diff cannot fit the CPU budget is marked
   `last_status = 'too_large'` and skipped, not crashed on. Descriptions (for pay parsing) are fetched
   per posting only when it is new, within the 50-subrequest budget, and are size-capped.
3. **Writes scale with change, not with inventory.** No per-posting `last_seen_at` update on every
   crawl (that alone would be ~45k writes/day for 300 boards). A posting's "last seen" is its company's
   last successful crawl; only opened / edited / missing / closed postings are written. Keep indexes on
   `postings` few.
4. **Aggregate in SQL.** Rollups run as D1 `INSERT … SELECT … GROUP BY` so the work happens in D1, not
   in Worker CPU. Pages read only `company_daily` / `market_daily` and cache at the edge.

## Budget at the I1 target (300 companies, one full pass per day)

| Item | Estimate | Limit | Headroom |
|---|---|---|---|
| Queue ops | 300 msgs × 3 + retries ≈ 1,000 | 10,000 | ~10× (≈ 3,000 boards before this binds) |
| Consumer invocations | 300 | 100,000 requests | large |
| Crons used | dispatch (hourly), rollup (nightly), report + purge (daily) | 5 | 1–2 spare |
| D1 rows written | Measured (I1 dry run): first crawl about 280 rows per board (3 per posting), unchanged re-crawl 2 per board. Bootstrap capped at 100 first crawls/day (about 30k rows); steady state about 600 rows/day from the 2-row floor plus changes, est. 5–15k with Greenhouse detail enrichment | 100,000 | ample once bootstrapped |
| D1 rows read | each crawl reads its company's open postings (~150) ≈ 45k + rollups + API | 5,000,000 | large if every API query is indexed and cached |
| D1 storage | ~1 KB/posting row without description; capped descriptions dropped 90 d after close | 500 MB | years at 300 boards |

N (companies dispatched per hourly run) = ceil(active companies / 24). Final numbers from the I1 dry run
go in the table below.

## Measured (I1 dry run, 2026-12-13)

`pnpm --filter api crawl:dry -- --limit 20 --include spacex,openai`: 20 real boards from `data/companies.json`
(9 Greenhouse, 4 Lever, 7 Ashby, chosen to include the two largest), crawled once live into local D1, then
re-crawled from the saved bodies (no network) to measure the steady state. Times are **Node on a Windows
laptop, a proxy for Workers CPU, not the same thing**; they cover `JSON.parse` + normalizing + the diff, not
fetch or D1 time. Re-check on a deployed Worker (`wrangler tail` CPU time) in I4.

| Measure | Value |
|---|---|
| List body size, Greenhouse (n=9, sizes are characters, a fine proxy for bytes) | median 72 KB, p95 3.2 MB (spacex, 3,484 postings). Orchestrator's 188-board verification: median 40 KB, p95 507 KB, max 3.3 MB. |
| List body size, Lever (n=4) | median 1.0 MB, max 1.4 MB. Verification (n=10): median 1.4 MB, p95 12 MB. |
| List body size, Ashby with compensation (n=7) | median 0.76 MB, p95 15 MB (openai). Verification: median 406 KB, p95 3.4 MB. |
| Parse + diff, steady state (unchanged board), median / p95 of boards under the cap | Greenhouse 1.2 / 8.5 ms (405 postings is the p95 board), Lever 2.8 / 3.4 ms, Ashby 0.9 / 2.4 ms |
| Parse + diff, first crawl of a board (baseline), median / p95 of boards under the cap | Greenhouse 1.5 / 14.8 ms, Lever 7.5 / 12.4 ms, Ashby 1.5 / 5.0 ms. One-off per board; a few will overrun 10 ms once. |
| Uncapped extremes (steady state) | spacex 57 ms, openai 93 ms, cohere (2.1 MB) 8 ms |
| Cost model | JSON.parse about 2-3 ms per MB (Lever, Ashby), 10-12 ms per MB for Greenhouse lists (many small objects); diff about 7 us per posting steady, 25-30 us per new posting. |
| D1 rows written, first crawl | median 212 / p95 1,217 per board (3 rows per posting: row + two indexes; baseline postings write no event). 17 boards: 4,768 rows. |
| D1 rows written, unchanged re-crawl | 2 per board (company + run); Greenhouse boards add up to ~30 while details are still pending (one row per enriched posting). |
| D1 rows written, full first pass over all 312 boards | **est. 80-90k** (about 280 per board x ~290 boards under the cap). Close to the 100k/day limit: see the follow-up below. |
| Boards marked `too_large` | 3 of 20 in this sample (spacex, openai, cohere), 2 of them chosen on purpose. **Estimate for the 312: 25-35 (8-11%)**: Lever about 9 of 23, Ashby about 12 of 101, Greenhouse about 8 of 188. Not measured board by board (that needs a full 312-board pass). |

### What was set from these numbers

- `CRAWL.maxBoardBytes` 3,000,000 -> **1,500,000**, and a new `CRAWL.maxBoardJobs` = **500**. A bytes cap alone
  does not work across vendors: Greenhouse lists are small per posting but many (spacex is 3.2 MB and
  3,484 postings, 57 ms), while Lever and Ashby bodies are large with few postings. At these caps the
  steady-state p95 parse + diff of the admitted boards is about 8 ms (Greenhouse) and 3 ms (Lever, Ashby).
- Greenhouse detail fetches: 30 per run, one list call + 30 = 31 subrequests, well under 50.
- A board over a cap is skipped and shown on the crawl report as `too_large`; nothing is closed.

### Bootstrap

`CRAWL.maxFirstCrawlsPerDay` = 100: the dispatcher sends at most 100 never-crawled companies per UTC day (the
rest of each hour's N is filled with already-crawled, stalest companies). A first crawl writes about 280 rows,
so that is at most about 30k first-crawl writes a day, and loading the 312-board seed takes about 3-4 days
instead of one 80-90k-row day. Steady-state writes are a few thousand per day.

## Follow-ups

1. **`too_large` boards need chunked processing.** spacex, openai and cohere were over the caps in the sample;
   the estimate is 25-35 of 312 (8-11%). Lever has `skip`/`limit` pagination, so a big Lever board can be crawled
   as chained queue messages. Greenhouse and Ashby have no pagination: they need a streaming / partial parse, or a
   note that a paid Workers plan (more CPU per invocation) is the way to cover them. Out of scope for I1.
2. **Workers CPU may differ from the Node proxy.** All timings above are Node on a laptop. Re-measure in
   production after I4 (`wrangler tail` CPU time, observability, and a CPU / too_large line in the `crawl_runs`
   notes), then adjust `maxBoardBytes` / `maxBoardJobs`; both are one-line constants.

Sizes everywhere here and in the guard are counted in characters (`text.length`), not bytes. The JSON is mostly ASCII, so the difference is small.

## I2: read API and rollups (measured 2026-12-13)

Measured against local D1 (`pnpm --filter api db:reset && seed:load && seed:synthetic`): 312 real companies with
65,213 invented postings (46,666 open, 150 per company on average, 4,936 closed in the last day), 30 rolled-up
days. `rows_read` is what the local D1 reports in `meta.rows_read`; every response carries it as
`x-d1-rows-read` on a cache miss. A cache hit reads nothing from D1. Re-measure on the deployed Worker in I4.

| Endpoint (cold, cache miss) | Rows read | Notes |
|---|---|---|
| `GET /v1/pulse` | 50 | `meta` 2, week 7 + 1, pay-transparency 12 + 1, longest open 10 via `idx_postings_open_start` (+10 company lookups), movers come from one `meta` row. Budget was about 5k. |
| `GET /v1/companies` (first page) | 51 | keyset on `idx_companies_name`. |
| `GET /v1/companies?q=sta` | 312 | substring search cannot use an index; the table is tiny. Cached 10 min, rate limited. |
| `GET /v1/companies/:slug` | 33 | company 1, `company_daily` series up to 90, latest pay-by-role cell 1. |
| `GET /v1/companies/:slug/postings` (open, 50 per page) | 550 to 660 | all the company's open rows are read and sorted per page (about 2 per open posting, 330 open at the largest synthetic company); only one company, index-bound. |
| `GET /v1/companies/:slug/postings?status=closed` | 204 | `idx_postings_company_closed` already ordered; 51 rows + repost chain lookups. |
| `GET /v1/postings/:id` | 14 | posting, company, events, chain. |
| `GET /v1/explore` (any one filter) | 31 | one contiguous `market_daily` range (primary key is `(dimension, key, day)`). |
| `GET /v1/feeds/companies/:slug.atom` | 1,600 to 1,800 | all events of the company's postings, sorted, newest 50 kept. Cached 10 min; the heaviest read endpoint. |

Daily cron (`30 0 * * *`), one rollup day: **1.74 M rows read, 340 written** (company_daily 0.57 M, market_daily
1.15 M, movers 0.02 M), about 35% of the 5 M/day read limit. The local counter includes rows the engine reads
back from materialized CTEs and sort buffers; whether production D1 counts those is unverified, so the number is
treated as an upper bound. It depends on the open inventory (here 46.7 k, so about 37 x open), not on the closed history: postings are found
only through `idx_postings_company_closed` (open set, and the range closed on or after the day). Checked two ways:
a test asserts the query plan has no table scan and that results are identical after adding 100 k old closed
postings, and `seed:synthetic -- --flat-check` measured 1,741,417 rows read before and 1,741,417 after adding 100 k
closed postings. The ~5 x open target is not met: per-posting medians and pay percentiles need the open set grouped
and sorted per group (company, then four market dimensions). Getting to ~5 x needs day-over-day histogram state
(an I3+ change). First versions of
the SQL read 3.3 M; grouping into `(group, days_open)` cells before the window functions, materializing the
base once and reading only open postings with a USD range for pay cut it to this. If it ever needs to be
lower: roll up `remote` and `state` weekly, or split the daily cron's rollup across two days of the week.

**Ceiling (orchestrator, 2026-12-13):** with crawl reads (~50 k/day) and cached API traffic, the 5 M/day read
limit allows roughly 120 k open postings (about 2.5 x the seed list's inventory) before the rollup needs the
weekly split or histogram state. Watch `rows_read` in the D1 dashboard after I4; act at 3 M/day.

Writes: migration 0004 adds two partial indexes on `postings`. `idx_postings_open_start` costs one extra row
written when a posting with a known start is inserted and one more when it closes; `idx_postings_repost_of`
only for reposts. A first crawl therefore writes about 4 rows per posting instead of 3 (about 370 per board),
so the bootstrap cap of 100 first crawls a day is about 37 k rows. The rollup writes about 340 rows a day.

Rate limit: the Workers Rate Limiting binding `API_LIMITER` (120 requests per 60 s per hashed IP), checked only
on cache misses, writes nothing to D1. The old `rate_buckets` table is dropped. Cron Triggers used: 2 of 5.

Pay percentiles (rollup): p25 and p75 are nearest rank over range midpoints; the median (market `salary_p50` and the company pay-by-role `median`) averages the two middle values when the count is even, rounded to a whole minor unit. Rollup catch-up runs the most recent 7 missing days; an older gap is skipped, logged and shown in the daily report (`Rollup skipped days`).

## I5: leaderboards, pay checker, recent feed (measured 2026-12-14)

Same local D1 and synthetic market as I2 (312 companies, 65,213 postings, 30 rolled-up days), measured per
statement with `meta.rows_read` / `rows_written` on the last rolled-up day.

| Job | Rows read | Rows written | Notes |
|---|---|---|---|
| Nightly `market_daily` rollup, now with `role_state` | 1.457 M (was 1.15 M) | 146 (120 `role_state` rows, was about 28 total) | One more `UNION ALL` branch of `expand()` over the base and range sets. Keys exist only for postings with both a role and a state; real data will add a few hundred rows a day at most (16 roles x 51 states = 816 ceiling). |
| Nightly `company_daily` rollup | 0.567 M | 312 | unchanged |
| Nightly leaderboards (`meta.leaderboards`) | 13.9 k | 1 | Companies are walked and `company_daily` is probed by its (company_id, day) primary key (`CROSS JOIN` pins the order); only the day's rows and the 30-day window are read, not the history. About 3 KB JSON. |
| Nightly pay options (`meta.pay_options`) | 0.7 k | 1 | role and state keys of the day. |
| Nightly total, one day | about 2.06 M (was 1.74 M), 41% of the 5 M/day read limit | about 460 | Still under the act-at-3 M/day line in the I2 ceiling note; the extra 0.32 M is the role_state branch. If it matters: roll up `role_state` weekly, or only for roles and states with enough open postings. |
| Hourly recent feed (`meta.recent_feed`) | 100 | 1 | Two index seeks with LIMIT 25 (`idx_postings_recent_opened`, `idx_postings_recent_closed`), the join to `companies` on those 50 rows. 2.4 k reads and 24 writes a day. |

| Endpoint (cold) | Rows read | Notes |
|---|---|---|
| `GET /v1/leaderboards` | 1 | one `meta` row. TTL_ROLLUP. |
| `GET /v1/pay` | 2 | latest `market_daily` row by (dimension, key, day) primary key + `meta.pay_options`. TTL_ROLLUP. |
| `GET /v1/recent` | 1 | one `meta` row, never `postings`. TTL_LIVE. |

### New indexes and their write cost (migration 0005)

Both are partial indexes on `postings`, each serving one query.

- `idx_postings_recent_opened (first_seen_at) WHERE baseline = 0`: neither column changes after insert, so it costs
  **one extra row written per non-baseline posting insert** and nothing on later updates. Baseline postings (the
  first crawl of a board, most of the volume) are not in it, so the first-crawl cost stays at about 4 rows per
  posting.
- `idx_postings_recent_closed (closed_at) WHERE closed_at IS NOT NULL`: **one extra row when a posting closes,
  one more if it is later reopened** (the entry is deleted). Nothing for open postings.

Steady-state add: about 1 row per new posting and 1 per closed posting, a few hundred rows a day at today's
inventory. Applying the migration to a database that already has postings builds both indexes once (one row per
matching posting) and rebuilds `market_daily` (copy of a few thousand rows); run it in a quiet hour.
Retired companies are not filtered out of the recent feed (a filter would break the LIMIT seek).
