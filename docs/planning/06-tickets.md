# tl;da Stack fit: agent-ready tickets

Date: 2026-12-21. Replaces the sprint plan. Source of truth: `04-spec.md` (R1–R11, §8 slices).
Each ticket is self-contained: an agent can start from the ticket, the files it names, and `CLAUDE.md`.

## How to run these

- **One ticket, one agent, one worktree, one PR.** Agent types are the ones in `.claude/agents/`.
  The model column overrides the agent's default (`sonnet`) where a cheaper one is enough.
- Every agent reads `CLAUDE.md` and the spec sections its ticket names before writing code.
- Every code ticket ends with `pnpm -r typecheck`, `pnpm -r test` and `pnpm lint` passing, plus
  `pnpm e2e` when `apps/site` changed. New logic gets Vitest tests. Routes are tested with
  `app.request()`.
- New files in `packages/shared/src/` each add one `export * from "./<file>"` line to
  `packages/shared/src/index.ts`. That is the only shared file several tickets touch, and the merge is
  one line each.
- **Ops are agent work** (Matthew, 2026-12-21): agents may deploy, run remote D1 migrations and
  queries, and fetch from the public Greenhouse, Lever and Ashby APIs. Rules for every such step:
  - Run tests, lint and `pnpm --filter api deploy:check` before any deploy.
  - Before each remote migration, take a backup with `wrangler d1 export tlda --remote --output backups/<date>-pre-<migration>.sql`
    (`backups/` is git-ignored).
  - Remote SQL is read-only unless the ticket says it writes, and every write is capped by a row budget.
  - Live fetches use the crawler's generic User-Agent, at most 4 at a time, and back off on 429 and 5xx.
  - Never delete or recreate a D1 database, Worker, queue or DNS record. Never print secrets.
  - The PR summary lists every remote command that ran and its row counts.
- **Gates** (⛔) stop the chain until their result is in. Do not start the tickets behind a gate early.

## Model choice

| Model | Used for |
|---|---|
| Haiku | Data entry with tests, small pure functions with a fully specified contract, copy, research reads, first-pass labelling |
| Sonnet | Crawler and queue changes, SQL and index build, the `/fit` page, extraction rules, adjudication, QA |
| Opus | Not needed. Use it only if a Sonnet ticket fails its acceptance twice |

## Waves

| Wave | Tickets (parallel inside a wave) | Gate after |
|---|---|---|
| 1 | SF-00, SF-01, SF-02, SF-03, SF-07, SF-09 | ⛔ SF-01 (CPU) |
| 2 | SF-04A, SF-04B, SF-05, SF-08 | — |
| 3 | SF-04C, then SF-06 | ⛔ SF-06 (accuracy) |
| 4 | SF-10, then SF-10B; SF-11, SF-12, SF-13 | — |
| 5 | SF-14, then SF-15 (QA), then SF-16 (release) | ⛔ SF-00 (terms) before release |

```
SF-02 vocab ──┬─> SF-05 extract ──┐
SF-03 sample ─┼─> SF-04A/B label ─> SF-04C adjudicate ─> SF-06 score ⛔ ─> SF-10 tag rounds ─> SF-11 index+API
              └───────────────────┘                                                              │
SF-09 contracts ─> SF-08 match ─> SF-12 /fit page (against a mock index) <──────────────────────┘
SF-07 country ───────────────────┘          └─> SF-13 new since last visit
SF-01 spike ⛔ ─────────────────────────────────────────> SF-10
SF-00 terms ⛔ ──────────────────────────────────────────────────────────> SF-16 release
SF-10 deployed ─> SF-10B local backfill ─────────────────────────────────> SF-16
SF-06 scores ─> SF-14 home, method, privacy ─> SF-15 QA ─> SF-16 release
```

---

## SF-00 · Check job-board terms for storing derived tags

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| general-purpose | Haiku | — | §10 open question 2 |

**Task.** Read the public terms, API docs and developer policies of the Greenhouse Job Board API, the
Lever Postings API and the Ashby public job board API. Answer for each: may a third party store
derived data (skill tags, years asked) computed from posting descriptions, and show it publicly with a
link back? Quote the governing clause (under 15 words each) with its URL.

**Write** `docs/planning/sf-terms.md`: a table of provider, answer (allowed / silent / forbidden /
unclear), clause, URL, date read.

**Done when** all three providers have an answer with a source, and anything "unclear" or "forbidden" is
listed as a decision for Matthew. No code.

---

## SF-01 · Spike: CPU cost of a tag round ⛔

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| data-engineer | Sonnet | — | R4, §6 CPU risk, §8 slice 0 |

**Read** `docs/pivot/LIMITS.md`, `apps/api/src/crawl/pay.ts`, `consumer.ts`, `ats.ts` and the
recorded fixtures for the largest Ashby and Lever boards.

**Task.** Write a throwaway benchmark (Vitest bench or a script in `apps/api/scripts/`) that, on the
largest recorded Ashby and Lever fixtures and a Greenhouse detail fixture: parses the board list, then
runs a stand-in tagger (lowercase, 100 regexes from a fake vocabulary over each description). Report CPU
ms per round for 10, 25 and 50 postings per round. Use the existing fixtures only; no live fetches.

**Write** a "Stack fit tagging" section in `docs/pivot/LIMITS.md` with the numbers, the largest postings
per round that stays under 8 ms on the biggest board, and a go / change-plan call (smaller text budget,
or skip named boards).

Since the backfill runs locally (SF-10B), this spike sizes only the ongoing Worker tagging of new and
changed postings. If it does not fit, skipping the largest boards in the Worker is acceptable: the local
backfill can re-run for them.

Also run a read-only remote query for the "country not stated" share: open remote postings grouped by
`remoteCountry()` on a sample of location strings (the function may be a stand-in until SF-07 lands).

**Done when** the numbers and the country share are in `LIMITS.md` and the recommended batch size is
stated.

---

## SF-02 · Skill vocabulary (R1)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| data-engineer | Haiku | — | R1 |

**Files.** New `packages/shared/src/skills.ts`, `packages/shared/test/skills.test.ts`.

**Task.** Export `SKILLS_VERSION = 1` and a readonly `SKILLS` array of about 100 entries:
`{ slug, label, group, aliases: string[], context?: { require: RegExp[] } }`. Groups and starting
skills are the R1 list. Slugs are lowercase ASCII (`csharp`, `dotnet`, `nextjs`, `cicd`). `.NET` aliases
include ASP.NET; C# is separate. Ambiguous words (Go, R, C, Rust, Swift, Spring, Express, REST) carry a
context rule: for example, `go` counts only as `Go`/`Golang` near a programming word, not "go-to-market".
Export `skillBySlug(slug)` and a Zod enum `SkillSlug`.

**Done when** every skill has one positive alias test, every ambiguous one has a negative test, slugs
are unique, and the module has no imports outside `packages/shared`.

---

## SF-03 · Labelling guide and the two posting sets

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| data-engineer | Sonnet | — | R11 |

**Task.**
1. Write `docs/planning/sf-labelling-guide.md`: what counts as required, one-of, nice-to-have and
   company-blurb, how to record years, with 8 invented examples (no copied posting text). The guide
   lists only the vocabulary slugs and labels, never the aliases or context rules.
2. Write `apps/api/scripts/fit-sample.ts`: from a list of posting ids, fetch each description from its
   public board API, strip HTML and save `{id, provider, title, text}` as one JSON file per posting under
   `apps/api/scripts/.fit-labels/tune/` (30) and `.../holdout/` (100). Spread both sets across the three
   providers and the six roles in R3. Add `apps/api/scripts/.fit-labels/` to `.gitignore`.
3. Pick the 130 ids with a read-only remote query (random within provider × role strata), then run the
   fetch script (about 130 public requests, at most 4 at a time).

**Done when** the guide, script and gitignore line exist, the script has a fixture-based test, and the
130 files are on disk (not committed).

---

## SF-04A / SF-04B · Label the 100 held-out postings (two independent labellers)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| general-purpose, fresh, no repo code access beyond the two inputs | Haiku | SF-02, SF-03 | R11 |

**Inputs:** `docs/planning/sf-labelling-guide.md`, the slug list from `skills.ts` (slugs and labels only,
pasted into the prompt) and the 100 files in `.fit-labels/holdout/`. Do not read `packages/shared/src`,
the other labeller's output, or any extraction code.

**Task.** For each posting write `{id, required[], one_of[][], nice[], years|null}` to
`.fit-labels/labels-A.json` (or `-B`).

**Done when** all 100 postings have a label and the file validates against a schema in the prompt.
Run A and B in separate fresh sessions.

## SF-04C · Adjudicate the labels

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| general-purpose, fresh | Sonnet | SF-04A, SF-04B | R11 |

**Task.** Compute A–B agreement per skill-on-posting (the R11 unit). For each disagreement, read that
posting and the guide and decide. Write `.fit-labels/labels-final.json` and
`docs/planning/sf-label-agreement.md` with the agreement share and 5 example disagreements described
in your own words. **Freeze:** record the SHA-256 of `labels-final.json` in that doc.

---

## SF-05 · Extraction rules (R2)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| data-engineer | Sonnet | SF-02, SF-03 (tune set) | R2, R3 |

**Files.** New `packages/shared/src/extract.ts`, `packages/shared/test/extract.test.ts`.

**Task.** `extractSkills(text: string, title: string): { required: SkillSlug[]; one_of: SkillSlug[][];
nice: SkillSlug[]; years: number | null }`. Pure, rule-based, no network. Section headings decide
required vs nice; "or" and "such as" lists become `one_of`; skills found only in a company stack blurb
are dropped; a skill in the title is required; negation ("no Java needed") removes it. Also export
`isTaggedRole(role)` for the six R3 roles. Tune only on `.fit-labels/tune/`.

**Hard rule:** never open `.fit-labels/holdout/` or any labels file.

**Done when** unit tests cover headings, one-of lists, blurbs, negation, title skills and ambiguous
words, with invented test text; and a 30-posting run on the tune set is in the PR summary.

---

## SF-06 · Score the rules against the frozen labels ⛔

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| qa-engineer | Sonnet | SF-04C, SF-05 | R11 |

**Task.** `apps/api/scripts/fit-score.ts`: check the labels' SHA-256 matches the frozen one, run
`extractSkills` on the 100, and print precision, recall, class accuracy (skill on posting) and years
accuracy. Commit only `docs/planning/sf-accuracy.md` with the scores, the date, `SKILLS_VERSION`, the
labeller method ("checked against AI-labelled postings, not human-reviewed") and up to 10 known misses
in your own words.

**Gate.** Precision and recall ≥ 90%: go. Class accuracy < 90%: go with "mentions only" (R11) and say so.
Precision or recall < 90%: **stop**. Report to Matthew; SF-05 gets one more tuning round on the tune
set only, then rescore.

---

## SF-07 · Remote country classifier (R7)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| data-engineer | Haiku | — | R7 |

**Files.** New `packages/shared/src/country.ts` and test.

**Task.** `remoteCountry(location: string): "us" | "other" | "unstated"`. Does not touch
`normalize.ts`.

**Done when** tests cover "Remote - US", "Remote (Canada)", "Remote", "Remote - TX", "Remote - NYC or
London" (us), "Remote - Americas" (unstated), "Remote - Germany" (other), US state names and codes.

---

## SF-08 · Matching and sorting (R6)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| data-engineer | Haiku | SF-02, SF-09 | R6 |

**Files.** New `packages/shared/src/fit.ts` and test.

**Task.** `matchPosting(entry: FitEntry, mine: Set<SkillSlug>)` returns `{ yours, misses, nice,
countedMatches }`, where a one-of group with none of yours is one miss shown as "a or b".
`fitResults(entries, mine, { min, remote, country, mode: "classes" | "mentions" })` filters
(`countedMatches ≥ min(min, mine.size)`, only required and one-of count) and sorts by fewest misses,
then posted date or first seen, newest first. In "mentions" mode required and nice merge.

**Done when** tests cover the R6 examples, the one-of miss, a minimum above the number of skills
entered, both modes and the sort tie-break.

---

## SF-09 · Shared contracts for the fit index

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| api-engineer | Haiku | — (uses `SkillSlug` from SF-02; stub it as `z.string()` if SF-02 is not merged and leave a TODO) | R5 |

**Files.** `packages/shared/src/schemas.ts` (or a new `fitSchemas.ts`) and test.

**Task.** Zod schemas and types: `FitSkills` (the compact `postings.skills` JSON: `{r, o, n, y}`),
`FitEntry` (id, title, companyIdx, url, location, remote, country, skills, pay, postedAt, firstSeen,
reposted), `FitIndexPart` (companies[{name, slug, lastCheckedAt}], entries[]), `FitIndexManifest`
(version, builtAt, mode, parts[{name, remote, bytes, count}]). Keep keys short; the index is downloaded.

**Done when** the schemas parse a hand-written sample and reject a bad one.

---

## SF-10 · Tag rounds in the crawler (R4)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| data-engineer | Sonnet | ⛔ SF-01, ⛔ SF-06, SF-05, SF-09 | R3, R4, §6 |

**Read** `apps/api/src/crawl/pay.ts` and `consumer.ts` first; tag rounds are built like pay rounds.

**Task.**
1. Migration `apps/api/migrations/0006_fit.sql`: add `skills TEXT` and `skills_version INTEGER` to
   `postings`, unindexed. Update `apps/api/src/db/schema.ts`.
2. A `tag` queue message: one board, pending postings only (role qualifies and `skills_version` is null
   or below `SKILLS_VERSION`), batch size from SF-01, chained until done, its own daily row budget, and
   0 writes while any board waits for its first crawl.
3. Sources: Greenhouse detail (reuse the pay call's response when one is made), Ashby
   `descriptionPlain`, Lever `descriptionPlain` + `additionalPlain` + all `lists`. Descriptions stay in
   memory.
4. Re-tag when title, location or pay changes. A failed round writes nothing and closes nothing.
5. Tagged, pending and failed counts in the crawl report (`cron/report.ts`).

The Worker does **not** backfill. It tags only postings first seen, or changed, after the deploy;
SF-10B handles everything older.

**Done when** fixtures for all three providers produce the expected tags, an unchanged posting writes no
row, a failed fetch leaves old tags, and the daily caps hold in a test. Then back up, apply `0006`
remotely and deploy (see the ops rules above).

---

## SF-10B · Local backfill from Matthew's machine

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| data-engineer | Sonnet | SF-10 deployed (columns exist remotely) | R3, R4, §6 |

**Why local:** tagging the existing 18,106 postings in the Worker takes about 3 days of queue and CPU
budget. Run locally, the CPU limit does not apply, and the only shared cost is D1 rows read and written.

**Task.** `apps/api/scripts/fitBackfill.ts` (`pnpm --filter api backfill:fit`):
1. Read the pending postings from remote D1 (role qualifies, `skills_version` null or old), grouped by
   board, paged.
2. Fetch **per board, not per posting**: Greenhouse `jobs?content=true`, Lever postings list, Ashby
   job board with descriptions. That is one request per board (a few hundred in all), at most 4 at a time,
   with back-off.
3. Run `extractSkills` locally and write batched SQL files of
   `UPDATE postings SET skills=?, skills_version=? WHERE id=? AND (skills_version IS NULL OR skills_version < ?)`,
   so a row the Worker has already tagged is never overwritten.
4. Apply them with `wrangler d1 execute tlda --remote --file`, in chunks, stopping at `--max-rows`
   (default 20,000). The columns are unindexed, so 1 row written per posting. Today's crawl budget
   (`LIMITS.md`) keeps about 18% headroom on the 100,000/day limit, so 18,106 rows fits one run on a
   quiet day, or two runs with `--max-rows 10000`.
5. Resumable: re-running picks up only what is still pending. `--dry-run` writes the SQL files and
   prints counts without touching D1.

**Done when** a fixture-backed test covers grouping, the guarded UPDATE and the row cap; a dry run
against remote prints sensible counts; the real run tags ≥ 90% of technical open postings; and the PR
lists rows read and written.

---

## SF-11 · Nightly fit index and read API (R5)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| api-engineer | Sonnet | SF-09, SF-10 (migration) | R5 |

**Task.**
1. Migration `0007_fit_index.sql`: a `fit_index_parts` table (name, json, bytes, count, built_at).
2. In the nightly cron (`cron/rollup.ts` or a new `cron/fit.ts`), build the parts in SQL from open
   tagged postings, split remote and not remote, each under 1.5 MB, splitting further by role when a
   part would be over. Log the compressed size.
3. `GET /v1/fit/index` (manifest) and `GET /v1/fit/index/:part`, Zod-typed, cached like the other
   rollup reads in `read/cache.ts`. The Worker returns the stored JSON string without parsing it.

**Done when** route tests with `app.request()` pass, a cold request reads under 10 D1 rows, and a
build test with fixture postings produces valid parts.

---

## SF-12 · The `/fit` page (R8)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| ui-engineer | Sonnet | SF-07, SF-08, SF-09 (SF-11 not needed: build against `apps/site/e2e/mock.ts`) | R8, `docs/DESIGN.md` |

**Files.** `apps/site/src/pages/Fit.tsx`, components under `apps/site/src/components/fit/`, route in
`routes.ts`, API client in `api.ts`, mock data in `e2e/mock.ts`, `e2e/fit.spec.ts`.

**Task.** Searchable, keyboard-operable skill picker; minimum; remote toggle; country (US or Any).
State in the URL (`/fit?skills=csharp,azure&min=3&remote=1&country=us`); unknown slugs ignored and
named. Results as in R8 (yours, also requires, nice to have, years asked, last checked, company link,
tl;da posting link), first 50 then "show more", total shown and announced. Loading, no skills, no
results (say what to loosen), and index-failed states. "Mentions only" mode reads the manifest's
`mode`. Wording: never "perfect match" or a percentage. Tokens only, light and dark, 44px targets.

**Done when** e2e covers a search, reloading its URL and an empty result; axe 0 serious.

---

## SF-13 · New since your last visit (R9)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| ui-engineer | Haiku | SF-12 | R9 |

**Task.** Store the last visit time in `localStorage`; mark results first seen after it as "new" with a
count. Postings from a board's first crawl are never new (needs a `firstCrawl` flag on `FitEntry`; add
it in shared if SF-09 did not). Tagged late does not count as new. Nothing is sent to the server. With
storage unavailable, no marks and no errors.

**Done when** unit tests cover the first visit, a return visit, first-crawl postings and missing
storage; e2e covers the "new" badge.

---

## SF-14 · Home entry, method and privacy (R10)

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| ui-engineer | Haiku | SF-06 (scores), SF-12 | R10 |

**Task.** Home hero gets "Find postings for your stack" with a prefilled example link; company search
stays. A Stack fit section on `About.tsx` (method): rules in plain words, the vocabulary, the scores from
`sf-accuracy.md`, "checked against AI-labelled postings, not human-reviewed", known misses, and what is
not covered. `Privacy.tsx`: what the browser stores and that a bookmarked `/fit` URL reaches
Cloudflare. Facts, not verdicts.

**Done when** e2e reaches `/fit` from the home page, and the method page's numbers match
`sf-accuracy.md`.

---

## SF-15 · QA: verify Stack fit end to end

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| qa-engineer | Sonnet | SF-10 to SF-14 | All of §5.1, §8 |

**Task.** From scratch, check every R1–R11 "done when" and the §6 budget against what was built.
Run a local crawl of fixtures with `pnpm --filter api dev`, build the index, open `/fit`, run e2e, axe and
Lighthouse (≥ 95 performance and accessibility). Write `docs/planning/sf-qa.md`: pass or fail per
requirement, with evidence.

**Done when** every requirement passes or has a filed follow-up Matthew has accepted.

---

## SF-16 · Release

| Agent | Model | Depends on | Spec |
|---|---|---|---|
| api-engineer | Sonnet | SF-15 passed, ⛔ SF-00 | §7, §8 slice 4 |

1. **Matthew decides** only if SF-00 found anything "unclear" or "forbidden". Otherwise go on.
2. Back up, then apply `0007` remotely. `0006` went out with SF-10.
3. Run the nightly index build once by hand (or wait for the cron), check `GET /v1/fit/index` on
   tlda.app returns parts under the size limit.
4. Deploy the site and Worker; open `/fit` on tlda.app and run one search.
5. Confirm the share of technical open postings tagged is ≥ 90% (§7) and the next daily report shows no
   cap breach. Then tell Matthew it is ready for testers.
