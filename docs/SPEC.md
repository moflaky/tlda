# tl;da — product & technical spec

Version 0.3 · Dec 2026. Design canvas: https://claude.ai/artifact/BMtGxfpZBZteNtRakJZeRs

## 1. Product

**tl;da = too long; didn't apply.** Open a job post, click Decode, and the side panel tells you whether it's worth your evening: **is the job real** (ghost risk with reasons), **what they actually want** (must-haves, red flags, salary signal), **how you fit** (score against your resume), and **will anyone answer** (company response rates from tl;da users). Then it tracks what you applied to and asks how it went.

**Why people use it instead of pasting into a chatbot:** a chat window only sees the one post you paste. tl;da checks the company's own careers page, remembers every post its users have opened (so it can spot reposts), and pools anonymous outcomes into response rates. Each user makes it better for the next one.

**Positioning vs job-discovery tools (HiringCafe, LinkedIn search):** they help you *find* jobs; tl;da helps you *decide*, on whatever page you're already on. Complementary, not competing.

**Core loop:** job page → "Decode" pill (or `Alt+Shift+D`) → side panel streams the verdict → user applies → one-tap "Mark as applied" → follow-ups at day 7 and 21 → outcome feeds company stats.

**Claims rule:** never say a job is "fake" or "real". Show a ghost-risk level with the evidence behind it, and label crowd numbers with their sample size.

### Plans (constants: `packages/shared/src/plans.ts`)

| | Free | Job Hunt Pass |
|---|---|---|
| Price | $0 | **$19 one-time for 60 days** (no subscription; buying again extends) |
| Account | Google sign-in required | same |
| Decodes | 5 / day | 40 / day (fair use) |
| Ghost risk, careers-page check, salary signal | ✓ | ✓ |
| Fit score model | cheap | premium |
| Application tracker + follow-ups | ✓ (50 most recent, 180 days) | ✓ unlimited, CSV export |
| Company response rates | ✓ if you've shared ≥ 1 outcome in the last 30 days (give-to-get) | ✓ always |
| Tailoring (bullets, cover letter, interview Qs) | — | premium model, 15 / day |
| Affected by free spend breaker | yes | no |

Why a pass instead of a subscription: people stop job hunting when they get hired, and a 60-day pass matches how long a search lasts without a subscription to forget about. Prices are proposals: change them only in `plans.ts` and Stripe.

## 2. Architecture

```
Chrome extension (MV3)
  content script  → site adapter extracts job + page meta (posted date, reposted, apply link) → pill
                  → watches Apply / Easy Apply clicks → "Mark as applied?" toast
  side panel      → React UI (screens 1–14)
  service worker  → auth tokens, API calls, SSE reader, follow-up badge
  resume          → parsed in browser (pdf.js / mammoth) → chrome.storage.local
        │  HTTPS + Bearer JWT
        ▼
Cloudflare Worker (Hono, TypeScript)
  /v1/*  API            /* static marketing site (Phase 3)
  guardedModelCall(): validate → rate limit → quota → spend breaker → model → record cost
  careersCheck(): ATS public job-board APIs (Greenhouse, Lever, Ashby)
  computeGhostRisk(): pure rules in packages/shared/src/ghost.ts
        │                          │                         │
        ▼                          ▼                         ▼
  Cloudflare D1 (SQLite)      Anthropic API (paid tier)   ATS public APIs (read-only, no keys)
                              cheap: claude-haiku-5-5 · premium: claude-sonnet-5-5
  Stripe (Checkout in payment mode, webhooks)
  Cron: careers re-check hourly batch · purge 08:00 UTC · report 08:15 UTC
  Turnstile: bot check at sign-up
```

Hosting cost target: **$0** (Workers free plan: 100k requests/day, 50 subrequests per invocation; D1 free tier; static assets free; Turnstile free). Variable costs: AI calls, Stripe fees, domain.

Model IDs are env vars (`MODEL_CHEAP`, `MODEL_PREMIUM`) so they can change without code changes. Verify current IDs and prices before launch.

**No third-party job sites are scraped.** The only outside data sources are the page the user is on and the ATS vendors' official public job-board APIs.

## 3. The decode pipeline

**Why two model steps:** the job analysis is identical for every user who opens that job, so it is cached and shared. Only the resume match is per user, and it runs on the short requirement list, not the whole post.

1. **Extract (extension).** The adapter returns `JobInput`: `url`, `source`, `title`, `company`, `location`, `text`, and `meta` (`postedAt`, `repostedLabel`, `validThrough`, `applicantCount`, `applyUrl`, `easyApply`). The cleaner strips boilerplate (EEO statements, benefits lists, "about us", application instructions). Cap 12,000 chars.
2. **Hash & remember.** `jobHash = sha256(normalize(text))` (lowercase, collapse whitespace, strip punctuation), computed in the Worker. `companyKey = normalizeCompany(company)`. Upsert `jobs` (with `simhash` of the normalized text) and `job_sightings` (`job_hash`, `url`, `posted_at`, `reposted_label`).
3. **In parallel:**
   - **Step 1: job analysis.** `job_cache` hit → reuse (cost $0). Miss → `MODEL_CHEAP` with `analyze_job` → validate `JobAnalysisSchema` → cache 14 days.
   - **Careers check** (§4.2) with a 2.5 s budget. Not done in time → `careers.status = "pending"`; the cron finishes it and the next view shows the result.
   - **Repost count** (§4.3) and **company stats** (§5.3): D1 reads only.
4. **Ghost risk.** `computeGhostRisk()` from `packages/shared/src/ghost.ts` combines page meta, analysis (`usState`, salary, evergreen language), careers check, reposts and company stats.
5. **Step 2: resume match.** Only with a resume. Cheap model (Free) or premium (Pass). Per-user cache on (`user_id`, `job_hash`, `resume_hash`, tier) → no model call, no quota.
6. **Persist & stream.** Insert into `decodes` with `status = 'saved'`, stream sections.

### Streaming (SSE)

`POST /v1/decode` responds `text/event-stream`. Events:

| event | data | when |
|---|---|---|
| `meta` | `{ decodeId, cached, models }` | right after the gate passes |
| `section` | key ∈ `job`, `summary`, `requirements`, `flags`, `salary` | after step 1 |
| `section` | `ghost` | after step 1 + careers check (may come twice: `pending`, then final within the same stream if the check finishes before step 2) |
| `section` | `company` | with `ghost` |
| `section` | `match` | after step 2 |
| `done` | `{ usage }` | end |
| `error` | `{ code, message }` | any failure; then close |

POC simplification allowed: non-streaming model calls, sections emitted once parsed.

## 4. Ghost risk

### 4.1 Signals and scoring

Rules live in `packages/shared/src/ghost.ts` (`computeGhostRisk`) and weights in `GHOST_POINTS` (`plans.ts`). Level: `< 25` low, `25–49` medium, `≥ 50` high; `unknown` when there's no post age, repost or careers-page evidence and points are below medium.

| Signal | Source | Points |
|---|---|---|
| Posted < 7 days ago | page meta | −10 |
| Posted > 30 days ago (> 60 days: double) | page meta | +15 / +30 |
| Site says "Reposted" | page meta | +15 |
| tl;da saw the same text re-listed (per repost, max 2) | `jobs` + `job_sightings` | +20 each |
| Live on the company's own careers page | careers check | −30 |
| Not on the company's careers page | careers check | +35 |
| Removed from the company's careers page | careers check history | +45 |
| Open on the careers page > 90 days | careers check history | +15 |
| No pay range where state law usually requires one | analysis `usState` + `PAY_TRANSPARENCY_STATES` | +10 |
| Talent-pool / always-hiring wording | analysis `evergreen` | +20 |
| Company replied to < 10% of tl;da applicants (n ≥ 20) | crowd stats | +10 |

Every signal renders as one plain sentence ("Not listed on Acme's own careers page"). Tune weights with real data later; keep them in one place.

### 4.2 Careers-page check

Goal: is this role live on the company's own job board? Uses the ATS vendors' **official public job-board endpoints** (read-only, no auth). Verify the endpoint shapes against vendor docs when implementing:

| Provider | Detect from URL | Public list endpoint |
|---|---|---|
| Greenhouse | `boards.greenhouse.io/{token}/jobs/{id}`, `job-boards.greenhouse.io/{token}/jobs/{id}` | `https://boards-api.greenhouse.io/v1/boards/{token}/jobs` |
| Lever | `jobs.lever.co/{company}/{id}` | `https://api.lever.co/v0/postings/{company}?mode=json` |
| Ashby | `jobs.ashbyhq.com/{name}/{id}` | `https://api.ashbyhq.com/posting-api/job-board/{name}` |

Resolution order:
1. The decoded page **is** the ATS page (source greenhouse/lever/ashby) → `found_open` immediately; record board.
2. `meta.applyUrl` points at a supported ATS → board + exact job id.
3. `company_boards` cache for `companyKey` (positive or negative, 30 days).
4. Guess up to 2 slugs from the company name per provider (e.g. "Acme Logistics" → `acmelogistics`, `acme-logistics`); first hit wins; cache the result, including "none".

Matching: exact ATS job id when known; otherwise normalized-title token Jaccard ≥ 0.8, tie-broken by location. Statuses: `found_open`, `not_found` (board exists, no match), `closed` (we matched it before and it's gone), `no_board` (Workday, custom sites, or no hit), `pending`.

**Cron re-check** (`20 * * * *`, hourly): up to 40 fetches per run (Workers free plan subrequest limit is 50). Picks `careers_checks` where `next_check_at < now`, oldest first. One board fetch covers every watched job at that company. Open jobs are re-checked every 24 h while someone decoded them in the last 30 days; a vanished job → `closed_at = now`, `next_check_at = NULL`. This builds tl;da's own history of how long roles stay open.

### 4.3 Repost detection

On each decode, look in `jobs` for rows with the same `company_key` and `title_norm` but a different `job_hash`. A near-duplicate is simhash Hamming distance ≤ 6. `repostsSeen` = number of distinct (`url`, `posted_at`) sightings across those near-duplicates beyond the first. SQLite only narrows candidates by company + title; the Hamming check runs in the Worker (few rows per company).

### 4.4 Company key

`normalizeCompany(name)`: lowercase, strip punctuation, drop suffixes (`inc`, `llc`, `ltd`, `corp`, `corporation`, `co`, `company`, `gmbh`, `plc`), collapse whitespace. Unit-test it with real-world variants ("Acme, Inc." = "ACME Inc" = "acme").

## 5. Application tracking & crowd stats

### 5.1 Statuses

`saved → applied → interviewing → offer`, or `rejected`, `no_response`, `withdrawn`. Every decode starts as `saved`. The history list **is** the tracker. Every change is logged in `status_events` with `via`.

### 5.2 Capturing outcomes without effort

| Moment | UI | Sets |
|---|---|---|
| User clicks the site's Apply / Easy Apply button on a decoded job (content script) | On-page toast (screen 12): "Applied to Acme? **Yes** · Not yet" — auto-hides after 8 s | `applied` (via `apply_click_toast`) |
| User copies tailored bullets or a cover letter | Same toast inside the side panel | `applied` (via `copy_toast`) |
| Day 7 and day 21 after `applied` | Badge count on the extension icon; follow-up card at the top of the panel (screen 13): "Heard back from Acme?" **Interview** · **Rejected** · **Nothing yet** | status (via `followup_card`) |
| 30 days after `applied` with no update | automatic | `no_response` (via `auto`) |
| Any time | Status menu on the results screen and history rows | any (via `manual`) |

LinkedIn often opens external applications through a redirect, and Easy Apply runs inside a modal. Capturing the click is best-effort; the follow-up card and manual menu cover the rest.

Applied and later statuses never expire from free history (`expires_at = NULL`), so the tracker keeps a whole job hunt.

### 5.3 Company stats (the network effect)

Computed from `decodes` where `shared = 1`, `status ≠ 'saved'`, `company_key = X`, `applied_at` in the last 180 days:

- `applied` = count; `heardBack` = interviewing + offer + rejected; `interviews` = interviewing + offer; `noResponse` = no_response; `responseRate` = heardBack / applied.
- **Privacy threshold:** below `CROWD.minReports` (5) applied reports → `belowThreshold = true`, numbers null, UI shows "Not enough tl;da data yet. Mark when you apply to help the next person." Never show job-level outcome counts, only company level.
- **Give-to-get:** Free users see numbers only if they shared ≥ 1 outcome in the last 30 days (`contributor`); otherwise `locked = true` with an unlock prompt. Pass users always see them.
- `share_outcomes` defaults to on, is explained at first "applied", and can be turned off in Settings. Shared outcomes contain no user identity in any API response.

## 6. Cost & abuse protection

Goal: **a bad month can't cost more than a number you chose.** Every model call goes through `guardedModelCall()`, cheapest checks first.

| # | Layer | Rule | Failure |
|---|---|---|---|
| 1 | Identity | Valid JWT, user not flagged. Google sign-in + Turnstile at sign-up; max 3 sign-ups per IP hash per day. | 401 / 403 `account_flagged` |
| 2 | Validation | Job text 600–12,000 chars; looks like a job (JSON-LD `JobPosting`, or ≥ 2 of "responsibilities", "requirements", "qualifications", "experience", "apply"); same user + jobHash within 60 s → reject. | 422 `not_a_job` · 413 · 409 `duplicate` |
| 3 | Rate limit | 10/min, 60/hour per user (`rate_buckets`). | 429 |
| 4 | Quota | Daily `usage` for the plan (`decode` or `tailor` kind). Charged only after a successful, non-cached call. | 402 `quota_exceeded` |
| 5 | Spend breaker | Free: `spend.free_micros` today < `FREE_DAILY_BUDGET_MICROS` ($2 default). All plans: total today < `PAID_DAILY_BUDGET_MICROS` ($15). | 503 `free_paused` (with `resetsAt`) · 503 `service_paused` |
| 6 | Token discipline | Boilerplate stripped; caps job 12k / resume 8k chars; `max_tokens` per call kind (`MAX_OUTPUT_TOKENS`); static system prompts for prompt caching (Phase 2). | — |
| 7 | Provider cap | Monthly limit in the Claude Console workspace, prepaid credits, no auto-reload. Key only in Worker secrets. | 503 `service_paused` |

Careers checks, repost lookups and company stats cost no AI and aren't quota-charged; ATS fetches are bounded by the inline timeout and the cron batch size.

**Cost accounting:** after each model call, `cost_micros` from token usage × `MODEL_PRICES` (`models.ts`) → `spend`, `usage.cost_micros`, and the `decodes`/`tailors` row.

**Anomaly flagging (daily cron):** users over 3× their plan's typical daily usage, or more than 2 free accounts per IP hash → `flagged = 1`, listed in the report.

## 7. API

Base: `https://api.tlda.app/v1` (local `http://localhost:8787/v1`). JSON. Auth: `Authorization: Bearer <accessToken>`. Errors: `{ "error": { "code", "message", "resetsAt"? } }`. Schemas: `packages/shared/src/schemas.ts`.

| Method | Route | Auth | Phase | Purpose |
|---|---|---|---|---|
| POST | `/auth/dev` | only when `ALLOW_DEV_AUTH=true` | 1 | `{ email, pass?: boolean }` → `AuthResponse`. Local testing only. |
| GET | `/auth/start?redirect_uri=` | none | 2 | Worker-hosted sign-in page: Turnstile + "Continue with Google". Opened by `launchWebAuthFlow`; `redirect_uri` must be `https://<EXTENSION_ID>.chromiumapp.org/`. |
| GET | `/auth/google/callback` | none | 2 | Code → verify Turnstile + IP limit → upsert user → redirect `redirect_uri#code=<one-time code>` (60 s, single use, `auth_codes`). |
| POST | `/auth/exchange` | none | 2 | `{ code }` → `AuthResponse` |
| POST | `/auth/refresh` | refresh token | 1 | Rotate (single use, stored hashed) |
| GET | `/me` | user | 1 | `MeResponse` (incl. `followUpsDue`) |
| PATCH | `/me` | user | 2 | `{ shareOutcomes }` |
| DELETE | `/me` | user | 2 | Delete user and all rows |
| GET | `/demo` | none | 2 | Static example `DecodeResult`; never calls a model |
| POST | `/decode` | user | 1 | `DecodeRequest` → SSE |
| GET | `/decodes?cursor=&q=&status=&ghost=&minScore=` | user | 1 | `{ items: DecodeSummary[], nextCursor }`, newest status change first. `DecodeSummary.location?: string \| null` (optional, from the stored analysis's `job.location`) |
| GET | `/decodes/:id` | owner | 1 | `DecodeResult` (ghost recomputed if > 24 h old) |
| DELETE | `/decodes/:id` | owner | 1 | 204 |
| DELETE | `/decodes` | user | 2 | 204, idempotent. Clears the caller's whole history (`status_events`, `tailors` cascade). Crowd stats read `decodes WHERE shared = 1`, so this also retracts the caller's outcome reports (intended). Own rate bucket: 10 per hour |
| POST | `/decodes/:id/status` | owner | 1 | `SetStatusRequest` → `DecodeSummary`; schedules follow-ups on `applied` |
| GET | `/followups` | user | 1 | `FollowUp[]` due now |
| GET | `/companies/:key/stats` | user | 1 | `CompanyStats` (respects threshold + lock) |
| POST | `/decodes/:id/tailor` | Pass | 2 | `TailorRequest` → `TailorResult` |
| GET | `/decodes/export.csv` | Pass | 2 | Tracker as CSV |
| POST | `/billing/checkout` | user | 2 | → `{ url }` Stripe Checkout, `mode=payment`, price `STRIPE_PRICE_PASS`, `client_reference_id = user.id` |
| POST | `/webhooks/stripe` | Stripe signature | 2 | Idempotent (`stripe_events`). `checkout.session.completed` → insert `payments`, `pass_expires_at = max(now, pass_expires_at) + 60 days`. `charge.refunded` → mark payment refunded and subtract its days. |

## 8. Data model

D1 (SQLite), `apps/api/migrations/0001_init.sql`. Tables: `users`, `refresh_tokens`, `auth_codes`, `usage`, `rate_buckets`, `job_cache` (14-day analysis cache), `jobs` + `job_sightings` (long-lived job memory, repost detection), `company_boards`, `careers_checks`, `decodes` (results + tracker), `status_events`, `tailors`, `spend`, `signups_ip`, `payments`, `stripe_events`. Timestamps ISO-8601 UTC, IDs ULIDs, cost in micro-dollars, payments in cents.

## 9. Cron (3 of 5 free Cron Triggers)

| Schedule | Job | Phase |
|---|---|---|
| `20 * * * *` | **Careers re-check** (§4.2) and **follow-up housekeeping**: set `no_response` on applications 30 days old with no update | 1 |
| `0 8 * * *` | **Purge:** expired free `decodes` (only `saved` ones expire), expired `job_cache` and `company_boards`, `usage`/`signups_ip`/`rate_buckets` > 60 days, `stripe_events` > 30 days, used/expired tokens and codes. `jobs`, `job_sightings`, `careers_checks` and `status_events` are kept: they're the dataset. | 2 |
| `15 8 * * *` | **Report** to `REPORT_WEBHOOK_URL`: spend (free/paid), cache hit rate, decodes, careers-check outcomes, outcomes captured by `via`, new users, passes sold, top 5 users by cost; flag anomalies | 2 |

## 10. Extension

- Manifest V3, `side_panel`; permissions `sidePanel`, `storage`, `activeTab`, `scripting`, `identity` (+ `alarms`, `notifications` in Phase 3 for reminders). Host permissions: supported job sites + `api.tlda.app`. See `apps/extension/manifest.json`.
- **Adapters** (`src/adapters/*`): `matches(url)`, `extract(doc): JobInput | null` incl. `meta`. Order: JSON-LD → site selectors → Readability (only on explicit `Alt+Shift+D`). Phase 1: LinkedIn, Greenhouse, JSON-LD, Readability. Phase 2: Indeed, Lever, Ashby, Workday.
- **Apply watcher:** per adapter, a selector list for apply buttons; on click for a job decoded in the last 24 h → screen 12 toast. Never auto-mark without a tap.
- **Follow-ups:** service worker polls `/followups` on startup and every 6 h (`chrome.alarms` in Phase 3; on panel open before that) → badge count.
- **Pill:** Shadow-DOM root, bottom-right, only when an adapter returns a job.
- **Resume:** pdf.js + mammoth, paste fallback, `chrome.storage.local`.
- **Auth:** access token in `chrome.storage.session`, refresh in `chrome.storage.local`.

## 11. Privacy

- Resume text is sent with each decode or tailor and never stored server-side or logged.
- Shared outcomes appear only as company-level counts at n ≥ 5; users can opt out.
- Paid AI API tiers only. Read-only calls to public ATS endpoints carry no user data.
- `DELETE /v1/me` removes everything tied to the user; anonymous job memory (`jobs`, `job_sightings`, `careers_checks`) contains no user ids.
- Privacy policy required for the Web Store listing (Phase 3).

## 12. Environment

`apps/api/.dev.vars` locally; `wrangler secret put` in prod.

```
ANTHROPIC_API_KEY=
JWT_SECRET=                      # 32+ random bytes, base64
IP_HASH_SALT=                    # IPs are stored only as sha256(ip + salt)
ALLOW_DEV_AUTH=true              # false in prod
MODEL_BASE_URL=https://api.anthropic.com   # e2e tests point this at a mock
ATS_BASE_URL_OVERRIDE=           # dev/e2e only: route Greenhouse/Lever/Ashby calls to a mock server
MODEL_CHEAP=claude-haiku-5-5
MODEL_PREMIUM=claude-sonnet-5-5
FREE_DAILY_BUDGET_MICROS=2000000
PAID_DAILY_BUDGET_MICROS=15000000
# Phase 2
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
EXTENSION_ID=
TURNSTILE_SITE_KEY=
TURNSTILE_SECRET=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_PASS=
REPORT_WEBHOOK_URL=
```

## 13. Success metrics (targets, not data)

Decode p50 < 8 s · careers check resolves (not `no_board`/`pending`) on ≥ 50% of decodes · ≥ 40% of applications captured via toast or follow-up · 25% of installs add a resume · 3% of active users buy a pass · AI spend < 15% of revenue.
