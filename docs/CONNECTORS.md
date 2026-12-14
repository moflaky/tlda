# Connectors, CLIs & accounts

Goal: Claude Code can create Cloudflare resources, deploy, read production logs and run the web app in a
real browser. You do only the few steps that need a human.

The repo ships a project-level `.mcp.json`. The first time you open the repo in Claude Code it asks you to
approve these servers. Then run `/mcp` and sign in to each remote one (OAuth in the browser). Nothing secret
is stored in the repo.

## 1. MCP servers

| Server | What Claude uses it for | Auth |
|---|---|---|
| `cloudflare-bindings` | Create and list D1 databases; inspect Workers | OAuth (`/mcp`) |
| `cloudflare-docs` | Up-to-date Workers, D1 and Wrangler docs | none / OAuth |
| `cloudflare-observability` | Read Worker logs and errors after deploys | OAuth |
| `cloudflare-api` | DNS for tlda.app, custom domains, cron triggers | OAuth |
| `playwright` | Browser checks of the web app (axe, Lighthouse, e2e) | local (npx) |

Tips:
- Start each session with only the servers the current task needs (`/mcp` lets you disable servers).
- The Cloudflare servers act on your real account. Approve write actions individually.
- If a server URL changes, the official list is `developers.cloudflare.com/agents/model-context-protocol`.

## 2. CLIs Claude Code runs directly (install once)

| CLI | Install | Log in | Used for |
|---|---|---|---|
| `wrangler` | dev dependency of `apps/api` | `npx wrangler login` | local dev, D1 migrations, secrets, deploys, `--test-scheduled` cron runs |
| `gh` | cli.github.com | `gh auth login` | repo, PRs, CI status |
| `pnpm` | `corepack enable` | none | workspace |
| Playwright Chromium | `npx playwright install chromium` | none | headless browser checks and e2e in CI |

## 3. Human-only steps

Do these yourself. Then tell Claude to set the values with `wrangler secret put`, or paste them where the
step says.

| When | Step | Output |
|---|---|---|
| Setup | `npx wrangler login` (Cloudflare OAuth in the browser) | none |
| Setup | Put the `tlda.app` zone on Cloudflare and point the nameservers at it | zone Active |
| Deploy | `wrangler d1 create tlda` (remote) and paste the `database_id` into `apps/api/wrangler.toml` | database id |
| Deploy | `wrangler secret put` for IP_HASH_SALT, TURNSTILE_SITE_KEY, TURNSTILE_SECRET, REPORT_WEBHOOK_URL | secrets set |
| Deploy | Approve each `wrangler deploy` and each remote migration | none |
| Deploy | DNS: confirm the records and certificates that deploy creates for `tlda.app` and `api.tlda.app` | none |

## 4. What Claude can do end to end

1. Build and test the monorepo, and run the web app locally.
2. Check the web app in a real browser (Playwright): layout, axe, Lighthouse, e2e.
3. Prepare a deploy and run it after you approve. Read production logs after a deploy.
