# Cloudflare free-tier limits and crawl sizing

Checked 2026-12-13 against developers.cloudflare.com (Workers limits and pricing, D1 pricing and limits,
Queues pricing, changelog 2026-02-04 "Queues on Workers Free", 2026-02-11 "subrequests",
2026-09-01 "D1 enforces free tier daily limits"). Re-check before raising any number below.

## Limits that apply to us (Workers Free)

| Resource         | Free limit                                                                        | Notes                                                                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worker requests  | 100,000 / day                                                                     | Static asset requests are free and unlimited.                                                                                                                  |
| CPU time         | **10 ms per invocation**                                                          | Same for HTTP, Cron Triggers and queue consumers. Waiting on fetch/D1 does not count. Small occasional overruns are tolerated; consistent overruns are killed. |
| Wall time        | 15 min per cron invocation                                                        | Not the bottleneck.                                                                                                                                            |
| Subrequests      | **50 external** + 1,000 to Cloudflare services (D1, Cache, Queues) per invocation |                                                                                                                                                                |
| Open connections | 6 simultaneous per invocation                                                     | Bounded fetch concurrency ≤ 6.                                                                                                                                 |
| Memory           | 128 MB per isolate                                                                |                                                                                                                                                                |
| Cron Triggers    | 5 per account                                                                     |                                                                                                                                                                |
| D1 rows read     | 5,000,000 / day                                                                   | Enforced since 2026-09-01: queries fail until 00:00 UTC.                                                                                                       |
| D1 rows written  | **100,000 / day**                                                                 | Each index touched by a write adds a row written. Enforced.                                                                                                    |
| D1 storage       | 500 MB per database, 5 GB per account, 10 databases                               |                                                                                                                                                                |
| D1 Time Travel   | 7 days                                                                            | Our only automatic backup on free.                                                                                                                             |
| Queues           | 10,000 operations / day, 24 h retention                                           | ~3 ops per delivered message (write, read, delete); each retry +1 read.                                                                                        |
| KV               | 100,000 reads, 1,000 writes / day                                                 | Not used.                                                                                                                                                      |
| Workers AI       | Free daily allowance                                                              | Not used in v1 (spec §8).                                                                                                                                      |

Local `wrangler dev` does not enforce CPU or subrequest limits: measure, don't trust local success.

## What this forces in the design

1. **One board per invocation.** A single cron invocation cannot parse several job boards in 10 ms
   CPU. The hourly cron only _dispatches_: it picks the stalest companies and sends one queue message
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

| Item                 | Estimate                                                                                                                                                                                                                                                                                                                       | Limit            | Headroom                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- | ---------------------------------------------- |
| Queue ops            | 300 msgs × 3 + retries ≈ 1,000                                                                                                                                                                                                                                                                                                 | 10,000           | ~10× (≈ 3,000 boards before this binds)        |
| Consumer invocations | 300                                                                                                                                                                                                                                                                                                                            | 100,000 requests | large                                          |
| Crons used           | dispatch (hourly), rollup (nightly), report + purge (daily)                                                                                                                                                                                                                                                                    | 5                | 1–2 spare                                      |
| D1 rows written      | Measured (I1 dry run): first crawl about 280 rows per board (3 per posting), unchanged re-crawl 2 per board. Bootstrap capped at 100 first crawls/day (about 30k rows; replaced by a row budget in I6, below); steady state about 600 rows/day from the 2-row floor plus changes, est. 5–15k with Greenhouse detail enrichment | 100,000          | ample once bootstrapped                        |
| D1 rows read         | each crawl reads its company's open postings (~150) ≈ 45k + rollups + API                                                                                                                                                                                                                                                      | 5,000,000        | large if every API query is indexed and cached |
| D1 storage           | ~1 KB/posting row without description; capped descriptions dropped 90 d after close                                                                                                                                                                                                                                            | 500 MB           | years at 300 boards                            |

N (companies dispatched per hourly run) = ceil(active companies / 24). Final numbers from the I1 dry run
go in the table below.

## Measured (I1 dry run, 2026-12-13)

`pnpm --filter api crawl:dry -- --limit 20 --include spacex,openai`: 20 real boards from `data/companies.json`
(9 Greenhouse, 4 Lever, 7 Ashby, chosen to include the two largest), crawled once live into local D1, then
re-crawled from the saved bodies (no network) to measure the steady state. Times are **Node on a Windows
laptop, a proxy for Workers CPU, not the same thing**; they cover `JSON.parse` + normalizing + the diff, not
fetch or D1 time. Re-check on a deployed Worker (`wrangler tail` CPU time) in I4.

| Measure                                                                               | Value                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List body size, Greenhouse (n=9, sizes are characters, a fine proxy for bytes)        | median 72 KB, p95 3.2 MB (spacex, 3,484 postings). Orchestrator's 188-board verification: median 40 KB, p95 507 KB, max 3.3 MB.                                                                                                                               |
| List body size, Lever (n=4)                                                           | median 1.0 MB, max 1.4 MB. Verification (n=10): median 1.4 MB, p95 12 MB.                                                                                                                                                                                     |
| List body size, Ashby with compensation (n=7)                                         | median 0.76 MB, p95 15 MB (openai). Verification: median 406 KB, p95 3.4 MB.                                                                                                                                                                                  |
| Parse + diff, steady state (unchanged board), median / p95 of boards under the cap    | Greenhouse 1.2 / 8.5 ms (405 postings is the p95 board), Lever 2.8 / 3.4 ms, Ashby 0.9 / 2.4 ms                                                                                                                                                               |
| Parse + diff, first crawl of a board (baseline), median / p95 of boards under the cap | Greenhouse 1.5 / 14.8 ms, Lever 7.5 / 12.4 ms, Ashby 1.5 / 5.0 ms. One-off per board; a few will overrun 10 ms once.                                                                                                                                          |
| Uncapped extremes (steady state)                                                      | spacex 57 ms, openai 93 ms, cohere (2.1 MB) 8 ms                                                                                                                                                                                                              |
| Cost model                                                                            | JSON.parse about 2-3 ms per MB (Lever, Ashby), 10-12 ms per MB for Greenhouse lists (many small objects); diff about 7 us per posting steady, 25-30 us per new posting.                                                                                       |
| D1 rows written, first crawl                                                          | median 212 / p95 1,217 per board (3 rows per posting: row + two indexes; baseline postings write no event). 17 boards: 4,768 rows.                                                                                                                            |
| D1 rows written, unchanged re-crawl                                                   | 2 per board (company + run); Greenhouse boards add up to ~30 while details are still pending (one row per enriched posting).                                                                                                                                  |
| D1 rows written, full first pass over all 312 boards                                  | **est. 80-90k** (about 280 per board x ~290 boards under the cap). Close to the 100k/day limit: see the follow-up below.                                                                                                                                      |
| Boards marked `too_large`                                                             | 3 of 20 in this sample (spacex, openai, cohere), 2 of them chosen on purpose. **Estimate for the 312: 25-35 (8-11%)**: Lever about 9 of 23, Ashby about 12 of 101, Greenhouse about 8 of 188. Not measured board by board (that needs a full 312-board pass). |

### What was set from these numbers (I1)

- `CRAWL.maxBoardBytes` 3,000,000 -> 1,500,000, and a new `CRAWL.maxBoardJobs` = 500. Superseded by the I6 values
  in the next section; kept here for the record.
- Greenhouse detail fetches: 30 per run, one list call + 30 = 31 subrequests, well under 50.
- A board over a cap is skipped and shown on the crawl report as `too_large`; nothing is closed.

### Bootstrap (I1)

`CRAWL.maxFirstCrawlsPerDay` = 100 (superseded by the row budget below).

## Follow-ups

1. **Workers CPU may differ from the Node proxy.** All timings above are Node on a laptop. Re-measure in
   production after I4 (`wrangler tail` CPU time, observability, and a CPU / too_large line in the `crawl_runs`
   notes), then adjust `maxBoardBytes` / `maxBoardJobs` / `chunkJobs`; all are one-line constants.

Sizes everywhere here and in the guard are counted in characters (`text.length`), not bytes. The JSON is mostly ASCII, so the difference is small.

## I6: big boards, faster bootstrap, 1,000 companies (2026-12-14)

Production after the first I1 passes: 312 companies, 79 crawled ok, 221 never crawled, 12 `too_large`: alan,
anthropic, ashby, baseten, carvana, cerebras, cloudflare, cognition, cohere, crusoe, databricks, doctolib. Real
first crawls averaged about 80 postings per board (6,359 postings over 79 boards), so about 240 rows written per
first crawl (3 per posting), below the 280 estimated in I1.

### Sizes of the 12 (live public list endpoints, 2026-12-14, sizes in characters)

| Board                                                       | ATS        | Postings | Body       | Before                 | Now                                                                    |
| ----------------------------------------------------------- | ---------- | -------- | ---------- | ---------------------- | ---------------------------------------------------------------------- |
| anthropic                                                   | Greenhouse | 717      | 503 KB     | too_large (jobs > 500) | 3 chunks                                                               |
| cloudflare                                                  | Greenhouse | 556      | 498 KB     | too_large              | 3 chunks                                                               |
| databricks                                                  | Greenhouse | 791      | 664 KB     | too_large              | 4 chunks                                                               |
| carvana                                                     | Greenhouse | 1,509    | 2.25 MB    | too_large              | **too_large** (over 1,200 postings and the 1.5 MB Greenhouse byte cap) |
| alan, ashby, baseten, cerebras, cognition, cohere, doctolib | Ashby      | 63-153   | 1.5-2.8 MB | too_large (> 1.5 MB)   | one chunk, under the 3 MB cap                                          |
| crusoe                                                      | Ashby      | 258      | 4.5 MB     | too_large              | **too_large** (over 3 MB)                                              |
| openai (not one of the 12)                                  | Ashby      | 903      | 15.6 MB    | too_large              | too_large                                                              |
| spacex (not one of the 12)                                  | Greenhouse | 3,484    | 3.2 MB     | too_large              | too_large                                                              |

Ashby boards are few postings with long descriptions (about 18 KB each), so they are limited by bytes, not postings:
chunking cannot help them, only a higher byte cap can. 10 of the 12 are crawled after this change; carvana and
crusoe are not. The 3 MB cap for Ashby and Lever is an estimate (parse about 2-3 ms per MB, so 6-9 ms for the largest
admitted board); verify with `wrangler tail` after deploy and lower `maxBoardBytes` if it overruns.

### Chunked crawls (how a big board is crawled)

- `CRAWL.chunkJobs` = 250 postings per queue message. A board with more than that is crawled as a chain of messages.
  `CRAWL.maxBoardJobs` = 1,200 is the new ceiling (was 500). `maxBoardBytes` = 3,000,000 for Lever and Ashby (was
  1.5 M); `maxBoardBytesGreenhouse` = 1,500,000, because Greenhouse lists parse about 4x slower per MB.
- Every message re-fetches the whole list (Greenhouse and Ashby have no pagination), parses it, and puts the ids in
  string order. Its chunk is the next 250 ids after the cursor `after` carried by the message: a cursor on the id, not
  an offset, so a posting that appears or vanishes between two chunks' fetches shifts nothing. No posting is processed
  twice and none is skipped within the crawl; a posting added behind the cursor is picked up by the next crawl.
- Only the chunk is normalized and diffed; parsing the whole list is the fixed cost. Node timings on the laptop (a
  proxy, re-check with `wrangler tail`): fetch + parse + slice of a 717-posting Greenhouse list about 5 ms median, of
  1,500 postings about 9 ms; the 250-posting diff adds about 2 ms steady and 7 ms on a first crawl. So 1,200 postings
  is about the most that fits 10 ms. Lower `maxBoardJobs` or `chunkJobs` if overruns are routine.
- Closures come only from the last chunk, judged against the full id set of that fetch, by the same rule as before:
  absent from the list = marked missing on the first successful crawl, closed on the second. Earlier chunks never
  close and never mark missing. A live swap (a new id replacing an absent one with the same title and location) only
  links the repost in its chunk; the last chunk closes the old posting.
- A failed chunk fails the crawl and closes nothing. It is retried like any other message (429, 5xx, timeout); once
  retries are spent the company is recorded as `error` and no next message is sent, so the closing chunk never runs.
  The company row (`last_status = 'ok'`, `first_ok_at`, `open_count`) is written only by the last chunk, and the run
  counts the company once, ok or failed. If queueing the next chunk fails, the same chunk is retried. Earlier chunks'
  inserts stay (they were real observations) and are known postings in the next crawl.
- Subrequests per invocation: 1 list call + at most 30 Greenhouse detail calls = 31 external, plus 1 queue send and
  the D1 statements: under 50 and under 1,000.
- Queue operations are about 3 per message. Anthropic is 3 messages = 9 ops a crawl. At 1,000 companies: about 1,000
  messages a day + about 100 extra chunk messages (an estimated 5% of boards have over 250 postings, 2 extra messages
  each) = about 3,300 ops, plus retries = about 3,500 of 10,000. A bootstrap day adds up to 229 first crawls (about
  700 ops): about 4,300.

### Faster bootstrap: a row budget instead of a board count

`maxFirstCrawlsPerDay` was 100. The budget is now rows written, because a first crawl of databricks writes about
2,400 rows and a typical one 240.

| Constant                    | Value  | Arithmetic                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firstCrawlRowBudgetPerDay` | 55,000 | 100,000 limit, minus about 12,000 Greenhouse pay enrichment of the boards crawled that day (about 60% Greenhouse x 80 postings x 230 boards, one row each as details arrive), minus about 14,000 steady state at 1,000 boards (2,000 company and run rows, the rest edits and closes), minus about 1,100 rollups and feeds: 82,000 worst case, 18% headroom |
| `firstCrawlRowsEstimate`    | 240    | measured mean of a first crawl                                                                                                                                                                                                                                                                                                                              |
| `firstCrawlRowsPerPosting`  | 3      | measured rows per posting; a finished first crawl is charged `open_count` x 3 + 2 (company and run rows)                                                                                                                                                                                                                                                    |
| `maxFirstCrawlsPerDay`      | 300    | hard cap on boards (55,000 / 240 = 229 typical)                                                                                                                                                                                                                                                                                                             |
| `maxFirstCrawlsPerRun`      | 60     | spreads a day's budget over at least 4 hourly runs                                                                                                                                                                                                                                                                                                          |

The hourly dispatch charges every first-crawled company of the UTC day (finished: its postings x 3 + 2; in flight or
failed today: 240) against the budget and starts `min(60, (55,000 - charged) / 240, 300 - started)` more. They are
dispatched on top of the stalest N crawled companies (before, they took N of the slots). The 221 never-crawled
companies now load in about a day (4 runs of 60) instead of 3; a 1,000-board seed in 4-5 days.

### Scale check at 1,000 companies

Local D1 in a separate state directory (`pnpm --filter api seed:synthetic -- --companies=1000 --open=80 --measure
--persist=DIR`): 1,000 companies with 80 open postings on average (the measured real mean; the I2 and I5 numbers
used 150), 110,832 postings of which about 80,000 open, 30 rolled-up days. The local counter includes rows read back
from materialized CTEs and sort buffers, so it is an upper bound.

| Job                                               | Rows read                             | Rows written  | Notes                                                                                                                 |
| ------------------------------------------------- | ------------------------------------- | ------------- | --------------------------------------------------------------------------------------------------------------------- |
| Nightly rollup, before this change                | **3.60 M**                            | 1,150         | would cross the 3 M/day line                                                                                          |
| After grouping the market rollup into cells first | 3.13 M                                | 1,150         | the five market dimensions expand from cells of (role, state, remote, days_open), not from every posting              |
| After rolling up `role_state` every other night   | **2.77 M** one night, 3.13 M the next | 1,030 / 1,150 | statements on the role_state night: `company_daily` 1.06 M, `market_daily` 1.97 M, leaderboards 0.04 M, movers 0.06 M |
| Hourly dispatch + recent feed (60 first crawls)   | 5.4 k (130 k a day)                   | 62            | the active count and today's first-crawl charge scan the 1,000-row `companies` table                                  |
| Crawl consumers                                   | about 0.2 M a day                     | see below     | each crawl reads its company's open postings (about 80, 2 reads each)                                                 |

- Reads per day at 1,000 companies: rollup 2.77 M (3.13 M on the role_state night) + crawls 0.2 M + dispatch 0.13 M +
  cached API 0.05 M = **3.2 M on a normal day, 3.5 M on the role_state day: 70% of 5 M**. Over the 3 M act-at line only
  because of the role_state night, with 1.5 M to spare.
- `role_state` (the pay checker's role + state cell, read only as a latest row by `/v1/pay`) is rolled up once every
  2 days (`ROLE_STATE_EVERY_DAYS`, tracked in `meta.role_state_day`; the first run always includes it). Its figures on
  the pay checker are at most a day older than the other dimensions; the page shows the row's `day`. Every other
  dimension and `company_daily` stay daily.
- Rows written per day at 1,000 companies, steady state: rollup about 1,100 + crawls about 2,000 (company and run row
  per board) + opens, edits and closes (estimated 5,000-12,000) = about 8-15 k of 100 k. Bootstrap days: above.
- Queue: about 3,500 of 10,000 ops steady, about 4,300 on a bootstrap day.
- Past about 1,500 boards (est. 4.2 M on a role_state night) the next step is day-over-day histogram state (read only
  what changed) in place of re-reading the open set, or running `company_daily` and `market_daily` on different nights.

## I2: read API and rollups (measured 2026-12-13)

Measured against local D1 (`pnpm --filter api db:reset && seed:load && seed:synthetic`): 312 real companies with
65,213 invented postings (46,666 open, 150 per company on average, 4,936 closed in the last day), 30 rolled-up
days. `rows_read` is what the local D1 reports in `meta.rows_read`; every response carries it as
`x-d1-rows-read` on a cache miss. A cache hit reads nothing from D1. Re-measure on the deployed Worker in I4.

| Endpoint (cold, cache miss)                            | Rows read      | Notes                                                                                                                                                                     |
| ------------------------------------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/pulse`                                        | 50             | `meta` 2, week 7 + 1, pay-transparency 12 + 1, longest open 10 via `idx_postings_open_start` (+10 company lookups), movers come from one `meta` row. Budget was about 5k. |
| `GET /v1/companies` (first page)                       | 51             | keyset on `idx_companies_name`.                                                                                                                                           |
| `GET /v1/companies?q=sta`                              | 312            | substring search cannot use an index; the table is tiny. Cached 10 min, rate limited.                                                                                     |
| `GET /v1/companies/:slug`                              | 33             | company 1, `company_daily` series up to 90, latest pay-by-role cell 1.                                                                                                    |
| `GET /v1/companies/:slug/postings` (open, 50 per page) | 550 to 660     | all the company's open rows are read and sorted per page (about 2 per open posting, 330 open at the largest synthetic company); only one company, index-bound.            |
| `GET /v1/companies/:slug/postings?status=closed`       | 204            | `idx_postings_company_closed` already ordered; 51 rows + repost chain lookups.                                                                                            |
| `GET /v1/postings/:id`                                 | 14             | posting, company, events, chain.                                                                                                                                          |
| `GET /v1/explore` (any one filter)                     | 31             | one contiguous `market_daily` range (primary key is `(dimension, key, day)`).                                                                                             |
| `GET /v1/feeds/companies/:slug.atom`                   | 1,600 to 1,800 | all events of the company's postings, sorted, newest 50 kept. Cached 10 min; the heaviest read endpoint.                                                                  |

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

| Job                                                  | Rows read                                                | Rows written                                    | Notes                                                                                                                                                                                                                        |
| ---------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nightly `market_daily` rollup, now with `role_state` | 1.457 M (was 1.15 M)                                     | 146 (120 `role_state` rows, was about 28 total) | One more `UNION ALL` branch of `expand()` over the base and range sets. Keys exist only for postings with both a role and a state; real data will add a few hundred rows a day at most (16 roles x 51 states = 816 ceiling). |
| Nightly `company_daily` rollup                       | 0.567 M                                                  | 312                                             | unchanged                                                                                                                                                                                                                    |
| Nightly leaderboards (`meta.leaderboards`)           | 13.9 k                                                   | 1                                               | Companies are walked and `company_daily` is probed by its (company_id, day) primary key (`CROSS JOIN` pins the order); only the day's rows and the 30-day window are read, not the history. About 3 KB JSON.                 |
| Nightly pay options (`meta.pay_options`)             | 0.7 k                                                    | 1                                               | role and state keys of the day.                                                                                                                                                                                              |
| Nightly total, one day                               | about 2.06 M (was 1.74 M), 41% of the 5 M/day read limit | about 460                                       | Still under the act-at-3 M/day line in the I2 ceiling note; the extra 0.32 M is the role_state branch. If it matters: roll up `role_state` weekly, or only for roles and states with enough open postings.                   |
| Hourly recent feed (`meta.recent_feed`)              | 100                                                      | 1                                               | Two index seeks with LIMIT 25 (`idx_postings_recent_opened`, `idx_postings_recent_closed`), the join to `companies` on those 50 rows. 2.4 k reads and 24 writes a day.                                                       |

| Endpoint (cold)        | Rows read | Notes                                                                                            |
| ---------------------- | --------- | ------------------------------------------------------------------------------------------------ |
| `GET /v1/leaderboards` | 1         | one `meta` row. TTL_ROLLUP.                                                                      |
| `GET /v1/pay`          | 2         | latest `market_daily` row by (dimension, key, day) primary key + `meta.pay_options`. TTL_ROLLUP. |
| `GET /v1/recent`       | 1         | one `meta` row, never `postings`. TTL_LIVE.                                                      |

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

## Pay rounds and the corrected row budget (2026-12-17)

The bootstrap day of 2026-12-15 UTC came in at about the 100,000 rows-written limit. A first crawl writes **4 rows per
posting** at most (the row and three indexes: company + ATS id, company + closed_at, open start), but the budget charged 3.

| Constant                     | Was | Now     | Why                                                                                                                                                                                                      |
| ---------------------------- | --- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `firstCrawlRowsPerPosting`   | 3   | 4       | the row and 3 indexes (3 when the ATS gives no publish date). Production insert statements on 2026-12-16 wrote about 3.3 per posting, so 4 errs on the safe side. Local D1 does not report rows written. |
| `firstCrawlRowsEstimate`     | 240 | 322     | 80 postings x 4 + company and run rows                                                                                                                                                                   |
| `payRowsPerDay`              | -   | 30,000  | pay rounds, one row per posting checked                                                                                                                                                                  |
| `firstCrawlAndPayRowsPerDay` | -   | 60,000  | both together; first crawls keep their full 55,000 while any company waits                                                                                                                               |
| `payTextChars`               | -   | 200,000 | description characters read per invocation, about 3-4 ms (Node, 15-20 ms per million)                                                                                                                    |

**Pay rounds.** A daily crawl checks pay on 30 Greenhouse postings, so a 741-posting board took about 25 days. A crawl
that leaves pay unchecked now queues a message that only checks pay (30 more detail calls, or the next 200,000
characters of Ashby / Lever descriptions) and chains until the board is done. A 429, 5xx or timeout ends the chain
until the next daily crawl. Rows are reserved from `meta.pay_budget` before a message is queued; the hourly dispatch
sets the day's cap: 5,000 while a company waits for its first crawl, otherwise up to 30,000. Every message reserves a
full round (31 rows) whatever it ends up checking, so the cap also bounds messages: at most about 970 a day.

| Rows written, worst day                                  | Bootstrap  | After      |
| -------------------------------------------------------- | ---------- | ---------- |
| First crawls                                             | 55,000     | 0          |
| Pay rounds                                               | 5,000      | 30,000     |
| Pay checked inside daily crawls                          | 12,000     | 12,000     |
| Opens, edits, closes, company and run rows               | 10,000     | 10,000     |
| Rollups and feeds                                        | 1,100      | 1,100      |
| Older Ashby / Lever postings read once (deploy day only) | 8,000      | 0          |
| **Total of 100,000**                                     | **91,100** | **53,100** |

The older Ashby and Lever rows are those stored without pay before descriptions were read: one row each as they are
marked `done`, an estimated 6,000 to 8,000 in all, spread over the first day after the deploy. Lever's bulleted sections
are kept as HTML and converted only when a posting's pay is read (at most 3 sections of 20,000 characters).

Queue: at most about 1,000 pay messages (3,000 operations) on top of about 4,300: 7,300 of 10,000. Each Greenhouse
round is 30 external subrequests of 50. Each round reads its company's open postings, so about 0.4 M rows a day at most.

## Stack fit tagging (SF-01 spike, 2026-12-21)

Question: does a tag round fit the 10 ms Worker CPU limit? Throwaway scripts: `apps/api/scripts/tagBench.ts`
(CPU) and `apps/api/scripts/countryShare.ts` (country share). Fixtures only, no live fetches. Times are **Node
on a Windows laptop, a proxy for Workers CPU**, warm JIT, median of 15. A round = the whole board list
fetched and parsed by the real `fetchBoardList` (what every Lever and Ashby round already pays) + tagging N
descriptions with a stand-in tagger (lowercase, then 100 word-bounded regexes). Fixtures have 40 postings, so
larger boards are the same postings cloned with new ids; the Ashby fixture has no descriptions, so Lever
descriptions (mean 5.2 KB) were injected.

| Board                                         | List parse | Tag 10 | Tag 25 | Tag 50 | Round at 10 / 25 / 50 |
| --------------------------------------------- | ---------- | ------ | ------ | ------ | --------------------- |
| Lever, 40 postings, 0.23 MB                   | 2.3 ms     | 4.0    | 9.0    | 21.3   | 6.3 / 11.3 / 23.6     |
| Lever, 200 postings, 1.14 MB                  | 12.1       | 3.9    | 8.9    | 19.5   | 16.1 / 21.0 / 31.7    |
| Lever, 500 postings, 2.85 MB                  | 25.1       | 3.9    | 8.6    | 17.7   | 29.0 / 33.7 / 42.9    |
| Ashby, 40 postings, 0.29 MB                   | 2.8        | 4.0    | 8.8    | 18.2   | 6.8 / 11.6 / 21.0     |
| Ashby, 200 postings, 1.47 MB                  | 12.8       | 3.8    | 8.6    | 17.4   | 16.7 / 21.4 / 30.3    |
| Ashby, 500 postings, 3.66 MB                  | 33.5       | 4.1    | 8.9    | 18.3   | 37.5 / 42.3 / 51.8    |
| Greenhouse (airbnb list 32 KB + detail calls) | 0.3        | 9.6    | 24.1   | 48.1   | 9.9 / 24.4 / 48.5     |

- Tagging costs about **0.4 ms per posting** on Lever and Ashby text (5 KB of text, 100 regexes), about
  **0.96 ms per posting** on Greenhouse (JSON.parse of the detail response + the pay parse + HTML to text +
  tagging; the pay parse is already paid when the round is also a pay round).
- Lever and Ashby list parse measured about 8-9 ms per MB here, higher than the 2-3 ms per MB measured in I1,
  because these lists carry full descriptions and the bodies are cloned. Treat it as a pessimistic figure.
- **Largest postings per round under 8 ms on the biggest board:** none. On the biggest admitted board (500
  postings, 2.9-3.7 MB) the list parse alone is 25-34 ms, so even a round of zero postings is over. A round of
  10 fits only when the list parses in about 4 ms or less, which is a Lever or Ashby list of up to about
  0.4-0.5 MB (about 80 postings with descriptions). Greenhouse fits about 6 postings (0.3 + 6 x 0.96 = 6 ms).
- Cold-start JIT on Workers is slower than this warm Node loop; real CPU will be at least this.

**Call: change-plan.** Tagging in the Worker is feasible only for small boards.

1. Batch size: **10 postings per Lever or Ashby round, 6 per Greenhouse round** (tagging only), and only on
   boards whose list is at most about 0.4 MB. Compute the budget per board: `N = floor((8 - parseMs) / 0.4)`,
   using the `parseMs` that `fetchBoardList` already returns, and 0 if that is under 1.
2. Boards above that size are **not tagged in the Worker**. They are left to the local backfill (SF-10B),
   re-run for them when they change, and the report counts them as "pending (large board)". This is the
   "skip named boards" option, chosen by measured size, not by name.
3. Cap the text per posting at 8,000 characters before the regexes (cost is linear in length, so the bound
   is about 0.6 ms); the vocabulary is allowed to grow only while 100 regexes stay near 0.4 ms. Re-measure
   with the real SF-02 vocabulary and the real tagger before SF-10 sets the final constants.
4. Re-check on a deployed Worker with `wrangler tail` CPU time after SF-10 ships; all numbers above are a
   Node proxy.

### Remote country not stated (read-only remote query, 2026-12-21)

Open postings marked remote in remote D1: 11,109 of 52,314 open, 1,882 distinct location strings, read with
one `GROUP BY location_raw` query (no writes). Classified with a **stand-in rule, not the real `remoteCountry`
(SF-07)**, so the shares are an **estimate**:

| Result       | Postings  | Share     |
| ------------ | --------- | --------- |
| us           | 6,476     | 58.3%     |
| other        | 2,975     | 26.8%     |
| **unstated** | **1,658** | **14.9%** |

Most of the unstated share is the bare text "Remote" (1,298 postings, 11.7% of all remote). Next are
"Remote, Global" (43), "Remote, AMER" (16), and a long tail. So with "United States" selected, about 15% of
remote postings would show as "country not stated" rather than be hidden; hiding them would lose about one in
seven. The real SF-07 function should reproduce this share within a few points; check it against these
numbers.

### Tag rounds as built (SF-10)

- A tag round is a `{ companyId, runId, tag: n }` queue message, queued after a board's last crawl chunk when it has
  pending postings, then chained (max 200 rounds). Constants are `CRAWL.tag*` in `@tlda/shared`.
- Per round: Lever and Ashby `min(20, floor((8 - parseMs) / 0.4))` postings; Greenhouse 6 (one detail call each).
  Lever and Ashby boards whose list is over 400,000 characters are skipped and counted as `skipped_large` (postings
  pending on them); the local backfill (SF-10B) covers them. Description text is capped at 8,000 characters.
- Own daily budget `meta.tag_budget`: 6,000 rows and 500 messages (1,500 queue operations). A message reserves
  `min(left, batch) + 2` rows. The cap is 0 while any board waits for its first crawl. Counters live in
  `meta.tag_stats:<day>` (one row a day).
- Pending: role is tagged, posting open, and `skills_version` below `SKILLS_VERSION` (0 = title, location or pay
  changed), or never tagged and first seen after `meta.tag_since` (set on the first dispatch after deploy).
- The report's pending count scans open postings once a day (about 52,000 rows read).

## Rows-read outage (2026-12-22)

On the release day of stack fit the account passed 5 M rows read, and every D1-backed page returned 503 until 00:00 UTC.
The nightly job alone was at the limit. Measured on a local copy of production (56,455 postings, 17,808 tagged,
8 index parts), one night:

| Step              | Rows read before | After `AS MATERIALIZED` |
| ----------------- | ---------------- | ----------------------- |
| Fit index build   | 2.60 M           | 1.02 M                  |
| Whole nightly job | 4.92 M           | about 3.1-3.3 M         |

- `s` in `cron/fit.ts` was inlined at each reference, so every part scanned `postings` several times.
- The nightly job was still over the act-at-3 M/day line from I2; the cuts below brought it under.
- `wrangler d1 insights` leaves out the longest statements (the rollups and the index build). Use
  `rows_read_24h` from `wrangler d1 info` for the total.
- Manual work counts too: a `d1 export` reads every row, and a manual index build costs the same as the nightly one.
- When D1 fails, `/v1` GETs fall back to answers saved in the deploy (`src/lib/snapshot.ts`, header `x-snapshot: 1`).
  To include them, run `pnpm --filter api snapshot` between the site build and the deploy, with a copy of production in
  the local D1. A deploy without that step has no fallback. It covers every
  page, company search and posting pages.

## Rows-read cuts (2026-12-23)

The day after the outage the database still reached 75% of the limit by 18:15 UTC (4.37 M rows read in the 24 h to
2026-12-24 04:35 UTC). Measured through the local D1's `meta.rows_read` on a copy of production (56,455 postings,
17,808 tagged), old and new code on the same data, every written row identical:

| Step                                                   | Before         | After          |
| ------------------------------------------------------ | -------------- | -------------- |
| `company_daily`                                        | 0.67 M         | 0.29 M         |
| `market_daily` (with / without `role_state`)             | 1.50 / 1.27 M  | 0.64 / 0.57 M  |
| Movers, leaderboards, pay options, open ages           | 0.14 M         | 0.05 M         |
| Fit index build (7 parts; 33 parts in brackets)        | 1.02 M (3.07)  | 0.42 M (0.45)  |
| Purge and report                                       | 0.07 M         | 0.07 M         |
| Whole nightly job (`role_state` night / other)         | 3.40 / 3.18 M  | 1.46 / 1.39 M  |
| Posting events insert, per crawl with changes (local)  | 951            | 59             |
| Hourly dispatch, one `companies` scan fewer            | about 5 k      | about 4 k      |

Expected total: about 1.5 M rows a day, 30% of the limit. That is an estimate until `wrangler d1 info tlda` shows
`rows_read_24h` a full day after the deploy (production's event insert averaged 1,835 rows a run, about 1 M a day).

What D1 counts as a row read, measured the same way, per row going through the step:

| Step                                                       | Reads per row |
| ---------------------------------------------------------- | ------------- |
| Table or index scan; each row of `json_each`                 | 1             |
| `GROUP BY` or `ORDER BY` that needs a sort; ordered aggregate | +1          |
| `MATERIALIZED` table                                       | +1 per use    |
| Window function (one, two over the same partition)         | 4, 7          |

So: no window functions in statements over many postings; medians and percentiles come from sorted lists
(`cron/rollup.ts`). Inline a CTE used twice over an index scan. Pin the join order with `CROSS JOIN` when one side
is a small JSON list. Query-plan tests in `test/rollup.test.ts` and `test/fit-index.test.ts` hold these.

Limits this adds: the market rollup builds one list per group of every open posting's days open, and one of every
USD range midpoint. The longest is about 0.3 MB; D1 fails a statement past 2 MB, about 200,000 open postings with a
USD range. The fit parts are now one statement, so they succeed or fail together.
