# Deploy checklist (P2-11)

Who does each step: **YOU** = a human at a terminal/dashboard; **CLAUDE** = the agent, only with your
approval in that session. Anything that handles a secret value is YOU, so values never pass through an
agent. Run commands from the repo root. Nothing in this file has been run for real yet.

Facts already in place: Google OAuth client (web app) with redirect URIs for localhost and
`https://api.tlda.app/v1/auth/google/callback`, consent screen External/Testing with `openid email`;
Turnstile widget for `localhost` and `api.tlda.app`; extension key + ID fixed (below).

## 0. Fixed extension ID

`apps/extension/manifest.json` has a `key`, so the unpacked extension ID is always
`hbcbncphhkpeangphnknneojkefieobm`, in dev and prod. `EXTENSION_ID` in `wrangler.toml` is that same ID
(public, not a secret); the Worker only accepts sign-in redirects to
`https://<EXTENSION_ID>.chromiumapp.org/`. The private key is `%USERPROFILE%\.tlda\extension-key.pem`
(outside the repo, `*.pem` is gitignored). Back it up; losing it only matters if you later pack a `.crx`
yourself. Regenerate with `node apps/extension/scripts/genKey.mjs` (refuses to overwrite).

**Chrome Web Store caveat (verify at P3-06):** the store rejects/strips a manifest `key` and assigns its
own ID and key. At P3-06, take the public key from the store's developer dashboard (Package tab), replace
`key` in the manifest, recompute the ID (`extensionIdFromKey`, see `apps/extension/scripts/extensionId.mjs`),
update `EXTENSION_ID` in `wrangler.toml`, add that ID's `chromiumapp.org` redirect handling, and
redeploy. `pnpm --filter api deploy:check` fails if the two disagree. Until the store listing exists
this is unverified.

## 1. Prerequisites (all YOU)

1. **Put `tlda.app` on Cloudflare.** Cloudflare dashboard -> Add a domain -> `tlda.app` (Free plan). At
   your registrar, change the nameservers to the two Cloudflare gives you, and wait until the zone shows
   Active. The custom domain `api.tlda.app` in step 5 needs this; deploy fails without it.
2. **Stripe live activation:** Dashboard -> Activate account (business, bank, tax details).
3. **Claude Console** (platform.claude.com): production workspace/key, monthly spend limit at the launch
   value (e.g. $75), add prepaid credits, **auto-reload off**. Keep the key for step 4.
4. **Discord webhook** for the daily report (channel -> Integrations -> Webhooks -> copy URL).
5. `wrangler login` (YOU, browser OAuth), then `pnpm install`.
6. Google Cloud console: the existing OAuth client is already set up. Staying in Testing is fine for the
   done-when walk, but only listed test users can sign in (publish at Phase 3).

## 2. Database (YOU, or CLAUDE with approval)

```
pnpm --filter api exec wrangler d1 create tlda
```

Paste the printed `database_id` into `apps/api/wrangler.toml` (replacing `REPLACE_AFTER_wrangler_d1_create`).
Then apply migrations to **remote** (this is the first command that touches production data):

```
pnpm --filter api exec wrangler d1 migrations apply tlda --remote
```

## 3. Stripe live objects (YOU activate; CLAUDE may create via Stripe MCP once you say "live mode, go")

1. Live product "Job Hunt Pass", one-time price $19.00 USD (`pnpm --filter api stripe:setup` creates the
   test-mode equivalent; use the live dashboard or MCP for live). Copy the live `price_...` id.
2. Edit `STRIPE_PRICE_PASS` in `apps/api/wrangler.toml` to the live price id (it is currently the
   TEST-MODE id; `deploy:check` refuses it).
3. Webhook endpoint: Developers -> Webhooks -> Add endpoint
   `https://api.tlda.app/v1/webhooks/stripe`, events exactly:
   - `checkout.session.completed` (grants the Pass)
   - `charge.refunded` (revokes it)

   Copy the signing secret (`whsec_...`) for `STRIPE_WEBHOOK_SECRET`. Also copy the live secret key
   (`sk_live_...`) for `STRIPE_SECRET_KEY`. Do the webhook after step 5 if you want to send a test event.

## 4. Secrets (YOU, one by one; wrangler prompts for the value, so it never lands in shell history)

```
cd apps/api
pnpm exec wrangler secret put ANTHROPIC_API_KEY        # Claude Console prod key
pnpm exec wrangler secret put JWT_SECRET               # 32+ random bytes: node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
pnpm exec wrangler secret put IP_HASH_SALT             # another random value, different from JWT_SECRET
pnpm exec wrangler secret put GOOGLE_CLIENT_ID
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
pnpm exec wrangler secret put TURNSTILE_SITE_KEY
pnpm exec wrangler secret put TURNSTILE_SECRET
pnpm exec wrangler secret put STRIPE_SECRET_KEY        # sk_live_...
pnpm exec wrangler secret put STRIPE_WEBHOOK_SECRET    # whsec_... from step 3
pnpm exec wrangler secret put REPORT_WEBHOOK_URL       # Discord webhook
```

These are the secrets the Worker reads (`apps/api/src/env.ts`). `STRIPE_PRICE_PASS`, `EXTENSION_ID`,
`MODEL_*`, the budgets and `ALLOW_DEV_AUTH` are plain vars in `wrangler.toml`. Never set `MODEL_BASE_URL`,
`FAKE_NOW`, `CLOCK_OFFSET_DAYS` or `ALLOW_DEV_AUTH=true` in production. `secret put` before the first
deploy may offer to create the Worker; accept.

## 5. Preflight, deploy, smoke

```
pnpm --filter site build            # the marketing site the Worker serves at tlda.app ([assets])
pnpm --filter api deploy:check      # offline; must print "deploy:check ok"
pnpm -r typecheck && pnpm -r test
pnpm --filter api exec wrangler deploy
```

`wrangler deploy` also creates the `api.tlda.app` and `tlda.app` DNS records and certificates (custom
domain routes in `wrangler.toml`; `tlda.app` serves the marketing site, `/v1/*` still reaches the API) and registers the three
cron triggers (`0 8 * * *` purge, `15 8 * * *` report, `20 * * * *` careers re-check). Then:

```
pnpm e2e:smoke
```

It hits `https://api.tlda.app/v1/health` and `/v1/demo`. If you create the Stripe webhook after the first
deploy (step 3), send its "Send test webhook" event and expect a 200.

## 6. Production extension build

```
pnpm --filter extension build:prod
```

Builds `apps/extension/dist` with `VITE_API_BASE_URL=https://api.tlda.app/v1` (and no dev sign-in), then
fails if any bundled file mentions localhost or lacks the prod URL. (`manifest.json` still lists
`http://localhost:8787/*` in `host_permissions` by contract; that is a permission, not a request target.)
Run `pnpm --filter extension build:dev` again before local dev or e2e work.

Load it: Chrome -> **new profile** -> `chrome://extensions` -> Developer mode -> Load unpacked ->
`apps/extension/dist`. Confirm the ID shown is `hbcbncphhkpeangphnknneojkefieobm`.

## 7. Done-when walk (YOU)

1. Open a job post (e.g. a Greenhouse listing), open the side panel, **Continue with Google** with the
   test user from the consent screen, land signed in.
2. Decode the post; the result renders.
3. Buy the Job Hunt Pass with a real card ($19). Confirm the Pass shows as active (webhook worked).
4. Refund yourself: Stripe dashboard (live mode) -> the payment -> Refund. Confirm the Pass is revoked
   (`charge.refunded`).
5. Next morning (after 08:15 UTC) the Discord report arrives. If not: Cloudflare dashboard -> Worker ->
   Logs, or `pnpm --filter api exec wrangler tail`.

## Backups and migrations

Before applying any later migration to production:

```
pnpm --filter api exec wrangler d1 export tlda --remote --output backup-YYYY-MM-DD.sql   # put today's date in the name
pnpm --filter api exec wrangler d1 migrations apply tlda --remote
```

(Keep backups out of git; they contain user emails. Delete backup files older than 30 days: the
privacy policy promises deleted data leaves backups within 30 days.)

## Rollback

```
pnpm --filter api exec wrangler deployments list     # recent deployments
pnpm --filter api exec wrangler versions list        # version ids
pnpm --filter api exec wrangler rollback [version-id]   # default: previous version
```

`wrangler rollback` swaps the Worker code/vars only. **It does not roll back D1 migrations or data**:
write a forward-fixing migration, or restore from the export above
(`wrangler d1 execute tlda --remote --file backup.sql` onto a fresh database). Rolling back does not
change secrets either. Emergency stop without a rollback: lower the provider spend cap in the Claude Console.
