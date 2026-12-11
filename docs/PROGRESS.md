# Phase 1 progress

Source of truth for resuming. Updated after every card.
Branch: `phase-1` · Orchestrator: Claude (Opus) · Builders: `.claude/agents/*` (Sonnet)

## Done
| Card | Title | Commit | QA |
|---|---|---|---|
| — | Orchestration setup: agents, PROGRESS.md | 321e863 | n/a |
| P1-01 | Monorepo scaffold | 0cefa7b | pass (orchestrator re-ran install/typecheck/test/lint on Windows; contracts unchanged) |
| P1-02 | Shared package tests | fe9db95, ee6ee2b (prettier) | pass (built by qa-engineer, so verified by orchestrator: 93 tests, 100% coverage of models.ts + ghost.ts) |
| P1-03 | Worker skeleton | 395aa1b | pass (qa-engineer) |
| P1-13 | Extension scaffold | 49c129d | pass (qa-engineer) |
| P1-05 | Job input, hashing, normalizers | 00a6e05 | pass (qa-engineer); orchestrator removed test console.logs, fixed CRLF |
| P1-06 | Model client | 7eeee37 | pass (qa-engineer); orchestrator narrowed 400→service_paused to low-credit bodies only, added exact-micros test |
| P1-14 | Site adapters, page meta, cleaner | f728bd5, 4eb4ed7 | QA round 1 FAIL (javascript: applyUrl; cleaner could empty a post) → fixed → round 2 pass; orchestrator anchored LinkedIn host regex |
| P1-07 | guardedModelCall, the gate | 73e6654 | pass (qa-engineer, adversarial); orchestrator: lost-spend logging instead of silent drop, lint blocks dynamic import + provider URL, tests for layer order, per-user rate limits, mid-day pass expiry |
| P1-15 | Content script, pill, apply watcher, toast | 91568d3 | pass (qa-engineer) after builder fixed 2 mediums (debounce max-wait, contained errors) + sender validation; manual LinkedIn check pending |
| P1-16 | Resume upload & parsing | 978313d | pass (qa-engineer); pdf.js worker local, lazy-loaded; real Chrome upload untested until P1-18 |
| P1-08 | Careers-page check | f86e9c9 | pass (qa-engineer) + follow-ups: a board 404 in the cron re-queues and clears the cache instead of closing jobs; spoof-host, token-encoding, 5xx/timeout tests; body cap 25 MB (real Lever board is ~6 MB) |
| P1-09 | Job memory & repost detection | 3548539 | pass (qa-engineer); orchestrator: call-order doc, candidate cap 90 (D1 param limit), ORDER BY last_seen_at |
| P1-10 | POST /v1/decode | ea27253 | pass (qa-engineer, adversarial) + follow-ups: stream closes right after done, atomic 60 s duplicate claim, locked stats reveal nothing, post-pipeline errors emit `error`, tag neutralizing tightened |
| P1-17 | UI components + dev gallery | 00fdff2 | pass (qa-engineer); parity pass against docs/design/canvas (canvas wins over DESIGN.md where they differ, except 44px targets and icon+text signals) |
| P1-11 | Tracker API & company stats | 99009fc | pass (qa-engineer); orchestrator: toasts can't move an application backwards (+test) |
| P1-04 | Dev auth, JWT, /me | d8143ed | pass (qa-engineer, security review); orchestrator added requiredClaims exp+sub, removed unused miniflare |
| P1-12 | Prompts, fixtures, eval | 16a8980, 847cc29, 296ce01 | real eval PASS on Claude 5 (8/8 fixtures; median decode $0.0010 free / $0.0090 pass) after fixing the client for Claude 5 (no temperature, thinking off, larger output caps) and tightening the prompts |
| P1-18 | Screens 1–6, 9, 12, 13 | 7225e89 | pass (qa-engineer) + follow-ups: API responses validated against shared schemas (clean error, no render throw); toast React chunk lazy-loaded on first toast; real-Chrome check pending (manual list) |
| P1-19 | Local runbook, cost report, dev clock | 426a103 | pass (qa-engineer, ran the README on a scratch D1); orchestrator README fixes (cron port/404, FAKE_NOW precedence, cost:report scope); seed.sql fixed (D1 5-term compound SELECT limit) |
| P1-20 | E2E harness | 9b5c7cd, bc07b6f (root cost:report alias) | built by qa-engineer, so verified by orchestrator: clean `pnpm e2e` 11/11 headless (1.7 min), lint/typecheck green, .dev.vars never read, no internet. Bugs it found fixed: 865f16c (duplicate decode hang; no false count below the stats threshold), 5609537 (history `cached` flags match the stream) — re-run 11/11 after |

## In progress
- Phase 2 started 2026-12-08 on branch `phase-2` (cut from `phase-1`, which is not merged to main).
  - Done (QA pass): P2-06 crons (306fa01), P2-08 adapters, live-DOM checked (b029b64), P2-09 caching (98ad2ec; only analyze_job caches, match prompt < 512 tokens; ~0.5% saving), P2-07 demo (99292ce), P2-01 Google sign-in + Turnstile against mocked Google (13df6f7; live check needs Google OAuth client), P2-03 Stripe Pass (b54e243; test mode, refund idempotent), P2-02 sign-up IP limits + `user:flag` + PATCH /v1/me (fe7147b). P2-04 plan screens 8/10/11 + synced settings (01b5294). P2-10 account delete, Pass CSV export, sign-out (API bc21790, extension 849818c). P2-05 tailoring: route dfe082b (no resume text in D1: bullet originals stored as offsets, cache keyed by resume hash), truncation fix 7f81495 (contract: MAX_OUTPUT_TOKENS bullets 1400 / interview_qs 1000 / cover_letter 1200; no retry on max_tokens), screen 7 9f37940, requirement-id strip 189d434. Tailoring eval: all 10 cases pass offline; real spend to date 530,918 of 1,000,000 micros.
  - P2-12 e2e done (94a9e43): 13/13; real Stripe test checkout on the local Worker, tailoring on the mock-model Worker; E2E_REQUIRE_STRIPE=1 makes Stripe skips fail; `pnpm e2e:smoke`.
  - Next: P2-11 deploy (needs Matthew's go-ahead + Google OAuth client, live Stripe, domain).
  - Open for Matthew: keep or reword the delete-confirm line "A Pass isn't refunded automatically."; Google OAuth client for live sign-in; Clear history shipped (2026-12-09).
  - P2-11 prep done (f0d1d77): DEPLOY.md, deploy:check, fixed extension ID, build:prod. Deploy itself waits for Matthew (RELEASE.md).
- Phase 3 (on `phase-2`), all QA-passed:
  - P3-00 scan-first result 73f7875 · P3-01 motion 20c65b7 · P3-02 states, offline, session expiry, delete undo 1c168da + c20b83e · P3-03 accessibility + shared-browser privacy 2d3ab72.
  - From Matthew's manual test (2026-12-09): LinkedIn SPA injection, floating status menu, gear, Clear history (route 42ce929, extension accb8ff); branded sign-in page (42ce929, 5a32ab3); tracker redesign + dark mode + job location (9fd2f13, mockup 4233960); saved-decode read never fails on ghost refresh (8c18284).
  - P3-04 marketing site (branch `p3-04-site`, QA-passed 2026-12-10): `apps/site` landing + `/privacy` + `/terms` (ce7e91f, 71362a8), served by the Worker via `[assets]` with the `tlda.app` apex route and deploy:check updates (ff4fec7), OG image 1200×630 via `pnpm --filter site og` (a7af2f8), site e2e: axe AA, 360px, no other origin, light + dark (26f1220, e4ec5b4). Lighthouse 12.8 mobile (Matthew ran it, 2026-12-10): performance ~97 (FCP 2.1 s, LCP 2.2 s, TBT 10 ms, CLS 0.003), accessibility: no failing audits.
    - Deviations from the canvas: hero "Know if a job is real" → "worth it" and "Is this job even real?" → "still open?" (copy rule: never "real"/"fake"). The card's Monthly/Yearly toggle is dropped: the canvas board and `PASS` are one-time $19 / 60 days.
    - Contract note: `@tlda/shared` gained a `./plans` subpath export (package.json only) so the site bundle leaves out zod.
    - Open for Matthew: terms are a marked draft to review (refund policy, liability, governing law placeholders); `support@tlda.app` is a placeholder mailbox; `STORE_URL` in `apps/site/src/links.ts` is a placeholder until P3-06; "Last updated" dates are placeholders.
  - Remaining Phase 3: P3-05 store assets, P3-06 listing, P3-07 (optional), P3-08 launch checklist.
  - Lint and prettier clean repo-wide (`.github/modernize/` ignored in eslint).
  - Local dev: build the extension with `pnpm --filter extension build:dev` (or `dev`); the plain `build` has no dev sign-in.

## Next up
- Release sequence: `RELEASE.md` (merge, P3-04/05/08, accounts, deploy, publish).

## Phase 1 exit criteria (2026-12-07)
| Criterion | Status |
|---|---|
| Decode end to end on 3 LinkedIn + 3 Greenhouse posts + 1 JSON-LD site via Alt+Shift+D | PASS in e2e on fixture pages at the real hostnames (mock model); the hotkey path runs the same inject script (a synthetic key can't fire chrome.commands). Real sites: Matthew's manual session |
| Ghost reasons on every decode; Greenhouse "Live on…"; LinkedIn→ATS resolves; missing → "Not listed…" | PASS (e2e, mock ATS) |
| Near-duplicate under a new URL → `reposted_seen` | PASS (e2e) |
| Second user: `cached.analysis = true`, match only; same user + resume → $0, no quota | PASS (e2e; history now agrees with the stream) |
| Apply → toast → Applied; clock +7 d → follow-up card | PASS (e2e, CLOCK_OFFSET_DAYS) |
| Stats "Not enough data yet" below 5, numbers at 5+ | PASS (e2e) |
| 6th free decode → screen 8; FREE_DAILY_BUDGET_MICROS=50000 → screen 11 | PASS (e2e) |
| `pnpm cost:report` from local D1 | PASS (QA hand-computed fixture; root alias) |
| Prompt eval passes; `pnpm e2e` headless | PASS (real eval 2026-12-08); e2e PASS (02bd360 made a fixture date relative) |

## Blockers for Matthew
- [x] Real `ANTHROPIC_API_KEY` in `apps/api/.dev.vars`; real eval passes (2026-12-08).
- [x] `.github/modernize/` is now ignored by eslint (2026-12-09).
- [ ] Delete stray `G:\tmp_dev.log` (wrangler startup output an agent wrote outside the repo; harmless).
- [x] (2026-12-08) Load `apps/extension/dist` unpacked in Chrome (`pnpm --filter extension build`), follow README "Run Phase 1 locally", and confirm the side panel opens and a dev sign-in works.
- [ ] `npx wrangler login`: only if a card needs it. Local D1 doesn't, so probably not in Phase 1.
- [ ] Manual LinkedIn check, mostly done 2026-12-08: Apply → "Applied?" toast → tracker works (toast close fixed in 787db7c). The pill appears and a real decode works on LinkedIn's 2026 UI (after 6371acb; the old selectors matched nothing on the new hashed-class layout). Still to check: Apply → "Applied?" toast → tracker, search-list job switching updating the panel (93a4066), items 4–6 below.
- [ ] Manual check of the extension on a real LinkedIn post (P1-15 / P1-18), batched for one session once P1-18 lands. P1-15 checklist: (1) pill appears on /jobs/view within ~1 s, click opens the side panel; (2) on /jobs/search clicking job cards updates the detected job within 1 s; (3) on a decoded job, Easy Apply shows the Applied? toast and the modal still works; (4) no toast on an undecoded job; (5) DevTools: only <style id="tlda-fonts"> outside <tlda-root>, LinkedIn layout unchanged, no font 404s; (6) Alt+Shift+D works on a job and on an article (check chrome://extensions/shortcuts). P1-14: confirm LinkedIn selectors and whether external Apply is an <a> with ?url= (careers check depends on it).

## Decisions
- 2026-12-07 · Session runs in the Claude chat app against the repo on Matthew's PC (G:\Coding_Projects\tlda-repo), not Claude Code. Agent definitions in `.claude/agents/` still work as-is in Claude Code for later sessions.
- 2026-12-07 · Repo was not under git. Initialized `main` with the starter pack (commit 4c813bb), working on `phase-1`.
- 2026-12-07 · pnpm 9 installed with `npm i -g pnpm@9 --prefix ~/.local` (corepack can't reach the registry from this environment).
- 2026-12-07 · `ccusage` can't see this session's usage. Usage is checked by asking Matthew for the numbers in Settings → Usage.
- 2026-12-07 · The `.mcp.json` servers (chrome-devtools, Cloudflare, Playwright MCP) aren't loaded in this session. Extension checks use Playwright from the repo (P1-20) plus Matthew's manual look.
- 2026-12-07 · Session moved to Claude Code desktop (Windows) to stop burning chat tokens. node_modules from the chat environment lacked Windows shims; reinstalled with `pnpm install`. `ccusage` here only sees Claude Code usage, not the earlier chat, so Matthew's numbers stay the source for the window.
- 2026-12-07 · Matthew has a free full limit reset available: run cards continuously, no usage pauses. Keep commits + this file current so a cap hit only loses the card in flight.
- 2026-12-07 · Unhandled Worker errors return 503 `service_paused` (shared ErrorCode has no `internal`). Revisit if it hides bugs; adding a code would be a contract change.
- 2026-12-07 · `POST /v1/auth/refresh` body is `{ refreshToken }` → `AuthResponse` (SPEC left the shape implicit; extension and API both use it).
- 2026-12-07 · Drizzle schema is hand-mirrored from 0001_init.sql (no drizzle-kit). Partial-index WHERE clauses aren't mirrored; the SQL file is the source of truth.
- 2026-12-07 · Extension: placeholder icons in public/icons (need real art before Phase 3); postcss strips the Google Fonts @import from tokens.css so fonts are self-hosted. Shadow-DOM pill/toast (P1-15) must inject @font-face at document level.
- 2026-12-07 · API tests use Hono app.request() against in-memory node:sqlite running the real 0001_init.sql (test/helpers/db.ts), vitest pool "forks". vitest-pool-workers/miniflare didn't work on this Windows setup. Root engines raised to Node >=22.
- 2026-12-07 · Shared lockfile: each card commit includes any package.json whose deps are already in the lockfile, so every commit installs with --frozen-lockfile.
- Known POC nits (from QA, deferred): refresh claim happens before new-token insert (a throw logs the user out); no JWT_SECRET min-length check; crxjs adds web_accessible_resources to dist manifest (mention in Web Store notes).
- Accepted risk (P1-07): quota is read, not reserved, so parallel requests can overshoot a user's daily quota by at most ~ratePerMinute calls per in-flight minute; the global spend breaker still caps cost. Revisit with a reservation if abuse shows up.
- 2026-12-07 · Gate: if the spend write fails after a billed call, the user still gets the result and the gate logs `spend_record_failed` (counts only) for reconciliation.
- P1-15 hand-offs for P1-18: panel must consume `tlda.pendingDecode` from chrome.storage.session and start the decode; worker should send `pill:busy` during a decode; Settings screen 13 writes `tlda.settings`.
- Accepted limits (P1-09, schema is a contract): identical job text at two companies shares one `jobs` row (job_hash is text-only), so the second company's decode can raise a false `reposted_seen`; rare because posts name the company. Decodes use their own normalizeCompany(), not jobs.company_key. `job_sightings` PK (job_hash, url) drops a fresh posted_at on an already-seen URL (undercounts). Fix later by keying jobs on (hash, company_key) and sightings on (hash, url, posted_at): needs a migration.
- Careers: not_found / no_board checks are not re-checked by the cron (SPEC: "while open"). ATS_BASE_URL_OVERRIDE layout for e2e mocks: `{override}/{provider}{real path}`. wrangler.toml [triggers] crons are still commented out; enable before deploy (Phase 3).
- 2026-12-07 · Design canvas source copied to docs/design/canvas/ (agents can't fetch the artifact). Refresh it if the canvas changes.
- Decode quota rule: charged when ≥ 1 real model call ran. No-resume decode of a cached job = 0 calls, no quota (SPEC §6). Match cache reused only alongside a cached analysis.
- No-resume decodes send no `match` event (shared DecodeEvent match is non-nullable; null would be a contract change).
- DESIGN.md is stale where the canvas differs (ApplyToast buttons, stats caption/progress bar, day-21 follow-up wording, header Cancel). The canvas is the source; update DESIGN.md in Phase 3 polish.
- Copy: the GhostRiskCard title "Is this job real?" comes from DESIGN.md and the canvas. It is a question, not a label; levels read Low/Medium/High ghost risk. Matthew's call if he wants zero "real" wording.
- Follow-up answers: "Nothing yet" = POST status { status: applied, via: followup_card } (day 7 → 21, day 21 → no_response). P1-18 maps FollowUpCard's "nothing" to this.
- Deferred to Phase 2: cache-write tokens billed at base input rate (no cache_control used in Phase 1, so 0 today); PHASE-2 plans cacheWritePerMTok.
- `GET /v1/demo` is a Phase 2 route (SPEC §5 table). In Phase 1 the Welcome "See an example" button shows its graceful "isn't available yet" state.
- Extension validates API responses with the shared Zod schemas without depending on `zod` itself; the `/decodes` page wrapper is a small hand-written parser over `DecodeSummarySchema.array()`.
- Dev clock: `FAKE_NOW` / `CLOCK_OFFSET_DAYS`, honoured only when `ALLOW_DEV_AUTH === "true"` (wrangler.toml pins "false"). Faked time also ages JWTs, so a big jump may need a fresh dev sign-in.
- Deferred: "toasts shown" isn't recorded (only the Yes answer is, as a status event); cost:report prints n/a. Needs an event in Phase 2.
- E2E (P1-20): job pages are served by intercepting the real hostnames in the browser context (no certs); the API is reached at the shipped `localhost:8787` origin via `--host-resolver-rules`, so the extension is tested exactly as built. Each Worker instance gets a generated config under e2e/.state, so apps/api/.dev.vars is never read. `pnpm e2e:live` needs `E2E_ANTHROPIC_API_KEY` in the environment.
- Company stats below the threshold show no count or progress bar (deviates from the canvas): the API withholds counts there, so any number would be false.
- History `cached.analysis` is derived (free decode, or an earlier decode of the same job within the cache TTL); it can read false if that earlier decode was deleted. Exact needs a migration with stored flags.
- Claude 5 models: no `temperature` (400), thinking turned off per model (`thinkingOff()` in model/client.ts: Haiku `disabled`, Sonnet 5.5 `between_tools`, since `disabled` is a 400 there). Default thinking counted against max_tokens and truncated JSON.
- Contract changes:
  - 2026-12-08 · `MAX_OUTPUT_TOKENS` analyze_job 1000 → 2000, match_resume 400 → 1500 (Claude 5 replies truncated at the old caps). Worst case per Haiku call ~$0.001; docs/PROMPTS.md updated.
  - 2026-12-07 · Added `packages/shared/src/text.ts` (`normalizeText`, `sha256Hex`, `resumeHash`), exported from the index. Additive only. Why: `ResumeInput.hash` is computed by the extension and recomputed by the Worker; one implementation removes the drift risk. API `normalizeJobText` and `lib/hash.ts` now re-export it.

## Spend (real API)
| Date | Card | Micros | Note |
|---|---|---|---|
| — | — | 0 | Budget for the session: 1,000,000 ($1.00) |
| 2026-12-08 | P1-12 eval + Claude 5 fixes | 280,384 | lifetime ledger in apps/api/scripts/.eval-spend.json ($0.28 of $1.00) |
| 2026-12-09 | P2-05 tailoring + P3-00 eval | 348,470 | lifetime 628,854 ($0.63 of $1.00) |

## Usage log
| When | 5-hour window | Weekly | Source |
|---|---|---|---|
| 2026-12-07 13:40 ET (after P1-01 build) | 51% (resets 16:40 ET) | 20% (resets Sun) | Matthew |
| 2026-12-07 ~14:30 ET (after P1-05/P1-14 build) | 70% | 30% | Matthew (continuing: reset available) |
| 2026-12-07 ~16:00 ET | hit 5-hour cap (P1-08 fix agent cut off) | — | Matthew reset limits; resumed |
| 2026-12-07 after P1-10 | 25% (post-reset window) | — | Matthew |
| 2026-12-07 end of Phase 1 build | not re-checked | — | — |
