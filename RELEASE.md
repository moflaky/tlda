# Release steps

The order to take tl;da from this branch to the Chrome Web Store. **YOU** = Matthew (accounts, money,
secrets, approvals). **CLAUDE** = a build session. The technical runbook for steps 3–5 is `DEPLOY.md`;
this file is the overall sequence.

State on 2026-12-09: Phase 2 and Phase 3 cards P3-00 to P3-03 are built, QA-passed and committed on
`phase-2` (not pushed, not merged). `tlda.app` is Active on Cloudflare. Google OAuth and Turnstile are
configured. Nothing is deployed.

## 1. Merge the work (YOU approve, CLAUDE runs)
1. Push `phase-2` and open a PR into `main` (`phase-1` is already contained in it). CI runs typecheck,
   tests and lint; e2e runs locally (`pnpm e2e`).
2. Merge. From here, release from `main`.

## 2. Build what launch still needs (CLAUDE, one session each)
These cards are in `docs/phases/PHASE-3-LAUNCH.md` and are not built yet:
1. **P3-04 Marketing site + `/privacy` + `/terms`.** Required before steps 3 and 6: Stripe live
   activation and the Web Store both ask for a privacy policy URL. Have the terms reviewed (not legal
   advice).
2. **P3-05 Store assets.** Icons, screenshots, promo tiles.
3. **P3-08 `LAUNCH.md` checklist and launch post.**
4. P3-07 (feedback + reset reminder) is optional for launch; it adds two permissions, so ship it after
   the first review if you want a fast approval.

## 3. Accounts and money (YOU)
0. **Site first.** Stripe's activation review and the Web Store listing both look at tlda.app, so put
   the static site up before either: a site-only Worker serving `apps/site/dist` on `tlda.app` (no
   API, database or secrets; CLAUDE runs it after `npx wrangler login`). At the full deploy (step 4)
   the API Worker takes over the `tlda.app` route and the site-only Worker is removed, with YOUR OK.
   Before Stripe reviews it: fill in the governing law (`apps/site/src/legal.ts`) and make
   `support@tlda.app` receive mail (Cloudflare Email Routing).
1. **Stripe:** activate live mode (business, bank, tax), using the tlda.app privacy/terms URLs. Then tell
   Claude "live mode, go" to create the live product, price and webhook (DEPLOY.md §3).
2. **Claude Console:** production API key, a monthly spend limit (about $75 to start), prepaid credits,
   auto-reload off (DEPLOY.md §1.3).
3. **Discord webhook** for the daily report (optional but recommended; without it the report is skipped).
4. `npx wrangler login` in a terminal.

## 4. Deploy the API (YOU + CLAUDE, about 30 minutes; DEPLOY.md §2, §4–5)
1. Create the production D1 database and apply migrations (Claude runs, with your OK).
2. **You** run the `wrangler secret put` commands one by one (values never pass through Claude).
3. `pnpm --filter api deploy:check` must pass (it blocks test keys and the placeholder database id).
4. `pnpm --filter api deploy`, then the smoke checks in DEPLOY.md §5.
5. Google Cloud: confirm the redirect URI `https://api.tlda.app/v1/auth/google/callback` (already added).

## 5. Production extension and your own walk (YOU; DEPLOY.md §6–7)
1. `pnpm --filter extension build:prod` (points at `https://api.tlda.app/v1`, no dev sign-in, keeps the
   fixed extension ID from the `.pem` you backed up).
2. In a fresh Chrome profile: Google sign-in, add a resume, decode on LinkedIn/Greenhouse/Lever/Ashby,
   I applied, tracker, dark mode, Clear history.
3. Buy the Pass with a real card, then refund it in the Stripe dashboard; the panel should drop back to
   Free.
4. Next morning: the daily report arrives (if the webhook is set).
5. One pass with a real screen reader (NVDA + Chrome): `docs/design/a11y-checklist.md`.

## 6. Publish (YOU)
1. Chrome Web Store developer account (one-time $5).
2. Google Cloud OAuth consent screen: **Publish app** (Testing mode only lets listed test users sign in).
3. Submit the listing (P3-06 copy: single-purpose statement, a justification per permission, privacy
   practices form, privacy policy URL). Upload the zip of the `build:prod` output. Review takes days.
4. Optional: same package to Microsoft Edge Add-ons.
5. After approval: publish the launch post (P3-08).

## Known small items (not blocking)
- The API maps any unexpected error to `service_paused`, so a bug reads as "tl;da is paused". Add a
  distinct `internal_error` code (shared + API + extension copy).
- After sign-out, the screen-reader announcer keeps its last sentence; clear it on sign-out.
- A decode whose stored analysis is corrupt returns 503 instead of 404. Real decodes can't get there.
- Signing out leaves your resume in local browser storage until a different user signs in (by design,
  so a returning user keeps it). A "remove resume on sign-out" toggle is an option if you want it.
