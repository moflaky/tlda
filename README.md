# tl;da

**tl;da = too long; didn’t apply.** A Chrome extension that tells you if a job post is worth your evening: ghost-job risk with reasons (including a check of the company’s own careers page), real requirements, red flags, salary signal, your fit score, and company response rates from other users. It tracks what you applied to and asks how it went. Free plan + a one-time $19 / 60-day Job Hunt Pass.

- Design canvas (screens 1–11, brand, marketing page): https://claude.ai/artifact/BMtGxfpZBZteNtRakJZeRs
- Spec: `docs/SPEC.md` · Design: `docs/DESIGN.md` · Model calls: `docs/PROMPTS.md`
- Agent instructions: `CLAUDE.md`
- **Start here on a new machine: `KICKOFF.md`**

## What's in this starter pack

The repo is **docs + contracts only**. Agents build everything else from the phase task cards.

| File | Status |
|---|---|
| `packages/shared/src/schemas.ts` | Contract: every request, response, model output and SSE event (Zod) |
| `packages/shared/src/plans.ts` | Contract: Free vs Pass limits, input caps, max output tokens, ghost-risk weights, crowd-stat thresholds |
| `packages/shared/src/ghost.ts` | Reference implementation: `computeGhostRisk()` (pure rules; tests are task P1-02) |
| `packages/shared/src/models.ts` | Contract: model price table + `costMicros()` |
| `packages/ui/tokens.css` | Contract: design tokens |
| `apps/api/migrations/0001_init.sql` | Contract: D1 schema (incl. job memory, careers checks, tracker, payments) |
| `apps/api/wrangler.toml`, `.dev.vars.example` | Config templates |
| `apps/extension/manifest.json` | Contract: permissions (change only with a reason) |
| `.mcp.json` + `docs/CONNECTORS.md` | Cloudflare, Stripe, Chrome DevTools and Playwright MCP servers for Claude Code, CLIs, and the few human-only setup steps |

## Phases

| Phase | File | Outcome |
|---|---|---|
| 1 · POC | `docs/phases/PHASE-1-POC.md` | Works on your machine: decode real LinkedIn/Greenhouse posts with ghost risk + careers-page check, tracker with Applied toast and follow-ups, all cost protection on |
| 2 · Stripe | `docs/phases/PHASE-2-STRIPE.md` | Deployed on Cloudflare, Google sign-in, Job Hunt Pass via Stripe, tailoring, give-to-get stats, cron jobs |
| 3 · Launch | `docs/phases/PHASE-3-LAUNCH.md` | Polish, marketing site, store assets, Chrome Web Store listing |

## Working with a coding agent

1. Create a GitHub repo from this folder and open it in Claude Code (or another agent).
2. Prompt per task, one at a time:
   > Read CLAUDE.md, then implement task **P1-01** from docs/phases/PHASE-1-POC.md. Stop when its "Done when" passes and summarize.
3. Review, commit, move to the next card. Cards list their dependencies; ones without a shared dependency (e.g. the API track and the extension track after P1-01) can run in parallel worktrees.
4. Finish a phase by checking its exit criteria yourself before starting the next.

## Run Phase 1 locally

Everything below runs on your machine: local D1 (miniflare sqlite under `apps/api/.wrangler/`), the Worker on `http://localhost:8787`, the extension loaded unpacked. Nothing touches remote Cloudflare, and no `wrangler login` is needed. The one thing that costs money is a real model call (about $0.0005-0.001 per free decode); the one human step is creating an Anthropic key (`docs/CONNECTORS.md` section 3).

### 1. Prerequisites

- Node 22 or newer (`node -v`) and pnpm 9 (`corepack enable` picks up the pinned `pnpm@9.15.9`).
- Chrome (or Chromium) for the extension.
- An Anthropic API key from a workspace with a monthly spend limit and auto-reload off.

### 2. Install and configure

```sh
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars      # PowerShell: Copy-Item apps/api/.dev.vars.example apps/api/.dev.vars
```

Edit `apps/api/.dev.vars` (it is gitignored; never commit it):

| Key | Value |
|---|---|
| `ANTHROPIC_API_KEY` | your key (`sk-ant-...`). Only needed for real decodes and the eval; tests, the cost report and the mock eval never use it |
| `JWT_SECRET` | any long random string, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `IP_HASH_SALT` | any random string |
| `ALLOW_DEV_AUTH` | `true`. Enables `POST /v1/auth/dev` (the dev sign-in) and the dev clock. `wrangler.toml` pins it to `false`, so a deployed Worker has neither |
| `FREE_DAILY_BUDGET_MICROS` / `PAID_DAILY_BUDGET_MICROS` | daily spend caps in micro-dollars (`1000000` = $1). The example uses `50000` ($0.05) and `500000` ($0.50) so you can watch the circuit breaker trip |

### 3. Database

```sh
pnpm --filter api db:migrate     # applies migrations/0001_init.sql to the LOCAL D1
pnpm --filter api db:seed        # dev users, jobs and crowd data; safe to run twice
```

`db:reset` wipes the local database and re-applies migrations (stop the Worker first, see Windows gotchas). Seed users, all with `@example.test` emails:

| Email | What it is |
|---|---|
| `free@example.test` | Free plan, 5 decodes a day |
| `pass@example.test` | Job Hunt Pass (seeded until 2027-02-01; signing in with the Pass option again renews it) |
| `flagged@example.test` | Flagged account: sign-in and every model route are refused (`account_flagged`) |
| `crowd1..5@example.test` | Five users who shared outcomes. Together they put 5 applications at Acme (company stats show numbers) and 2 at Globex (below the minimum, so "Not enough data yet") |

The seed also adds three jobs (Acme, Globex, Initech) so the shared job memory has something to match.

### 4. Start the API

```sh
pnpm --filter api dev            # wrangler dev, http://localhost:8787
curl http://localhost:8787/v1/health
```

Stop it with Ctrl+C in that terminal. Use `pnpm --filter api dev --port 8788` for another port (the extension defaults to 8787; rebuild it with `VITE_API_BASE_URL=http://localhost:8788/v1` to point elsewhere).

### 5. Build and load the extension

```sh
pnpm --filter extension dev      # vite build --watch -> apps/extension/dist (leave it running)
```

For a one-off build without watching, use `pnpm --filter extension build:dev`. The plain `build` is the production build: it has no "Continue (dev)" sign-in and needs Google keys.

1. Open `chrome://extensions`, turn on Developer mode, choose Load unpacked, select `apps/extension/dist`.
2. After a rebuild, click the reload icon on the extension card, then reopen the side panel.
3. Open a Greenhouse or LinkedIn job page and click the tl;da toolbar icon (or press Alt+Shift+D) to open the side panel.

### 6. Sign in, add a resume, decode

1. In the side panel's welcome screen (dev builds only) enter `free@example.test` and choose Continue. Tick "Sign in with a Pass" to get a 60-day Pass instead. This calls `POST /v1/auth/dev`.
2. Add a resume (PDF, DOCX or pasted text). It is parsed in the browser and never stored on the server.
3. On a job page, Decode. Free is 5 a day: the 6th shows the Pass screen; once the daily budget is spent the free plan pauses (set `FREE_DAILY_BUDGET_MICROS=50000` and decode a few jobs to see it).

You have a working decode when the side panel streams the summary, the ghost-risk card with its reasons, and the fit score.

### 7. Look at any screen without the API (`?state=`)

Dev builds only. Find the extension id on `chrome://extensions`, then open

```
chrome-extension://<id>/src/sidepanel/index.html?state=results
```

in a tab. It seeds the UI with fixtures (no network, no sign-in). Names: `welcome`, `welcome-signing-in`, `welcome-error`, `resume`, `resume-drag`, `resume-parsing`, `resume-error`, `resume-paste`, `confirm`, `confirm-empty`, `job`, `job-no-resume`, `job-none`, `job-decoded`, `job-banner`, `job-followups`, `job-pass`, `decoding`, `decoding-partial`, `results`, `results-no-resume`, `results-ghost-pending`, `results-ghost-high`, `results-ghost-unknown`, `results-stats-locked`, `results-stats-below`, `results-applied`, `results-example`, `results-match-pending`, `tracker`, `tracker-loading`, `tracker-empty`, `tracker-no-results`, `tracker-loading-more`, `settings`, `pass-quota`, `pass-plan`, `paused`.

### 8. Fake the clock (follow-up cards, quota reset)

The Worker reads time through one `now()`. In `apps/api/.dev.vars` add one of:

```
CLOCK_OFFSET_DAYS=7                  # real time plus 7 days (fractions and negatives work)
FAKE_NOW=2026-12-14T09:00:00Z        # or freeze time at an instant
```

then restart `pnpm --filter api dev` (or run once with `pnpm --filter api dev --var CLOCK_OFFSET_DAYS:7` or `--var FAKE_NOW:2026-12-14T09:00:00Z`; if both are set, `FAKE_NOW` wins). `GET /v1/health` reports the faked `time`. To see the 7-day follow-up: sign in, decode, click Apply and answer Yes in the toast (the tracker shows Applied), set `CLOCK_OFFSET_DAYS=7`, restart, reopen the tracker: the follow-up card is due. If the panel asks you to sign in again after a big jump, do that. Remove the line when done.

This only works while `ALLOW_DEV_AUTH` is exactly `true`; with any other value both variables are ignored, and `wrangler.toml` sets it to `false` for deploys. Real (non-dev) vars must never contain these keys.

### 9. Cost report

```sh
pnpm --filter api cost:report                       # today, UTC
pnpm --filter api cost:report --day 2026-12-07      # another day
```

Prints free and paid spend (dollars and integer micros), model calls, cache hits and hit rate, decodes and average cost per decode (total spend that day / decodes that day), the careers-check outcome mix (`found_open`, `not_found`, `closed`, `no_board`, `pending`), toasts accepted, and the top users by spend (id prefix and plan only, no emails). "Toasts shown" prints `n/a (not recorded in Phase 1)`: only the Yes answer is recorded, as a status event via `apply_click_toast` or `copy_toast`. It reads the local D1 through `wrangler d1 execute --local --json`, needs no API key, and is read-only. It works whether or not the Worker is running. It always reads the default state under `apps/api/.wrangler/`; it doesn't take `--persist-to`.

### 10. Prompt eval

```sh
pnpm --filter api eval --dry-run     # prints the worst-case cost, calls nothing
pnpm --filter api eval --mock        # fake local model endpoint, free, no key
pnpm --filter api eval               # REAL model calls using ANTHROPIC_API_KEY
```

The real eval has a hard $1.00 lifetime budget tracked in `apps/api/scripts/.eval-spend.json` (gitignored) and a per-run cap (`--budget-micros N`); it aborts before any call that would exceed either. Exit codes: 0 pass, 1 a rule failed, 2 setup error, 3 budget abort.

### 11. Cron jobs locally

```sh
pnpm --filter api dev:cron           # wrangler dev --test-scheduled
curl "http://localhost:8787/__scheduled?cron=20+*+*+*+*"     # hourly careers re-check
```

Plain `dev` answers `/__scheduled` with 404, so use `dev:cron`. On another port, pass `--port` to `dev:cron` and change the URL to match. The `cron` value should be one of the schedules in `src/index.ts` (`CRONS`); an unknown value still returns 200 and does nothing. The careers re-check is live in Phase 1; the purge (`0 8 * * *`) and daily report (`15 8 * * *`) are no-ops until Phase 2.

### 12. Tests and lint

```sh
pnpm -r typecheck && pnpm -r test && pnpm lint
```

Model calls are always mocked in tests; none of them hit the network or need a key.

### Windows gotchas

- **Port already in use / stale `workerd`.** Closing a terminal can leave `workerd.exe` listening on 8787. Find it with `netstat -ano | findstr :8787`, then `taskkill /PID <pid> /F /T`. Kill the whole tree (`/T`) or wrangler respawns it.
- **`EBUSY` on `db:reset`** (or `db:seed` hanging). A running `wrangler dev` or stray `workerd` holds the sqlite file open. Stop it as above, then run `db:reset` again.
- **Two Workers, one database.** Starting a second `wrangler dev` on another port shares the same local D1; fine for a quick check, but stop it afterwards.
- **`cp` is not a PowerShell command** in older shells; use `Copy-Item`, or run the commands from Git Bash.
- **D1 compound-select limit.** Seed SQL must keep `UNION ALL` chains to 5 terms or fewer; that is why `seed.sql` inserts the crowd decodes in two statements.

## Costs to expect

Hosting $0 (Cloudflare free tier). AI is the only meaningful cost: roughly $0.0005–0.001 per free decode and about $0.01 per Pass decode (premium fit scoring) with the shared job cache; careers checks and crowd stats cost no AI. A free-tier daily budget plus a provider-side monthly cap bound the worst case. Details: SPEC §4.
