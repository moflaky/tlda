# tl;da competitive brief

Date: 2026-12-21. Step 1 of the planning chain (brief → brainstorm → grilling → spec → roadmap →
sprint plan).

## 0. Inputs from Matthew

| Question | Answer |
|---|---|
| Who do next features serve? | Job seekers, chosen to also show off engineering |
| Success in 6 months | Helps get Matthew hired · real traffic · useful in Matthew's own search |
| Known competitors | hiring.cafe ("some good postings"), LinkedIn ("okay, but feels stale and fake sometimes") |
| Constraints | Strict: zero spend, public Greenhouse / Lever / Ashby data, no accounts |

## 1. Bottom line

- **"Facts nobody else publishes" (INDEX-SPEC §1) is no longer safe to claim.** At least three other
  projects publish posting age or reposts from the same public ATS feeds, some with far more
  companies.
- **What still looks open:** a fast, neutral, no-signup place where a job seeker can check *one
  posting or one company* and see dated evidence, with the method shown. The others are job search
  engines, aggregate datasets, paid scraper tools, or "ghost" verdict sites.
- **Don't compete on coverage or search.** Compete on the check before applying, on trust, and on
  history.
- **History is the asset that compounds**, and it is still thin: the Stripe page says tracked since
  2026-12-15.

## 2. Where tl;da is today (checked on tlda.app)

About 987 boards and 52,245 open jobs (home page, Dec 20). Pages: pay check, market explore, company
rankings (longest median open, most open, most reposted, lists pay, growing fastest), company,
posting timeline, method. Per-company Atom feed. No accounts, no cookies. No descriptions stored.

## 3. Landscape

"Seen" = read directly in this research. "Reported" = from search summaries or third-party reviews,
not verified.

| Product | What it publishes | Business model | What it lacks (for our user) | Basis |
|---|---|---|---|---|
| **tl;da** | Days open, reposts, edits, closes, pay ranges; per posting, company, market | Free, portfolio | Coverage; short history; no way to check a posting you found elsewhere | Seen |
| **LinkedIn** | Listings with a "Reposted" label; no repost filter | Premium, employer ads | No history or company pattern; reposts can appear as new. Texas AG demand about listing validity (July 2026) | Reported |
| **HiringCafe** (now redirects to hiringcafe.com) | Search over listings crawled from career pages; AI agent | Free to seekers; employer side pays (sources disagree on details); $6.8M raised | Reviews report stale or filled roles still listed. No company hiring history found | Reported (site returned 403) |
| **RoleFinder / jobsdato** | Search over 30k+ career pages (594k roles); free CC BY 4.0 weekly ghost and repost aggregates; keyless JSON | Not stated | Dataset is aggregate only: no per-posting or per-company history, no pay in it | Seen |
| **JobGhosting** | 155k tracked jobs from ATS feeds; per-posting pages; "ghost" classes; company "Wall of Shame"; method page | Not stated | Verdict framing (reputation and accuracy risk); discloses a bug that recorded 28,246 false closures | Seen |
| **Ghost Job Index (Sendout)** | One-period aggregate on 551 postings: reachable humans, reappearances | Sells a job-search product | Tiny sample; not a lookup tool | Seen |
| **Apify actors** (e.g. Fairquery) | ~268k open postings on ~8,800 boards; days open, pay filters; some track closes | Pay per row | Developer tools, not a seeker site; Fairquery keeps no history | Seen (Fairquery), others reported |
| **Ghost-job browser extensions** (Posted Fresh, EarlyApply, HideJobs) | Age or repost flags on LinkedIn / Indeed | Free or freemium | Only what that browser has seen or what the platform shows | Reported |
| **TrueUp** | Tech open jobs, layoffs, monthly reports by function | Not found | Tech only; no posting-level age or repost history found | Reported (site returned 403) |
| **Layoffs.fyi** | Layoffs by company | Free with attribution | Layoffs only, not hiring | Seen |
| **Levels.fyi** | 1M+ salaries, updated daily | Free salary data; paid employer tools from $800/mo | Submitted pay, not posted pay; nothing about postings | Seen |
| **Comprehensive** | Pay ranges from postings, 6,000+ US tech companies | Paid SaaS; some free data | Employer-facing; no posting history | Seen |
| **Indeed Hiring Lab** | Market-level postings index and pay transparency, CC BY 4.0 | Indeed research | Nothing per company or posting | Reported |
| **Company careers page** (substitute) | The live posting | n/a | No age, repost or pay history | — |

### Capability comparison

Rated only where this research supports it. "?" means not established.

| Capability | tl;da | LinkedIn | HiringCafe | RoleFinder | JobGhosting | TrueUp |
|---|---|---|---|---|---|---|
| Job search and filters | Weak | Strong | Strong | Strong | ? | Adequate |
| Days open per posting | Strong | Weak | ? | ? | Adequate | ? |
| Repost history | Adequate | Weak | ? | Aggregate only | Adequate | ? |
| Company hiring trend | Adequate (short) | ? | ? | Absent in dataset | ? | ? |
| Posted pay | Adequate | Adequate | ? | ? | ? | ? |
| Open, stated method | Strong | ? | ? | Strong | Adequate | ? |
| Neutral wording (no verdicts) | Strong | n/a | n/a | Weak ("ghost") | Absent | n/a |

## 4. Positioning

| Product | Claim | Position |
|---|---|---|
| LinkedIn | The network where jobs are | Crowded: reach |
| HiringCafe | A better job search than the big boards | Fresh, direct-from-employer listings |
| JobGhosting and ghost tools | Catch fake jobs | Accusation |
| RoleFinder | Search plus open ghost-job data | Search plus data |
| Levels.fyi / Comprehensive | Know the pay | Compensation |
| **tl;da** ("Know the job before you apply.") | Evidence before you apply | **Unclaimed: neutral record of a posting's life** |

Suggested statement: for job seekers deciding whether an application is worth the effort, tl;da is a
free record of what a posting and a company have actually done. Unlike job boards and ghost-job
detectors, it shows dated observations and its method, and leaves the judgement to the reader.

## 5. Gaps nobody appears to fill

"Appears" because this was one research pass, not an audit.

1. **Check the posting I'm looking at, wherever I found it.** Paste a link, get its history.
2. **What usually happens to postings like this**: how long this company's or role's postings stay up
   before closing, from observed closes.
3. **A company's posting behaviour in one plain summary** without a score or a shame list.
4. **Posted-pay changes over time**: did the range move between versions or reposts?
5. **Per-posting and per-company history as free, downloadable open data** (the open datasets found
   are aggregate, or samples with paid history).
6. **Follow a search, not an account**: alerts for new or long-open roles with no signup.
7. **Visible data quality**: coverage, failed checks and known errors published alongside numbers.

## 6. Where tl;da can stand out

Goals: H = helps get hired, T = traffic, U = useful to Matthew. Effort is a rough guess (S/M/L) for
the brainstorm to test.

| # | Idea | Why it stands out | Constraint fit and risks | Goals | Effort |
|---|---|---|---|---|---|
| 1 | **Paste-a-link check**: paste a Greenhouse, Lever or Ashby URL, land on that posting's history | Meets the user at the moment of deciding; works alongside LinkedIn and HiringCafe | Matching on board + job id we already store. Untracked boards need a clear "not tracked" answer | U T H | S |
| 2 | **Bookmarklet** for #1 on any ATS or embedded careers page | No extension, no store, no permissions | Embedded boards may hide the job id | U H | S |
| 3 | **"Before you apply" card** on each posting: age vs the company's and role's typical, repost count, edits, pay listed, other open copies of the same title | One screen of facts; shareable | Comparisons need enough sample; show n | U T | M |
| 4 | **Posting lifetime curves**: share of postings closed by day 7/30/90, by company and role | The clearest "nobody else" fact and the best data-engineering showcase (censored data) | Needs weeks to months of history; baseline postings must be handled honestly | H T | M |
| 5 | **Follow a search by feed**: Atom for role × state × remote, "new this week" | Fresh roles without an account; answers LinkedIn staleness | Extends existing feeds; watch cache and read limits | U T | S |
| 6 | **Open data download**: nightly CSV/JSON of company and market rollups, CC BY 4.0 | Makes tl;da citable and linkable; a method anyone can check | Check size and request limits; check ATS terms on redistribution first | T H | S–M |
| 7 | **Monthly "state of the boards" page**: a few dated charts and facts, generated by the rollup | Something to share; search traffic; no AI writing needed | Must separate market change from added companies | T H | M |
| 8 | **Public data-health page**: boards checked, failures, too-large boards, pay-check coverage, known errors | Trust signal against verdict sites; shows engineering judgement in interviews | Exposes gaps, which is the point | H | S |
| 9 | **Pay-range change history** on posting and company pages | Uses events already recorded in part; not seen elsewhere | Needs old and new values kept at edit time | T H | M |
| 10 | **Company compare**: two or three companies side by side on the same facts | Helps choose where to spend effort; shareable URL | Read-only on rollups; unequal tracking length must be shown | U T | S–M |

Suggested first cut for the brainstorm: **1, 5, 8** (small, useful now), with **4** as the headline
feature once history is long enough.

### Parity, not differentiation

- Coverage (too-large boards are already a known gap). Worth growing slowly; unwinnable as a race.
- Title and location search. Good enough to find a company or role is enough.

### Deprioritise

- AI matching, resume tools, auto-apply: crowded, costly, outside the constraints.
- Accounts and email digests: feeds cover it.
- Layoff tracking: Layoffs.fyi and TrueUp own it, and it isn't ATS data.
- Any score, badge or ranking that reads as an accusation.

## 7. Threats

| Threat | Effect | Response |
|---|---|---|
| HiringCafe adds posting age and repost history | Removes most of the reason to visit a separate site | Depth of record, method, open data; be the thing you check, not where you search |
| RoleFinder extends open data to per-company history | Matches ideas 6 and part of 4 | Ship per-company facts and the lookup first |
| An ATS changes or restricts its public API | Data source lost | Document usage, stay polite, keep history |
| A wrong fact about a named company | Trust and possibly legal trouble | Ideas 8 and visible n / dates on everything |
| LinkedIn adds repost filters or age | Shrinks the pain | History and company patterns go further than a label |

## 8. Things noticed on the live site (not fixed; for later steps)

- Stripe's page says 1% of roles checked list pay. That looks low and may be pay-check coverage or
  parsing; verify before building anything on pay (ideas 3, 9).
- "Lists pay most often" shows several companies at 100%; show how many postings were checked.
- "The age mix shows once every open role is loaded" reads oddly on a 743-role company.
- `docs/PROGRESS.md` stops before the later redesign (312 boards listed; live site shows 987).
- INDEX-SPEC §1's "nobody else publishes" wording should be revisited.

## 9. Open questions for the brainstorm

1. Where does Matthew find postings, and at what moment would a check change what they do?
2. Lead with the lookup (useful now) or lifetime curves (impressive later)?
3. Is publishing raw history acceptable under each ATS's terms?
4. What gets measured with no accounts or cookies (Cloudflare analytics only)?

## 10. Monitor

jobsdato open data, JobGhosting, HiringCafe feature releases, ghost-job legislation, ATS API terms.
Recheck this brief in about three months.

## Sources

Read directly: [tlda.app](https://tlda.app) ·
[jobsdato](https://jobsdato.com/) · [jobsdato API](https://jobsdato.com/api-docs) ·
[job-repost-tracker-data](https://github.com/urbanodx/job-repost-tracker-data) ·
[JobGhosting](https://jobghosting.leveragepointadvisory.co/) and
[method](https://jobghosting.leveragepointadvisory.co/transparency) ·
[Ghost Job Index](https://automation.companaro.com/ghost-job-index) ·
[Fairquery](https://apify.com/fairquery/jobs-index-search) ·
[Layoffs.fyi](https://layoffs.fyi/) · [Levels.fyi](https://www.levels.fyi/about/) ·
[Comprehensive](https://www.comprehensive.io/)

Search results only: [HiringCafe review](https://careertoollab.com/reviews/hiringcafe/) ·
[HiringCafe funding](https://thenextweb.com/news/hiringcafe-6-8m-pre-seed-ai-talent-agent) ·
[HiringCafe stale listings](https://www.hyrre.me/blog/hiring-cafe-reviews) ·
[LinkedIn reposts](https://hidejobs.com/learn/linkedin-reposted-jobs) ·
[Texas and LinkedIn](https://www.foxbusiness.com/technology/texas-investigates-linkedin-over-alleged-ghost-jobs-targeting-job-seekers) ·
[TrueUp](https://www.trueup.io/trends) ·
[Indeed Hiring Lab](https://github.com/hiring-lab/job_postings_tracker) ·
[hiring-closures](https://github.com/moonie0201/hiring-closures) ·
[Posted Fresh](https://chromewebstore.google.com/detail/posted-fresh-%E2%80%93-ghost-job/pokfjofiocicocnmpgeopopabfbggbco)
