# tl;da — agent instructions

tl;da (too long; didn't apply) is a free, public **Job Market Index** at tlda.app. A Cloudflare Worker
crawls the public job-board APIs of Greenhouse, Lever and Ashby, tracks every posting over time, and
the site shows facts nobody else publishes: how long postings stay open, which are reposted, which
companies are hiring or slowing down, and what pay ranges postings list. It is a portfolio piece that
costs nothing to run beyond the domain.

Read these before writing code:

1. `docs/pivot/INDEX-SPEC.md`: the product, data model, jobs, API, pages and phases. Source of truth.
2. `docs/pivot/LIMITS.md`: Cloudflare free-tier limits and how the crawler is sized to them.
3. `docs/PROGRESS.md`: what is done, in progress and waiting on Matthew.
4. `docs/DESIGN.md`: tokens, components, motion and accessibility rules (its screens describe the
   retired extension; the system still applies to `apps/site`).

## Repo layout

```
apps/
  api/          Cloudflare Worker (Hono + Drizzle + D1): crawler crons/queue, rollups, read API.
                Also serves the apps/site build as static assets.
  site/         Public web app (Vite + React)
packages/
  shared/       Zod schemas, TS types, constants. Imported by api + site.
  ui/           tokens.css + Tailwind preset
data/           companies.json seed list (from phase I1)
docs/
```

## Commands

```
pnpm install
pnpm -r typecheck
pnpm -r test
pnpm lint
pnpm e2e                         # site e2e (Playwright, axe)
pnpm --filter api dev            # wrangler dev, local D1, http://localhost:8787
pnpm --filter api db:migrate     # wrangler d1 migrations apply tlda --local
```

## Tools

See `docs/CONNECTORS.md`. CLIs: `wrangler`, `gh`, `pnpm`. Cloudflare docs MCP for limits and APIs.
- Cloudflare: never delete a D1 database, Worker or DNS record. No `--remote` D1 command and no
  deploy without Matthew.
- If a step needs a human, stop and list exactly what to do and which value to paste where.

## Rules

- **Zero spend.** Cloudflare free tier only (see LIMITS.md). No paid APIs. No AI in the product path.
- **Facts, not verdicts.** Never label a posting "fake", "real" or "ghost" in code, copy or API fields.
  Say what was observed: "open 143 days", "reposted 4 times".
- **Public ATS APIs only.** Greenhouse, Lever, Ashby public job-board endpoints. Generic User-Agent
  (no personal email), bounded concurrency, back off on 429/5xx. No scraping of other sites.
- **No live crawling in tests.** Tests use recorded fixtures. Live dry runs are manual and small.
- **A failed crawl never closes a posting.** Closing needs 2 consecutive successful crawls without it.
- **Contracts first.** Request/response shapes and constants come from `packages/shared`. Never
  redefine a type locally; change it in shared and note it in the PR summary.
- **Writes scale with change.** Don't write rows for unchanged postings; aggregate in SQL; pages read
  rollup tables, never raw postings per request.
- **Money is integer minor units** per year, with the original period kept. No floats for money.
- **No personal data in logs.** v1 has no user accounts.
- **Secrets** live in `.dev.vars` locally and `wrangler secret` in prod. Never print them.
- **Styling** uses tokens from `packages/ui/tokens.css` via the Tailwind preset. No raw hex.
- **Accessibility:** real `<button>`/`<a>`, `aria-label` on icon-only buttons, 44px touch targets,
  visible focus ring, chart table fallbacks, axe 0 serious.
- LF line endings and valid UTF-8. Small Conventional Commits.

## Definition of done (every task)

- The phase's "done when" in INDEX-SPEC.md §9 passes.
- `pnpm -r typecheck`, `pnpm -r test` and `pnpm lint` pass; `pnpm e2e` when the site changed.
- New logic has Vitest unit tests. Worker routes are tested with Hono's `app.request()`.
- A separate QA agent verifies the phase before it is committed as done.
- Summary lists: what changed, how to try it, anything deferred.
