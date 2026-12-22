# Stack-fit extraction accuracy (SF-06)

Scored 2026-12-21 with `apps/api/scripts/fit-score.ts`. `SKILLS_VERSION` 1.
Labels SHA-256 (frozen, verified by the script): `979267ff7a14b45e4d1a128bd6f6f5f86aba8effa3243e1a9b521d08f8fc1401`.
100 held-out postings, 459 labelled skill-on-posting pairs. The rules were not changed to score them.

**Checked against AI-labelled postings, not human-reviewed.**

## Scores (unit: one skill on one posting)

| Measure | Full classes | Mentions only (required + nice merged) |
|---|---|---|
| Precision | 92.5% (430 of 465 extracted) | 92.5% |
| Recall | 93.7% (430 of 459 labelled) | 93.7% |
| Class accuracy, over correct skills | **74.0%** (318 of 430) | 80.0% (344 of 430) |
| Years accuracy, over 67 postings with years extracted | 89.6% (60 of 67) | 89.6% |

A skill in any `one_of` group counts as one_of. In mentions-only mode one_of stays its own class.

## Label agreement (from `sf-label-agreement.md`)

Two Haiku labellers, a Sonnet adjudicator. Both labelled the skill on 91.7% of pairs; of those, 95.0%
agree on class; years agree on 98.0% of postings; 39 postings needed adjudication.

## Verdict: GO WITH "MENTIONS ONLY"

Precision and recall clear 90%. Class accuracy (74.0%) is under 90%, and merging required and nice only
lifts it to 80.0%, so the class split is not reliable. Show matched skills as "mentioned", not
required or nice. Class accuracy stays below the bar even in mentions-only mode, because the main
confusion is one_of against required (below). Years accuracy is 89.6%, just under 90%, so show years
as "asked about N years" with care or leave it out until tuned. Per the ticket, SF-05 may take one more
tuning round on the tune set only; that is a choice for the coordinator, not required for this gate.

## Known misses (in my own words)

1. **Alternatives read as hard requirements (71 of the 112 class errors).** Languages or tools the
   labellers grouped as "any of these" are extracted as individually required.
2. **Nice-to-haves read as required (22).** Items under a "preferred" or "familiarity" style cue, or
   after a switch of section, are still filed as required.
3. **Real one_of groups collapsed the other way (15).** Some alternatives came out as nice or as a
   hard requirement of one member.
4. **Large-language-model skill missed (6).** LLM work phrased in other words than the vocabulary
   knows, mostly where it is required.
5. **Mobile languages missed (about 4).** Swift and Objective-C skipped when the role is a mobile
   platform role and the language is implied rather than named.
6. **Data tooling missed (about 6).** Spark, Databricks, R and MATLAB named in lists the extractor
   did not read as skill lists.
7. **Web stack over-tagged as required (about 7).** React, JavaScript, TypeScript added as required
   where the labellers saw them as an example or an alternative.
8. **Cloud and delivery extras (about 6).** AWS, GCP, Git and CI/CD extracted where the labellers saw
   only a passing mention or a company description.
9. **Years drift (7 of 67).** Two postings got 15 years where the labellers saw none (likely a
   company age or a different count); others took a lower or higher figure from a range or a second
   mention.
10. **Terraform, SQL and REST missed occasionally (about 4).** Named inside longer phrases.

## Round 2 (SKILLS_VERSION 2, scored 2026-12-21)

The round-1 set above was spent on tuning (classes 74.0% → 92.9%, years 89.6% → 96.9% on it). Version 2
was then scored once on a fresh set: 100 new held-out postings, labels frozen at SHA-256
`fd390b26e2a29ebc720cd13d34f271580537c52f72447d6b61bdf3dccee2f8dd` (see `sf-label-agreement-round2.md`).
**Checked against AI-labelled postings, not human-reviewed.**

| Measure | Round 2 |
|---|---|
| Precision | 94.2% (409 of 434) |
| Recall | 96.0% (409 of 426) |
| Class, three-way (required, one-of, nice) | **74.8%** |
| Class, "asks for" (required or one-of) vs nice | **91.2%** |
| Years | 97.0% (65 of 67) |

Confusion on correct skills: required→one-of 51, nice→required 17, one-of→required 16, one-of→nice 9,
required→nice 6, nice→one-of 4. The tuning gain on round 1 did not carry over: the split between
"required" and "any of these" is where the rules and the labellers disagree. "Asks for" vs "nice to have"
and years both clear 90%.

## SKILLS_VERSION 3 (2026-12-21)

Prompted by a real posting whose "(e.g. Go, Node.js, TypeScript, ...)" list lost Go. Seven ambiguous names (Go, Rust,
Swift, Spring, Express, Rails, Spark) now also count when written as a name beside another known skill in a list. The
change was written from that posting, before looking at the label sets, then scored once on each:

| Set | Version | Precision | Recall | Three-way class |
|---|---|---|---|---|
| Round 1 | 2 | 94.2% | 95.6% | 92.9% |
| Round 1 | 3 | 94.2% | 96.3% | 93.0% |
| Round 2 | 2 | 94.2% | 96.0% | 74.8% |
| Round 2 | 3 | 94.3% | 97.2% | 75.6% |

The table above is the list fix alone. Before release, version 3 also grew to 367 skills (chosen by counting names in
the lists of 17,782 real postings), left out a company's own product, and read years and skills written before a colon.
Scored on the same 108 labelled skills, the final rules give:

| Set | Precision | Recall | Three-way class | Years |
|---|---|---|---|---|
| Round 1 | 94.2% | 96.3% | 92.5% | 96.9% |
| Round 2 | 94.1% | 97.4% | 76.4% | 97.0% |

The 259 added skills and the job facts (clearance, US citizens or persons, sponsorship, on-call, degree) have no labels.
They were only checked by reading samples of real matches. The method page keeps the version 2 figures and says so.
