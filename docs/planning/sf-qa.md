# Stack fit QA (SF-15)

Date: 2026-12-21. Branch `feat/stack-fit`, verified from scratch by a QA agent that did not write the code.
Approved departures, not counted as failures: the "asks" display mode (R11 decision), the local backfill
(SF-10B) with the Worker skipping large boards, and the dev fetch proxy.

## Verdict

**Ready to release on the code, with two follow-ups and the usual human gates.** No requirement failed. Two
small defects were fixed (below). Gates that are not QA's to clear: SF-00 terms decision, production backfill
and deploy (Matthew).

## Baseline commands

| Command | Result |
|---|---|
| `pnpm install --frozen-lockfile` | up to date |
| `pnpm -r typecheck` | 0 errors, 4 projects |
| `pnpm -r test` | shared 563, api 394, site 215, ui 5 (1 pre-existing skip). No `.only` anywhere; the only `skip` hits are words in test names |
| `pnpm lint` | eslint and prettier clean |
| `pnpm e2e` | 163 passed (includes `fit.spec.ts`, axe on every page, 44px targets) |

## R1 to R11

| Req | Result | Evidence |
|---|---|---|
| R1 vocabulary | PASS | 110 `slug:` entries, 108 skills. `skills.test.ts`: every alias has a positive test, every skill with a context rule has a negative sample, whole-token matching, unique aliases, `.NET` covers ASP.NET and C# is separate. |
| R2 extraction | PASS | `extract.test.ts` (400 lines) covers headings, one-of lists, blurbs, negation, ambiguous words, title skills. Pure function in `packages/shared`. |
| R3 tagged roles | PASS | `ROLE_SQL` is built from `ROLE_FAMILIES` / `isTaggedRole`, so it cannot drift. Local run: `mobile` role present and eligible. The 18,106 figure is a production count, not reproducible locally. |
| R4 tag rounds | PASS | Migration 0006 adds `skills` and `skills_version`, no index. 18 tests in `crawl/tag.test.ts` incl. fixtures for all three boards, unchanged posting writes no row, failed fetch keeps old tags and closes nothing, 429 stops the chain, budget and message caps, 0 cap while a board waits for its first crawl, `skipped_large`, report counts. Live local run below confirms. |
| R5 index | PASS (size unmeasured) | `fit-index.test.ts`: parts within the limit, remote and onsite apart, unchanged build writes no row, cold request reads under 10 rows, Worker returns the stored JSON string without parsing (`apps/api/src/read/fit.ts`), cached like other rollups (`Cache-Control: public, max-age=300, s-maxage=3600`, `x-cache: hit` seen). Real size and the 500 KB compressed check need production data. |
| R6 matching | PASS | Shared pure function, `fit.test.ts` (299 lines). Used by the site. |
| R7 remote and country | PASS | `country.test.ts` (136 lines); e2e "remote only shows the country control and applies it; remote off ignores it". Live: `remote=1&country=us` cut 24 results to 3. Location normalization untouched. |
| R8 page | PASS | e2e: search, reload of its URL, empty result with what to loosen, failed index with retry, unknown slugs named, count announced. Live check in section 3. |
| R9 new since last visit | PASS | e2e: first visit marks nothing, return visit marks, baseline postings never new, blocked storage works. `newSince.test.ts` 165 lines. |
| R10 home, method, privacy | PASS | Home links to a prefilled search (e2e). `/about` has the Stack fit section: rules, vocabulary of 108, precision 94.2, recall 96.0, asks vs nice 91.2, years 97.0, any-of 74.8, "AI-labelled ... not human-reviewed", not-covered list (other systems, large boards, description-only edits). `/privacy` mentions the last-visit storage and that the address reaches Cloudflare. Page text never says "hand-labelled". Known misses are summarised in `sf-accuracy.md`, not on the page. |
| R11 accuracy gate | PASS under "asks" | Round 2 on a fresh set: precision 94.2, recall 96.0, asks vs nice 91.2, years 97.0 (all at least 90); three-way 74.8 (below 90, disclosed on the method page). `FIT_INDEX_MODE = "asks"`; manifest `mode` is `asks` in the live build. The `/fit` page never prints "required" (checked on rendered text). Label files are git-ignored. Scores come from `docs/planning/sf-accuracy.md` and were not re-scored by QA (labels are local only). |

## 2. End to end on local D1

1. `pnpm --filter api db:reset`: migrations 0001 to 0007 applied.
2. `pnpm --filter api seed:load`: 1,002 companies. Then all but six fixture companies were retired locally.
3. A mock ATS (Node, serves `apps/api/test/fixtures/boards/*` at `ATS_BASE_URL_OVERRIDE`) and `wrangler dev --test-scheduled`.
4. Dispatch cron: six boards crawled, 215 postings. `meta.tag_budget` cap was **0** (boards awaiting first crawl), nothing tagged.
5. More dispatch runs: cap became 6000; tag rounds ran; 39 postings reached `skills_version = 2`.
6. Daily cron `30 0 * * *`: built `fit_index_parts` (manifest 191 bytes, `remote-1`, `onsite-1`).
7. `GET /v1/fit/index` and `/v1/fit/index/remote-1` and `/onsite-1`: all parse with `FitIndexManifestSchema` and `FitIndexPartSchema` from `@tlda/shared`; manifest counts and byte sizes equal the real bodies (1836 and 11703 bytes); `/v1/fit/index/nope` is 404.

Limits of this run, stated plainly: the recorded fixtures carry descriptions only for Lever boards, and the mock has
detail pages for a few Greenhouse jobs, so the other Greenhouse postings stayed pending and Ashby ones tagged empty.
To exercise the page, I wrote synthetic skills (`typescript`, `react`, `nodejs`, `python`) straight into local
`postings.skills` for open software, data, mobile and infra rows, then re-ran the daily cron. These are local-only
and not committed. Clock-offset testing did not take effect in this setup; the day-0 cap of 0 and the later cap of
6000 were still both observed.

## 3. Site against the local API

Vite dev (port 5173, proxy to 8787) and the Worker-served build, opened with Playwright and the bundled Chromium:
`/fit?skills=typescript,react,nodejs&min=2` showed "24 open postings with at least 2 of your skills", with
"Yours", "Also asks for" and "Nice to have" on each card, "Last checked Dec 21, 2026", a link to the company board and one to tl;da.
Regex over the rendered page text: `required` absent, `ghost|fake` absent. `min=9` shows "No open postings match. Lower the minimum."

## 4. Lighthouse on `/fit` (Lighthouse 12.8.2, production build served by the Worker)

| Form factor | Performance | Accessibility | Best practices |
|---|---|---|---|
| Mobile | 99 | 96 | 100 |
| Desktop | 100 | 100 | 100 |

Both at least 95. Not a clean 100 on mobile: see follow-up 1.

## 5. Rules

| Rule | Result |
|---|---|
| Facts, not verdicts | PASS. No "ghost" or "fake" in the branch diff apart from test helper names (`fakeFetch`, `fakeQueue`). |
| Tokens, no raw hex | PASS with one note. The only literals in new site CSS are `#000` and `#0000` in a `mask` gradient (`styles.css` lines 394 to 398), which carry alpha, not colour. |
| Secrets | PASS. No secret-like literals in the diff; `.dev.vars` is ignored and was removed after QA. |
| No posting text committed | PASS. `apps/api/scripts/.fit-labels/` and `.fit-backfill/` are git-ignored and `git ls-files` lists none. The history only shows the path in code and docs. |
| LF endings, UTF-8 | **FAIL, fixed.** `packages/shared/src/extract.ts`, `skillMatch.ts` and `skills.ts` were committed with CRLF. Converted to LF in commit 16160ef (whitespace only; `git diff --ignore-cr-at-eol` is empty). All branch files are valid UTF-8. |
| Test name | **Fixed.** `skills.test.ts` said "is version 1" while asserting `SKILLS_VERSION` is 2. Commit 4a9ee8e. |

## 6. Contract changes in `packages/shared` since `main`

For the PR summary. All additive; nothing existing was changed or removed.

- `src/crawl.ts`: new `CRAWL` constants `tagRowsPerDay`, `tagMessagesPerDay`, `tagCpuBudgetMs`, `tagMsPerPosting`, `tagPostingsPerRoundMax`, `tagGreenhousePerRound`, `tagMaxListBytes`, `tagTextChars`, `maxTagRounds`; `CrawlMessageSchema` gains optional `tag`.
- `src/index.ts`: now exports `skills`, `fitSchemas`, `country`, `fit`, `extract`.
- New files: `skills.ts` (vocabulary, `SKILLS_VERSION = 2`), `fitSchemas.ts` (`FitSkillsSchema`, `FitPaySchema`, `FitCountrySchema`, `FitEntrySchema`, `FitCompanySchema`, `FitIndexPartSchema`, `FitIndexManifestSchema`), `country.ts`, `fit.ts` (matching, `FIT_INDEX_MODE = "asks"`), `extract.ts`, `skillMatch.ts`.
- `src/api.ts` and the other existing contract files are untouched.
- Other contract-adjacent: migrations 0006 and 0007 (new, 0001 to 0005 not edited), `apps/api/src/db/schema.ts`. Docs: `docs/pivot/LIMITS.md` (spike numbers added).

## Follow-ups for Matthew (none block the code)

1. **axe false positive on long result lists.** With real-size data (24 cards) on a 390px light viewport, axe and Lighthouse report `color-contrast` serious on the last, off-screen card: it reads the footer band as the background because cards use `content-visibility: auto` (`.pc.rel`). After scrolling the card into view, axe reports 0. The e2e mock has too few cards to hit it. Real contrast is fine, but a strict "axe 0 serious" run on a live page can fail and it holds mobile accessibility at 96. Suggest dropping `content-visibility` for `.fit-card` or giving it a solid background; this is a CSS choice, so it was not changed.
2. **Method page wording.** `/about` still says "A skill shown as required may be one option of several", and "skills the posting requires". The page for results never says "required", but the method text does when it describes the 74.8% split. Consider rewording to match the asks mode. Not a spec breach (the decision covers the results page).
3. **Not measured here:** the real index size and compressed download (R5 target 500 KB), CPU per round on production boards (spec section 6, only the SF-01 spike exists), and the production tagged share (success measure, one week after release).
4. SF-00 (terms) and the production backfill and deploy remain with Matthew.
