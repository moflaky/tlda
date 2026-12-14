Note (2026-12-13): screens 1–13 describe the retired extension; the tokens, components, motion and accessibility rules still apply to apps/site. See docs/pivot/INDEX-SPEC.md.

# tl;da — design spec

Canvas (source of truth for visuals): https://claude.ai/artifact/BMtGxfpZBZteNtRakJZeRs
Tokens: `packages/ui/tokens.css` (light values on `:root`, dark values under `[data-theme="dark"]` and `prefers-color-scheme`). Contrast of every pair: `docs/design/contrast.md`. Screen numbers below match the canvas. The tracker redesign and dark mode mockup is `docs/design/mockups/p3-polish-tracker-dark.html`.

## Principles

1. **Highlight, don't decorate.** Yellow (`--tl-highlight`) only marks what matters: the score, key phrases, the upgrade action. Everything else is ink on paper.
2. **Verdict first.** Every screen opens with the answer, then the evidence.
3. **Plain talk.** Translate HR-speak. Never invent numbers; unknowns render as `[X]`.
4. **Match = blue, Flag = orange,** always paired with an icon (✓, –, !) so color is never the only signal.

## Dark mode

Same tokens, a second set of values, so components never change. **Settings › Appearance** has System / Light / Dark (default System). The choice is stored in `chrome.storage.local` and mirrored to `localStorage`; `public/theme-boot.js`, a blocking classic script in the panel's `<head>`, reads the mirror and sets `data-theme` on `<html>` before first paint (no flash). System sets no attribute and `prefers-color-scheme` in `tokens.css` decides; Light and Dark pin it. Dev builds take `?theme=dark|light` on any `?state=` URL.

- **The highlighter.** Yellow stays the brand accent. Behind text it is `--tl-marker` (solid yellow in light, 32% yellow in dark, so the text stays readable); text on a *solid* yellow fill (buttons, chips, the pill's ";" tile) is `--tl-on-highlight`, dark in both themes. Never paint `--tl-highlight` behind running text.
- **Inverted surfaces.** `bg-ink` surfaces (pill, toasts, primary buttons, the upsell card) flip with the theme: light with dark text in dark mode.
- **New tokens:** `--tl-marker`, `--tl-on-highlight`, `--tl-warn` (medium-risk amber text), `--tl-good` (Offer dot), `--tl-shadow-menu`.
- **Google sign-in button** is Google's own variant per theme (`--brand-google-btn-*` in `styles.css`): white / neutral outline in light, `#131314` fill, `#8E918F` outline, `#E3E3E3` text in dark.
- **Content script.** The pill and toast live in a Shadow DOM root with the same tokens (`:root` rewritten to `:host`), so they follow the *job site's* `prefers-color-scheme`, not the panel's setting.
- **Contrast.** Every drawn text pair is at least 4.5:1 (UI parts and large text 3:1) in both themes; `packages/ui/test/contrast.test.ts` fails the build otherwise and regenerates `docs/design/contrast.md`.

## Layout

- Side panel content width 400px (Chrome may render narrower; layout must work from 320px up).
- Panel structure: 52px header bar (white, bottom rule) → scrollable body on paper with 20–24px padding → optional sticky footer action.
- Cards: white, 1px `--tl-rule`, radius 14, padding 16–18. No shadows (pill is the only exception).

## Components (build in `apps/extension/src/ui/`)

| Component | Spec |
|---|---|
| `Header` | Variants: brand (wordmark + plan badge + History + Settings icon buttons), back (‹ + title + optional right action). Icon buttons 36–40px, `aria-label` required. |
| `Wordmark` | "tl;" + "da" with a highlighter underlay on "da" (`linear-gradient(transparent 58%, var(--tl-marker) 58%)`), Space Grotesk 700. |
| `Button` | `primary` (ink bg, white text), `secondary` (white, 1px ink border), `highlight` (yellow bg, ink text), `ghost`. Heights 44 (default) / 48 / 52 (hero action). Radius 8, Inter 600 15px. |
| `PlanBadge` | Free: outline. Pass: highlight fill, label "Pass · 41 days left". Chip radius. |
| `UsageMeter` | 8px track `--tl-rule`, ink fill, caption below in 12px graphite. |
| `ScoreRing` | SVG ring r=50, stroke 12, track `--tl-rule`, value `--tl-match`, number in Space Grotesk 700. Sizes 96 and 120. `aria-label="Fit score 74 out of 100"`. Score < 50: value ring `--tl-graphite`. |
| `RequirementRow` | Icon (✓ match / – partial graphite / ! flag) + text + MUST (ink chip) or NICE (outline chip). Partial appends "· partial". |
| `FlagChip` + meaning | Chip with quoted phrase: warn/high → flag-soft bg + flag-ink text; positive → match-soft + match-ink; info → outline. Meaning in 13px ink-2 below. |
| `SalaryCard` | Range in JetBrains Mono 600 22px; badge "Listed" (outline) or "Inferred" (highlight); note in 12px graphite. |
| `UpsellCard` | Ink background, white text, PASS badge, highlight button. |
| `GhostRiskCard` | Gallery component, kept for reference; the side panel no longer renders it. Its content is the Ghost reasons pane (below). It has **no heading**: the old "Is this job real?" title broke the never-"real" rule and the verdict strip already says "Ghost risk". Level chip: **Low** (match-soft bg, match-ink text, ✓ icon), **Medium** (highlight bg, ink text, ! icon), **High** (flag-soft bg, flag-ink text, ⚠ icon), **Not enough info** (outline, ? icon). Signal rows: raising signals first, each an icon (▲ raises risk in flag-ink, ▼ lowers in match-ink) + the signal's `detail` sentence. Link "How we check" → short explainer sheet. `careers.status = pending`: last row shows a spinner and "Checking Acme's careers page…". Never the words "fake" or "real job". |
| `CompanyStatsCard` | Content of the Company pane (the side panel shows it under the "Company" row, with no "Will Acme answer?" heading; the long name stays out of the row). Three numbers in JetBrains Mono: applied · heard back · interviews, plus a response-rate bar. Caption "From 38 tl;da users, last 6 months". States: numbers · below threshold ("Not enough tl;da data yet. Mark when you apply to help the next person.") · locked (numbers blurred-out placeholders "—", text "Share one outcome to unlock response rates, or get the Pass", button "How it works"). |
| `VerdictStrip` (side panel) | One bordered card, full width of the content column. Top: three equal cells, each a value over a mono caption: **Fit** (64px ring, number as real text; "··" while reading, "—" without a resume), **Ghost risk** (level chip: Low / Medium / High / Unknown, "Checking…" while the careers check runs), **Salary** (range + caption "Listed"; or "Not listed" + caption "Inferred $120k–$150k" or "No estimate"). Bottom band: one line, the model's stance (highlighted) + a detail built in the client from `requirements` and `gaps` ("You meet 4 of 6 musts; Kubernetes is the gap."), and the `StatusMenu` chip. The band turns flag-soft when fit < 50 and ghost risk is high. Without a resume: "Add your resume to get a fit score" + "Add resume". Every slot has its final height from the first paint. |
| `GistRow` (side panel) | One line per section inside one bordered card: label (Inter 600 13px) + gist (13px ink-2, one line, ellipsis, ≤ 8 words, built client-side from structured data) + chevron. A real `<button aria-expanded aria-controls>`, 44px tall, whole row tappable, focus ring drawn inside the row. **Single-open accordion**: opening one closes the previous; the pane (paper background) holds the section content. A row with nothing to expand ("None found. Nice.", "None to watch" (only good news or notes), 0 ghost reasons, no salary note) is a plain, non-interactive row with no chevron. Attention accent: flag-ink text for the part that needs a look, 4px flag rule on the left edge for alert rows. Pending: label + skeleton bar, same height. |
| `StatusMenu` | Opens a menu of all statuses (Saved, Applied, Interviewing, Offer, Rejected, No response, Withdrawn), each with its status dot and a ✓ on the current one. Two triggers. `chip` (result screen): bordered chip, "Applied · Dec 4". Colors: applied ink outline; interviewing/offer match-soft; rejected/no response graphite. `inline` (tracker row): dot + word + chevron, no box; 20px tall with a 44px tap area. Dots (tokens only): Saved hollow graphite ring, Applied `--tl-match`, Interviewing `--tl-highlight`, Offer `--tl-good`, Rejected `--tl-flag`, No response and Withdrawn `--tl-graphite`. The menu is portalled and fixed (never clipped by a card), flips upward near the bottom, `--tl-shadow-menu`. |
| `PopMenu` | Same floating-menu behaviour for actions: the row's ⋯ menu and the Filter menu. `menuitem`s close it; `menuitemcheckbox`es (Filter) stay open. Arrow keys, Home/End, Escape returns focus to the trigger. |
| `ApplyToast` (content script) | Shadow-DOM, bottom-right above the pill, 320px card: "Applied to {company}?" + Yes (primary) / Not yet (ghost). Auto-dismiss 8 s. Never blocks the site's own apply flow. |
| `FollowUpCard` | Top of the panel body: "Heard back from {company}?" + "{title} · applied {n} days ago" + three buttons Interview / Rejected / Nothing yet. Dismiss × snoozes 3 days. Stacks max 3, then "+ N more in Tracker". |
| `Skeleton` | Rounded bars `--tl-rule` / `--tl-skeleton`; no shimmer in Phase 1, subtle pulse in Phase 3. |
| `StepList` | Progress list: done (blue check), active (spinner ring), pending (empty circle, graphite text). |
| `Pill` (content script) | Shadow-DOM root. 40px tall, radius 999, ink bg (inverts in a dark site), card-coloured "Decode" text, 18px yellow ";" tile (dark glyph via `--tl-on-highlight`), `--tl-shadow-pill`. Fixed bottom-right 24px. Hidden while side panel decode is running. |

## Screens and states

Each screen lists the data it needs and every state an agent must build.

### 1 · Welcome
First open after install, or signed out. Headline "Too long? We read it." (no intro paragraph), three numbered value lines ("Fit score with the evidence" · "Must-haves vs nice-to-haves" · "Red flags and salary, in plain English"), then Google's neutral sign-in button (light: white fill, 1px `rule-strong` outline; dark: Google's dark variant, see Dark mode), the multicolour "G" (inline SVG, 18px, Google's own colours defined once as `--brand-google-*` in the extension's `styles.css`; the only non-token colours in the app), text "Continue with Google" in self-hosted Roboto Medium 14/20 (this button only), 44px tall. Secondary "See an example decode" (opens screen 6 with `/demo` data, read-only, banner "Example"). Footnote: "Free: 5 decodes a day. No card needed." The dev email form ("Continue (dev)" → `/auth/dev`) renders only in development builds (`__TLDA_DEV__`); production builds contain none of it.
States: default · signing in (button spinner, disabled) · sign-in error (inline message under buttons) · session ended (a `role="status"` line above the button: "Your session ended. Sign in again."; shown when a token refresh is refused, and any open decode is cancelled).

### 2 · Add your resume
"Step 1 of 2" header with Back and Skip. Drop zone (PDF/DOCX, ≤ 2 MB), "Paste resume text" secondary, privacy note card with lock icon.
States: empty · drag-over (ink dashed border, highlight-soft bg) · parsing (spinner in drop zone) · error ("Couldn't read that file. Try a PDF or paste the text.") · paste mode (textarea, 8,000 char counter, Save).
Skip → screen 4 with "No resume, so no fit score." note.

### 3 · Confirm what we read
File card (name, pages, words, Replace), current title + years of experience (parsed locally; editable), skill chips (× to remove, + Add), "You're set" tip mentioning supported sites and Alt+Shift+D, primary "Looks right".
States: default · nothing parsed (title/years show "Not found, add it" inputs).

### 4 · Job detected
Shown when the active tab's adapter returned a job. On-page pill (see Pill). Panel: "DETECTED ON {SOURCE}" label, job card (title, company · location · type, word count + posted), resume line ("Comparing against {file}" or "No resume, add one" link), primary 52px "Decode this job", usage meter at bottom ("1 of 5 free today" + "Get the Pass" link; Pass: "Pass · 41 days left").
States: job detected · no job on this page ("Open a job post, or press Alt+Shift+D." (supported sites live in the store listing and the screen 3 tip) + list of recent decodes) · already decoded (button becomes "View decode" + small "Re-decode" link; re-decode of the same job + resume is free) · offline (line above the button "You're offline. Decodes need a connection."; Decode and Re-decode disabled with `aria-describedby`, View decode still works; clears by itself on the `online` event or the next successful API reply, no polling).

### 5 · Decoding (merged into screen 6)
There is no separate decoding layout. The result layout (screen 6) appears the moment a decode starts, with every slot at its final height: the fit ring shows "··", the ghost and salary cells and the verdict line are skeleton bars, and each of the five gist rows shows its label with a skeleton bar where the gist goes. Nothing moves when SSE `section` events arrive; each skeleton is replaced in place by the gist (provisional until the match lands: "6 found · 5 must", never "met"). Arrived rows are not expandable until the decode is done. Header: an icon-only **Cancel** button (`aria-label="Cancel decode"`, 44px) on the left, the title in the middle; the left and right slots are both 44px in every mode so the title width never changes when decoding ends. Footer (same height as the "I applied" footer): one progress line with a 5-segment bar, "Reading the post · 1 of 5" (4 segments without a resume), and "About 5–8 seconds. Keep browsing."
States: streaming · cache hit (no delay: the layout is already there) · cancelled (back to 4, nothing charged unless the model call already finished) · error → screen 4 with a dismissible error banner mapped from `error.code`.

### 6 · Results
Header: back, "{title} · {company}" (one line, truncates with an ellipsis; the full text is in the `title` attribute, and when it is cut off an identity line under the header shows the full company name and the title/location), copy-summary icon. Scan-first layout; "above the fold" means the **verdict strip**:
1. **VerdictStrip**: fit ring · ghost level · salary, then one verdict line (stance + "You meet X of Y musts; {first gap} is the gap." built client-side) and the `StatusMenu` chip.
2. **Gist rows**, one line each, single-open accordion, in this order: **Requirements** ("4 of 6 met · gap: Kubernetes"; without a resume "6 found · 5 must") · **Flags** ("2 to watch"; "None found. Nice." is a plain row) · **Salary** ("Listed" / "Not listed · inferred range" / "Not listed"; no judgement of the level) · **Company** ("38 reports · 24% heard back" / "Too few reports yet" / "Share one outcome to unlock") · **Ghost reasons** ("1 raises, 2 lower risk" / "Checking careers page…"; plain row when there are none). Panes: Requirements = top 5 (musts first, gaps before met) + "Show all N"; Flags = FlagChips + meanings; Salary = range + note; Company = the CompanyStatsCard content; Ghost reasons = signal rows + "How we check".
3. Pass upsell card (free) **or** "Tailor my resume" entry card (Pass). Title uses the first gap: "Close the {gap} gap". **Hidden when fit < 50 or there is no fit score.**
4. Footer (sticky, full panel width): primary "I applied" (sets status; becomes the StatusMenu once applied).
No "In plain English" card: the model's `summary` and `verdictDetail` are never rendered (old stored decodes may still carry them).
States: full · no resume · ghost pending (careers check still running: "Checking…" chip, "Checking careers page…" row) · ghost unknown · company stats locked / below threshold · **low fit + high ghost risk** (verdict band flag-soft, Ghost reasons row moves to the top with the flag accent) · 40-character company name (truncated header + identity line) · example/demo (banner "Example decode", actions disabled except Sign in).

### 7 · Tailor (Pass)
Header back + "Tailor for {company}" + Pass badge. Tabs: Bullets · Cover letter · Interview Qs. Tone chips (Direct, Formal, Warm). Bullets tab: cards with YOURS (struck through) → FOR THIS JOB (job phrases highlighted), Regenerate + Copy per card; note "Brackets mark numbers only you know. We never invent metrics."; footer "Copy all N bullets". Cover letter: editable textarea + Copy. Interview Qs: question + "why they'll ask".
States: generating (skeleton cards) · result · tailor quota reached ("You've used today's 15 tailors. Resets {time}.") · no Pass (never reachable; route guard sends to screen 8).

### 8 · Get the Pass (402 quota_exceeded, 403 plan_required, or any "Get the Pass" link)
Close button. Headline varies by entry: "That's today's 5 free decodes" (with reset countdown) / "Tailoring comes with the Pass" / "Get the Pass". One offer card: **Job Hunt Pass, $19, 60 days, one-time**: 40 decodes a day, premium fit scoring, tailored bullets + cover letters + interview questions, company response rates, full tracker + CSV. Line under the price: "No subscription. Nothing renews." Primary highlight "Get the Pass" → Stripe Checkout in a new tab; panel shows "Waiting for payment…" and polls `/me` (3 s, up to 60 s) → success state "You're in until {date}" with confetti-free check icon. Footnote: "Secure checkout by Stripe." Free-limit entry also shows "Or wait: free decodes reset in 6h 12m".
Pass holder at 40/day sees a fair-use variant: "That's today's 40. Resets in {time}." with no offer.

### 9 · Tracker (history)
Mockup: `docs/design/mockups/p3-polish-tracker-dark.html` 1a–1c. Top to bottom:
- **Header**: back, "Tracker" + the total as a small mono number, Export as an icon button (`aria-label="Export CSV"`, Pass). Free shows a lock instead (`aria-label="Export, a Pass feature"`) that opens the upsell.
- **Pipeline summary**: four cells, All / Saved / Applied / Interview, each a count over a label. They are `aria-pressed` buttons and the stage filter; the selected one has the highlight-soft fill and a 3px highlight bar. The counts cover the whole tracker whatever is filtered (one unfiltered pass on open, then adjusted locally on status change, delete and undo).
- **Search + Filter**: search input (44px, placeholder "Search jobs") and a "Filter" button (count badge when active) opening a menu with **Waiting** (applied, no update for 7 days; turning it on selects the Applied stage), **High ghost risk** and **70+ fit**. They combine with the stage and each other. Active filters appear as removable tags under the search (`aria-label="Remove filter …"`).
- **Grouped lists**: "Needs an update" (follow-ups due, with a highlight count badge) first, then **This week**, **Last week**, then one group per month ("November", "October 2025"). Each group is one card holding several rows with hairline dividers, never one card per row; the row's own date shows the day. The follow-up card stack is not shown here (it stays on the Job screen, screen 13); this group and the nudge cover it.
- **Row** = score tile (40px: blue from 60, grey below, dashed "—" without a resume) + three lines + a ⋯ menu. **Nothing wraps**: every row is exactly three single-line lines, so every row has the same height. Line 1 the title, line 2 "Company · Location" (the company alone when the summary has no location; both truncate with an ellipsis; the full text is in `title`), line 3 the meta: status (dot + word, opens the status menu) · date ("Today" or "Dec 7") · **at most one signal**, in this order: the "Heard back?" nudge (a follow-up is due; tapping it opens that row's status menu), then ghost risk as "Ghost: high" / "Ghost: med" (full wording "High ghost risk" in `aria-label` and `title`). Nothing in the meta line is ever cut off: under 360px the status chevron and the · separators are dropped and the ghost signal is just its coloured dot (the wording stays in `aria-label` and `title`). Only the title and company lines may end in an ellipsis.
- The whole row opens the decode (a stretched link); the status and the ⋯ button sit above it. ⋯ menu: **Open job post ↗** (opens the decode's own URL in a new tab), **View decode**, **Delete** (danger colour, `aria-label="Delete {title}"`).
Free footer: "Free plan keeps 50 jobs; anything you applied to is kept for good."
Delete removes the row at once and shows an undo toast for 5 s ("Deleted {title}" + **Undo**, `aria-live="polite"`); the server delete is sent only when the toast expires, another delete replaces it, or the panel closes (sent through the service worker so it survives), and unsent deletes are retried on the next open. Undo cancels it entirely.
States: list · empty ("Your job hunt, in one list" + "Decode a job post and it lands here. Mark it applied and we'll ask if you heard back." + "Open a job post"; no pipeline) · no results ("Nothing matches “zzz”." or "Nothing matches these filters." + **Clear filters**; the pipeline stays) · filtered (tags) · loading more · undo pending · delete failed (row restored, error line above the list) · narrow (< 360px: 16px side padding).

### 10 · Settings
Account card (email, sign-in method, plan badge; Pass shows days left + "Extend 60 days" button; free shows usage meter + "Get the Pass"), Resume card (Replace, Remove), Sharing card (toggle "Share my outcomes anonymously", on by default, with one-line explainer: "Only counts like '38 applied, 4 heard back' per company, never your name or resume."), Behavior card (toggles: show pill on job pages; ask "Applied?" when I click Apply; auto-decode when panel opens [default off, it spends quota]; shortcut display → chrome://extensions/shortcuts), **Appearance card** (System / Light / Dark segmented control: three real 44px buttons with `aria-pressed` and an icon each; hint "System follows your computer's setting (now dark)."; applies at once, see Dark mode), Privacy card (Clear history, Delete account and all data with confirm), Sign out.

### 11 · Free tier paused (503 free_paused)
Clock icon tile, "Free decodes are busy today", local reset time from `resetsAt`, remaining free decodes preserved, "While you wait" links (history, example decode), "Pass holders aren't affected.", primary highlight "Get the Pass", secondary "Remind me when it resets" (chrome.alarms + notification; Phase 3, hide until built).

### 12 · "Applied?" toast (on the job site)
`ApplyToast` appears when the user clicks the site's Apply / Easy Apply for a job they decoded in the last 24 h. Yes → status `applied` (via `apply_click_toast`), toast changes to "Saved ✓ We'll check in next week." First time only: one extra line "Shared anonymously. Change in Settings." Not yet → dismiss. The panel shows the same toast after copying tailored text (via `copy_toast`).

### 13 · Follow-up card
`FollowUpCard`s at the top of screen 4 (not the Tracker, whose "Needs an update" group and "Heard back?" nudge cover it) when `followUpsDue > 0`; extension icon badge shows the count. Interview → `interviewing`, Rejected → `rejected`, Nothing yet → stays `applied` and schedules the day-21 prompt (at day 21, Nothing yet → `no_response`). After an answer: inline "Thanks. That helps others." for 2 s.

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

**Word budgets.** Section headline ≤ 6 words, bullet ≤ 12, verdict ≤ 15, row gist ≤ 8. Don't repeat a number or icon in words ("1 of 5 free today", not "1 of 5 free decodes used today"). The model's copy fields are bounded in words, not characters (see PROMPTS.md), and the client builds anything it can from structured data instead of asking the model for prose.

**Layout width.** The side panel can be dragged wider than 400px. Backgrounds that frame the screen (header, sticky footer) always span the full panel; their content, and the page content, stay in a readable 400px column (centred, side padding grows). Check at 320, 400 and 700px.
