# States checklist (P3-02)

Every screen and state in `docs/DESIGN.md` (screens 1-13) plus the states the audit added. Each row links to a Playwright
screenshot of the unpacked **dev build** (`pnpm --filter extension build:dev`), opened at `chrome-extension://<id>/src/sidepanel/index.html?state=<key>`,
at 400px; layout-sensitive rows also have 320 and 700. The images are not committed (`docs/design/states/` is gitignored, about 9 MB). Generate them with:

```
STATES_SHOTS=1 pnpm --filter extension e2e states.spec.ts
```

The same spec fails if any state, at 320, 400 or 700px, **in light and in dark** (`&theme=dark`; every key below also takes `&theme=light|dark`), scrolls sideways, has an element past the panel edge, or has a box whose content spills out of it. `contrast.spec.ts` checks the rendered text contrast of every state in both themes; `tracker.spec.ts` checks that tracker rows never wrap and all have the same height.
Source column: **D** = listed in DESIGN.md, **A** = added by this audit (not previously reachable).
Not shown here because they are not panel screens: screen 12 on the job site (the content-script toast; covered by `content.test.ts` and the apply e2e specs), the Pill, and 5 s timing of the undo toast (unit-tested).

## 1 · Welcome

| State | Key | Src | Screenshot |
|---|---|---|---|
| default | `welcome` | D | [400](states/welcome-400.png) |
| signing in (button spinner, disabled) | `welcome-signing-in` | D | [400](states/welcome-signing-in-400.png) |
| sign-in error (inline message) | `welcome-error` | D | [400](states/welcome-error-400.png) |
| session ended: one-line notice, `unauthorized` after a failed refresh | `welcome-session-expired` | A | [400](states/welcome-session-expired-400.png) · [320](states/welcome-session-expired-320.png) · [700](states/welcome-session-expired-700.png) |

## 2 · Add your resume

| State | Key | Src | Screenshot |
|---|---|---|---|
| empty | `resume` | D | [400](states/resume-400.png) |
| drag-over | `resume-drag` | D | [400](states/resume-drag-400.png) |
| parsing | `resume-parsing` | D | [400](states/resume-parsing-400.png) |
| error (couldn't read the file) | `resume-error` | D | [400](states/resume-error-400.png) |
| paste mode | `resume-paste` | D | [400](states/resume-paste-400.png) |
| file over 2 MB | `resume-too-large` | A | [400](states/resume-too-large-400.png) |

## 3 · Confirm what we read

| State | Key | Src | Screenshot |
|---|---|---|---|
| default | `confirm` | D | [400](states/confirm-400.png) |
| nothing parsed | `confirm-empty` | D | [400](states/confirm-empty-400.png) |

## 4 · Job detected

| State | Key | Src | Screenshot |
|---|---|---|---|
| job detected | `job` | D | [400](states/job-400.png) |
| no job on this page (+ recent decodes) | `job-none` | D | [400](states/job-none-400.png) |
| already decoded (View decode + Re-decode) | `job-decoded` | D | [400](states/job-decoded-400.png) |
| no resume, skipped | `job-no-resume` | D | [400](states/job-no-resume-400.png) |
| Pass usage meter | `job-pass` | D | [400](states/job-pass-400.png) |
| follow-up cards on top (screen 13) | `job-followups` | D | [400](states/job-followups-400.png) |
| 5 follow-ups: stack of 3 then "+ N more in Tracker" | `job-followups-4` | A | [400](states/job-followups-4-400.png) |
| long title, 40-character company, long location | `job-long` | A | [400](states/job-long-400.png) · [320](states/job-long-320.png) · [700](states/job-long-700.png) |
| offline: Decode disabled, "You're offline. Decodes need a connection." | `job-offline` | A | [400](states/job-offline-400.png) · [320](states/job-offline-320.png) · [700](states/job-offline-700.png) |
| offline with an already-decoded job: Re-decode disabled, View decode stays | `job-offline-decoded` | A | [400](states/job-offline-decoded-400.png) |

## 4 · Error banners (`error.code` map)

| State | Key | Src | Screenshot |
|---|---|---|---|
| `not_a_job` (original state) | `job-banner` | D | [400](states/job-banner-400.png) |
| `account_flagged` | `job-banner-account_flagged` | A | [400](states/job-banner-account_flagged-400.png) |
| `not_a_job` | `job-banner-not_a_job` | A | [400](states/job-banner-not_a_job-400.png) |
| `job_too_long` | `job-banner-job_too_long` | A | [400](states/job-banner-job_too_long-400.png) |
| `rate_limited` | `job-banner-rate_limited` | A | [400](states/job-banner-rate_limited-400.png) |
| `service_paused` | `job-banner-service_paused` | A | [400](states/job-banner-service_paused-400.png) |
| `model_error` | `job-banner-model_error` | A | [400](states/job-banner-model_error-400.png) |
| `duplicate` (panel with no decode of its own) | `job-banner-duplicate` | A | [400](states/job-banner-duplicate-400.png) |
| `invalid_request` (not in the table) | `job-banner-invalid_request` | A | [400](states/job-banner-invalid_request-400.png) |
| `not_found` (not in the table) | `job-banner-not_found` | A | [400](states/job-banner-not_found-400.png) |

## 5 · Decoding (the result layout, streaming)

| State | Key | Src | Screenshot |
|---|---|---|---|
| streaming, every slot skeleton | `decoding` | D | [400](states/decoding-400.png) · [320](states/decoding-320.png) · [700](states/decoding-700.png) |
| requirements arrived | `decoding-partial` | D | [400](states/decoding-partial-400.png) |
| requirements, flags, salary arrived | `decoding-gists` | D | [400](states/decoding-gists-400.png) · [320](states/decoding-gists-320.png) · [700](states/decoding-gists-700.png) |

## 6 · Results

| State | Key | Src | Screenshot |
|---|---|---|---|
| full | `results` | D | [400](states/results-400.png) · [320](states/results-320.png) · [700](states/results-700.png) |
| no resume | `results-no-resume` | D | [400](states/results-no-resume-400.png) |
| match pending | `results-match-pending` | D | [400](states/results-match-pending-400.png) |
| ghost pending (careers check running) | `results-ghost-pending` | D | [400](states/results-ghost-pending-400.png) · [320](states/results-ghost-pending-320.png) · [700](states/results-ghost-pending-700.png) |
| ghost unknown | `results-ghost-unknown` | D | [400](states/results-ghost-unknown-400.png) · [320](states/results-ghost-unknown-320.png) · [700](states/results-ghost-unknown-700.png) |
| ghost medium | `results-ghost-medium` | A | [400](states/results-ghost-medium-400.png) |
| ghost high | `results-ghost-high` | D | [400](states/results-ghost-high-400.png) · [320](states/results-ghost-high-320.png) · [700](states/results-ghost-high-700.png) |
| company stats locked | `results-stats-locked` | D | [400](states/results-stats-locked-400.png) |
| company stats below threshold | `results-stats-below` | D | [400](states/results-stats-below-400.png) |
| low fit + high ghost risk (flag band, no upsell) | `results-low-fit-ghost` | D | [400](states/results-low-fit-ghost-400.png) |
| 40-character company name (truncated header + identity line) | `results-long-name` | D | [400](states/results-long-name-400.png) · [320](states/results-long-name-320.png) · [700](states/results-long-name-700.png) |
| 40 characters, no spaces to wrap at | `results-long-unbroken-name` | A | [400](states/results-long-unbroken-name-400.png) · [320](states/results-long-unbroken-name-320.png) · [700](states/results-long-unbroken-name-700.png) |
| 0 flags ("None found. Nice." plain row) | `results-no-flags` | A | [400](states/results-no-flags-400.png) · [320](states/results-no-flags-320.png) · [700](states/results-no-flags-700.png) |
| only good news ("None to watch" plain row, no chevron) | `results-none-to-watch` | A | [400](states/results-none-to-watch-400.png) |
| 15 requirements, one a full sentence, one an unbreakable word | `results-15-requirements` | A | [400](states/results-15-requirements-400.png) · [320](states/results-15-requirements-320.png) · [700](states/results-15-requirements-700.png) |
| 15 requirements, no resume | `results-15-requirements-no-resume` | A | [400](states/results-15-requirements-no-resume-400.png) |
| very long flag phrase and meaning | `results-long-flags` | A | [400](states/results-long-flags-400.png) · [320](states/results-long-flags-320.png) · [700](states/results-long-flags-700.png) |
| salary listed | `results-salary-listed` | A | [400](states/results-salary-listed-400.png) |
| salary not listed, no estimate | `results-salary-none` | A | [400](states/results-salary-none-400.png) |
| long salary range and note | `results-salary-long` | A | [400](states/results-salary-long-400.png) · [320](states/results-salary-long-320.png) · [700](states/results-salary-long-700.png) |
| applied (footer becomes the status menu) | `results-applied` | D | [400](states/results-applied-400.png) |
| Pass: "Tailor my resume" card instead of the upsell | `results-pass` | A | [400](states/results-pass-400.png) |
| example / demo (banner, actions disabled) | `results-example` | D | [400](states/results-example-400.png) |
| 40-char name + 15 requirements + 0 flags + long salary together | `results-everything-long` | A | [400](states/results-everything-long-400.png) · [320](states/results-everything-long-320.png) · [700](states/results-everything-long-700.png) |
| Requirements open, "Show all 15" | `results-15-requirements--requirements-open-all` (clicks) | A | [400](states/results-15-requirements--requirements-open-all-400.png) · [320](states/results-15-requirements--requirements-open-all-320.png) · [700](states/results-15-requirements--requirements-open-all-700.png) |
| Requirements open, all 15, no resume | `results-15-requirements-no-resume--requirements-open-all` (clicks) | A | [400](states/results-15-requirements-no-resume--requirements-open-all-400.png) |
| Requirements open with everything long | `results-everything-long--requirements-open-all` (clicks) | A | [400](states/results-everything-long--requirements-open-all-400.png) · [320](states/results-everything-long--requirements-open-all-320.png) · [700](states/results-everything-long--requirements-open-all-700.png) |
| Flags open, long phrase | `results-long-flags--flags-open` (clicks) | A | [400](states/results-long-flags--flags-open-400.png) · [320](states/results-long-flags--flags-open-320.png) · [700](states/results-long-flags--flags-open-700.png) |
| Flags open | `results--flags-open` (clicks) | A | [400](states/results--flags-open-400.png) · [320](states/results--flags-open-320.png) · [700](states/results--flags-open-700.png) |
| Salary open | `results--salary-open` (clicks) | A | [400](states/results--salary-open-400.png) · [320](states/results--salary-open-320.png) · [700](states/results--salary-open-700.png) |
| Salary open, long range and note | `results-salary-long--salary-open` (clicks) | A | [400](states/results-salary-long--salary-open-400.png) · [320](states/results-salary-long--salary-open-320.png) · [700](states/results-salary-long--salary-open-700.png) |
| Company open (numbers) | `results--company-open` (clicks) | A | [400](states/results--company-open-400.png) · [320](states/results--company-open-320.png) · [700](states/results--company-open-700.png) |
| Company open, locked | `results-stats-locked--company-open` (clicks) | A | [400](states/results-stats-locked--company-open-400.png) |
| Company open, below threshold | `results-stats-below--company-open` (clicks) | A | [400](states/results-stats-below--company-open-400.png) |
| Ghost reasons open | `results--ghost-open` (clicks) | A | [400](states/results--ghost-open-400.png) · [320](states/results--ghost-open-320.png) · [700](states/results--ghost-open-700.png) |
| Ghost reasons open, high | `results-ghost-high--ghost-open` (clicks) | A | [400](states/results-ghost-high--ghost-open-400.png) · [320](states/results-ghost-high--ghost-open-320.png) · [700](states/results-ghost-high--ghost-open-700.png) |
| Ghost reasons open, careers check pending | `results-ghost-pending--ghost-open` (clicks) | A | [400](states/results-ghost-pending--ghost-open-400.png) · [320](states/results-ghost-pending--ghost-open-320.png) · [700](states/results-ghost-pending--ghost-open-700.png) |
| Status menu open | `results--status-menu` (clicks) | A | [400](states/results--status-menu-400.png) · [320](states/results--status-menu-320.png) · [700](states/results--status-menu-700.png) |
| "How we check" sheet | `results--how-we-check` (clicks) | A | [400](states/results--how-we-check-400.png) · [320](states/results--how-we-check-320.png) · [700](states/results--how-we-check-700.png) |
| "How it works" sheet (unlock stats) | `results-stats-locked--how-it-works` (clicks) | A | [400](states/results-stats-locked--how-it-works-400.png) |

## 7 · Tailor (Pass)

| State | Key | Src | Screenshot |
|---|---|---|---|
| result: bullets | `tailor` | D | [400](states/tailor-400.png) |
| generating (skeleton cards) | `tailor-loading` | D | [400](states/tailor-loading-400.png) |
| regenerating one bullet | `tailor-regenerating` | D | [400](states/tailor-regenerating-400.png) |
| no bullets | `tailor-empty` | D | [400](states/tailor-empty-400.png) |
| cover letter | `tailor-letter` | D | [400](states/tailor-letter-400.png) |
| interview Qs | `tailor-questions` | D | [400](states/tailor-questions-400.png) |
| tailor quota reached | `tailor-quota` | D | [400](states/tailor-quota-400.png) |
| already working on it | `tailor-busy` | D | [400](states/tailor-busy-400.png) |
| model trouble ("Nothing was charged") | `tailor-error` | D | [400](states/tailor-error-400.png) |
| saved resume mismatch | `tailor-resume-off` | D | [400](states/tailor-resume-off-400.png) |
| resume too long | `tailor-resume-long` | D | [400](states/tailor-resume-long-400.png) |
| "Applied?" toast after Copy (screen 12, panel copy_toast) | `tailor-toast` | D | [400](states/tailor-toast-400.png) |

## 8 · Get the Pass

| State | Key | Src | Screenshot |
|---|---|---|---|
| `quota_exceeded` with reset countdown | `pass-quota` | D | [400](states/pass-quota-400.png) |
| `plan_required`: tailoring headline | `pass-plan` | D | [400](states/pass-plan-400.png) |
| any "Get the Pass" link | `pass-generic` | D | [400](states/pass-generic-400.png) |
| Pass holder at 40/day: fair use | `pass-fair-use` | D | [400](states/pass-fair-use-400.png) |
| opening checkout | `pass-opening` | A | [400](states/pass-opening-400.png) |
| "Waiting for payment…" | `pass-waiting` | A | [400](states/pass-waiting-400.png) |
| waited 60 s, not confirmed | `pass-timeout` | A | [400](states/pass-timeout-400.png) |
| checkout could not open | `pass-error` | A | [400](states/pass-error-400.png) |
| success: "You're in until {date}" | `pass-success` | D | [400](states/pass-success-400.png) |

## 9 · Tracker

| State | Key | Src | Screenshot |
|---|---|---|---|
| list (pipeline, grouped rows, follow-up card, nudge and ghost signals) | `tracker` | D | [400](states/tracker-400.png) |
| empty | `tracker-empty` | D | [400](states/tracker-empty-400.png) |
| no results (stage + filter) | `tracker-no-results` | D | [400](states/tracker-no-results-400.png) |
| no results (search: Clear filters) | `tracker-search` | A | [400](states/tracker-search-400.png) |
| filtered (stage + extra filter as a removable tag) | `tracker-filtered` | A | [400](states/tracker-filtered-400.png) |
| loading | `tracker-loading` | D | [400](states/tracker-loading-400.png) |
| loading more | `tracker-loading-more` | D | [400](states/tracker-loading-more-400.png) |
| Pass: Export enabled, no free footer | `tracker-pass` | A | [400](states/tracker-pass-400.png) |
| list error line | `tracker-error` | A | [400](states/tracker-error-400.png) |
| row deleted: 5 s "Deleted … Undo" toast | `tracker-undo` | A | [400](states/tracker-undo-400.png) · [320](states/tracker-undo-320.png) · [700](states/tracker-undo-700.png) |
| long titles, 40-character and unbroken company names, no company, long status word plus a signal (rows never wrap) | `tracker-long` | A | [400](states/tracker-long-400.png) · [320](states/tracker-long-320.png) · [700](states/tracker-long-700.png) |

## 10 · Settings

| State | Key | Src | Screenshot |
|---|---|---|---|
| free | `settings` | D | [400](states/settings-400.png) |
| Pass (days left, Extend) | `settings-pass` | D | [400](states/settings-pass-400.png) |
| sharing toggle failed | `settings-sharing-error` | A | [400](states/settings-sharing-error-400.png) |
| delete account failed | `settings-delete-error` | A | [400](states/settings-delete-error-400.png) |
| Delete account: confirm step | `settings--delete-confirm` (clicks) | A | [400](states/settings--delete-confirm-400.png) |

## 11 · Free tier paused

| State | Key | Src | Screenshot |
|---|---|---|---|
| 503 `free_paused` | `paused` | D | [400](states/paused-400.png) |

110 rows, 0 missing screenshots.
