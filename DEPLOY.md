# Deploy (tlda.app)

One Worker serves the web app at `https://tlda.app` and the read API at `https://tlda.app/v1/*`, runs
the hourly crawl dispatch and the daily rollup, and consumes the `tlda-crawl` queue. Everything fits the
Cloudflare free plan (`docs/pivot/LIMITS.md`). **(Matthew)** marks steps only you run. Run commands
from the repo root unless a step says `apps/api`.

## 0. Before you start

- PRs for I2 and I3 are merged into `main`, and `git switch main && git pull` is done.
- `pnpm install`, then `npx wrangler login` **(Matthew)** and check `npx wrangler whoami` shows the
  account that owns the `tlda.app` zone.

## 1. Database and queue (once) **(Matthew)**

From `apps/api`:

```
npx wrangler d1 create tlda
```

Paste the printed `database_id` into `apps/api/wrangler.toml` in place of
`REPLACE_AFTER_wrangler_d1_create` and commit it (`chore(api): production D1 id`; the id is not a
secret).

```
npx wrangler queues create tlda-crawl
npx wrangler d1 migrations apply tlda --remote
```

## 2. Company list (once, and again whenever `data/companies.json` changes) **(Matthew)**

```
pnpm --filter api seed:sql            # writes apps/api/.wrangler/tmp/seed.sql, touches no database
```

From `apps/api`: `npx wrangler d1 execute tlda --remote --file .wrangler/tmp/seed.sql`

The upsert never resets crawl state, so re-running it is safe. It matches rows by `slug` and never deletes:

- **Name or domain changed:** nothing extra to run. The row and its postings stay and get the new label. Pages that
  read the nightly rollup show the old name until the next one (00:30 UTC).
- **Slug changed:** rename the row first, or the seed stops with a `UNIQUE` error on `(ats, board_token)`:
  `npx wrangler d1 execute tlda --remote --command "UPDATE companies SET slug = 'new' WHERE slug = 'old'"`
- **Board changed (`ats` or `board_token`) on a company that was already crawled:** do not. The old board's
  postings would be recorded as closed. Add the right board under a new slug instead.
- **Entry removed:** the row stays and is still crawled. Retire it, which keeps its history:
  `npx wrangler d1 execute tlda --remote --command "UPDATE companies SET retired_at = '2026-12-15T00:00:00.000Z' WHERE slug = 'old'"`
  Retired companies leave the search, the leaderboards and the crawl, but postings still open when a company is
  retired keep counting in the market totals.

One-off for the December 2026 board audit, before re-seeding:
`npx wrangler d1 execute tlda --remote --command "UPDATE companies SET slug = 'zeta' WHERE slug = 'zeta-global' AND board_token = 'zeta'"`

## 3. Secrets **(Matthew)**

From `apps/api`. Wrangler prompts for the value, so it stays out of shell history.

```
npx wrangler secret put IP_HASH_SALT        # required: any long random string
npx wrangler secret put REPORT_WEBHOOK_URL  # optional: a Discord/Slack webhook for the daily crawl-health report
```

Turnstile keys are not needed in v1 (nothing writes).

## 4. Build, check, deploy

```
pnpm -r typecheck && pnpm -r test
pnpm --filter site build
pnpm --filter api snapshot            # saved answers for when D1 is over its daily limit
pnpm --filter api deploy:check        # must print "deploy:check ok"
```

`snapshot` reads the local D1, which must hold a copy of production, and writes into the site build. Skip it
and the deploy goes out without the fallback; rebuilding the site also removes it.

**(Matthew)** From `apps/api`: `npx wrangler deploy`. It binds `tlda.app` (DNS record + certificate),
registers both crons, the queue consumer and the rate limiter.

## 5. Smoke test **(Matthew)**

```
curl -fsS https://tlda.app/v1/health
curl -fsS https://tlda.app/v1/pulse
curl -fsSI https://tlda.app/
```

Then open `https://tlda.app` in light and dark. Until the first rollup the pages show "Not enough data
yet": the crawl starts at the next `:05`, first crawls are capped at 100 boards a day (all 312 take
3–4 days), and the first rollup runs at 00:30 UTC.

## 6. First week: watch the free-tier numbers

- `npx wrangler tail` during a `:05` dispatch: look for `exceededCpu` on queue invocations. If a board
  hits it repeatedly, lower `CRAWL.maxBoardBytes` / `maxBoardJobs` in `packages/shared` and redeploy.
- Cloudflare dashboard → D1 → `tlda` → Metrics: rows read (act at 3 M/day) and rows written
  (act at 80 k/day). Queues → `tlda-crawl`: operations (limit 10 k/day).
- The daily report (if the webhook is set) lists boards ok / failed / too large and skipped rollup days.
- Record the real CPU and row numbers in `docs/pivot/LIMITS.md` ("Measured").
- Lighthouse (mobile) on `/` and one company page: target ≥ 95 performance and accessibility.

## 7. Backups

- D1 Time Travel keeps 7 days of point-in-time restore on the free plan (automatic):
  `npx wrangler d1 time-travel info tlda` / `restore`.
- **(Matthew)** Before any remote migration, and monthly: from `apps/api`,
  `npx wrangler d1 export tlda --remote --output ../../backups/tlda-YYYY-MM-DD.sql` (`backups/` is
  git-ignored; keep copies off the machine).

## 8. Later migrations

Back up (§7), then from `apps/api`: `npx wrangler d1 migrations apply tlda --remote`, then deploy.

## 9. Rollback **(Matthew)**

From `apps/api`: `npx wrangler rollback` (previous version, or pass a version id). This swaps code and
vars only; it does not undo D1 migrations or data. Restore with Time Travel or the export, or ship a
forward-fixing migration.

## Never

Delete the D1 database, the Worker, the queue or DNS records from scripts. No paid plan, no paid APIs.
