# Stack-fit labelling, round 2: agreement and adjudication

Two independent labellings (A and B) of the same 100 postings were adjudicated against
`docs/planning/sf-labelling-guide.md`. Final file: `apps/api/scripts/.fit-labels/labels-round2-final.json`
(100 entries, same schema as A and B).

## Agreement between the two labellers

Unit: one skill on one posting, with class required, one_of or nice. 423 skill-on-posting pairs were labelled by at least one labeller.

| Measure | Result |
|---|---|
| Both labellers include the skill (presence) | 401 of 423 = 94.8% |
| Class also agrees, among those 401 | 379 of 401 = 94.5% |
| Years agree | 87 of 100 postings |

## Adjudication

- Postings where A and B differed (skills, class or years): **31**. Each was re-read against the guide.
- Second pass over all 100 postings for skills both labellers missed or both misclassified: **21 fixes across 12 postings** (an element where A and B agreed and the final label differs).
  - Skills both missed: 10 (CI/CD on four postings, Git on one, REST on one, plus Git, C, LLM and Kafka on others).
  - Skills both put in the wrong class: 9 (an any-of group labelled required or nice, a "preferably" language labelled required, and one CI/CD mention in a responsibility labelled nice).
  - Years both recorded against the smallest-number rule: 2.
- Years rule applied: the smallest number of years asked of the candidate for anything required (including a management or specialty sub-requirement); numbers tied only to nice-to-haves, degrees or company history are ignored.
- Judgement calls: a "such as" list counts as one_of only where the members can substitute for each other (languages, clouds, databases, BI tools). A list of different tools is left as required. A single on-vocabulary member in an "or similar" list is labelled required.

## Five example disagreements (described, not quoted)

1. **Years, engineering manager role.** The posting asks for a large total of engineering experience and a smaller figure for managing teams. One labeller recorded the total, the other the smaller number. The guide says to record the smallest, so the smaller figure was used. The same rule was applied to a few similar postings both labellers had marked with the larger number.
2. **Platform engineer, container and cloud tools.** One labeller marked Terraform, Kubernetes and Docker required. The other put them in a one-of group. The sentence offers them as examples of cloud and container experience, and they are different tools rather than substitutes, so required stands.
3. **Mobile SDK role.** One labeller put iOS and Android in a one-of group, the other made both nice-to-have. The responsibilities require deep expertise in at least one of the two platforms, so one_of was kept. The Swift and Kotlin lines sit under "desirable" and stay nice.
4. **Cloud security program manager.** One labeller made AWS, GCP and Azure all required, the other made them a one-of group. The program covers all three clouds, so they were kept required. Terraform and CI/CD stayed required and Kubernetes stayed nice.
5. **Infrastructure role with a list of equivalent delivery tools.** The labellers disagreed on whether Helm and GitHub Actions were both required. The text lists them with other GitOps tools and "or equivalents", so the final label is a one-of group of the two.

## Frozen file

SHA-256 of `labels-round2-final.json`:

`fd390b26e2a29ebc720cd13d34f271580537c52f72447d6b61bdf3dccee2f8dd`

Labels made by AI agents (two Haiku labellers, Sonnet adjudicator), not human-reviewed.
