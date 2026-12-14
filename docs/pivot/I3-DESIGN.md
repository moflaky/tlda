# I3 · Web app — design decisions

Orchestrator decisions (2026-12-13) refining INDEX-SPEC §6. The API contract is I2 (`packages/shared`
read-API schemas); the design system is `packages/ui` (tokens, preset) and `docs/DESIGN.md` rules.

## Structure

- Keep the existing hand-rolled router in `apps/site/src/routes.ts`; add `company` (`/company/:slug`),
  `posting` (`/posting/:id`), `explore` (`/explore`), `about` (`/about`). Route-level code splitting
  (`React.lazy`) for everything except home.
- Data: a tiny `useApi(path)` hook (fetch, abort on unmount, in-memory cache per session). Types come
  from `@tlda/shared` with **`import type` only** (no zod in the bundle). No client-side state library.
- Same origin: the site calls `/v1/...` relatively. Dev: Vite proxy to `http://localhost:8787`.

## Pages (facts, never verdicts)

- `/` Market pulse: headline numbers (open now, opened / closed this week), "Longest-open roles" list
  (title, company, days open, repost count), "Hiring" and "Slowing" company lists (30-day net), share of
  postings in pay-transparency states that list a range, company search box (debounced, `/v1/companies?q=`),
  links to explore and about. "Data as of {rollup_day}" line.
- `/company/:slug`: header (name, domain, ATS, tracked since), open roles table (title, location, days
  open, reposted N×, pay range if listed) with "show closed" toggle and cursor "Load more", hiring trend
  chart (open count line + opened/closed bars, last 90 days), pay by role table, Atom feed link
  (`<link rel="alternate" type="application/atom+xml">` too).
- `/posting/:id`: title, company, location, pay, link out to the real posting (`rel="noopener"`),
  timeline of events (first seen, edits with changed field names, repost links to previous ids, closed,
  reopened). Baseline postings say "Already open when tracking began on {date}; listed by the company
  on {posted_at}" instead of a first-seen claim.
- `/explore`: one filter at a time (role select, state select, remote toggle) per the API; trend chart
  of open count and median days open (180 days), current pay p25/p50/p75 with n, or "Fewer than 5
  postings with pay listed" when null.
- `/about`: method in plain language: sources (three public ATS APIs, list of companies from
  `data/companies.json`, how to suggest one: GitHub issue link), crawl cadence, how "closed" (missing
  from 2 consecutive successful checks), "reposted" (same title + location, new id, old one gone ≤ 90
  days), "days open" and baseline are decided, how pay is read (structured first, else text rules;
  US-format amounts; annualized), what is excluded (boards too large for the free tier, non-US pay
  formats), and that nothing here judges whether a job is genuine.
- `/privacy`, `/terms`: short final text: no accounts, no cookies, no tracking, no ads;
  server logs are Cloudflare's standard; IPs are hashed for rate limiting and never stored; data comes
  from public job-board APIs; no warranty; contact via GitHub. Governing law New York (Matthew's earlier
  choice). Keep "Last updated 2026-12-13".

## Charts

Hand-rolled SVG components in `apps/site/src/charts/` (line, bars), no dependency. Each chart has a
`<figure>` with a visible caption and a data table fallback (`<details><summary>Show data</summary>`).
Colors only from tokens; works in light and dark; respects `prefers-reduced-motion`.

## Share previews (server side, small API change)

The Worker serves `/company/*` and `/posting/*` HTML through `HTMLRewriter` over the built
`index.html` (assets binding), setting `<title>`, meta description and OG tags from cached data
(e.g. "Acme: 42 open roles, median 31 days open · tl;da"). Add those two patterns to
`run_worker_first`. Cached with the same rv key. If the lookup fails, serve the plain index.html.

## States

Every data view has loading (skeleton with fixed height, no layout shift), empty ("Not enough data yet:
tracking began {date}"), error (retry button), and offline text. 404 for unknown slug/id uses the
NotFound page with a link home.

## Quality bar

- axe: 0 serious/critical on every page in light and dark, 360 px and 1280 px.
- Lighthouse mobile ≥ 95 performance and accessibility on `/` and a company page (Matthew runs the
  final Lighthouse after deploy; locally measure with the Playwright build if available, else note it).
- Tokens-only styling, 44 px targets, visible focus, real links/buttons, `lang`, landmarks, one h1.
- e2e (Playwright) with API responses intercepted from fixture JSON that is validated against the
  shared schemas in a unit test (so fixtures can't drift from the contract). Cover every page, search,
  load more, show closed, explore filter change, 404, error + retry.
- Copy check test: no "fake", "real", "ghost", "scam" anywhere in built HTML/JS strings.
