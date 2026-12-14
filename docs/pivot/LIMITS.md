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
| D1 rows written | new + changed + closed postings and their events; est. 5–15k/day | 100,000 | to be measured in I1 |
| D1 rows read | each crawl reads its company's open postings (~150) ≈ 45k + rollups + API | 5,000,000 | large if every API query is indexed and cached |
| D1 storage | ~1 KB/posting row without description; capped descriptions dropped 90 d after close | 500 MB | years at 300 boards |

N (companies dispatched per hourly run) = ceil(active companies / 24). Final numbers from the I1 dry run
go in the table below.

## Measured (fill in during I1)

| Measure | Value | Date |
|---|---|---|
| Median / p95 board body size by ATS | | |
| Median / p95 CPU per board (parse + diff) | | |
| D1 rows written per full pass | | |
| Boards marked `too_large` | | |
