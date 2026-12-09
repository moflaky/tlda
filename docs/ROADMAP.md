# Roadmap after launch

These are features to ship **one at a time** after Phase 3. Each one has to make the job seeker's
decision faster or their hunt easier. It also has to stay light: no new standing permissions, no
extra work on pages the user didn't ask about, and no new model spend unless the payoff is clear.

Phase 3 cards (P3-00 to P3-08) are not repeated here. This list starts once the store listing
is live.

## The bar every item must clear

Before an item ships, its PR shows:

| Check | Limit |
|---|---|
| **Permissions** | None added. If a feature truly needs one, it is optional (`optional_permissions`, requested at the moment of use) and justified in the PR and the store listing. |
| **Content script** | No new always-on listeners, timers, or `MutationObserver`s on job pages. Work starts on a user action (pill click, hotkey, panel open). |
| **Memory** | `apps/extension/e2e/perf/memory.mjs` before and after: the content-script heap and the side panel heap may each grow by no more than 1 MB. |
| **Model cost** | Zero new model calls if the feature can be rules or arithmetic. Any new call goes through `guardedModelCall()`, has an eval, and its cost per user per month is in the PR. |
| **Privacy** | No new server-side storage of resume text or page text. Crowd data stays behind `CROWD.minReports`. |
| **Interference** | Nothing injected into the job page beyond the existing pill and toast. No auto-opening panels, no notifications the user didn't turn on. |

## Fix first (debt that users would feel)

Small items left over from Phases 1 and 2. They go first because each one closes a visible gap.

1. **Show saved tailoring in a past decode.** `GET /v1/decodes/:id` doesn't return saved
   tailors, so reopening a job means regenerating them, which costs quota. Return the rows we
   already store; rehydrate `original` from the local resume as the cache path does. *Cost: none.
   Saves model calls.*
2. **Clear history.** The Settings button is disabled because there's no route. Add
   `DELETE /v1/decodes` (keep Applied rows unless the user ticks "including applications").
   *Privacy control users expect.*
3. **Say which limit was hit.** The fair-use screen can't tell a decode limit from a tailor
   limit. Add the kind to the 429 body (in `packages/shared`) and the copy. *Fewer confused upgrades.*
4. **Sign-out robustness.** The refresh claim runs before the new token is inserted, so a failure
   between the two logs the user out. Swap the order inside one batch. Add a `JWT_SECRET`
   length check at startup.
5. **Job identity.** Identical text at two companies shares one `jobs` row and can raise a false
   "reposted" signal. Key jobs on `(hash, company_key)` and sightings on
   `(hash, url, posted_at)`. *Needs a migration; back up D1 first.*

## Next features, in order

Order is benefit ÷ footprint. Each line says why users care and what it costs to run.

### 1. Decode any job page on demand
**What:** on a site without an adapter, the toolbar button or hotkey reads the open tab once
(`activeTab` plus `scripting`, which we already hold) with the generic readability adapter.
**Why:** people find jobs everywhere: company sites, niche boards, Workable, SmartRecruiters.
**Footprint:** no new host permission and no content script on those sites. It runs only on
click. *The cheapest way to cover more sites. It replaces adding host permissions per board.*

### 2. Salary normalizer
**What:** convert hourly, monthly and annual pay to one basis, show local-currency equivalents,
and handle "DOE" and "competitive".
**Why:** you can't compare offers without it.
**Footprint:** pure functions in `packages/shared`, no model call, unit-tested with real
posting snippets.

### 3. Skill-gap trends
**What:** on the tracker, a line like "Kubernetes was a gap in 9 of your last 20 decodes."
**Why:** tells the user what to learn next, using data they already have.
**Footprint:** computed in the side panel from stored decode results. No model call and no
new storage.

### 4. Two resumes
**What:** keep up to 2 resume versions (say, "Backend" and "Platform") and pick one per job.
Fit and tailoring use the chosen one.
**Why:** most job seekers keep more than one resume.
**Footprint:** local storage only (resume text never leaves the device except in the request);
each version is a few KB. The cache is already keyed by resume hash.

### 5. Compare two jobs
**What:** pick two decodes from history and see them side by side (fit, ghost level, salary,
gaps).
**Why:** the decision people actually make is "which one first?"
**Footprint:** reuses stored decodes. No model call.

### 6. Follow-up digest (opt-in)
**What:** one weekly reminder listing applications due for a follow-up.
**Why:** follow-ups get forgotten. This is where the tracker pays off.
**Footprint:** reuses the `alarms` and `notifications` permissions that P3-07 adds. One alarm
per week, nothing on job pages, off by default.

### 7. Notes per application
**What:** a short free-text note on each tracked job (recruiter name, next step).
**Footprint:** stored server-side alongside the application. Capped at 500 chars, excluded from
crowd stats, deleted with the account.

### 8. Interview prep from what you already have
**What:** in the tracker, an "Interviewing" status opens the saved interview questions for that
job plus the gaps from its decode.
**Footprint:** reuses saved tailors (Fix first #1). It only makes a new model call if none were
saved.

### 9. Cheaper repeat decodes
**What:** if the same job text has already been decoded by anyone, reuse the job-only half of
the result (requirements, flags, salary) and spend only on the personal fit.
**Why:** faster results and a lower bill. That lets the free plan stay generous.
**Footprint:** server-side. Needs an eval showing identical output quality, and must never mix
users' fit data.

### 10. Other browsers
**What:** Edge (same package, P3-06), then Firefox (`sidebar_action`), then Safari.
**Footprint:** a build target each. Keep adapters browser-neutral.

## Not planned (and why)

- **Auto-apply or form filling.** It works against "too long; didn't apply". It also carries a
  high interference and liability risk.
- **Scraping job boards for recommendations.** It breaks the no-scraping rule and needs broad
  host permissions.
- **Per-job crowd outcomes.** They could identify people. Stats stay per company and above the
  threshold.
- **Background page scanning.** Decoding every job a user scrolls past costs memory and model
  spend for jobs they never cared about.

## How to ship one item

1. Open a task card in `docs/phases/` with **Why / Build / Done when** and the footprint table
   above filled in.
2. A builder builds it and qa-engineer verifies it. A builder never grades its own card.
3. Run the memory benchmark and, for model-backed items, the eval. Put the numbers in the PR.
4. Ship behind a setting if it changes what the user sees on job pages.
