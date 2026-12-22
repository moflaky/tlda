Note (2026-12-21): this file describes the public site (`apps/site`), direction B "Storefront", pushed towards the launch poster (`docs/images/linkedin-stack-fit.png`). The picked mockup is `docs/design/mockups/storefront/b.html` (home, a company page and the pay check, light and dark, desktop and phone); `combined-pages.html` supplied the shared role and place filter for Market, Pay and Companies. Screens 1–13 at the bottom describe the retired extension and are kept for history only.

# tl;da — design spec

Tokens: `packages/ui/tokens.css` (light values on `:root`, dark values under `[data-theme="dark"]` and `prefers-color-scheme`). Contrast of every pair: `docs/design/contrast.md`. Product: `docs/pivot/INDEX-SPEC.md`.

## Principles

1. **Shop for the facts.** The site reads like a storefront poster for the job market: big type, a coral sunburst, stickers and chunky buttons you want to press, and prices (pay) shown as price tags. Behind it, every figure is a dated fact.
2. **Coral is the brand, color on data is a fact.** Coral (with dark `on-coral` ink) fills the hero, the logo, buttons and the price tag. Age, repost, pay and opened/closed colors carry facts and nothing else.
3. **Facts, not verdicts.** Show dates and counts ("open 143 days", "reposted 4 times"). Never call a posting fake, real or ghost. Say "each board checked daily". A board "doesn't list pay" only when its postings were checked; otherwise it says "not checked yet" (`src/pay.ts`).
4. **Two ways in.** On the home page "Find jobs for your stack" comes first, with skill stickers and a drawn arrow leading into it, then company search. Company search is also in the header of every other page; `/` focuses it.
5. **Loud frame, calm data.** Sunburst, stickers and solid edges belong to heads, buttons, filters and cards you can open. Charts, tables and prose keep hairline borders and no shadow.
6. **Never color alone.** Every pill prints its number, every chart has a table, every bar has its value beside it.

## Tokens

| Group | Tokens |
|---|---|
| Surfaces | `paper` (warm page ground), `paper-2` (quiet chips, bar tracks, kv tiles, hover), `card` (cards, inputs, menus) |
| Text | `ink`, `ink-2` (secondary), `ink-3` (labels, axis text; 4.5:1 on paper) |
| Lines | `rule` (hairlines, card borders; never carries information alone), `line` (input outlines, 3:1) |
| Accent | `accent` (the coral dark enough for text: links, chart line), `accent-soft` (active row, chart fill) |
| Brand field | `coral` (hero, logo, buttons, price tag), `on-coral` (text on coral, 4.5:1), `ray` (the sunburst over coral) |
| Solid edges | `edge` (border and hard shadow of cards, the filter bar and outlined buttons on paper; 3:1), `edge-coral` (under anything on the coral, and under coral buttons) |
| Header | `glass` (see-through page color behind the header links; 4.5:1 for the links over anything that scrolls under) |
| Dark ink band | `band`, `on-band`, `on-band-2` (the pay-check call-out, the footer; in dark mode a lifted panel) |
| Slip | `slip`, `slip-ink`, `slip-2` (the home receipt and the hero search box; paper in both themes) |
| Age | `new` / `mid` / `old` / `long` with `-bg` washes |
| Facts | `repost` (+ `-bg`), `pay` (+ `-bg`, `-line`; same green as `new`), `up` (opened, green), `down` (closed, rust) |
| Type | `font-sans` Archivo variable (display: weight 850, width 118%, `--tl-display-*`; body: normal), `font-mono` Geist Mono (numbers, dates, table headings) |
| Scale | `xs 12`, `sm 13`, `base 15`, `md 16` (body), `lg 18`, `xl 26`, `2xl 32`, `3xl 44`; fluid `display-sm` 26–38, `display-md` 30–48, `h1` 38–76, `hero` 44–104 |
| Shape | radius `tag 7`, `control 12`, `tile 14`, `card 20`, `panel 24`, `band 28`, `chip 999`; 4px grid; `page` 1240px, `prose` 640px; `touch` 44px |
| Elevation | hard edges with no blur: `drop-sm` 3px, `drop` 5px, `drop-lg` 9px. Soft: `shadow-search` (search boxes on coral), `shadow-menu`, `shadow-receipt` |
| Focus | `focus` (3px paper gap, 5px ink ring; 3:1 on paper both themes), `focus-coral` (on-coral ring on the hero), `focus-band` (on bands and the footer) |

Colors are `oklch()`. Fonts are self-hosted in `apps/site/src/fonts` (latin woff2, `font-display: swap`, no third-party origins): `archivo-latin-wdth.woff2` (one variable file, weight 400–900, width 100–125, subset to Latin, about 31 KB, preloaded) and Geist Mono 400/500 (about 10 KB each).

## Semantic color rules

| Meaning | Rule |
|---|---|
| Age of a posting | `a1` under 1 month (green), `a2` 1–3 months (blue), `a3` 3–12 months (amber), `a4` 1 year or more (rust). Bucket logic lives in `src/age.ts`, tested. Shown as a pill with a dot and the number (`AgePill`), as bar colors and as the freshness bar. |
| Reposted | violet tag, "reposted 2×" |
| Pay | green tag with the range when listed; grey "not listed" only when the posting's pay was checked, else "not checked yet". Ranges are a green bar with a median tick. |
| Opened / closed | ▲ green / ▼ rust; chart bars the same |
| Brand | coral field with `on-coral` ink; `accent` for links |

## Dark mode

Same tokens, a second set of values, with the same meanings. `prefers-color-scheme: dark` applies unless `<html data-theme="light">` is set; `[data-theme="dark"]` pins dark (there is no visible toggle; the site follows the system setting). Coral dims a little, the band becomes a lifted panel, the receipt stays paper. Every drawn pair is at least 4.5:1 (UI parts 3:1) in both themes; `packages/ui/test/contrast.test.ts` fails the build otherwise and regenerates `docs/design/contrast.md`.

## Layout

- Page container `.w` (1240px), 16–32px fluid gutters.
- Header: one sticky row of glass (60px, 56px on a phone) that blurs the page behind it and fades out at its lower edge; solid paper when the visitor asks for less transparency. Coral heads run up underneath it (`--head-h`). Coral logo, nav (Find jobs, Pay check, Market, Companies, Method) and the compact search. The current page has a two-tone bar under it: coral over its darker edge. Up to 860px the search sits below the row and scrolls away.
- Home: coral hero (display headline, sub, skill stickers and a drawn arrow into the "Find jobs for your stack" button, then company search and four plain links) beside the printed receipt; then "Shop by role" tiles, "Adding roles" and "Slowing down" shelves, "Fresh today", "What the numbers say" cards and the dark band with the price tag.
- Every other page except the company page opens with a coral sunburst head (`PageHead`; `detail` for titles companies write). Where there are filters, the filter bar sits across its lower edge.
- Find jobs (`/fit`): the skill search and the chosen skills are on the coral head, then the filter bar and one panel of job rows that open in place.
- Company page: a sticky side panel with a coral top (monogram, name), kv tiles, pay line, "Follow by feed", company site and freshness bar, beside the roles: the filter bar over posting cards, charts, then pay by team. One column on a phone, the panel first.
- Footer: dark band with the logo, one sentence and links (Method, Privacy, Terms, GitHub).

## Components (`apps/site/src/components`, `apps/site/src/charts`, classes in `src/styles.css`)

| Component | Spec |
|---|---|
| `CompanySearch` | ARIA 1.2 combobox with list popup. `hero` is the white pill box with a "Look up" button; `compact` is the 44px header pill with a `/` hint (`kbd`) and shortcut. Typeahead from `/v1/companies?q=`, 250ms debounce, up to 8 options; Down/Up wrap, Enter opens, Escape closes. Options at least 44px. |
| `Monogram` / `.tile` | The company's letter tile: a cream `slip` sticker with a solid edge, the same for every company and in both themes, at 36, 52 and 76px. One letter for a one-word name, two for a longer one ("Pure Storage" is PS). Decorative (`aria-hidden`); the name is always printed beside it. No logos: the boards do not give us any and a logo service would see our visitors. |
| `FilterBar` / `FilterSelect` | The one filter pattern. A few labelled native selects joined into one block with a solid edge; each cell is a small label over the current choice, 60px tall, and the whole cell is the control. One row from 640px. On a phone short cells share a row and `wide` ones take their own. Sorting is a cell too. Two-way choices are options in the same bar, never pill rows. |
| `.sticker` | A skill on the coral: white pill, 44px, solid edge, slightly tilted in a chosen list. Pressing moves it down by its own edge. In search matches a skill still to pick is dark with "+", a picked one white, pressed in, with a check. |
| `.skill` | A skill on a job card: `mine` is a small coral sticker, the rest are outlined. Not a control. |
| `.fit-cta`, `.scribble` | The home page button from the launch poster: tilted dark block, coral arrow disc, `drop-lg` edge, and the hand-drawn arrow above it. |
| `FitResultCard` / `.fit-row` | One row per posting: monogram, title, company and place; a skill meter (solid = yours, outlined = missing) with the same in words; pay and age; chevron. The row is a button that opens in place to show "Yours", "Also asks for", "Also listed", "Nice to have", "Good to know" and the links. |
| `.card` / `.lift` | `.card` holds charts, tables and lists: 20px radius, hairline, no shadow. Cards you can open (`.cat`, `.cc`, `.pc`), claims, steps and the company panel have a 2px border and a solid edge; `.lift` rises 2px on hover and presses down when tapped. |
| `.pc` posting card | Title is the link (its `::after` covers the card), meta line, age pill, pay tag, repost tag. |
| Receipt (`Home`) | Paper slip with mono rows, dashed rules, a torn bottom edge and a barcode. Prints in with a slide and fade; no animation under reduced motion. |
| Role tile (`.cat`) | Role name, open jobs, the middle posted pay on a price tag, a bar for the middle half of posted pay (one fixed scale, $50K to $300K, shared by every tile) with its range in text, and "Check pay" with an arrow. Fetched from `/v1/pay?role=` when the tile nears the screen; each line holds its height until then. Two columns on a phone, one under 350px. |
| `AgePill` / `.age` | Mono pill, dot plus number, colored by bucket. |
| `.tag` | Mono 12px chip: `re` (reposted), `pay`, `nopay`. |
| `Bar` / `.bar` | 8px rounded track, fill tone by age bucket, `pay`, `up`, `down` or `acc`; `aria-hidden`, number beside it. |
| `AgeStack` / `.stack` | One rounded stacked bar of open postings by age with a legend that prints each count. Shown on a company page when its whole open list is loaded; otherwise the panel says so. |
| Price tag (`.ptag`) | Coral tag with a punched hole and a notched left edge; the middle posted pay. |
| Offer check (`Pay`) | Range bar (green middle half, ink tick for the middle) with a native slider as the offer dot and a typed field beside it. Says nothing until the offer is set, then where it sits and how far from the middle. |
| `PayRange` | The static range bar used on Market. |
| `.hb` rows | Label, bar and value rows for pay by team and for pay by state. Bars are decorative; values are printed. |
| `Facts` / `Fact` | Key facts as small tiles: a big mono number over a small label. |
| `Section`, `PageHead` | Display-heading sections; the coral sunburst head. |
| Tables (`.tbl`) | Hairline rows, mono headings in `ink-3`, 44px rows. Ranked lists put a monogram beside each name. |
| `LineChart` / `BarChart` | Coral-dark line with soft fill and a "now" label; opened/closed as paired green and rust bars with a legend that prints totals. Inside a card. |
| `DataTable` | The table fallback for every chart and bar list, behind "Show data". |
| `Empty`, `ErrorState`, `Loading` | Dashed panel with a title and one sentence; `role="alert"` panel with "Try again"; fixed-height placeholders with a pulse only when motion is allowed. |
| `.btn` | Coral pill with `on-coral` text, 50px, solid edge, presses down; `.hollow` is outlined. On a coral head it is dark, and `.hollow` is white. |

## Motion

Charts draw their line in 700ms, bars grow in 600ms, the receipt prints in over about a second, cards lift on hover, and stickers and buttons press down in 90ms, only under `prefers-reduced-motion: no-preference`. Movement uses transform, translate and opacity, plus the solid edge shrinking as a control is pressed. Nothing else moves.

## Accessibility

Real `<button>` and `<a>`; `aria-label` on icon-only buttons; 44px touch targets; the focus ring is a paper gap plus an ink ring (`--tl-focus`), swapped on the coral hero and dark bands; inline links in text are underlined; every chart has a table fallback; one `h1` per page; skip link; axe reports 0 violations in both themes at 360, 390 and 1280px (`pnpm e2e`).

## Copy rules

Plain, short sentences. Say what was observed, with its date or count: "open 143 days", "reposted 4 times", "as of Dec 12, 2026". Say "postings" for counts. Never call a posting "fake", "real" or "ghost", and never guess why a company posted a role. Empty states say what is missing and when it will arrive. No exclamation marks.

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
