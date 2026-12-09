# P3-00 notes (companion to p3-00-scan-first.html)

Mockups only. Nothing under `apps/` or `packages/` was changed.

## 1. Word counts, proposed result (sample decode: Backend Engineer, Northwind)

Counted as visible words, excluding symbols (`·`, `←`, `▾`) and numbers-as-glyphs counted as 1 word each.

| Block | Text | Words |
|---|---|---|
| Header | "Backend Engineer · Northwind" (back and copy are icon-only) | 3 |
| Fit cell | "74" + "Fit" | 2 |
| Ghost cell | "Low" + "Ghost risk" | 3 |
| Salary cell | "$140–170k" + "Listed" | 2 |
| Verdict | "Worth applying. You meet 4 of 6 musts; Kubernetes is the gap." | 11 (limit 15) |
| Status chip | "Saved" | 1 |
| **Verdict strip subtotal (incl. header)** | | **22** |
| Requirements row | "Requirements 4 of 6 met · gap: Kubernetes" | 7 |
| Flags row | "Flags 2 to watch" | 4 |
| Salary row | "Salary Listed · fair for the level" | 6 |
| Company row | "Company Too few reports yet" | 5 |
| Ghost reasons row | "Ghost reasons 1 raises, 2 lower risk" | 7 |
| **Rows subtotal** | | **29** |
| Pass card (if shown) | "Close the Kubernetes gap · Tailor my resume · Pass" | 8 |
| Footer | "I applied" | 2 |
| **Whole first screen** | strip + rows + upsell + footer | **61** (53 without the upsell card) |

Reading against the card's "Done when" (score, ghost level, salary and verdict in <= 40 words): the strip is 22 words, so it passes with room to spare. If the founder reads "above the fold" as everything visible in 640 px, the first screen is over 40 (53-61). Ways to get under 40 if needed: drop the Salary and Company rows (salary is already in the strip; company stats can sit under the Ghost reasons row) -> strip 22 + Requirements 7 + Flags 4 + Ghost 7 + footer 2 = 42; also shorten the Ghost gist to "3 reasons" -> 38. Needs a decision (open question 1).

Today (estimate, current copy + prompt limits): about 330 words in the full decode, about 70 in the first 640 px. Treat as approximate; I counted from the components, not from a render.

Word budgets used in the mockups: headlines <= 6 words (longest: "Close the Kubernetes gap", 4), bullets <= 12 words (longest requirement: "Event-driven systems, queues", 3), verdict <= 15 (longest: 11).

Per-section gist formulas (all <= 8 words, built client-side from structured data, not from model prose):

| Section | Gist template | Example |
|---|---|---|
| Requirements | `{met} of {total} met · gap: {first gap}` | 4 of 6 met · gap: Kubernetes |
| Flags | `{n} to watch` / `None found. Nice.` | 2 to watch |
| Salary | `Listed · {fair for the level / above / below}` or `Not listed` / `Not listed · inferred range` | Listed · fair for the level |
| Company | `{n} reports · {x}% heard back` / `Too few reports yet` / `Share one outcome to unlock` (locked) | Too few reports yet |
| Ghost reasons | `{r} raise, {l} lower risk` or `Checking careers page…` | 1 raises, 2 lower risk |

Note "fair for the level" needs a comparison the app does not make today (salary is only listed or inferred). Either drop it ("Listed" / "Inferred") or add a field; see open question 3. For the build I would ship "Listed" / "Inferred guess" only.

## 2. DESIGN.md copy lines I would shorten (old -> new)

| Where | Old | New |
|---|---|---|
| Screen 1 headline block | Open-ended intro paragraph "Open any job post and tl;da tells you what it really asks for, what it's hiding, and how well you fit." | Remove (the three lines carry it) |
| Screen 1 line 01 | Fit score against your resume, with the evidence | Fit score with the evidence |
| Screen 1 line 02 | Must-haves vs nice-to-haves, separated | Must-haves vs nice-to-haves |
| Screen 1 line 03 | Red flags and a salary signal, in plain English | Red flags and salary, in plain English |
| Screen 1 footnote | Free plan: 5 decodes a day with a Google account. No card needed. | Free: 5 decodes a day. No card needed. |
| Screen 5 | "Reading the fine print…" + 5-step StepList | One progress line: "Reading the post · 1 of 5" (+ 5-segment bar) |
| Screen 5 footer | Usually 5–8 seconds. You can keep browsing. | About 5–8 seconds. Keep browsing. |
| Screen 6, ghost card heading | "Is this job real?" | Remove the heading (the strip says "Ghost risk"). **This heading breaks the copy rule "never call a job fake or real"; it should go regardless of P3-00.** |
| Screen 6, company stats heading | Will {company} answer? | Company (row label; the long name stays out of the row) |
| Screen 6, requirements | Requirements vs you | Requirements |
| Screen 6, flags | Read between the lines | Flags |
| Screen 6, "In plain English" card (3 bullets, ~45 words) | separate card | Cut from the default view. Its job is done by the verdict. Keep it as the pane of an optional "Summary" row, or drop it (open question 2) |
| Screen 6, upsell title | Close the {gap} gap | Same (already short); hide when fit < 50 |
| Screen 6, flags empty | No red flags found. Nice. | None found. Nice. |
| Screen 4, usage meter | 1 of 5 free decodes used today | 1 of 5 free today |
| Screen 4, no-job state | Open a job post on LinkedIn, Indeed, Greenhouse, Lever, Ashby or Workday, or press Alt+Shift+D on any page. | Open a job post, or press Alt+Shift+D. (Supported sites go in the listing and the "You're set" tip.) |
| Screen 4, no resume | No resume: you'll get the decode without a fit score | No resume, so no fit score. |
| Screen 3 tip | "You're set" tip mentioning supported sites and Alt+Shift+D | Keep; it is now the only place the site list lives |
| Screen 8 | No subscription. Nothing renews. | Keep (already tight) |
| Screen 12 toast | Saved to your tracker ✓ We'll check in next week. | Saved ✓ We'll check in next week. |
| Screen 12 first-time line | Your outcome is shared anonymously to show response rates. Change in Settings. | Shared anonymously. Change in Settings. |
| Screen 10 sharing explainer | Only counts like '38 applied, 4 heard back' per company, never your name or resume. | Counts only, like "38 applied, 4 heard back". Never your name or resume. |
| Screen 13 | Thanks, that helps the next person | Thanks. That helps others. |
| Copy rules | (add) | Add: "Section headline <= 6 words, bullet <= 12, verdict <= 15. Don't repeat a number or icon in words." |

Not changed: error-code banners (already one line, wording is functional).

## 3. PROMPTS.md fields that need tighter word budgets (list only)

Character caps today are generous; the new budgets are words, and are checked in the eval.

`analyze_job` (step 1):
- `summary[]` (3 strings, <= 200 chars each): becomes the optional Summary pane or goes away; if kept, <= 12 words each. If dropped, remove it from the output entirely: it is about 45 output words and the cheapest saving.
- `requirements[].text` (<= 120 chars): <= 12 words (aim 8).
- `flags[].meaning` (<= 160 chars): <= 12 words.
- `flags[].phrase` (<= 80 chars exact quote): keep, but cap at 8 words (it is a quote).
- `flags` count (0-6): consider 0-4 so "n to watch" stays meaningful.
- `salary.note` (<= 160 chars): <= 10 words.
- `evergreen.phrases` (max 3, <= 80 chars): cap at 2, <= 8 words.
- New or derived: `salary` comparison label if "fair for the level" is kept (open question 3).

`match_resume` (step 2):
- `verdict` (<= 120 chars): <= 15 words, hard rule, and must start with the stance ("Worth applying." / "Stretch." / "Skip unless you know someone.").
- `verdictDetail` (<= 200 chars): <= 15 words, or drop and let the client build "You meet 4 of 6 musts; {gap} is the gap" from `requirements` and `gaps` (saves tokens and removes a place the model can disagree with its own table).
- `requirements[].evidence` (<= 160 chars): <= 12 words.
- `gaps[]` (<= 5, "short"): each <= 4 words; the first one is quoted in the Requirements gist, so it must be a noun phrase ("Kubernetes", not "No Kubernetes experience in production").

Tailoring (step 3): unchanged by P3-00 (long-form output by design).

Ghost signals come from `packages/shared/src/ghost.ts` (rules, not a model): `GhostSignal.detail` strings are shown in the Ghost reasons pane and need the same <= 12 word budget, applied in code and unit tests, not in a prompt.

After tightening: re-run the eval, and enforce budgets with `stripRequirementIds`-style guard code so an over-long field is trimmed or rejected server-side instead of trusting the model.

## 4. Open questions for the founder

1. Is "above the fold" the verdict strip (22 words, passes) or the entire first 640 px (53-61 words)? If the latter, which of the two rows (Salary, Company) can merge or drop?
2. Drop the "In plain English" summary entirely (saves output tokens, one fewer section) or keep it as an optional sixth collapsed row?
3. Salary gist: are we okay with only "Listed" / "Inferred guess" for now, rather than a "fair for the level" judgment we cannot compute yet?
4. Google button font: self-host Roboto Medium for this one button (+ one font file in the bundle), or accept the system fallback?
5. Hide the Pass upsell when fit < 50 (shown in 3d): agreed?
6. Merge screen 5 into screen 6 (one layout, skeletons in place) as shown, or keep a separate Decoding screen?
