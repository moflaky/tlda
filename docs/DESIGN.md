# tl;da — design spec

Canvas (source of truth for visuals): https://claude.ai/artifact/BMtGxfpZBZteNtRakJZeRs
Tokens: `packages/ui/tokens.css`. Screen numbers below match the canvas.

## Principles

1. **Highlight, don't decorate.** Yellow (`--tl-highlight`) only marks what matters: the score, key phrases, the upgrade action. Everything else is ink on paper.
2. **Verdict first.** Every screen opens with the answer, then the evidence.
3. **Plain talk.** Translate HR-speak. Never invent numbers; unknowns render as `[X]`.
4. **Match = blue, Flag = orange,** always paired with an icon (✓, –, !) so color is never the only signal.

## Layout

- Side panel content width 400px (Chrome may render narrower; layout must work from 320px up).
- Panel structure: 52px header bar (white, bottom rule) → scrollable body on paper with 20–24px padding → optional sticky footer action.
- Cards: white, 1px `--tl-rule`, radius 14, padding 16–18. No shadows (pill is the only exception).

## Components (build in `apps/extension/src/ui/`)

| Component | Spec |
|---|---|
| `Header` | Variants: brand (wordmark + plan badge + History + Settings icon buttons), back (‹ + title + optional right action). Icon buttons 36–40px, `aria-label` required. |
| `Wordmark` | "tl;" + "da" with a highlighter underlay on "da" (`linear-gradient(transparent 58%, var(--tl-highlight) 58%)`), Space Grotesk 700. |
| `Button` | `primary` (ink bg, white text), `secondary` (white, 1px ink border), `highlight` (yellow bg, ink text), `ghost`. Heights 44 (default) / 48 / 52 (hero action). Radius 8, Inter 600 15px. |
| `PlanBadge` | Free: outline. Pass: highlight fill, label "Pass · 41 days left". Chip radius. |
| `UsageMeter` | 8px track `--tl-rule`, ink fill, caption below in 12px graphite. |
| `ScoreRing` | SVG ring r=50, stroke 12, track `--tl-rule`, value `--tl-match`, number in Space Grotesk 700. Sizes 96 and 120. `aria-label="Fit score 74 out of 100"`. Score < 50: value ring `--tl-graphite`. |
| `RequirementRow` | Icon (✓ match / – partial graphite / ! flag) + text + MUST (ink chip) or NICE (outline chip). Partial appends "· partial". |
| `FlagChip` + meaning | Chip with quoted phrase: warn/high → flag-soft bg + flag-ink text; positive → match-soft + match-ink; info → outline. Meaning in 13px ink-2 below. |
| `SalaryCard` | Range in JetBrains Mono 600 22px; badge "Listed" (outline) or "Inferred" (highlight); note in 12px graphite. |
| `UpsellCard` | Ink background, white text, PASS badge, highlight button. |
| `GhostRiskCard` | Header row: label "Is this job real?" + level chip: **Low risk** (match-soft bg, match-ink text, ✓ icon), **Medium risk** (highlight bg, ink text, ! icon), **High risk** (flag-soft bg, flag-ink text, ⚠ icon), **Not enough info** (outline, ? icon). Below: up to 4 signal rows, raising signals first, each an icon (▲ raises risk in flag-ink, ▼ lowers in match-ink) + the signal's `detail` sentence. Footer link "How we check" → short explainer sheet. `careers.status = pending`: last row shows a spinner and "Checking Acme's careers page…". Never the words "fake" or "real job". |
| `CompanyStatsCard` | "Will Acme answer?" Three numbers in JetBrains Mono: applied · heard back · interviews, plus a response-rate bar. Caption "From 38 tl;da users, last 6 months". States: numbers · below threshold ("Not enough tl;da data yet. Mark when you apply to help the next person.") · locked (numbers blurred-out placeholders "—", text "Share one outcome to unlock response rates, or get the Pass", button "How it works"). |
| `StatusMenu` | Chip-button showing the current status (Saved, Applied · Dec 4, Interviewing, Offer, Rejected, No response, Withdrawn) that opens a menu of all statuses. Colors: applied ink outline; interviewing/offer match-soft; rejected/no response graphite. |
| `ApplyToast` (content script) | Shadow-DOM, bottom-right above the pill, 320px card: "Applied to {company}?" + Yes (primary) / Not yet (ghost). Auto-dismiss 8 s. Never blocks the site's own apply flow. |
| `FollowUpCard` | Top of the panel body: "Heard back from {company}?" + "{title} · applied {n} days ago" + three buttons Interview / Rejected / Nothing yet. Dismiss × snoozes 3 days. Stacks max 3, then "+ N more in Tracker". |
| `Skeleton` | Rounded bars `--tl-rule` / `--tl-skeleton`; no shimmer in Phase 1, subtle pulse in Phase 3. |
| `StepList` | Progress list: done (blue check), active (spinner ring), pending (empty circle, graphite text). |
| `Pill` (content script) | Shadow-DOM root. 40px tall, radius 999, ink bg, white "Decode" text, 18px yellow ";" tile, `--tl-shadow-pill`. Fixed bottom-right 24px. Hidden while side panel decode is running. |

## Screens and states

Each screen lists the data it needs and every state an agent must build.

### 1 · Welcome
First open after install, or signed out. Headline "Too long? We read it.", three numbered value lines, primary "Continue with Google" (Phase 1: "Continue (dev)" → `/auth/dev`), secondary "See an example decode" (opens screen 6 with `/demo` data, read-only, banner "Example"). Footnote: "Free plan: 5 decodes a day with a Google account. No card needed."
States: default · signing in (button spinner, disabled) · sign-in error (inline message under buttons).

### 2 · Add your resume
"Step 1 of 2" header with Back and Skip. Drop zone (PDF/DOCX, ≤ 2 MB), "Paste resume text" secondary, privacy note card with lock icon.
States: empty · drag-over (ink dashed border, highlight-soft bg) · parsing (spinner in drop zone) · error ("Couldn't read that file. Try a PDF or paste the text.") · paste mode (textarea, 8,000 char counter, Save).
Skip → screen 4 with "No resume: you'll get the decode without a fit score" note.

### 3 · Confirm what we read
File card (name, pages, words, Replace), current title + years of experience (parsed locally; editable), skill chips (× to remove, + Add), "You're set" tip mentioning supported sites and Alt+Shift+D, primary "Looks right".
States: default · nothing parsed (title/years show "Not found, add it" inputs).

### 4 · Job detected
Shown when the active tab's adapter returned a job. On-page pill (see Pill). Panel: "DETECTED ON {SOURCE}" label, job card (title, company · location · type, word count + posted), resume line ("Comparing against {file}" or "No resume, add one" link), primary 52px "Decode this job", usage meter at bottom ("1 of 5 free decodes used today" + "Get the Pass" link; Pass: "Pass · 41 days left").
States: job detected · no job on this page ("Open a job post on LinkedIn, Indeed, Greenhouse, Lever, Ashby or Workday, or press Alt+Shift+D on any page." + list of recent decodes) · already decoded (button becomes "View decode" + small "Re-decode" link; re-decode of the same job + resume is free).

### 5 · Decoding
Header with Cancel. Score ring placeholder ("··"), "Reading the fine print…", StepList: Pulled the job description → Checking the company’s careers page → Separated must-haves from nice-to-haves → Checking against your resume → Looking for red flags. Sections render progressively as SSE `section` events arrive (requirements card fills first). Footer: "Usually 5–8 seconds. You can keep browsing."
States: streaming · cache hit (skip straight to screen 6, no animation delay) · cancelled (back to 4, nothing charged unless the model call already finished) · error → screen 4 with a dismissible error banner mapped from `error.code`.

### 6 · Results
Header: back, "{title} · {company}", copy-summary icon. Body order (verdict first):
1. **Score card:** ScoreRing + verdict + verdictDetail, with the `StatusMenu` chip under the verdict. No resume → "Add your resume to get a fit score" card in place of the ring.
2. **GhostRiskCard** ("Is this job real?").
3. **CompanyStatsCard** ("Will {company} answer?").
4. "In plain English": 3 bullets.
5. "Requirements vs you": RequirementRows, musts first. Without resume: MUST/NICE only, no icons.
6. "Read between the lines": FlagChips + meanings. None → "No red flags found. Nice."
7. Salary card.
8. Pass upsell card (free) **or** "Tailor my resume" entry card (Pass). Title uses the first gap: "Close the {gap} gap".
9. Footer: primary "I applied" (sets status; becomes the StatusMenu once applied) and "Was this right?" (thumbs).
States: full · no resume · ghost pending (careers check still running) · ghost unknown · company stats locked / below threshold · example/demo (banner "Example decode", actions disabled except Sign in).

### 7 · Tailor (Pass)
Header back + "Tailor for {company}" + Pass badge. Tabs: Bullets · Cover letter · Interview Qs. Tone chips (Direct, Formal, Warm). Bullets tab: cards with YOURS (struck through) → FOR THIS JOB (job phrases highlighted), Regenerate + Copy per card; note "Brackets mark numbers only you know. We never invent metrics."; footer "Copy all N bullets". Cover letter: editable textarea + Copy. Interview Qs: question + "why they'll ask".
States: generating (skeleton cards) · result · tailor quota reached ("You've used today's 15 tailors. Resets {time}.") · no Pass (never reachable; route guard sends to screen 8).

### 8 · Get the Pass (402 quota_exceeded, 403 plan_required, or any "Get the Pass" link)
Close button. Headline varies by entry: "That's today's 5 free decodes" (with reset countdown) / "Tailoring comes with the Pass" / "Get the Pass". One offer card: **Job Hunt Pass, $19, 60 days, one-time**: 40 decodes a day, premium fit scoring, tailored bullets + cover letters + interview questions, company response rates, full tracker + CSV. Line under the price: "No subscription. Nothing renews." Primary highlight "Get the Pass" → Stripe Checkout in a new tab; panel shows "Waiting for payment…" and polls `/me` (3 s, up to 60 s) → success state "You're in until {date}" with confetti-free check icon. Footnote: "Secure checkout by Stripe." Free-limit entry also shows "Or wait: free decodes reset in 6h 12m".
Pass holder at 40/day sees a fair-use variant: "That's today's 40. Resets in {time}." with no offer.

### 9 · Tracker (history)
Title "Tracker", Export (Pass; free shows lock + upsell). Search input. Filter chips: All, Applied, Interviewing, Waiting (applied, no update), Saved, High ghost risk, 70+ fit. Rows: score tile (blue ≥ 60, rule-gray otherwise, "—" without resume), title, company · status date, `StatusMenu` chip, small ghost dot (orange for high, yellow medium) with `aria-label`. Grouped headings: "Needs an update" (follow-ups due) first, then by date.
Free footer: "Free plan keeps 50 jobs; anything you applied to is kept for good."
States: list · empty ("Nothing here yet. Decode a job to start your tracker.") · no results · loading more.

### 10 · Settings
Account card (email, sign-in method, plan badge; Pass shows days left + "Extend 60 days" button; free shows usage meter + "Get the Pass"), Resume card (Replace, Remove), Sharing card (toggle "Share my outcomes anonymously", on by default, with one-line explainer: "Only counts like '38 applied, 4 heard back' per company, never your name or resume."), Behavior card (toggles: show pill on job pages; ask "Applied?" when I click Apply; auto-decode when panel opens [default off, it spends quota]; shortcut display → chrome://extensions/shortcuts), Privacy card (Clear history, Delete account and all data with confirm), Sign out.

### 11 · Free tier paused (503 free_paused)
Clock icon tile, "Free decodes are busy today", local reset time from `resetsAt`, remaining free decodes preserved, "While you wait" links (history, example decode), "Pass holders aren't affected.", primary highlight "Get the Pass", secondary "Remind me when it resets" (chrome.alarms + notification; Phase 3, hide until built).

### 12 · "Applied?" toast (on the job site)
`ApplyToast` appears when the user clicks the site's Apply / Easy Apply for a job they decoded in the last 24 h. Yes → status `applied` (via `apply_click_toast`), toast changes to "Saved to your tracker ✓ We'll check in next week." First time only: one extra line "Your outcome is shared anonymously to show response rates. Change in Settings." Not yet → dismiss. The panel shows the same toast after copying tailored text (via `copy_toast`).

### 13 · Follow-up card
`FollowUpCard`s at the top of screens 4 and 9 when `followUpsDue > 0`; extension icon badge shows the count. Interview → `interviewing`, Rejected → `rejected`, Nothing yet → stays `applied` and schedules the day-21 prompt (at day 21, Nothing yet → `no_response`). After an answer: inline "Thanks, that helps the next person" for 2 s.

## Error code → UI map

| code | UI |
|---|---|
| `unauthorized` | Silent refresh; if refresh fails → screen 1 |
| `account_flagged` | Screen 4 banner: "Your account is paused. Contact support." |
| `not_a_job` | Screen 4 banner: "This doesn't look like a job post." |
| `job_too_long` | Banner: "This post is unusually long; we decoded the first part." (client trims before sending, so rare) |
| `duplicate` | Ignore (button was double-clicked) |
| `rate_limited` | Banner: "Slow down a little. Try again in a minute." |
| `quota_exceeded` | Screen 8 |
| `plan_required` | Screen 8, tailoring headline |
| `free_paused` | Screen 11 |
| `service_paused`, `model_error` | Banner: "tl;da is having trouble right now. Nothing was charged." |

## Marketing site (Phase 3)

Single page, sections: nav, hero (headline, highlighted mock post + dark score card), How it works (3 steps), "We speak fluent HR" phrase table, privacy band (ink background), pricing with Monthly/Yearly toggle, FAQ (`<details>`), final CTA, footer (Privacy, Terms, Contact). Routes `/privacy` and `/terms`. Must work at 360px width.

## Copy rules

Plain verbs, second person, no exclamation marks except "Nice." on no-flags. Never call the free tier "trial". Never call a job "fake" or "real"; say "ghost risk" and show the reasons. Say "decode", not "analysis". Numbers we don't know are written as a range labeled "inferred" or as `[X]`.
