# tl;da — Job Market Index

**Too long; didn't apply.** A free, public index of tech job postings at [tlda.app](https://tlda.app).

Every day a Cloudflare Worker reads the public job-board APIs of Greenhouse, Lever and Ashby for a
curated list of companies and records what changed. Over time that shows facts job seekers can't get
anywhere else:

- how long each posting has been open,
- which roles were taken down and posted again,
- which companies are opening roles and which are slowing down,
- which postings list pay, and what ranges they list.

The site states what was observed ("open 143 days, reposted 4 times"). It never guesses whether a job is
"real".

## How it works

```
cron (hourly) ──► queue: one message per company ──► consumer: fetch one board,
                                                      diff against D1, write events
cron (nightly) ─► rollups in SQL (company_daily, market_daily)
browser ───────► Worker: static site + read-only /v1 API (edge-cached)
```

Built to run on Cloudflare's free tier: the 10 ms CPU and 50-subrequest limits per invocation shape the
crawler (one board per invocation), and D1's 100k daily row writes shape the schema (writes scale with
change, not with inventory). The numbers are in [docs/pivot/LIMITS.md](docs/pivot/LIMITS.md).

Stack: TypeScript, pnpm workspaces, Hono, D1 (SQLite) + Drizzle, Cloudflare Queues and Cron Triggers,
Zod contracts shared by API and site, Vite + React, Vitest, Playwright + axe.

## Run it locally

Prerequisites: Node 22+, pnpm 9.

```sh
pnpm install
pnpm --filter api db:migrate      # local D1 only
pnpm --filter api dev             # builds the site, serves both on http://localhost:8787
```

Checks:

```sh
pnpm -r typecheck && pnpm -r test && pnpm lint && pnpm e2e
```

Tests never touch the network: crawler tests run against recorded board fixtures.

### Windows notes

- A closed terminal can leave `workerd.exe` on port 8787: `netstat -ano | findstr :8787`, then
  `taskkill /PID <pid> /F /T`.
- `EBUSY` on `db:reset` means a running `wrangler dev` holds the local database; stop it first.

## Docs

- [docs/pivot/INDEX-SPEC.md](docs/pivot/INDEX-SPEC.md): product spec and phases
- [docs/pivot/LIMITS.md](docs/pivot/LIMITS.md): free-tier limits and crawl sizing
- [docs/PROGRESS.md](docs/PROGRESS.md): status
- [DEPLOY.md](DEPLOY.md): deploying to tlda.app

## Costs

$0 beyond the domain: Cloudflare Workers, D1, Queues and Cron Triggers on the free plan. No paid APIs,
no AI calls.
