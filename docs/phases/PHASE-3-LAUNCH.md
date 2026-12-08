# Phase 3 — Polish, marketing, store launch

**Goal:** Public listing on the Chrome Web Store, a marketing site at your domain, and a launch post. The product feels finished: every state designed, accessible, and quick.

**Exit criteria**
- [ ] Extension approved and public in the Chrome Web Store.
- [ ] Marketing site live with /privacy and /terms; "Add to Chrome" links to the listing.
- [ ] Accessibility checklist passes.
- [ ] Launch checklist done; LinkedIn post scheduled.

---

### P3-00 · Scan-first result (founder request, 2026-12-08)
**Why:** the product is "too long; didn't apply". People open it because a post is too much to read, so the side panel can't be a wall of text either. The goal: the most decision-relevant info for the least reading.
**Build:** a product-design pass on screens 4–6 before any other polish.
- **Verdict strip at the top:** fit score, ghost level, salary signal and a one-line "worth applying?" verdict, readable in about 3 seconds without scrolling.
- **Collapsed sections:** every section below it (requirements, flags, salary, company stats, ghost reasons) starts collapsed to one line that carries the gist, e.g. "Requirements: 4 of 6 met · gap: Kubernetes" or "Flags: 2 to watch". Tap to expand.
- **Word budgets:** section headlines ≤ 6 words, bullets ≤ 12 words, verdict ≤ 15 words. Tighten the prompts (PROMPTS.md) to match. Shorter output also cuts output-token cost; re-run the eval after.
- **Copy pass:** shorten every label and helper line in DESIGN.md; drop text that repeats what an icon or number already says.
- **Mockups first:** canvas mockups go to the founder before building.

**Done when:** the founder signs off on mockups. Above the fold, the result screen shows score, ghost level, salary and verdict in ≤ 40 words. The eval still passes with the shorter outputs. Word counts per section are listed in the PR.

### P3-01 · Motion & feel
**Build:** Skeleton pulse, section fade-in as SSE sections arrive, score ring animating from 0 to its value (600 ms ease-out), screen transitions (150 ms slide), pill enter/leave. All disabled under `prefers-reduced-motion`. Optimistic UI for history delete and "Applied".
**Done when:** no layout shift during streaming (sections reserve height); reduced-motion verified.

### P3-02 · States audit
**Build:** Walk every screen and state in DESIGN.md against the canvas; fix gaps. Add offline state ("You're offline. Decodes need a connection."), session-expired handling, and long-content cases (40-character company names, 15 requirements, 0 flags).
**Done when:** a checklist in the PR shows every state with a screenshot.

### P3-03 · Accessibility pass
**Build:** Full keyboard path through all screens; focus moves to the panel heading on screen change; live region announces "Decode ready, fit score 74"; contrast check of every text/background pair against the tokens; screen reader pass with ChromeVox or NVDA.
**Done when:** checklist complete; axe-core run on the side panel pages shows no serious issues.

### P3-04 · Marketing site
**Build:** `apps/site` (Vite + React) porting the canvas "Marketing site" board; Monthly/Yearly toggle; FAQ with `<details>`; `/privacy` and `/terms` routes (privacy policy must match SPEC §9 and the store's data disclosures; have terms reviewed, since this is not legal advice); Open Graph image (1200×630) for LinkedIn previews; served from the Worker via `[assets]` with SPA fallback and `run_worker_first = ["/v1/*"]`. Lighthouse ≥ 95 on performance and accessibility.
**Done when:** live at the root domain; OG preview renders correctly in LinkedIn's Post Inspector.

### P3-05 · Store assets
**Build:** Icons 16/32/48/128 from the ";" mark. Screenshots of the real extension on a fictional job page (screens 4, 6, 7, 9, plus the marketing hero) at the Web Store's required size, with short captions in the brand style. Small promo tile and marquee image. Check the Chrome Web Store image requirements page for current sizes before exporting.
**Done when:** assets in `store/` with a README listing each file and its use.

### P3-06 · Web Store listing & review
**Build:** Developer account (one-time registration fee). Listing copy (short description ≤ 132 chars, long description), category, single-purpose statement ("Decode job postings and compare them with the user's resume"), a justification for each permission and host permission, privacy practices form (resume text: processed, not stored; email: account), privacy policy URL. Submit; expect review to take days. Ship the same package to Microsoft Edge Add-ons.
**Done when:** approved and public.

### P3-07 · Feedback & reminders
**Build:** "Was this right?" → `POST /v1/decodes/:id/feedback { helpful: boolean, note? }` (new table `feedback`, migration 0002), included in the daily report. "Remind me when it resets" on screen 11 → `chrome.alarms` + `chrome.notifications` (adds the `alarms` and `notifications` permissions; update the listing justification).
**Done when:** feedback counts appear in the report; reminder fires at the reset time.

### P3-08 · Launch checklist & post
**Build:** `LAUNCH.md`: spend caps verified, budgets set for expected traffic, Stripe live webhooks healthy, error alerting (report includes 4xx/5xx counts by code), backup (`wrangler d1 export` weekly, manually), support email. LinkedIn launch post draft + a 30-second screen recording of a decode (screens 4 → 5 → 6).
**Done when:** checklist complete; post drafted.

### Later (not scheduled)
Firefox port (sidebar_action), Safari, team/coach plans, Chrome "save job" sync with a job tracker.
