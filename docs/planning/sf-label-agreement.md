# Stack-fit accuracy set: label agreement (SF-04C)

Two independent labellers (A, B) labelled the same 100 holdout postings against
`docs/planning/sf-labelling-guide.md`. An adjudicator resolved every difference.

Labels made by AI agents (two Haiku labellers, Sonnet adjudicator), not human-reviewed.

## Agreement (unit: one skill on one posting)

| Measure | Result |
|---|---|
| Skill-on-posting pairs (union of A and B) | 459 |
| Both labelled the skill (agree on presence) | 421, **91.7%** of pairs |
| Of those, same class (required / one_of / nice) | 400 of 421, **95.0%** |
| Years agree (including both "none") | 98 of 100 postings, **98.0%** |
| Postings with any difference (presence, class, group or years) | 39 |

## Adjudication

- Postings adjudicated: **39** of 100. The other 61 kept the shared label.
- Fixes where A and B agreed: **0**. A check of every agreed label's context (heading, negation,
  skills absent from the text) found nothing clearly wrong under the guide. The check looked at
  labelled skills only, not at skills both labellers missed.
- Outcome of the 39: 21 follow A, 10 follow B, 8 are a mix or a new call.

Rules applied for recurring splits:

- A skill named in a "such as / like / e.g." list is a one-of group of the in-vocabulary names,
  even when only one name is on the vocabulary.
- A skill named in the job title or in a "what you'll do" line is required when the requirements
  do not say otherwise.
- "Familiarity with", "valued but not required" and "bonus" lines are nice-to-have.
- Years that sit under a preferred heading are not counted.

## Example disagreements

1. **ashby-1247.** One labeller skipped CI/CD although the role's duties include owning the
   pipelines end to end. Resolved: required.
2. **ashby-35281.** The labellers split on which mobile languages are asked. The posting wants a
   primary platform language (Kotlin or Swift) plus hands-on Kotlin Multiplatform work. Resolved:
   Kotlin required, Swift as an alternative, and CI/CD required because testing and release
   tooling is a listed requirement.
3. **greenhouse-20393.** One labeller recorded MySQL and PostgreSQL as required and left out SQL
   and REST. The posting asks for relational database expertise (those two as examples) and for
   building REST APIs. Resolved: SQL and REST required, the two databases as a one-of group.
4. **greenhouse-32682.** One labeller made LLM experience required, the other nice-to-have. It
   sits in a section the posting calls valued but not required, which also holds the JavaScript
   framework line. Resolved: LLM and Angular nice-to-have.
5. **lever-28837.** The labellers differed on years (8 versus none). The only years figure is
   under a preferred-qualifications heading. Resolved: none.

## Freeze

`apps/api/scripts/.fit-labels/labels-final.json`, 100 entries, same schema as the inputs.

SHA-256: `979267ff7a14b45e4d1a128bd6f6f5f86aba8effa3243e1a9b521d08f8fc1401`
