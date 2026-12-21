# tl;da roadmap

Date: 2026-12-21. Step 5 of the planning chain (brief → brainstorm → grilling → spec → **roadmap** →
sprint plan). Inputs: `01` to `04` in this folder.

**Horizon:** six months, to June 2027. Success by then (brief §0): helps Matthew get hired, real
traffic, useful in Matthew's own search. No hard deadline; the windows below are targets, not
commitments.

**Status:** draft. Nothing here has started.

## Now: Stack fit (from late December 2026)

One thing at a time, in this order. Detail and "done when" are in `04-spec.md` §5 and §8.

| # | Item | Outcome | Depends on | Needs Matthew | Status |
|---|---|---|---|---|---|
| 1 | Spike: CPU cost of tagging, share of "country not stated" | Go, or change the plan | — | — | Not started |
| 2 | Terms check for storing tags from all three job boards | Release is allowed, or the plan changes | — | Decide if unclear | Not started |
| 3 | Vocabulary, extraction, AI-labelled test set, scores | Tags pass 90%, or "mentions only" | 1 | — | Not started |
| 4 | Tag in the crawler and backfill | Technical postings tagged | 3 | Production migration, deploy | Not started |
| 5 | Search index, API and the `/fit` page | Usable search with misses shown | 4 | Deploy | Not started |
| 6 | New since last visit, home entry, method and privacy; release | Testers can be invited | 2, 5 | Deploy | Not started |

**Gates**

- After 1: if tagging cannot fit 10 ms CPU, settle the workaround before item 4.
- After 3: if precision or recall misses 90%, stop and fix or cut. Do not build the crawler work on it.
- After 6: Matthew uses it twice a week for two weeks and 3–5 developers report errors.

## Next: prove it and show it (about February to March 2027)

In priority order. Start once release gates are met.

| Item | Outcome | Depends on |
|---|---|---|
| Fix what testers and Matthew report | Fewer wrong tags | Release |
| Grow the board list toward employers hiring common stacks | More matches for narrow searches | Fit released |
| LinkedIn post about Stack fit | Traffic; something a hiring manager sees | Testers' errors fixed |
| "What the postings ask for": one chart and post | A shareable finding | Accuracy bar passed, full January data |
| Data-health panel (share tagged, boards skipped) | Trust, visible engineering judgement | Tagging live |
| Recheck the competitive brief, including who else does skill-gap matching | Positioning still holds (due about March) | — |

## Later: decide after real use (April to June 2027)

Directions, not promises. Each needs a reason from usage before it starts.

| Item | Start it if |
|---|---|
| Saved-search feed an assistant can read | People return and ask for it |
| Posting lifetime curves | Fit is stable; there are enough observed closes |
| Paste-a-link history check | Testers want to check postings found elsewhere |
| Monthly chart | The first post gets a response |
| Minimum-pay filter, hide list, re-tag on description edits, report link | Testers hit the gap |
| More countries and skills | Visitors outside the US or with other stacks show up |

## Not doing

Accounts or email, AI in the product, match scores or "ghost" labels, resume tools, sources beyond
Greenhouse, Lever and Ashby, and competing on coverage or keyword search.

The brief's other ideas (company compare, pay-range history, open data download, bookmarklet) are
parked with no date.

## Risks and dependencies

| Risk | Affects | Response |
|---|---|---|
| Tagging exceeds the CPU limit | Items 1, 4 | Spike first |
| Tags miss 90% | Items 3 onward | "Mentions only" fallback, or stop |
| Job-board terms forbid it | Release | Check early (item 2) |
| Too few matches for a narrow stack | Release value | Adjustable minimum, more boards |
| AI-labelled test set reads as weaker evidence | Hiring goal | Say so plainly; spot-checks stay optional |
| Free-tier limits as the board list grows | Next | Re-measure before adding boards |
| One person's time | Everything | One "Now" item at a time |

**Housekeeping, outside the roadmap:** `docs/PROGRESS.md` is out of date (brief §8), and the pay-figure
oddities in brief §8 should be checked before any pay filter is built.

## What changed from the brief's first cut

The brief suggested paste-a-link, feeds and data health first, with lifetime curves as the headline.
Brainstorm and grilling showed the pain is **finding** postings worth opening, so Stack fit comes
first and those move to Next or Later.
