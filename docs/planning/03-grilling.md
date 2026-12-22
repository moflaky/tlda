# tl;da grilling

Date: 2026-12-21. Step 3 of the planning chain (brief → brainstorm → **grilling** → spec → roadmap →
sprint plan). Input: `02-brainstorm.md` §5 (top 3) and §7.

**Status:** Matthew agreed the decisions and verdicts below (2026-12-21).

## 1. Verdicts

| Idea | Verdict | In short |
|---|---|---|
| Stack fit, with the gaps shown | **Build first, spec first** | The only one of the three that fixes the actual complaint |
| Morning page with links that work | **Reshape** into Stack fit | Alone it is the title search that already fails |
| Monthly "what the postings ask for" chart | **Build later** | Depends on tags that are not yet measured |

### Stack fit: build first

- **Why:** the problem is search that matches one keyword and ignores the other requirements. Fit
  answers that directly, and tl;da reads postings from the source.
- **Discovery:** the main spot on the home page ("Find postings for your stack"), with an example
  filled in. A LinkedIn post only after real testers have found the tag errors.
- **What a hiring manager sees:** a full-stack feature (crawler, extraction, storage, API, filter UI)
  with a measured error rate. This matches "ships useful products that are full stack".

### Morning page: reshape into Stack fit

- **Why:** without fit it cannot narrow by skills. With fit it is a few small additions.
- **What survives:** the search saved in the URL, "new since your last visit" kept in the browser, a
  "last checked" date on each posting, and a link to the company's own board.
- **Later:** a feed an assistant can read.
- **What it is not:** a daily morning page. Narrow searches may get only a few new matches a week.
- **Discovery and showcase:** none of its own; it is part of fit.

### Monthly chart: build later

- **Why:** a wrong tag becomes a public wrong claim, and late December is an odd time to measure.
- **Gate:** tags pass the accuracy bar **and** there is a full month of January data.
- **Shape:** one chart and one LinkedIn post, on how often a kind of language is only "one of
  several". It becomes monthly only if people respond.
- **Discovery and showcase:** the post is the discovery. It adds little engineering showcase beyond
  what fit already shows.

## 2. Decisions

**Choices each visitor makes** (none is built in; Matthew is the first test user):

- Their skills, from the fixed list.
- Remote or not. Matthew wants remote.
- Minimum number of matching skills (default 3).

**Rules for everyone:**

| # | Decision |
|---|---|
| 1 | Only **required** misses count. "Java, Python or C#" is met by any one of them. Nice-to-haves are shown, not counted |
| 2 | A posting needs at least the minimum number of the visitor's skills. Sort by fewest required misses, then newest |
| 3 | Tags come from a fixed list of about 100 skills; no free-text search. Results say "of the skills we recognise" |
| 4 | Tag only software, data, ML/AI, security and DevOps titles |
| 5 | Remote can be filtered by country. v1 supports US and "country not stated" (shown and marked); postings limited to other countries are hidden |
| 6 | Postings with no listed pay are kept. Years asked are shown, not filtered |
| 7 | No quoted sentences from descriptions in v1. Tags only, with a link to the posting. Descriptions are still never stored |
| 8 | Release bar: tags must be at least 90% correct on about 100 labelled postings. **Changed during the spec:** the labels are made by AI, not by Matthew, and the site says so (`04-spec.md` R11). If required vs nice-to-have misses the bar, show mentions only |
| 9 | The method page publishes the measured accuracy and known misses |
| 10 | Fit ships as a thin slice first (tagging, backfill, one filtered list). No title-only version before it |

**Counts as working:** Matthew uses it at least twice a week for two weeks, and 3–5 other developers
try it and say what was wrong. There are no accounts, so analytics will say little.

## 3. What checking the code and data showed

- **Supply is thin for a narrow stack.** About 9,700 software openings (2026-12-20) and 11,100 remote
  openings across all roles. Scaling the brainstorm's rough 150-board sample suggests perhaps **3–5
  new remote postings a week** matching most of Matthew's stack. An estimate, not a count.
- **Descriptions are read only when pay needs them** (`apps/api/src/crawl/pay.ts`,
  `apps/api/src/crawl/ats.ts`). Ashby and Lever postings with structured pay, and Greenhouse postings
  already checked, are never read. Tagging needs its own pass.
- **Lever requirement lists are dropped** unless they mention money (`leverLists` in `ats.ts`).
- **Description edits are not detected**, so tags can go stale.
- **Country is not extracted.** "Remote - Germany" is marked remote with no country
  (`packages/shared/src/normalize.ts`). Decision 5 needs a new rule.
- **Backfill cost looks manageable** because only technical titles are tagged: very roughly a few
  hundred queue messages and one row written per tagged posting. Not measured.

## 4. Unresolved risks, for the spec

| Risk | What the spec must settle |
|---|---|
| "90% correct" is not defined | Whether it is precision, recall or both, per skill mention or per posting, and how one-of groups are scored |
| Fallback when required vs nice-to-have fails | What counts as a miss under "mentions only" |
| Company-wide stack blurbs tagged as requirements | How sections are recognised; include examples in the labelled set |
| Matching any skill set conflicts with "pages never read raw postings per request" | A small precomputed table or file, or a stated exception, within D1 reads and 10 ms CPU |
| Backfill and ongoing tagging against write, queue and CPU budgets (`LIMITS.md`) | Size and measure; share the budget with pay rounds and first crawls |
| Stale tags after an edit | When a posting is re-read |
| "Country not stated" may be a large share | Measure before building the filter |
| Closed postings can still show | Show the "last checked" date; never promise a link is live |
| Too-large boards and non-Greenhouse/Lever/Ashby employers are missing | Say so on the method page; grow the board list toward this stack |
| Demand beyond Matthew is untested | The 3–5 tester check |
| Minimum of 3 could hide everything for a visitor who lists few skills | Behaviour for short lists and empty results |

**Not checked:** the job boards' terms for storing tags or publishing posting history, and whether
HiringCafe or others already do skill-gap matching well.

**Not decided:** a minimum-pay filter (Matthew's target is over $100k), and the contents of the skill
list.

## 5. Chosen for the spec

**Stack fit, including the morning-page additions in §1.**

In scope for v1: skill tags on technical titles, backfill and re-tagging, a skill picker with remote
and country filters, a ranked list with matches and misses, search in the URL, "new since your last
visit", "last checked" dates, the home-page entry, the labelled accuracy set and the method page.

Out: feed, chart, quoted sentences, free-text search, accounts, AI.
