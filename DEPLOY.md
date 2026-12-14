# Deploy checklist (tlda.app)

Interim: final steps are written in phase I4. Nothing here has been run for real yet.

One Worker serves the web app at `https://tlda.app` and the read API at `https://tlda.app/v1/*`. Run from the repo root. **(Matthew)** marks steps you run.

## Prerequisites

- **(Matthew)** Cloudflare account with the `tlda.app` zone (Active), then `npx wrangler login` and `pnpm install`.

## 1. Database

- **(Matthew)** `pnpm --filter api exec wrangler d1 create tlda`, then paste the `database_id` into
  `apps/api/wrangler.toml` in place of `REPLACE_AFTER_wrangler_d1_create`.
- **(Matthew)** `pnpm --filter api exec wrangler d1 migrations apply tlda --remote`

## 2. Secrets

**(Matthew)** From `apps/api`. Wrangler prompts for each value, so it stays out of shell history:

```
pnpm exec wrangler secret put IP_HASH_SALT        # random value
pnpm exec wrangler secret put TURNSTILE_SITE_KEY
pnpm exec wrangler secret put TURNSTILE_SECRET
pnpm exec wrangler secret put REPORT_WEBHOOK_URL
```

## 3. Build and check

```
pnpm --filter site build
pnpm --filter api deploy:check        # must print "deploy:check ok"
pnpm -r typecheck && pnpm -r test
```

## 4. Deploy

**(Matthew)** From `apps/api`: `npx wrangler deploy`. This creates the DNS records and certificates for
`tlda.app` and `api.tlda.app`, and registers the cron triggers.

## 5. Smoke test

**(Matthew)** Each should return 200, then open the home page in light and dark themes:

```
curl -fsS https://tlda.app/v1/health
curl -fsSI https://tlda.app/
```

## 6. Backups

**(Matthew)** Before any remote migration. Keep backups out of git:
`pnpm --filter api exec wrangler d1 export tlda --remote --output backup-YYYY-MM-DD.sql`

## 7. Rollback

**(Matthew)** `pnpm --filter api exec wrangler rollback` (previous version, or pass a version id).
It swaps code and vars only. It does not undo D1 migrations or data: restore the export or ship a
forward-fixing migration.
