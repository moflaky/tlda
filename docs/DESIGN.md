Note (2026-12-14): this file describes the public site (`apps/site`), a "data desk" look. Screens 1–13 at the bottom describe the retired extension and are kept for history only.

# tl;da — design spec

Tokens: `packages/ui/tokens.css` (light values on `:root`, dark values under `[data-theme="dark"]` and `prefers-color-scheme`). Contrast of every pair: `docs/design/contrast.md`. Product: `docs/pivot/INDEX-SPEC.md`. Brief: `docs/pivot/I5-DESIGN.md`.

## Principles

1. **A story, not a dashboard.** Pages read top to bottom like a newspaper data desk: kicker, headline sentence with the number inside it, one line of dek, then the evidence. Big type, hairline rules, plenty of white space.
2. **One accent.** Vermilion (`--tl-accent`) marks the key number and the main actions, nothing else. Chart series use one blue (`--tl-series`). Everything else is ink on warm paper.
3. **Facts, not verdicts.** Show dates and counts ("open 143 days", "reposted 4 times"). Never call a posting fake, real or ghost.
4. **Company search is the main action.** It is the biggest control on the home page and is one tap away on every other page (header).
5. **Never colour alone.** Every bar, dot and line has its number printed beside it; every chart has a table.

## Tokens

| Group | Tokens |
|---|---|
| Surfaces | `paper` (page, warm newsprint), `card` (inputs, menus), `frame` (feature bands, footer), `skeleton` |
| Text | `ink` (text, heavy rules), `ink-2` (secondary), `graphite` (labels, axis text, 4.5:1 on paper) |
| Lines | `rule` (hairlines, gridlines), `rule-strong` (input outlines, 3:1) |
| Accent | `accent`, `accent-ink` (small accent text, hover), `accent-soft` (wash), `on-accent` (text on a solid accent), `marker` (translucent highlighter behind the key number) |
| Series | `series`, `series-ink`, `series-soft` (area fill) |
| Status | `warn`, `good` (non-text) |
| Type | `font-display` Fraunces (headlines, big numbers), `font-ui` Inter (body), `font-mono` JetBrains Mono (kickers, dates, axis text) |
| Scale | `xs 12`, `sm 14`, `md 16`, `lg 18`, `xl 21`, `2xl 28`, `3xl 36`; fluid `text-section` 28–40, `text-hero` 36–72, `text-stat` 40–64 |
| Shape | radius `control 6`, `card 10`, `chip 999`; 4px spacing grid; `page` 1200px, `prose` 680px; `touch` 44px |

Fonts are self-hosted from `apps/site/src/fonts` (latin subset woff2, `font-display: swap`, no third-party origins): Fraunces 400 and 700, Inter 400/500/600, JetBrains Mono 500.

## Dark mode

Same tokens, a second set of values, so components never change. `prefers-color-scheme: dark` applies unless `<html data-theme="light">` is set; `[data-theme="dark"]` pins dark. Dark keeps the hierarchy: warm near-black paper, cream ink, a brighter vermilion (`on-accent` flips to dark ink) and a lighter blue. Every drawn pair is at least 4.5:1 (UI parts 3:1) in both themes; `packages/ui/test/contrast.test.ts` fails the build otherwise and regenerates `docs/design/contrast.md`.

## Layout

- Page container `max-w-page` (1200px) with 16px gutters on a phone and 32px from `md`. Reading text is capped at `max-w-prose`. Heroes use a 12-column grid with the text in the first 10 columns; charts and number strips break out to the full width.
- Header: a heavy 2px ink rule under it. Wordmark left, compact company search in the middle (every page except home, where the hero search replaces it), nav right (Explore, How it works; Part B2 adds Leaderboards and Pay). On a phone the search drops to its own row.
- Sections open with a 2px ink rule, an optional kicker, then a serif heading (`SectionHeading`). Lists are separated by hairlines, not boxed in cards.
- Footer: 2px ink rule on `frame`, wordmark, one sentence, links.

## Components (`apps/site/src/components`, `apps/site/src/charts`)

| Component | Spec |
|---|---|
| `Kicker` / `Eyebrow` | JetBrains Mono 12px uppercase, 0.12em tracking, `graphite` (or `accent-ink` when `accent`). Sits above a headline. |
| Headline | `.display`: Fraunces 700, tight tracking. The key number inside a headline gets `text-accent` and `.mark-under`. |
| `CompanySearch` | ARIA 1.2 combobox with list popup. `hero`: 66px field, 2px ink border, search icon, "Look up" button. `compact`: 44px field for the header. Typeahead from `/v1/companies?q=`, 250ms debounce, up to 8 options; Down/Up move (wrapping), Enter opens the active or first match, Escape closes; `aria-activedescendant` points at the active option; a polite status line announces the count. Options are at least 44px. |
| Chips | `.chip`: pill, 44px, 1px outline; used for "Try" company suggestions. |
| `StatGrid` + `Stat` | The key-number strip: 2px ink rules above and below, hairlines between. Number in Fraunces `text-stat`, caption beneath. With `href`, the caption is a link stretched over the whole cell. |
| Ranked list | Rank numeral, title and company, a `Bar` showing the value, and the value in serif. The number is always printed. |
| `Bar` | Decorative 12px track in `frame`, fill in `accent` or `series`. `aria-hidden`; the number is beside it. |
| `PayRange` | A bar from p25 to p75 with the median marked, then the three figures as text and the count `n`. |
| `ChartFigure` | `figure` with a top ink rule, a "Chart" kicker, a serif title and a plain note. |
| `LineChart` | Annotated: latest value labelled on the line ("62 now") with an accent dot, peak called out when far enough from the latest point, light gridlines, ink baseline, mono axis text. No legend. |
| `BarChart` | Opened up (series blue), closed down (graphite). Series are named on the chart with their totals. No legend. |
| `DataTable` | The table fallback for every chart, behind a "Show data" disclosure. |
| `Empty` | Designed empty state: dashed outline, a small line-that-stops mark, a serif title ("Not enough data yet"), one plain sentence that says what is missing or when it will arrive. |
| `ErrorState` | `role="alert"`, accent-soft panel with a left accent rule, plain message, "Try again" button. |
| `Skeleton` / `Loading` | Fixed-height placeholders so the page does not jump; subtle pulse only when motion is allowed. |
| Buttons | `.btn-primary` (accent fill, `on-accent` text), `.btn-dark` (ink fill), `.btn-outline` (1px ink). 44px minimum height. |

## Motion

Charts draw their line in 700ms and bars grow in 600ms, only under `prefers-reduced-motion: no-preference`. Nothing else moves.

## Accessibility

Real `<button>` and `<a>`; `aria-label` on icon-only buttons; 44px touch targets; the focus ring is a 2px paper gap plus a 2px ink ring (`--tl-focus`), visible on paper, cards and accent fills; every chart has a table fallback; one `h1` per page; skip link; axe reports 0 violations in both themes at 360 and 1280px (`pnpm e2e`).

## Copy rules

Plain, short sentences. Put the number inside the sentence ("Tech roles stay open a median of 34 days."). Say what was observed, with its date or count: "open 143 days", "reposted 4 times", "as of Dec 12, 2026". Never call a posting "fake", "real" or "ghost", and never guess why a company posted a role. Empty states say what is missing and when it will arrive, not just "no data". No exclamation marks.

## Retired extension: screens and states

_Kept for history. The extension is retired; do not build these._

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
Top to bottom:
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
