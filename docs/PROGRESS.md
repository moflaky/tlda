# Progress: Job Market Index

Source of truth for resuming. Updated after every phase. Spec: `docs/pivot/INDEX-SPEC.md`.
The paid-extension log (Phases 1–3, P1-01 … P3-04) is in git history before commit 1a33dea.

Orchestrator: Claude (Opus). Builders and QA: subagents (Sonnet/Haiku). One branch + PR per phase.

## Phases

| Phase | Branch / PR | Status | QA |
|---|---|---|---|
| I0 · Cut | `index/i0-cut`, PR #4 | Merged | PASS (qa-engineer, 2026-12-13): typecheck, api 113 / shared 18 / site 16 / ui 5 tests, lint, site e2e 14/14, migration 0002 on fresh local D1 |
| I1 · Ingest | `index/i1-ingest`, PR #5 | Merged | PASS (qa-engineer, 2026-12-13) + 4 findings fixed: api 174 / shared 104 tests, lint, e2e 14/14, 0003 on fresh local D1, seed:load 312 idempotent |
| I2 · Read API + rollups | `index/i2-api`, PR #6 | Merged | PASS (qa-engineer, 2026-12-13) + 4 findings fixed: api 234 / shared 205 tests, lint, e2e 14/14 |
| I3 · Web app | `index/i3-web`, PR #7 | Merged | PASS (qa-engineer, 2026-12-14): site 85 / api 249 tests, e2e 77, axe 0 serious on 15 pages light+dark 360/1280, Lighthouse mobile local: `/` 98/100, company 97/100 |
| I4 · Ship | `chore/i4-deploy`, PR #8 | Live at tlda.app (2026-12-14) | Smoke test: `/v1/health`, `/v1/pulse`, `/`, `/company/stripe` all 200 |

## I0 · Cut (2026-12-13)

- Removed: `apps/extension`, Stripe/Pass, plans/quotas/spend, decode/tailor/demo/tracker/account
  routes, model client + `guardedModelCall`, prompts, Google sign-in/JWT, crowd stats, ghost-risk
  scoring, old specs (SPEC, PROMPTS, ROADMAP, phases, RELEASE, KICKOFF, docs/design except
  contrast.md), Stripe + chrome-devtools MCP servers.
- Migration `0002_drop_paid.sql` drops 12 paid/user tables; keeps `rate_buckets`, `jobs`,
  `job_sightings`, `company_boards`, `careers_checks` (I1 replaces the last four).
- Kept: ATS clients (`careers/`), normalizers + simhash (`jobs/`), `lib/rateLimit.ts` (60/min,
  600/h per IP), `lib/turnstile.ts`, cron scaffolding (`careers/cron.ts` is a stub until I1),
  `/v1/health`, site shell with a placeholder landing and interim privacy/terms.
- `wrangler.toml`: only the `tlda.app` custom domain (API at `tlda.app/v1`); `ALLOW_DEV_CLOCK`
  replaces `ALLOW_DEV_AUTH`; secrets left: IP_HASH_SALT, TURNSTILE_*, REPORT_WEBHOOK_URL.
- Docs: new README, CLAUDE.md, interim DEPLOY.md, `docs/pivot/LIMITS.md`.

## I1 · Ingest (2026-12-13)

- Migration 0003: `companies`, `postings`, `posting_events`, `crawl_runs` (old careers/job tables dropped).
- `data/companies.json`: 312 verified boards (Greenhouse 188, Ashby 101, Lever 23).
- `src/crawl/`: hourly dispatch cron → Queue `tlda-crawl` → consumer crawls one board; pure diff engine
  (opened, edited, closed after 2 successful misses, reopened, reposted incl. same-crawl swaps), empty-
  board guard, Greenhouse pay detail fetches (≤ 30/run), rules salary parser in shared.
- Caps from the live 20-board dry run: 1.5 MB / 500 jobs per board (`too_large` otherwise; spacex,
  openai, cohere today, est. 25–35 of 312), 100 first crawls/day (bootstrap 3–4 days).
- Scripts: `seed:load` (local), `fixtures:record`, `crawl:dry` (live, manual).
- Follow-ups (LIMITS.md): chunked processing for too_large boards; re-measure CPU on Workers in I4.

## I2 · Read API + rollups (2026-12-13)

- Migration 0004: `postings.role/city/state` (rules `roleFamily` in shared), `company_daily`,
  `market_daily` (dimensions all/role/state/remote), `meta`; `rate_buckets` dropped.
- Daily cron `30 0 * * *`: rollup (in D1 SQL, 7-day catch-up, skipped ranges reported) → purge → crawl
  health report. Crons used: 2 of 5.
- `/v1` pulse, companies (+search, detail, postings), postings/:id, explore, Atom feed per company;
  Zod schemas in shared; Cache API keyed by rollup day; Workers Rate Limiting binding on cache misses
  (no D1 writes).
- Measured: rollup ~1.74 M rows read/day at 47 k open postings, flat against closed history; ceiling
  ~120 k open postings (LIMITS.md). Also fixed: `routes` sat inside `[assets]`, so the tlda.app domain
  would never have applied.

## I3 · Web app (2026-12-14)

- `apps/site`: home pulse, `/company/:slug` (open/closed roles, hiring trend, pay by role, Atom link),
  `/posting/:id` (timeline, repost chain, baseline copy), `/explore` (role/state/remote, URL-kept),
  `/about` (method), final `/privacy` and `/terms` (no accounts, no cookies, New York law).
- Hand-rolled SVG charts with captions and data-table fallbacks; type-only shared imports (no zod in
  the bundle, main JS 51.5 KB gzip); route-level code splitting; local fonts; no third-party origins.
- Worker share previews: per-company/posting `<title>` and OG tags in the HTML, 404 for unknown ids.
- Contract: `baseline`, `repost_count` (pulse), `tracked_since` (company detail).
- `seed:sql` for production seeding; final `DEPLOY.md`.

## I4 · Ship (2026-12-14)

- D1 `tlda` created (ENAM), migrations 0001–0004 applied remotely, 312 companies seeded
  (Greenhouse 188, Ashby 101, Lever 23). Queue `tlda-crawl` created.
- Worker `tlda-api` deployed by Matthew with the `tlda.app` custom domain; secret `IP_HASH_SALT` set.
  `REPORT_WEBHOOK_URL` not set (optional).
- Data appears after the first rollup at 00:30 UTC; full board coverage takes 3–4 days.

## Board audit (2026-12-15)

- `scripts/discover/audit.mjs` read all 999 boards once and scored whether each belongs to the listed domain. Six were
  a namesake's, all from the original 312: neon, safe, runway, wise, current, zeta-global. They now carry the real
  owner's name and domain, and the boards of Runway ML, Current (fintech) and Zeta Global were added (1,002 entries).
- Waiting on Matthew: one slug rename, then the seed (`DEPLOY.md` section 2).

## Decisions

- 2026-12-13 · Google sign-in removed in I0 (v1 has no accounts; feeds instead of email digests).
  Restore from git (before 699ecec) if I5 watches need it.
- 2026-12-13 · Free tier allows 10 ms CPU and 50 external subrequests per invocation, so the crawler
  is cron → Queue (one message per company) → consumer crawls one board. See LIMITS.md, I1-DESIGN.md.
- 2026-12-13 · Repost = same company, same normalized title + location, new ATS id, previous closed
  ≤ 90 days. No simhash in v1 (descriptions mostly not fetched). Descriptions are never stored.
- 2026-12-13 · Baseline postings (present on a board's first crawl) get no `opened` event and are
  excluded from days-open medians.
- 2026-12-13 · PR #3 (legal pages for the paid product) closed with Matthew's OK.

## Waiting on Matthew

- Decide whether to make the GitHub repo public (portfolio; the site's "Contact on GitHub" link
  points at `moflaky/tlda` issues and 404s for visitors while the repo is private). Constant:
  `apps/site/src/links.ts`.

- Merge PR #8 (production D1 `database_id` in `wrangler.toml`).
- First week: watch the `tlda-api` Worker logs for exceeded-CPU errors and D1 rows read/written
  (`DEPLOY.md` §6); re-measure CPU and update LIMITS.md.
- Optional: `apps/api/.dev.vars` still holds old Anthropic/Stripe/Google secrets; nothing reads them now.
  Delete those lines and revoke the keys at each provider.
- Optional: delete the stray `G:\tmp_dev.log` from an earlier session.
