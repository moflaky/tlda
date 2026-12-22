# tl;da brainstorm

Date: 2026-12-21. Step 2 of the planning chain (brief → **brainstorm** → grilling → spec → roadmap →
sprint plan). Input: `01-competitive-brief.md`.

**Status:** Matthew accepted the top 3 below as the shortlist to grill (2026-12-21).

## 1. Matthew's answers

| Question | Answer |
|---|---|
| Where do you find postings? | Mostly Ashby, Greenhouse and LinkedIn. The company boards feel hard to find, so Matthew usually uses Claude to help search them |
| Why do you skip one? | It doesn't match the search: a ".NET software engineer" search shows Snowflake roles or ones that only mention .NET |
| "Java, Python or C#/.NET" postings? | "I still take a look." The problem is that search filters on that one match and ignores the other requirements. "I'd rather see jobs perfectly tailored to my skill set than something that has 1 skill and 9 misses" |
| Must-haves | .NET, Azure, SQL Server or PostgreSQL, React, TypeScript, JavaScript |
| Where does Claude search fail? | "Comes close, finds some good ones" with the resume, but returns outdated postings, 404s, broken links and sketchy sites. Prefers applying on the company's own board |
| What brings you back? | A morning feed. A monthly chart might be nice for sharing on LinkedIn |
| Target role | Full stack most likely, software over $100k, 5 years of experience. AI engineer or product management would be okay. The market is slow, especially entry and mid level |
| What should a hiring manager remember? | "Ships useful products that are full stack" |

Follow-up after the shortlist: **the tool is not only for .NET searchers.** Anyone should be able to
search on any skills (Node, TypeScript and so on). Matthew's stack is one example.

Because descriptions are not stored, "any skill" means any skill in the tag vocabulary, not free-text
search. The vocabulary should cover the common stacks from the start, and adding a skill later means
reading postings again to tag it.

## 2. What changed from the brief

- The brief led with checking one posting. Matthew's pain comes earlier: **finding postings worth
  opening**, with links that work.
- The brief said not to compete on search. Proposed change: don't compete on coverage or keyword
  search, but do compete on **fit**: what a posting asks for that you have, and what you don't.
- A morning habit beats a one-off lookup. Paste-a-link moves to later.
- Reframed problem: *How might we show a developer the openings whose asked-for skills are mostly
  theirs, on the company's own board and recently seen open, without accounts or AI?*

## 3. All ideas

**Finding the right postings**

1. Stack fit: enter your skills, see which a posting asks for and which others it asks for.
2. How each skill is mentioned: in the title, required, one of several, nice to have, in passing.
3. Show the matching sentence from the posting as evidence.
4. Filter by years asked, level, remote, location and posted pay (keeping "pay not listed").
5. Hide or skip list kept in the browser.
6. Companies hiring for a stack.

**Morning habit**

7. Saved search as a URL (skills in the URL, no account).
8. "New since your last visit", kept in local storage.
9. Atom or JSON feed of a saved search that an assistant such as Claude can read directly.
10. Every link goes to the company's own board, with "last seen open" and the date.

**Before applying**

11. Paste a Greenhouse, Lever or Ashby link and see its history (brief #1).
12. Bookmarklet for the same (brief #2).
13. "Before you apply" card: age, reposts, edits, pay, other open copies (brief #3).
14. Lifetime curves: of postings that reach day N, what share close in the next week (brief #4).
    Publish dates are already stored, so a life-table estimate may work from a few weeks of observed
    closes instead of months. It assumes the dates are reliable and the weeks observed are typical.
15. Pay-range change history (brief #9).
16. Requirement changes: years or skills edited after posting.

**Shareable and public**

17. Monthly chart: what postings for a stack actually ask for, and how often .NET is one choice of many.
18. Share of openings that accept 2 years or less, over time.
19. AI engineer openings over time.
20. Monthly "state of the boards" page (brief #7).
21. Company hiring pulse pages and company compare (brief #10).
22. Shareable posting history page or image.

**Trust and engineering showcase**

23. Data-health page: boards checked, failures, too-large boards, coverage of each extracted field
    (brief #8).
24. Method page for how skill tags are decided, with known misses.
25. Open data download (brief #6).

**Remove or shrink**

26. Demote the company rankings if they don't help anyone find or judge a posting.

## 4. Supply check

The biggest risk was that these boards hold few .NET jobs. One sample was run on 2026-12-21: 150 boards
picked from `data/companies.json` (70 Greenhouse, 50 Ashby, 30 Lever), all read successfully, 9,537
postings. Skills and engineering titles were matched with rough regular expressions.

| Measure | Result |
|---|---|
| Software engineering titles | 1,075 |
| Mention .NET or C# | 40 (3.7%) |
| .NET or C# in the title | 1 |
| Of the 40, look like "one language of several" (crude rule) | 31 |
| Match 4 or more of the 6 must-have groups | 29 (2.7%) |
| Mention TypeScript / React / Azure | 283 / 250 / 75 |

Scaled naively to about 1,000 boards: roughly 270 postings mentioning .NET and perhaps 60 where it
isn't just one choice of several, **before** filtering for US, remote or pay. That is an estimate from
rough rules, not a measurement. The 40 came from only 13 companies.

So: a .NET-only morning feed would be thin. Two consequences:

- Build fit for **any** skill set, with Matthew's as the first one.
- Grow the board list toward companies that hire this stack. Many .NET employers may use Workday,
  iCIMS or others outside the three allowed sources (not checked).

## 5. Top 3 (accepted)

### 1. Stack fit, with the gaps shown

- **Problem:** search matches one keyword and ignores the nine other requirements.
- **For:** developers with a specific stack; Matthew first.
- **What:** list your skills. Each posting shows "asks for 5 of yours; also asks for Kubernetes, Go",
  and how each was mentioned. Sort by fewest other asks. Facts about your list, not a score of the job.
- **Why tl;da:** it reads postings straight from the source and already reads many descriptions for
  pay. Rules only, no AI; store tags, never the description.
- **Size:** L. Vocabulary, extraction, backfill, filter UI.
- **Risks:**
  - Extraction errors, especially required vs nice to have, or a company-wide stack blurb.
  - Only skills in the vocabulary can be counted as gaps. Years, domain and degree are not covered
    unless added.
  - Free-tier cost: 10 ms CPU per invocation; Ashby and Lever descriptions are read only when pay
    needs them today; Greenhouse needs one detail fetch per posting (30 per crawl run now), so a
    backfill of tens of thousands of postings is slow. Queue and D1 write budgets need sizing.
  - Whether HiringCafe or others already do this well has **not** been checked.

### 2. Morning page with links that work

- **Problem:** assisted search returns stale, broken or sketchy links.
- **For:** an active job seeker; also their assistant.
- **What:** a saved search in the URL, "new since your last visit", a feed, direct company-board links,
  "last seen open" on each.
- **Why tl;da:** it re-reads the boards, records closes and never links to a reposting site.
- **Size:** S to M on top of #1. A title-only version could ship before #1.
- **Risks:**
  - "Fresh" has limits: about one pass a day, two misses before a close, and too-large boards are
    skipped. Show the date rather than promise the link is live.
  - Thin supply for narrow stacks (§4).
  - Feed and query traffic against D1 read limits; queries must not scan raw postings per request.

### 3. Monthly "what the postings ask for" chart

- **Problem:** nobody can tell how often a stack is really the job; nothing to share or return to.
- **For:** developers on LinkedIn; a hiring manager reading Matthew's post.
- **What:** one or two dated charts per month from the same tags, such as the share of .NET mentions
  that are one choice of several, or openings accepting 2 years or less.
- **Why tl;da:** it has its own tags and history.
- **Size:** S once #1's tags exist.
- **Risks:** a wrong tag becomes a public wrong claim; late December is unrepresentative; changes in
  the board list must not read as market changes.

### Next in line

- **Lifetime curves (#14):** the best data-engineering showcase, but Matthew's chosen message is
  "ships useful full-stack products". Revisit after #1 and #2.
- **Paste-a-link (#11):** small and cheap; less useful than expected if most checks are on new postings.
- **Data-health page (#23):** worth doing alongside #1 so extraction coverage is visible.

## 6. Brief §9 open questions

| Question | Where it stands |
|---|---|
| Where and when would a check change what you do? | Answered: the moment is finding, not checking (§1, §2) |
| Lookup first or curves first? | Proposed: neither first; fit and the morning page come before both |
| Is publishing raw history OK under each ATS's terms? | **Not checked.** Also covers quoting sentences from descriptions (idea 3) |
| What gets measured with no accounts or cookies? | **Not discussed.** Likely only Cloudflare traffic analytics and feed request counts |

## 7. Questions for grilling

1. Is fit (L) worth building before anything small ships?
2. What counts as a "miss"? Is one unknown tool fine? Does "nice to have" count?
3. Who besides Matthew wants this, and how would we know?
4. Would Matthew open it every morning with only a few new matches a week?
5. How accurate must tags be before they are shown? A hand-labelled set of about 100 postings would
   measure it.
6. Which employers that hire .NET are on Greenhouse, Lever or Ashby and not yet listed?
7. Do the ATS terms allow storing tags and quoting a sentence?
