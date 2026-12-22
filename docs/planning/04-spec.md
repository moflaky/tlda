# tl;da spec: Stack fit

Date: 2026-12-21. Step 4 of the planning chain (brief → brainstorm → grilling → **spec** → roadmap →
sprint plan). Settled input: `03-grilling.md`. Product rules in `docs/pivot/INDEX-SPEC.md` and
`CLAUDE.md` still apply.

**Status:** draft for Matthew. The product decisions come from grilling. Items marked **(proposed)**
are new in this spec and need a yes or a change (§10).

## 1. Problem

Job search matches one keyword and ignores the rest of the posting. A ".NET engineer" search returns
roles that only mention .NET, with nine other requirements the searcher does not meet. Matthew's
assisted searches also return outdated postings and broken links.

## 2. Goals

1. A developer lists their skills and sees open postings that ask for them, each with what else it
   requires.
2. Every result links to the company's own board and shows when tl;da last checked it.
3. Tags are measured: at least 90% correct on a separately labelled set before release, and published.
4. It costs nothing to run (Cloudflare free tier, no AI).
5. It shows a hiring manager a useful full-stack feature with a known error rate.

## 3. Non-goals

| Not in v1 | Why |
|---|---|
| Feed for a saved search | Later; needs server-side matching |
| Monthly chart | Waits for measured tags and a full month of January data |
| Quoted sentences from postings | Would store description text; terms not checked |
| Free-text skill search | Descriptions are not stored |
| Accounts, email, sync between devices | No accounts in the product |
| A match score or "good fit" label | Facts, not verdicts |
| Minimum-pay, level or years filters | Not decided; years and pay are shown |
| Employers outside Greenhouse, Lever and Ashby | Product rule |

## 4. User stories

In order of priority.

1. As a developer, I want to list my skills and see postings that ask for at least a few of them, so I
   can skip the ones that only mention one.
2. As a developer, I want to see which required skills I lack, so I can judge a posting before opening
   it.
3. As a remote job seeker, I want to hide roles closed to my country.
4. As a returning visitor, I want to see what is new since last time.
5. As a visitor, I want to bookmark or share my search as a link.
6. As a visitor with few matches, I want to know why and what to loosen.
7. As a sceptical visitor, I want to know how often the tags are wrong.

## 5. Requirements

### 5.1 Must have (P0)

#### R1. Skill vocabulary

- About 100 skills in `packages/shared`, each with a stable slug, label, group, aliases and, where
  needed, a context rule. Imported by api and site.
- Starting groups: languages (C#, TypeScript, JavaScript, Python, Java, Go, Rust, C++, Ruby, PHP,
  Swift, Kotlin, Scala, SQL), frameworks (.NET, ASP.NET, React, Angular, Vue, Next.js, Node.js, Django,
  Rails, Spring, FastAPI), data (SQL Server, PostgreSQL, MySQL, MongoDB, Redis, Kafka, Snowflake,
  Spark, dbt, Airflow, Databricks), cloud and operations (Azure, AWS, GCP, Docker, Kubernetes,
  Terraform, CI/CD, Linux), API styles (REST, GraphQL, gRPC), ML and AI (PyTorch, TensorFlow, LLM,
  RAG).
- Ambiguous words (Go, R, C, Rust, Swift, Spring, Express, REST) count only with a context rule.
- **(proposed)** `.NET` covers ASP.NET; C# is separate.

Done when: each skill has at least one positive unit test and each ambiguous one a negative test.

#### R2. Extraction

A pure function in `packages/shared`: description text in, this out.

| Field | Meaning |
|---|---|
| `required` | Skills asked for |
| `one_of` | Groups where any one is enough ("Java, Python or C#") |
| `nice` | Skills under nice-to-have wording |
| `years` | Lowest years of experience asked, or none |

- Rules only. Section headings decide required vs nice-to-have; "such as" and "or" lists become
  `one_of`.
- Company-wide stack blurbs ("our stack is…") are not requirements. **(proposed)** Skills found only
  there are left out.
- A skill in the title is required.

Done when: unit tests cover headings, one-of lists, blurbs, negation ("no Java needed") and ambiguous
words. Test text is written for the tests, not copied from postings (the repo is public).

#### R3. Which postings are tagged

Open postings whose role is `software`, `data`, `ml_ai`, `infra`, `security` or `mobile`: **18,106**
on 2026-12-20. **(proposed)** `mobile` (263) is added to the grilled list.

#### R4. Tagging in the crawler

- Migration adds two unindexed columns to `postings`: `skills` (compact JSON) and `skills_version`.
  Money, events and repost matching are unchanged. The description is read in memory, never stored.
- A posting is pending when its role qualifies and `skills_version` is missing or old.
- A **tag round** is a new queue message, built like the pay rounds: one board, pending postings only,
  chained until done, with its own daily row budget.
- Sources: Greenhouse job detail; Ashby `descriptionPlain`; Lever `descriptionPlain`,
  `additionalPlain` and **all** `lists` (today only lists that mention money are kept).
- When a Greenhouse detail call is already made for pay, tag from the same response.
- A posting whose title, location or pay changes is tagged again. A higher vocabulary version tags
  everything again.
- A failed round changes nothing and closes nothing.
- The crawl report shows tagged, pending and failed counts.

Done when: fixtures for all three boards produce the expected tags, an unchanged posting writes no
row, and a failed fetch leaves old tags in place.

#### R5. Search index

Matching any skill set cannot be a database query per request: it would read every tagged row each
time. Instead:

- The nightly cron builds a compact index of open tagged postings, in SQL, into a new table.
- Each entry: id, title, company, link, location, remote, `skills`, pay, start date, first seen,
  repost mark. Company names and last successful check are listed once.
- Split into parts under 1.5 MB (D1 allows 2 MB a row), remote and not remote.
- `GET /v1/fit/index` (parts list) and `GET /v1/fit/index/:part`, Zod-typed, edge-cached like other
  rollup reads.
- **The browser filters and sorts.** The API never receives a visitor's skills. Opening a
  bookmarked `/fit?skills=…` link still sends that address to Cloudflare; the privacy page says so.

Estimated download for the remote parts: about 1 MB, roughly 200 KB compressed. Measure it; if over
500 KB compressed, split further by role.

Done when: a cold request reads under 10 D1 rows and the Worker does not parse the index.

#### R6. Matching and sorting

A shared pure function.

- **Match:** one of the visitor's skills that appears in `required`, `one_of` or `nice`.
- **Miss:** a `required` skill the visitor lacks, or a `one_of` group with none of theirs (one miss,
  shown as "Java or Python").
- A posting shows when matches ≥ the minimum. **(proposed)** Only matches in `required` or `one_of`
  count toward it. The default is 3, or the number of skills entered if fewer.
- **Job facts** (added 2026-12-21): `f` in the tag JSON lists other facts the posting states (`JOB_FACTS` in shared).
  They show as tags on the card and do not affect matching or sorting.
- **Also listed** (added 2026-12-21): when the visitor covers a `one_of` group, the options they lack are not
  misses, but the card lists them. Postings often name their whole stack as "e.g. Go, Node.js, Kafka".
  "Nice to have" lists the nice-to-have skills the visitor lacks.
- Sort: fewest misses, then fewest "also listed" skills, then newest by posted date (first seen when there is none). This is the default.
- The visitor can also sort by newest, oldest, highest pay or fewest years asked (added 2026-12-21, `sort=` in
  the address). Pay uses the top of the listed range: US dollars first, then each other currency as its own
  group, then postings with no pay, because we have no exchange rates. Postings that state no years come last.

#### R7. Remote and country

- "Remote only" is a toggle. When on, a country filter offers **United States** or **Any**.
- A shared function reads the location text and returns `us`, `other` or `unstated`. With United
  States selected, `other` is hidden and `unstated` shows marked "country not stated".
- It does not change location normalization, which repost matching depends on.
- Without "remote only", all locations show with their text.

Done when: tests cover "Remote - US", "Remote (Canada)", "Remote", "Remote - TX", several locations
with one in the US, and "Remote - Americas" (`us`, changed 2026-12-21: a wide place that takes in the US counts as US).

#### R8. The page, `/fit`

- Skill picker (searchable, keyboard operable), minimum, remote toggle, country.
- Search kept in the URL: `/fit?skills=csharp,azure,react&min=3&remote=1&country=us`. Unknown slugs
  are ignored and named.
- Each result: title, company, location, pay if listed, days open, "years asked: 5+", "yours: …",
  "also requires: …", "nice to have: …", "last checked <date>", a link to the company board and one to
  the tl;da posting page.
- Wording: "of the skills we recognise, none you lack", never "perfect match" or a percentage.
- Show the first 50, then "show more". Show the total.
- States: loading; no skills yet; no results (say which of minimum, remote or country to loosen);
  index failed to load.
- Real buttons and links, 44px targets, visible focus, result count announced, light and dark, tokens
  only.

Done when: e2e covers a search, a reload of its URL and an empty result; axe 0 serious; Lighthouse ≥
95 performance and accessibility.

#### R9. New since your last visit

- The browser stores the last visit time. Results first seen after it are marked "new", with a count.
- Postings present on a board's first crawl are never "new".
- A posting tagged late is not new; only first seen counts.
- First visit: nothing is marked. Nothing is sent to the server. Works without storage (no marks).

#### R10. Home entry, method and privacy

- The home page hero gets "Find postings for your stack" with a prefilled example. Company search
  stays.
- The method page explains the rules, the vocabulary, the measured accuracy and who labelled the test
  set (AI), known misses, and what is
  not covered (too-large boards, other job systems, description-only edits).
- The privacy page says what the browser stores.

#### R11. Accuracy gate

Matthew accepted the bar and the separate tuning set (2026-12-21), and will not label by hand. So the
labels are made by AI, offline:

- **100 held-out postings**, spread across the three job systems and role types. Rules are tuned on a
  **separate 30**; tuning on the 100 would inflate the result.
- A Claude agent in a fresh session labels them from the posting text and a written labelling guide. It
  does not see the extraction code, the aliases' context rules or the tagger's output.
- A second fresh agent labels the same 100 without seeing the first labels. A third settles the
  differences. The share they agreed on is published.
- The labels are frozen before the rules are first scored on the 100. Whoever writes the rules never
  reads the 100.
- This is offline testing, not the product path, and uses no paid API.
- **What it cannot show:** AI labellers may share blind spots with each other and with the AI that helps
  write the rules. The method page says "checked against AI-labelled postings, not human-reviewed".
  Never call the set hand-labelled.
- Unit of scoring: one skill on one posting.

| Measure | Bar |
|---|---|
| Precision: tagged skills that the posting really asks for | ≥ 90% |
| Recall: asked skills in the vocabulary that were tagged | ≥ 90% |
| Correct skills put in the right class (required, one-of, nice) | ≥ 90% |

- **If only the third fails:** ship "mentions only". `required` and `nice` merge into "mentions", the
  label is "also mentions", and one-of groups stay if they score ≥ 90% alone.
- **If precision or recall fails:** do not release.
- Years are shown only if correct on ≥ 90% of the postings where one was extracted.
- Posting text for the labelled sets stays local and ignored by git. A script prints the scores; only scores and known
  misses are committed.

**Decision (2026-12-21).** Matthew chose the "asks" display mode. On fresh postings "asks for" (required
or any-of) vs nice to have scored 91.2% and years 97.0%, but the three-way split scored 74.8%. The page
words the lists "yours", "also asks for" and "nice to have", shows any-of groups as "Java or Python",
and never says "required". The method page discloses that any-of grouping measured 74.8%. The index
manifest `mode` is `"asks"` (`FIT_INDEX_MODE` in `packages/shared/src/fit.ts`).

### 5.2 Nice to have (P1)

- Hide a posting or company (kept in the browser).
- "Why was this tagged?" report link to a GitHub issue.
- Re-tag on description-only edits.
- Minimum-pay filter.
- Data-health panel: share of technical postings tagged.

### 5.3 Later (P2)

Keep possible, do not build: saved-search feed, monthly chart from the same tags, more skills, more
countries.

## 6. Free-tier budget (estimates to measure)

| Item | Estimate | Limit set |
|---|---|---|
| Backfill | 18,106 postings, about 1,100–1,500 messages | About 3 days |
| Rows written | 1 per tagged posting | 6,000 a day; **0 while any board waits for its first crawl** |
| Queue operations | 3 per message | 500 tag messages a day (1,500 ops; about 8,800 of 10,000 in the worst case) |
| Ongoing | New and changed technical postings, est. a few hundred a day | Within the same caps |
| Rows read | Nightly index build, under 0.1 M | 5 M a day, about 3.2–3.5 M used at full size |
| CPU | 10 ms per invocation | **Not measured; main risk** |

**CPU risk.** Ashby and Lever rounds must re-read the whole board list, which `LIMITS.md` puts at 6–9
ms for the largest admitted boards, before any tagging. Measure first (slice 0). Options if it does
not fit: a smaller text budget per round, or leaving the largest boards untagged and saying so.

## 7. Success

| Measure | Target | When |
|---|---|---|
| Accuracy on the 100 | The R11 bars | Before release |
| Technical open postings tagged | ≥ 90% | 1 week after release |
| Matthew uses it | At least twice a week for 2 weeks | First 2 weeks |
| Other developers try it and report errors | 3–5 people | First month |
| Spend | $0 | Always |

Visits to `/fit` come from Cloudflare analytics only. There is no usage tracking.

## 8. Phasing

No hard deadline. Each slice is verified before the next.

| Slice | Delivers | Done when |
|---|---|---|
| 0. Spike | CPU time of a tag round on large boards; remote "country not stated" share | Numbers written to `LIMITS.md`; go or change plan |
| 1. Extract | Vocabulary, extraction, labelled sets, scoring script | R11 passes or the fallback is chosen |
| 2. Tag | Migration, tag rounds, backfill, report counts | R4 passes locally; production backfill with Matthew |
| 3. List | Index, API, `/fit` with skills, remote and country | R5–R8 pass |
| 4. Return and release | New since last visit, home entry, method and privacy | R9, R10 pass; testers invited |

Deploys, remote D1 commands and the production migration need Matthew.

## 9. Risks

| Risk | Response |
|---|---|
| Rules do not reach 90% | Slice 1 comes before any crawler work; fallback in R11 |
| Too few results for a narrow stack (est. 3–5 new remote matches a week) | Minimum is adjustable; grow the board list toward the stack |
| Wrong tag about a named company | Facts wording, method page, report link |
| Stale tags after a description-only edit | Disclosed; P1 |
| Index is up to a day old, a closed posting can show | "Last checked" date; never claim a link is live |
| Index download grows with the board list | Size check in the build; split by role |

## 10. Open questions

| Question | Who | Blocking? |
|---|---|---|
| Accept the other **(proposed)** items: `.NET` covers ASP.NET, blurbs left out, `mobile` tagged, only required and one-of matches count toward the minimum, "Americas" is unstated? | Matthew | No; defaults apply |
| Do the job boards' terms allow storing derived tags? Not checked | Matthew, with research | Yes, before release |
| Does HiringCafe or another product already do this? Not checked | Research | No; affects positioning |
| Does tagging fit in 10 ms CPU? | Engineering | Yes, slice 0 |
