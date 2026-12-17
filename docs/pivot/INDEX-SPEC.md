# tl;da — Job Market Index (pivot spec)

Status: approved direction (Matthew, 2026-12-13). Supersedes the paid extension plan in `docs/SPEC.md` for
everything below. The old docs stay in git history for reference.

## 1. What it is
A free, public web app at **tlda.app** that builds an ever-growing index of the job market from public
job-board APIs, and shows facts nobody else publishes: how long postings stay open, which are reposted,
which companies are hiring or freezing, and what pay ranges postings list.

"Too long; didn't apply" stays as the name. The product states facts ("open 143 days · reposted 4
times"), never verdicts. Never label a posting "fake", "real" or "ghost" in code, copy or API fields.

Goals, in order:
1. A portfolio piece that shows full-stack and data-engineering judgment: ingestion, deduplication, change
   tracking, background jobs, rate limits, a typed API, a fast accessible front end, tests.
2. Costs nothing to run beyond the domain: Cloudflare free tier only. No paid APIs. No AI in the product
   path (see §8).
3. Solves a real problem: job seekers can see whether a posting is stale, reposted or likely to list
   pay, and how a company's hiring is trending.

Non-goals: payments, plans, quotas, resumes, tailoring, the Chrome extension, scraping sites that don't
offer a public API, any personal data beyond an optional sign-in email.

## 2. Data sources (public, no key)
- **Greenhouse Job Board API**: `boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true`
- **Lever Postings API**: `api.lever.co/v0/postings/{company}?mode=json`
- **Ashby Posting API**: `api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true`

These already have clients and tests in the repo (the careers-page check, P1-08). Reuse them. Respect
each API's documented usage; identify with a generic User-Agent (no personal email); back off on 429/5xx.

Company list: a curated seed file in the repo (`data/companies.json`: name, ATS, board token, domain),
starting with ~300 well-known companies and growing by PR. A discovery job may add boards found in public,
openly licensed lists (record the source); a board that 404s is retired, not deleted.

## 3. Data model (D1, new migration set)
Start a clean schema (new migrations directory or `0100_` prefix; the old tables are dropped in a
migration once nothing reads them).

- `companies` (id, slug, name, domain, ats, board_token, added_at, retired_at, last_crawled_at, last_status)
- `postings` (id, company_id, ats_job_id, title, title_norm, department, location_raw, location_norm,
  remote, employment_type, salary_min, salary_max, salary_currency, salary_period, salary_source
  [structured|parsed|none], url, content_hash, simhash, first_seen_at, last_seen_at, closed_at,
  repost_of_id)
- `posting_events` (id, posting_id, kind [opened|edited|closed|reopened|reposted], at, detail_json)
- `crawl_runs` (id, started_at, finished_at, companies_ok, companies_failed, postings_seen,
  postings_opened, postings_closed, notes)
- `company_daily` (company_id, day, open_count, opened, closed, median_days_open, pct_with_salary):
  materialized nightly so pages never aggregate raw rows on request.
- `market_daily` (day, dimension [all|role|city|state], key, open_count, opened, closed,
  median_days_open, salary_p25/p50/p75, pct_with_salary)
- Optional (phase 3): `users` (reuse Google sign-in), `watches` (user_id, company_id), digest send log.

Rules:
- A posting is identified by (company, ats_job_id). The same role under a new id is a **repost** when the
  existing simhash/normalized-title match says so (reuse the P1-09 repost detection); link via
  `repost_of_id` and emit a `reposted` event.
- A posting missing from 2 consecutive successful crawls of its board is `closed`. A failed crawl never
  closes anything.
- Content changes over a threshold emit `edited` (store only hashes and changed fields, not full text
  history). Store the latest description text only if needed for parsing; size-cap it.
- Salary: use structured compensation when the ATS gives it (Ashby, some Greenhouse); otherwise a
  rules-based parser over the description (reuse the shared normalizers); mark `salary_source`.
- Money is integer minor units, per year, with the original period kept.

## 4. Background jobs (Workers cron)
- **Crawl** (hourly cron, a slice per run): pick the N stalest companies, fetch boards with bounded
  concurrency, upsert postings, write events, record a `crawl_run`. Size N so a full pass completes about
  once a day within free-tier limits (CPU time, subrequests per invocation, D1 writes per day). Measure,
  then set N; document the numbers.
- **Rollup** (nightly): compute `company_daily` and `market_daily` for the previous day.
- **Digest** (weekly, phase 3): email watchers. Use a free-tier option (e.g. Cloudflare Email Routing to
  verified addresses is limited; pick a free transactional option or skip email and offer RSS/Atom feeds
  per company instead, which costs nothing and needs no sign-in. Prefer feeds).
- **Purge**: cap event history per posting; drop description text for postings closed > 90 days.

Verify the current Cloudflare free-tier limits (Workers requests and CPU, cron triggers, D1 storage, rows
read/written per day) from Cloudflare's docs before sizing the crawl, and write them into
`docs/pivot/LIMITS.md` with the date checked.

## 5. API (Hono, read-only, cached)
All GET, public, JSON, typed with Zod schemas in `packages/shared`, cached at the edge (Cache API,
short TTL, purge on rollup). Pagination by cursor.
- `GET /v1/pulse` — the home page's live sentences: market numbers, `ages` (open 90+ and 365+ days, from
  `meta.open_ages`, written by the nightly rollup), this week's opened and closed, software pay.
- `GET /v1/companies?q=&cursor=` and `GET /v1/companies/:slug` (+ daily series).
- `GET /v1/companies/:slug/postings?status=open|closed&age=under_year|over_year&cursor=`. The company page lists
  `under_year` and folds the rest (`over_year_count`) behind a button; counts and medians still include them.
- `GET /v1/postings/:id` (+ events timeline).
- `GET /v1/explore?role=&city=&state=&remote=` (aggregates from `market_daily`).
- `GET /v1/feeds/companies/:slug.atom` (new and closed postings).
- `GET /v1/leaderboards` (I5): `{as_of, most_open, longest_median, most_reposted, pay_transparency,
  fastest_hiring}`, each `{label, items: [{slug, name, value, n}]}` (top 10). Computed by the nightly rollup into
  `meta.leaderboards`; thresholds and windows in `packages/shared/src/api.ts`.
- `GET /v1/pay?role=&state=` (I5): the latest `market_daily` row for the role, the state, both (dimension
  `role_state`, key `<role>|<STATE>`) or neither; `{role, state, day, salary_p25, salary_p50, salary_p75, salary_n,
  pct_with_salary, open_count, options: {roles, states}}`. Percentiles are null below 5 posted ranges.
- Pay is looked up per posting on Greenhouse. `pay_checked: false` on a posting means that lookup is still
  pending; every `pct_with_salary` is the share of checked open postings, null when none is checked.
- `GET /v1/recent` (I5): `{as_of, opened, closed}`, up to 25 items each, newest first, item
  `{id, title, company_slug, company_name, at, days_open?}`. Written hourly by the dispatch cron into
  `meta.recent_feed`; opened excludes baseline postings.
- Turnstile only on anything that writes (phase 3 watches, a "report a bad board" form).
Rate limit by IP with the existing rate-bucket table.

## 6. Web app (apps/site, Vite + React, served by the Worker via [assets])
Reuse the design system (tokens, light/dark, components, motion, a11y standards from P3-01..03) and the
PR #2 site shell. Pages:
- `/` Market pulse: opened/closed this week, longest-open roles, companies hiring or freezing, % of
  postings in pay-transparency states that list a range, search box.
- `/company/:slug` open roles with days open and repost marks, hiring trend chart, salary ranges by role,
  feed link (labelled "RSS feed"; the file is Atom).
- `/posting/:id` timeline (first seen, edits, reposts, closed) and a link to the real posting.
- `/explore` role × city filters, median range and trend.
- `/about` method: sources, how "closed" and "reposted" are decided, limits of the data. `/privacy`,
  `/terms` (simplified: no payments, no user data unless signed in).
Charts: hand-rolled SVG or one small dependency; accessible (table fallback). Server-rendered meta tags
(title, description, OG) per company page so links preview well; consider pre-rendering top company pages
at rollup time.
Performance budget: Lighthouse ≥ 95 performance and accessibility on home and a company page.

## 7. What to delete and what to keep
Delete (in small commits, tests with them): Stripe and the Pass, plans/quotas/usage meter, the spend
breaker and decode/tailor routes, resume parsing, tailoring, the Chrome extension app (`apps/extension`),
the store/launch docs that no longer apply, Discord report fields about money.
Keep and adapt: monorepo, `packages/shared` (schemas, normalizers, hashing), `packages/ui` tokens, the
Worker app, Hono routing, D1 + migrations tooling, the ATS clients and careers-check code (becomes the
crawler), repost/simhash, rate buckets, crons, the daily report (now crawl health), Google sign-in and
Turnstile (phase 3, only if watches need them), Vitest + Playwright harness, deploy check, `DEPLOY.md`
(rewritten, much shorter).
Keep `guardedModelCall` only if §8 is used; otherwise delete the model client too.

## 8. AI (optional, internal only)
None needed for v1. If used later, only in background jobs, bounded and cached: e.g. Workers AI (free
daily allowance) to normalize messy job titles into a role taxonomy once per new distinct title. Never on
a user request, never per page view. Rules first; AI only where rules clearly fail.

## 9. Phases
- **I0 · Cut** — remove the paid product and the extension, keep the build green, rewrite README and
  CLAUDE.md for the new product. Done when typecheck/test/lint/e2e pass and nothing references Stripe,
  quotas, resumes or the extension.
- **I1 · Ingest** — new schema, seed list, crawler cron, events, crawl runs, limits doc, local backfill
  against a recorded fixture set (no live crawling in tests). Done when a local crawl of fixtures produces
  correct opened/edited/closed/reposted events, and a live dry run of 20 real boards works.
- **I2 · Read API + rollups** — the endpoints in §5 with schemas, caching, rate limits, tests.
- **I3 · Web app** — pages in §6, charts, light/dark, a11y (axe 0 serious), Lighthouse, e2e.
- **I4 · Ship** — deploy to tlda.app (with Matthew: D1 create, secrets, deploy), crawl health in the daily
  report, backups, `/about` method page. Feeds.
- **I5 · Optional** — watches + digest (or feeds only), title taxonomy, more ATS sources.

## 10. Rules that still apply
Zero real-money spend. Cloudflare: never delete a D1 database, Worker or DNS record without asking;
remote D1 and deploy only with Matthew. Secrets only in `.dev.vars` / `wrangler secret`. Tokens-only
styling. LF line endings and valid UTF-8. Small Conventional Commits. No personal data in logs.
