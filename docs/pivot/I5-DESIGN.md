# I5 · UI overhaul + leaderboards, pay checker, recent feed

Matthew, 2026-12-14: "it looks so plain… the CTAs are not really up front… the UI is boring."
Decisions (Matthew): **data-journalism** look, **company search** is the main CTA, add
**leaderboards**, a **pay checker** and a **recently opened/closed feed**.

All CLAUDE.md rules still hold: facts not verdicts, tokens only (no raw hex outside tokens.css),
free tier, pages read rollup/meta rows (never scan raw postings per request), axe 0 serious,
44px targets, chart table fallbacks, no third-party origins (fonts self-hosted).

Branch `index/i5-ui`, one PR.

## Part A · API + shared (api-engineer; owns `apps/api`, `packages/shared`)

Contracts first in `packages/shared` (Zod + types), then routes with `app.request()` tests.

1. **Leaderboards** `GET /v1/leaderboards` (TTL_ROLLUP). Computed in the daily rollup into
   `meta.leaderboards` (one JSON value, like `pulse_movers`), so the route reads one row.
   Lists, each top 10, each item `{slug, name, value, n}` plus a short `label` key per list:
   - `most_open`: open_count on the rollup day.
   - `longest_median`: median_days_open, companies with open_count ≥ 5.
   - `most_reposted`: SUM(reposted) last 30 days, > 0 only.
   - `pay_transparency`: pct_with_salary, open_count ≥ 10 (highest first).
   - `fastest_hiring`: net opened − closed last 30 days (reuse movers logic or read it).
   Include `as_of`. Empty lists are fine (early data); the site handles them.
2. **Pay checker**: market pay by **role and state together**. Add a `role_state` dimension to
   `market_daily` (key `"<role>|<STATE>"`). SQLite can't alter a CHECK, so migration `0005`
   rebuilds `market_daily` (copy rows, keep the PK). Extend the rollup `expand()` with the new
   dimension. Endpoint `GET /v1/pay?role=&state=` (both optional; state alone, role alone, both,
   or neither → all): returns `{role, state, day, salary_p25, salary_p50, salary_p75, salary_n,
   pct_with_salary, open_count}` from the latest `market_daily` row, `null` values when n < 5,
   plus `options: {roles: string[], states: string[]}` listing keys that have any rows
   (so the site can build its pickers). Keep `/v1/explore` behaviour unchanged.
   Measure the extra rows written per rollup in LIMITS.md (expect a few hundred a day).
3. **Recent feed** `GET /v1/recent` (TTL_LIVE): `{as_of, opened: Item[], closed: Item[]}`,
   up to 25 each, newest first. Item: `{id, title, company_slug, company_name, at, days_open?}`.
   Opened excludes baseline postings. Do **not** query postings per request: the hourly dispatch
   cron writes `meta.recent_feed` after dispatching. Add only the indexes it needs and say what each
   costs in writes (an index on a column that never changes after insert costs one write per insert).
   Count rows read per hour in LIMITS.md; keep it small (index seeks with LIMIT, not scans).
4. Update `docs/pivot/LIMITS.md` and `INDEX-SPEC.md` §API with the three endpoints.

## Part B · Visual overhaul (ui-engineer; owns `apps/site`, `packages/ui`, `docs/DESIGN.md`)

Do not edit `packages/shared` or `apps/api`. Build the look on the **existing** pages first; the
new features are wired in a second pass once Part A lands.

**Look: data journalism.** Think a newspaper's data desk: confident, editorial, readable.
- **Type:** a self-hosted serif display face for headlines and big numbers (e.g. Source Serif 4 or
  Fraunces, woff2 via `@fontsource`, latin subset, 1–2 weights), Inter for body, JetBrains Mono for
  tabular figures. Big type scale: hero 56–72px desktop, 36–40px mobile.
- **Color:** light theme is the lead: warm paper background, near-black ink, one vivid accent
  (e.g. vermilion) for the key number and CTAs, one secondary for chart series, muted grid lines.
  Dark theme stays and gets the same hierarchy. Define everything as tokens in `tokens.css`
  (+ preset); keep contrast AA and update `docs/design/contrast.md`.
- **Layout:** a story, not a dashboard. Kicker labels (small caps), headline sentences that put the
  number inside the sentence ("Tech roles stay open a median of **48 days**"), generous whitespace,
  a 12-col grid with a narrow reading column and wide chart breakouts, hairline rules between sections.
- **Charts:** annotated: label the latest value directly on the line, call out the max, no legends
  when direct labels work, light gridlines. Keep table fallbacks.

**Home page order:**
1. Hero: kicker "JOB MARKET INDEX", headline sentence with the live median, one-line dek, then a
   **big company search** (the main CTA): large input with typeahead from `/v1/companies?q=`
   (debounced, keyboard nav, combobox ARIA), and "popular" chips (the top companies by open roles).
2. Key-number strip: 3–4 big serif numbers with one-line captions (open roles, median days open,
   median posted pay, % listing pay), each linking somewhere.
3. "Longest open" as a ranked, visual list (bar showing days, company, title).
4. Slots for: recent feed, leaderboards teaser, pay checker teaser (Part B2).
5. Method footer note linking About.

Restyle Company, Posting, Explore, About, Privacy, Terms, NotFound and the header/footer to match:
the header gets a compact search too and clear nav (Explore, Leaderboards, Pay, How it works).
Empty states ("Not enough data yet") get a proper designed treatment, not plain text.

**Part B2 (after Part A):** `/leaderboards` page (tabbed or stacked ranked lists, each item a bar),
`/pay` page (role + state pickers from `options`, big p25/p50/p75 range visual, n shown, "fewer than
5 posted ranges" state), recent feed on Home (two columns: opened / closed, relative times), and
teasers on Home linking to both pages. Add routes to nav and e2e.

## Done when

- typecheck, test, lint pass; `pnpm e2e` passes with new pages covered; axe 0 serious on every page
  in both themes at 360 and 1280; Lighthouse mobile local ≥ 90 perf / 100 a11y on `/` and a company.
- No raw hex outside tokens.css. Main JS stays under ~70 KB gzip.
- QA agent verifies Parts A and B independently.
