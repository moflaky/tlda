# I1 · Ingest — design decisions

Orchestrator decisions (2026-12-13) that refine INDEX-SPEC §2–4 for the free tier. Sizing reasons are in
LIMITS.md. Builders follow this; changes go through the orchestrator.

## Flow

1. **Dispatch cron** (`5 * * * *`): select `N = ceil(active / 24)` active companies (not retired),
   ordered by `last_dispatched_at` NULLS FIRST, then `id`. Set `last_dispatched_at = now`, create one
   `crawl_runs` row, `sendBatch` one message `{ companyId, runId }` per company to queue `tlda-crawl`.
2. **Queue consumer** (`max_batch_size = 1`, `max_retries = 2`, no dead-letter queue): crawl exactly one
   board: fetch → parse → diff → write in one `db.batch()` → update the company and its `crawl_runs`
   counters. On 429/5xx/timeout: `message.retry({ delaySeconds: 600 })` while attempts remain; after the
   last attempt record `last_status = 'error'`. Never throw out of the consumer.
3. Rollups (I2), report + purge (one daily cron) come later. Total crons ≤ 3 of 5.

## Fetching

- Generic User-Agent `tlda-index/1.0 (+https://tlda.app/about)`. No email, no personal data.
- Greenhouse list **without** `content=true` (small body). Lever `mode=json`. Ashby with
  `includeCompensation=true`. 15 s timeout. Body cap stays.
- Parse-time guard: if the body exceeds `CRAWL.maxBoardBytes` (1.5 MB) or `CRAWL.maxBoardJobs` (500) postings, both set from the dry run (see LIMITS.md). The size check counts characters, not bytes: a fine proxy for JSON that is mostly ASCII, skip
  parsing, set `last_status = 'too_large'`, close nothing.
- **Details for pay (Greenhouse only):** for new postings, fetch the single-job endpoint
  (`/v1/boards/{token}/jobs/{id}?pay_transparency=true`) for up to `CRAWL.detailFetchesPerRun` (start
  30) postings per invocation, newest first. Use structured `pay_input_ranges` if present, else the
  rules-based parser on the description text. Postings not yet fetched keep `detail_status = 'pending'`
  and are picked up on later crawls. Descriptions are parsed in memory and **never stored**.
- Lever: structured `salaryRange` if present, else the parser over `descriptionPlain` +
  `additionalPlain` (already in the list body). Ashby: structured compensation, else none.
- 404 → `last_status = 'missing'`, `missing_streak += 1`; retire (`retired_at = now`) after 3
  consecutive missing crawls on different days. Retired companies are kept, never deleted.

## Diff rules (per board, after a successful fetch)

Load the company's postings with `closed_at IS NULL` (open, including those already missing once) and
its postings closed in the last 90 days (for repost and reopen checks). Compare by `ats_job_id`.

| Case | Write | Event |
|---|---|---|
| New id, no match | insert posting (`first_seen_at = now`, `baseline = 1` only on the company's first successful crawl) | `opened` |
| New id, same company and equal `title_norm` + `location_norm` as a posting **absent from this successful crawl** (just gone, or already `missing_since`) | insert with `repost_of_id` = that posting; the old posting is closed in the same batch (`closed_at` = its `missing_since`, or now) | `reposted` on the new one (detail: previous id, days since close) + `closed` on the old one |
| New id, same key as a posting closed <= 90 days ago | insert with `repost_of_id` = most recently closed match | `reposted` (detail: previous id, days since close) |
| New id matching a posting that is still *present* on the board | insert, no link (several openings for one role are normal) | `opened` |
| Known id, tracked fields changed | update fields + `change_hash` | `edited` (detail: changed field names with old → new for title/location/department/salary; nothing else) |
| Known id, unchanged | **no write** | — |
| Known open id seen again after one miss | `missing_since = NULL` | — |
| Known open id absent, `missing_since IS NULL` | `missing_since = now` | — |
| Successful fetch with **0 postings** while the company has >= `CRAWL.emptyBoardGuardMin` (5) open | nothing written to postings; `last_status = error`, run note "empty board", no retry | - |
| Known open id absent, `missing_since` set (2nd consecutive successful miss) | `closed_at = missing_since` | `closed` |
| Id of a closed posting reappears | `closed_at = NULL`, `missing_since = NULL` | `reopened` |

- A failed, empty-board-guarded or `too_large` crawl changes no posting. With fewer than 5 open postings an empty list follows the normal close rule.
- Pay in non-US number formats (`€70.000`, `70 000 €`) is not parsed in v1.
- Live swaps: if several absent postings match, the most recently first-seen is paired first; each old posting is
  consumed by at most one new posting per crawl. A live swap wins over an already-closed match.
- Bootstrap: dispatch includes at most `CRAWL.maxFirstCrawlsPerDay` companies that have never crawled successfully
  per UTC day, so the baseline load is spread over days (write budget, see LIMITS.md).
- Tracked fields for `change_hash`: title, department, location_raw, employment_type, salary min/max/
  currency/period. Not descriptions, not ATS `updated_at` (it changes on trivial edits).
- `title_norm`: lowercase, strip requisition ids / codes in brackets or after `#`/`-` like `R12345`,
  collapse punctuation and whitespace. `location_norm`: `remote` or `city, st` for US locations, else the
  lowercased trimmed string. Put both in `packages/shared` with tests; reuse the existing normalizers.
- Repost matching does not use simhash in v1: descriptions are not fetched for most boards. Title +
  location is explainable on `/about`. (simhash code may be deleted if unused.)
- `posted_at`: the ATS's own date when given (Greenhouse `first_published`, Lever `createdAt`, Ashby
  `publishedAt`), stored separately. Durations shown to users use `first_seen_at`; postings with
  `baseline = 1` are excluded from "days open" medians (we didn't see them open).

## Schema (migration `0003_index.sql`; drop the old careers/job-memory tables in the same migration)

- `companies` (id INTEGER PK, slug UNIQUE, name, domain, ats, board_token, UNIQUE(ats, board_token),
  added_at, retired_at, last_dispatched_at, last_crawled_at, last_ok_at, last_status
  [ok|missing|error|too_large], missing_streak, first_ok_at, open_count)
- `postings` (id INTEGER PK, company_id, ats_job_id, UNIQUE(company_id, ats_job_id), title, title_norm,
  department, location_raw, location_norm, remote INTEGER NULL, employment_type, salary_min,
  salary_max, salary_currency, salary_period, salary_source [structured|parsed|none], detail_status
  [pending|done|n/a], url, change_hash, posted_at, first_seen_at, missing_since, closed_at,
  repost_of_id, baseline INTEGER)
  - Indexes: the UNIQUE above, `(company_id, closed_at)`. No others in I1 (each index costs a write).
- `posting_events` (id INTEGER PK, posting_id, kind, at, detail_json), index `(posting_id)`.
- `crawl_runs` (id INTEGER PK, started_at, finished_at, companies_dispatched, companies_ok,
  companies_failed, postings_seen, postings_opened, postings_closed, notes)
- Money: integer minor units per year (`salary_min`/`max`), `salary_period` keeps the original
  (`year|month|hour`); hourly → ×2080, monthly → ×12.
- Rollup tables (`company_daily`, `market_daily`) are added in I2.

## Seed list

`data/companies.json`: `[{ "slug", "name", "domain", "ats", "board_token" }]`, ~300 entries, mostly
Greenhouse. A script `pnpm --filter api seed:verify` checks each board once (concurrency 4, generic UA,
1 s spacing per host) and writes a report; entries that 404 are removed before commit. A loader
(`pnpm --filter api seed:load`) upserts the file into local D1 (`--local` only; remote is I4).

## Tests

- Recorded fixtures for 2 boards per ATS (trimmed to ≤ 40 jobs each), recorded once by a script, stored
  under `apps/api/test/fixtures/boards/`. Day-by-day variants (edited copies) drive the diff tests:
  opened, edited, missing-once-not-closed, closed after 2, failed crawl closes nothing, reposted,
  reopened, too_large, 404 → missing → retired.
- Dispatch picks the stalest N and creates one message each; consumer retries on 429/5xx.
- Count D1 writes per fixture crawl; an unchanged re-crawl writes only the company row + run counter.
- `pnpm --filter api crawl:dry -- --limit 20`: live, manual, not in CI: crawls 20 real boards into
  local D1 and prints body size, parse time, rows written per board. Results go into LIMITS.md.
