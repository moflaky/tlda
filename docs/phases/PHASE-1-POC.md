# Phase 1 — Proof of concept (runs locally)

**Goal:** On your own machine, open a real LinkedIn or Greenhouse job, click Decode, and get a correct, streamed result: fit score, **ghost risk with reasons (including the careers-page check)**, and the job saved to a **tracker** that asks "Applied?" and follows up. Every cost-protection layer is on, and you can see what each decode cost.

**Not in this phase:** Google sign-in, Stripe, tailoring, purge/report crons, deploys, marketing site. Auth is a dev stub (`/auth/dev`, only when `ALLOW_DEV_AUTH=true`; `{ pass: true }` simulates a Pass holder).

**Exit criteria**
- [ ] Decode works end to end on 3 LinkedIn and 3 Greenhouse posts, plus 1 JSON-LD site via Alt+Shift+D.
- [ ] Ghost risk shows reasons on every decode. A Greenhouse-hosted job → "Live on {company}'s own careers page". A LinkedIn post whose apply link goes to Greenhouse/Lever/Ashby → careers check resolves. A fixture post that's missing from its board → "Not listed…".
- [ ] Decoding a near-duplicate of a fixture under a new URL raises a `reposted_seen` signal.
- [ ] A second dev user decoding the same job shows `cached.analysis = true` and costs only the match step. Same user + same resume again → $0, no quota.
- [ ] Clicking Apply on a decoded job shows the "Applied?" toast; Yes → tracker shows Applied; with the clock faked to +7 days, the follow-up card appears.
- [ ] Company stats show "Not enough data yet" below 5 shared applications, and numbers at 5+ (seed with dev users).
- [ ] 6th decode in a day as a free dev user → screen 8; `FREE_DAILY_BUDGET_MICROS=50000` trips the breaker → screen 11.
- [ ] `pnpm cost:report` prints today's spend, calls, cache hits and careers-check outcomes from local D1.
- [ ] Prompt eval (P1-12) passes; `pnpm e2e` (P1-20) passes headless.

**Task order.** API track: 01 → 02 → 03 → 04 → 05 → 06 → 07 → (08, 09 in parallel) → 10 → 11 → 12. Extension track (start after 01): 13 → 14 → 15 → 16 → 17 → 18. Then 19 → 20.

---

### P1-01 · Monorepo scaffold
**Depends on:** nothing
**Build:** pnpm workspace with `apps/api`, `apps/extension`, `packages/shared`, `packages/ui` (site comes in Phase 3). TypeScript strict, shared `tsconfig.base.json`, Vitest, ESLint + Prettier, root scripts `typecheck`, `test`, `lint`. The contract files are already in place; keep them unchanged: `packages/shared/src/*.ts`, `packages/ui/tokens.css`, `apps/api/migrations/0001_init.sql`, `apps/api/wrangler.toml`, `apps/api/.dev.vars.example`, `apps/extension/manifest.json`, `.mcp.json`. Add `package.json` files with names `@tlda/shared`, `@tlda/ui`, `api`, `extension`.
**Done when:** `pnpm install && pnpm -r typecheck && pnpm -r test` pass on a clean clone; `@tlda/shared` imports resolve from both apps.

### P1-02 · Shared package tests
**Depends on:** P1-01
**Build:** Vitest for:
- `costMicros`: 5,000 input + 1,000 output on `claude-haiku-5-5` = 1,000 micros; unknown model prices at the most expensive.
- Schema round-trips: one valid and one invalid example per schema.
- `computeGhostRisk` table tests: a ghosty post (old, reposted, not on board, evergreen, no salary in NY) → high; fresh + on board → low; no evidence → unknown; evergreen + missing salary only → medium; `long_open` after 90 days on the board; `low_company_response` only when stats are unlocked, above threshold and n ≥ 20.
**Done when:** tests pass; coverage of `models.ts` and `ghost.ts` is 100%.

### P1-03 · Worker skeleton
**Depends on:** P1-01
**Build:** `apps/api/src/index.ts` with Hono and typed `Env` (SPEC §12), `/v1/health`, and a `scheduled()` handler stub that dispatches on `event.cron`. Helpers: `apiError(code, message, status, resetsAt?)`; `ulid()`; `dayKey(date)` → `YYYY-MM-DD` (UTC); `nextUtcMidnight(date)`; `sha256Hex(text)`; `planOf(user, now)` → `"pass"` while `pass_expires_at > now`; a `clock` abstraction (`now()`) so tests and e2e can fake time. Drizzle schema mirroring `0001_init.sql`. Scripts: `dev`, `db:migrate` (local), `db:reset`, `db:seed` (dev users + a few jobs).
**Done when:** `pnpm --filter api dev` serves `/v1/health`; migration applies locally; tests for `dayKey`, `nextUtcMidnight` and `planOf` at boundaries.

### P1-04 · Dev auth, JWT, /me
**Depends on:** P1-03
**Build:** `POST /v1/auth/dev { email, pass? }` (404 unless `ALLOW_DEV_AUTH === "true"`) upserts a user (`pass: true` sets `pass_expires_at` = now + 60 days) and returns `AuthResponse`. Access JWT (HS256, `jose`, 15 min, claim `sub`). Refresh token: 32 random bytes, stored as sha256, 30-day expiry, single use; `POST /v1/auth/refresh` rotates. Auth middleware sets `c.var.user` and re-reads the user row each request (plan, flagged, share setting). `GET /v1/me` → `MeResponse` incl. `contributor` and `followUpsDue`.
**Done when:** tests: dev auth disabled → 404; expired access → 401; refresh reuse → 401 and all that user's refresh tokens revoked; flagged → 403 `account_flagged`.

### P1-05 · Job input: validation, hashing, normalizers
**Depends on:** P1-03
**Build:** `normalizeJobText`, `jobHash`, `looksLikeJob(job)` (SPEC §6 layer 2), length checks from `LIMITS`; server recomputes `resume.hash` and rejects mismatches. Plus the job-memory helpers: `normalizeCompany` (SPEC §4.4), `normalizeTitle`, `simhash64(text)` (hex, 3-word shingles) and `hamming(a, b)`.
**Done when:** unit tests: a real post passes, a blog article → `not_a_job`, 13k chars → `job_too_long`; company variants collapse ("Acme, Inc." = "ACME Inc" = "acme"); two posts differing by one paragraph have Hamming ≤ 6, unrelated posts > 20.

### P1-06 · Model client
**Depends on:** P1-03
**Build:** `callModel({ kind, model, system, user, schema, temperature })` → `{ data, usage: TokenUsage, costMicros, model }`. `fetch` to `${MODEL_BASE_URL}/v1/messages` (no SDK), `max_tokens` from `MAX_OUTPUT_TOKENS[kind]`, parse JSON (strip accidental code fences), validate with Zod, one retry with the validation error appended, usage summed across attempts. Provider 429/5xx/credit errors → `service_paused`; parse failures → `model_error`. Injectable `fetch`.
**Done when:** mocked-fetch tests: success, retry-then-success, retry-then-fail, provider 429, usage summed across retries.

### P1-07 · `guardedModelCall` — the gate
**Depends on:** P1-04, P1-05, P1-06
**Build:** One function every model-calling route uses:
1. user not flagged
2. rate limit (`rate_buckets`, minute + hour) → 429
3. daily quota for the plan and kind (`decode` / `tailor`), no increment yet → 402 with `resetsAt`
4. spend breaker: free + `spend.free_micros ≥ FREE_DAILY_BUDGET_MICROS` → 503 `free_paused` with `resetsAt`; any plan + total today ≥ `PAID_DAILY_BUDGET_MICROS` → 503 `service_paused`
5. run the callback (0, 1 or 2 model calls)
6. record with D1 `batch()`: `spend` (free/paid column, `calls`, `cache_hits`), `usage.cost_micros`; increment `usage.count` only if `chargeQuota` (false when fully cached)
**Done when:** tests prove each layer blocks before any model call (mock asserts zero calls), no quota charge on a full cache hit, spend lands in the right column.

### P1-08 · Careers-page check
**Depends on:** P1-05
**Build:** `apps/api/src/careers/`: one client per provider (Greenhouse, Lever, Ashby) against the public endpoints in SPEC §4.2 (verify shapes against vendor docs; record real responses as test fixtures). `resolveBoard(job)` in the SPEC order (ATS page → apply URL → `company_boards` cache → ≤ 2 slug guesses per provider, cache hits and misses). `matchJob(board, job)` by ATS id or title Jaccard ≥ 0.8 + location. `careersCheck(job, { timeoutMs })` → `CareersCheck`, upserting `careers_checks` (`first_seen_open_at`, `next_check_at = now + 24 h` while open). Cron handler for `20 * * * *`: pick due checks oldest-first, group by company so one board fetch serves many jobs, stop at `CAREERS_CHECK.maxFetchesPerCronRun`, set `closed_at` when a matched job disappears. The same cron run also auto-marks `no_response` for applications 30 days old with no update.
**Done when:** tests with recorded fixtures: found by id, found by title, not found, closed on a later run, unsupported (Workday) → `no_board`, slug guess hit and miss cached, timeout → `pending`. Running the cron locally (`wrangler dev --test-scheduled`) updates due checks.

### P1-09 · Job memory & repost detection
**Depends on:** P1-05
**Build:** `rememberJob(job, analysis)` upserts `jobs` (simhash, `title_norm`, `company_key`, `us_state`, counts) and `job_sightings`. `countReposts(jobHash)` per SPEC §4.3 (candidates by company + title, Hamming ≤ 6 in the Worker, count distinct url/posted-date sightings beyond the first).
**Done when:** tests: same post at a new URL → 1 repost; same URL re-decoded → 0; a different role at the same company → 0.

### P1-10 · `POST /v1/decode`
**Depends on:** P1-07, P1-08, P1-09
**Build:** SPEC §3 exactly. Step 1 and the careers check run in parallel (`Promise.allSettled`, careers capped at `inlineTimeoutMs`); compute company stats (§5.3, threshold + lock) and `computeGhostRisk`; step 2 match; insert `decodes` (`status 'saved'`, `ghost_json`, `ghost_level`, `company_key`, free `expires_at` = now + 180 d) → SSE in the SPEC order. Duplicate guard → 409. Free users over the 50-job history cap: delete the oldest `saved` decode.
**Done when:** integration tests (mocked model + careers fixtures): cold decode (2 calls), second user same job (1 call, `cached.analysis`), same user same resume (0 calls, quota unchanged), no resume (`match: null`), careers pending → ghost sent twice when it resolves in time, event order matches SPEC.

### P1-11 · Tracker API & company stats
**Depends on:** P1-10
**Build:** `POST /v1/decodes/:id/status` (`SetStatusRequest`; logs `status_events`; on `applied`: `applied_at`, `next_followup_at = +7 d`, `followup_mark = 7`, `expires_at = NULL`, `shared` from the request or user default; answering a follow-up schedules day 21 or clears it). `GET /v1/followups`. `GET /v1/decodes` with `status`, `ghost`, `minScore`, `q`, cursor, sorted by `status_updated_at`. `GET /v1/decodes/:id` (recompute ghost if older than 24 h). `DELETE /v1/decodes/:id`. `GET /v1/companies/:key/stats` using the same function as the decode stream.
**Done when:** tests: follow-up schedule 7 → 21 → done; auto `no_response` via the cron function at +30 d; stats null below 5 reports, numbers at 5, `locked` for a free non-contributor, unlocked after sharing one outcome; other users' decodes → 404.

### P1-12 · Prompts, fixtures, eval script
**Depends on:** P1-06
**Build:** `apps/api/src/prompts/{analyzeJob,matchResume}.ts` from `docs/PROMPTS.md`. Fixtures in `apps/api/test/fixtures/`: 7 fictional but realistic job posts (incl. evergreen, non-job and prompt-injection) and 2 resumes. `pnpm --filter api eval` calls the real API per fixture, validates schemas and prints: fixture, score, musts, flags, evergreen, usState, tokens in/out, cost. Fails per the PROMPTS.md rules.
**Done when:** eval passes; median cost per full decode printed; paste the table into the summary.

### P1-13 · Extension scaffold
**Depends on:** P1-01
**Build:** Vite + `@crxjs/vite-plugin` + React 18 + Tailwind with a preset from `tokens.css`. Side panel opens on toolbar click (`chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`). Self-host the 3 fonts. Service worker with a message router; `api.ts` (base URL from `VITE_API_BASE_URL`, default `http://localhost:8787/v1`, Bearer token, one refresh on 401, typed `ApiError`); `sse.ts` (POST-based SSE over `fetch` + `ReadableStream`, yields typed `DecodeEvent`s). Badge: `chrome.action.setBadgeText` with `followUpsDue` from `/me`, refreshed when the panel opens.
**Done when:** `dist/` loads unpacked and shows the panel shell; SSE parser tests (chunk boundaries mid-event, several events per chunk).

### P1-14 · Site adapters, page meta, cleaner
**Depends on:** P1-13
**Build:** `adapters/{jsonld,linkedin,greenhouse,readability}.ts`: `matches(url)`, `extract(doc)` returning `JobInput` with `meta` (`postedAt` from JSON-LD `datePosted` or "N days ago" text resolved to a date; `repostedLabel`; `validThrough`; `applicantCount`; `applyUrl` from external apply links; `easyApply`). Each adapter also exports `applyButtons(doc)` (selectors for Apply / Easy Apply) for the apply watcher. `clean(text)` strips EEO paragraphs, benefits lists, "About us", application instructions, cookie text; caps 12k. Save page snapshots to `apps/extension/test/pages/` (fictionalize names).
**Done when:** ≥ 2 snapshot tests per adapter covering meta fields; cleaner removes ≥ 20% on the boilerplate-heavy fixture without touching requirement lines.

### P1-15 · Content script: pill, apply watcher, toast
**Depends on:** P1-14
**Build:** Runs adapters; handles LinkedIn SPA navigation (URL observer + debounce). Pill (Shadow DOM) when a job is found; click → background opens the side panel for the tab and starts a decode. `Alt+Shift+D` → inject via `scripting` on the active tab, Readability if no adapter matched. **Apply watcher:** listens for clicks on `applyButtons(doc)` (capture phase, passive, never `preventDefault`); if this job was decoded in the last 24 h (ask the background) → `ApplyToast` (screen 12) in the same Shadow root. Respect the Settings toggle.
**Done when:** manual check on LinkedIn: switching jobs updates the detected job within 1 s; clicking Easy Apply on a decoded job shows the toast without blocking the modal; styles don't leak either way.

### P1-16 · Resume upload & parsing
**Depends on:** P1-13
**Build:** pdf.js (worker bundled locally) + mammoth, 2 MB cap, paste fallback. Normalize, sha256 via `crypto.subtle`, local title/years/skills extraction (`skills.ts`, ~200 skills). Store in `chrome.storage.local`.
**Done when:** parses a sample PDF and DOCX to non-empty text; skill extractor tests.

### P1-17 · UI components
**Depends on:** P1-13
**Build:** Every component in DESIGN.md "Components", including `GhostRiskCard`, `CompanyStatsCard` (all 3 states), `StatusMenu`, `FollowUpCard`, `ApplyToast`, in `apps/extension/src/ui/`, token classes only. A dev-only `gallery.html` renders all variants.
**Done when:** gallery matches the canvas side by side; visible keyboard focus on every interactive component.

### P1-18 · Screens 1–6, 9, 12, 13
**Depends on:** P1-10, P1-11, P1-15, P1-16, P1-17
**Build:** Screens 1 (dev sign-in), 2, 3, 4, 5, 6, 9 (Tracker), 12, 13 with every state in DESIGN.md, plus the error-code → UI map (8 and 11 as simple placeholders showing the code and `resetsAt`). Zustand store; a screen enum (no router).
**Done when:** walk-through on a real LinkedIn post matches the canvas; every state reachable by tests or a `?state=` dev switch.

### P1-19 · Local runbook & cost report
**Depends on:** all above
**Build:** README section "Run Phase 1 locally" (keys, migrate, seed, dev servers, load unpacked, test accounts, faking the clock). `pnpm --filter api cost:report`: today's free/paid spend, calls, cache hit rate, average cost per decode, careers-check outcome mix, toasts shown vs accepted, top users.
**Done when:** a fresh clone reaches a working decode by following the README alone.

### P1-20 · E2E harness
**Depends on:** P1-18, P1-19
**Build:** `apps/extension/e2e/` with Playwright (bundled Chromium, persistent context, `--load-extension=apps/extension/dist`). Local fixture server for saved job pages at LinkedIn-like and Greenhouse-like URLs; a mock model endpoint (`MODEL_BASE_URL`) and mock ATS endpoints (`ATS_BASE_URL_OVERRIDE` env, dev only) return fixtures, so `pnpm e2e` is free and deterministic; `pnpm e2e:live` uses the real APIs. Flows: dev sign-in → resume → decode (4 → 5 → 6) with ghost card → Apply click → toast → Tracker shows Applied → clock +7 d → follow-up card → Interview → 6th decode → screen 8 → breaker → screen 11. Screenshots to `e2e/artifacts/`.
**Interactive use:** with the `chrome-devtools` MCP (docs/CONNECTORS.md), Claude can `install_extension` from `apps/extension/dist`, `reload_extension` after builds, and click through real job sites while reading console and network logs.
**Done when:** `pnpm e2e` passes headless on a clean clone; failures save a screenshot and trace.
