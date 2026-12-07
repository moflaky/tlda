# Phase 2 — Real accounts, the Pass, deployed

**Goal:** Deployed to Cloudflare at `api.tlda.app`. A friend can install the extension (unpacked, or unlisted in the Web Store), sign in with Google, decode on any supported site, buy the Job Hunt Pass, and use tailoring. Every abuse layer is live and the provider spend cap is set.

**Exit criteria**
- [ ] Google sign-in with Turnstile works from the extension; dev auth is off in prod.
- [ ] Stripe test mode: buying the Pass → `plan = pass` within 5 s; buying again extends by 60 days; refund → days removed. Webhook replays change nothing.
- [ ] Tailoring (all 3 kinds) works for Pass holders and respects 15/day.
- [ ] Give-to-get works: a free non-contributor sees company stats locked; after sharing one outcome they unlock.
- [ ] Purge and report crons run (`wrangler dev --test-scheduled`) and the report arrives in Discord.
- [ ] Prompt caching shows cache-read tokens in the cost report.
- [ ] Claude Console workspace has a monthly limit and no auto-reload.
- [ ] Screens 7, 8, 10, 11 match the canvas.

---

### P2-01 · Google sign-in + Turnstile
**Depends on:** Phase 1
**Build:** Flow per SPEC §7 (`/auth/start` → Google → `/auth/google/callback` → `/auth/exchange`). The start page is a small server-rendered HTML page styled with tokens (wordmark, Turnstile, Google button). Verify Turnstile server-side (`siteverify`) before redirecting to Google; carry state in a signed 10-minute `state` param. Verify the Google ID token (`aud`, `email_verified`). One-time codes in `auth_codes` (60 s, single use). Extension: screen 1 → `launchWebAuthFlow({ url: /auth/start?redirect_uri=chrome.identity.getRedirectURL(), interactive: true })` → parse `code` → `/auth/exchange`.
**Done when:** sign-in works unpacked against `wrangler dev` and prod; tests for state tampering, expired code, code reuse, failed Turnstile.

### P2-02 · Sign-up IP limits & flagging
**Depends on:** P2-01
**Build:** New user: `ip_hash = sha256(CF-Connecting-IP + IP_HASH_SALT)`; `signups_ip` today ≥ 3 → "Too many new accounts from this network today" on the start page. Store `signup_ip_hash`. Admin script `pnpm --filter api user:flag <email> [--off]`.
**Done when:** tests for the limit; flagged user → 403 on every authenticated route.

### P2-03 · Job Hunt Pass (Stripe)
**Depends on:** P2-01
**Build:** `pnpm --filter api stripe:setup` creates one product ("tl;da Job Hunt Pass") with one one-time price ($19) in test mode and prints `STRIPE_PRICE_PASS` (use the Stripe MCP or CLI). `POST /v1/billing/checkout` → Checkout Session `mode=payment`, `client_reference_id = user.id`, customer created or reused, `success_url`/`cancel_url` → tiny Worker pages ("You're all set, head back to tl;da"). `POST /v1/webhooks/stripe`: verify signature on the raw body (`constructEventAsync`), insert `stripe_events` first and skip duplicates; `checkout.session.completed` (paid) → insert `payments`, `pass_expires_at = max(now, pass_expires_at) + PASS.days`; `charge.refunded` → mark refunded, subtract that payment's days (not below now). Extension polls `/me` every 3 s for up to 60 s after opening checkout.
**Done when:** `stripe listen --forward-to localhost:8787/v1/webhooks/stripe` + `stripe trigger` tests: purchase, second purchase extends, refund, replay ignored.

### P2-04 · Plan enforcement, give-to-get, screens 8, 10, 11
**Depends on:** P2-03
**Build:** Screen 8 (all entry variants and the fair-use variant), screen 10 (account with days left / extend, resume, sharing toggle → `PATCH /v1/me`, behavior toggles in `chrome.storage.sync`, privacy, sign out), screen 11. Company-stats lock per SPEC §5.3 with the unlock prompt. "Get the Pass" entry points: usage meter, results upsell card, tracker export lock, locked stats card.
**Done when:** manual matrix (free non-contributor / free contributor / pass × decode, stats, tracker size, export, tailor) matches SPEC §1.

### P2-05 · Tailoring + screen 7
**Depends on:** P2-04
**Build:** `POST /v1/decodes/:id/tailor` through `guardedModelCall` with `kind = 'tailor'` (15/day), prompts per PROMPTS.md §3, saved in `tailors`; without `regenerate` returns the saved result for kind + tone from the last 24 h. Screen 7, all tabs and states; highlights from `highlights`. Copying shows the "Applied?" toast (via `copy_toast`).
**Done when:** free → 403 `plan_required`; eval extended with tailoring fixtures; no rewritten bullet contains a number absent from the resume (regex check).

### P2-06 · Purge & report crons
**Depends on:** P1-08
**Build:** Add `purge()` and `report()` to `scheduled()` per SPEC §9. Report: spend (free/paid), calls, cache hit %, avg cost/decode, careers outcome mix, applications captured by `via`, follow-up answer rate, new users, passes sold and refunded, top 5 users by cost (email masked), newly flagged. Anomaly rule: decodes yesterday > 3 × plan daily limit attempts → flag.
**Done when:** tests on seeded D1 assert rows deleted/kept (the job-memory tables are never purged) and the webhook payload.

### P2-07 · Demo decode
**Depends on:** P1-18
**Build:** `GET /v1/demo` returns a static `DecodeResult` (fictional company, medium ghost risk with 3 reasons, unlocked stats) from a JSON file. Screen 6 "Example" mode from screen 1 and screen 11.
**Done when:** works signed out; no D1 writes or model calls.

### P2-08 · Remaining adapters
**Depends on:** P1-14
**Build:** Indeed, Lever, Ashby, Workday adapters with `meta` and `applyButtons` (Workday renders slowly: wait for the description node with a MutationObserver, 5 s timeout).
**Done when:** ≥ 2 snapshot tests each; manual check on one live post per site.

### P2-09 · Prompt caching & cost verification
**Depends on:** P1-12
**Build:** `cache_control` on system blocks; read `cache_read_input_tokens` / `cache_creation_input_tokens` into `TokenUsage`; price cache writes (`cacheWritePerMTok` on `ModelPrice`). Re-run the eval and compare.
**Done when:** eval shows cached tokens from the 2nd call and lower average cost; before/after in the summary.

### P2-10 · Account actions & CSV
**Depends on:** P2-03
**Build:** `DELETE /v1/me` (delete rows, revoke tokens; payments kept only as Stripe's own records), `GET /v1/decodes/export.csv` (Pass), sign out (revoke refresh token).
**Done when:** tests; deleting an account leaves no rows with that user id (the anonymous job-memory tables have none).

### P2-11 · Deploy
**Depends on:** all above
**Build:** `wrangler d1 create tlda`, migrations, secrets, custom domain `api.tlda.app`, all three Cron Triggers in `wrangler.toml`, prod extension build with `VITE_API_BASE_URL=https://api.tlda.app/v1`, fixed extension `key` in the manifest so the ID (and OAuth redirect) stays stable. Google OAuth consent screen (external, `openid email`). Stripe live product + webhook. Claude Console: monthly limit, prepaid credits, auto-reload off. `DEPLOY.md` with every step and the rollback command.
**Done when:** a fresh Chrome profile installs the prod build, signs in, decodes, buys the Pass with a real card (refund yourself), and the next morning's report arrives.

### P2-12 · E2E: Pass purchase & tailoring
**Depends on:** P1-20, P2-03, P2-05
**Build:** Extend `pnpm e2e`: Stripe test checkout via Playwright (4242 4242 4242 4242) while `stripe listen` forwards webhooks → assert `pass_expires_at` set in local D1 → tailor bullets → copy → toast → applied → stats unlock. Google sign-in stays a manual checklist item in DEPLOY.md (e2e uses `/auth/dev`).
**Done when:** passes against `wrangler dev` in Stripe test mode; `pnpm e2e:smoke` hits `api.tlda.app/v1/health` and `/v1/demo` after deploys.
