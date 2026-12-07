# Connectors, CLIs & accounts

Goal: Claude Code can create cloud resources, configure Stripe, deploy, read prod logs and run the extension end to end in a real browser, so you only do the few steps that legally or technically need a human.

The repo ships a project-level `.mcp.json`. The first time you open the repo in Claude Code it asks you to approve these servers; then run `/mcp` and sign in to each remote one (OAuth in the browser). Nothing secret is stored in the repo.

## 1. MCP servers in `.mcp.json`

| Server | What Claude uses it for | Auth | Phase |
|---|---|---|---|
| `cloudflare-bindings` | Create/list D1 databases, KV, R2; inspect Workers | OAuth (`/mcp`) | 1 |
| `cloudflare-docs` | Up-to-date Workers / D1 / Wrangler docs | none / OAuth | 1 |
| `cloudflare-observability` | Read Worker logs and errors after deploys; debug prod | OAuth | 2 |
| `cloudflare-api` | Whole Cloudflare API: DNS for tlda.app, custom domain `api.tlda.app`, Turnstile widget, Cron Triggers | OAuth | 2 |
| `stripe` | Create products and prices (test mode first), webhook endpoints, look up checkout sessions, payments and events while debugging | OAuth | 2 |
| `chrome-devtools` | **E2E testing of the extension:** `install_extension` loads `apps/extension/dist` unpacked, `reload_extension` after rebuilds, `trigger_extension_action`, plus clicks, screenshots, console and network logs | local (npx) | 1 |
| `playwright` | Browser automation for the marketing site, Stripe Checkout (test cards) and the sign-in page | local (npx) | 2 |

Tips:
- Start each Claude Code session with only what the current phase needs (`/mcp` lets you disable servers); fewer tools means better tool choice.
- The Cloudflare and Stripe servers act on your real accounts. Keep Stripe in **test mode** until P2-11, and approve write actions individually.
- If a server URL changes, the official lists are: Cloudflare `developers.cloudflare.com/agents/model-context-protocol`, Stripe `docs.stripe.com/mcp`, Chrome DevTools `developer.chrome.com/docs/devtools/agents/extensions`.

## 2. CLIs Claude Code runs directly (install once)

| CLI | Install | Log in | Used for |
|---|---|---|---|
| `wrangler` | dev dependency of `apps/api` | `npx wrangler login` | local dev, D1 migrations, secrets, deploys, `--test-scheduled` cron runs |
| `stripe` | stripe.com/docs/stripe-cli | `stripe login` | `stripe listen --forward-to localhost:8787/v1/webhooks/stripe`, `stripe trigger …` |
| `gh` | cli.github.com | `gh auth login` | repo, PRs, CI status |
| `pnpm` | `corepack enable` | — | workspace |
| Playwright Chromium | `npx playwright install chromium` | — | headless extension tests in CI (Chrome/Edge no longer allow side-loading via flags; use bundled Chromium) |

## 3. Human-only steps (no connector can do these)

Do these yourself; each takes minutes. Then paste the values into `apps/api/.dev.vars` (local) or tell Claude to set them with `wrangler secret put`.

| When | Step | Output |
|---|---|---|
| Phase 1 | **Claude Console** (platform.claude.com): create workspace "tl;da", set a monthly spend limit ($10–20 for POC), add prepaid credits, turn auto-reload off, create an API key | `ANTHROPIC_API_KEY` |
| Phase 1 | `wrangler login` and approve the Cloudflare MCP OAuth prompts | — |
| Phase 2 | **Google Cloud Console**: new project → OAuth consent screen (External, scopes `openid`, `email`, app name tl;da, support email) → Credentials → OAuth client ID, type **Web application**, authorized redirect URI `https://api.tlda.app/v1/auth/google/callback` (add `http://localhost:8787/v1/auth/google/callback` for dev). Google has no API for creating these clients, so this step is manual. | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Phase 2 | **Stripe**: create account, stay in test mode, approve the MCP OAuth. (Claude creates products, prices and the webhook via MCP/CLI.) | `STRIPE_SECRET_KEY` (test), webhook secret from `stripe listen` |
| Phase 2 | **Discord** (or Slack) incoming webhook for the daily report | `REPORT_WEBHOOK_URL` |
| P2-11 | Stripe **live mode** activation (business, bank, tax details), then let Claude recreate products + webhook in live mode | live keys |
| P2-11 | Provider spend cap raised to the launch value (e.g. $75/mo) | — |
| Phase 3 | **Chrome Web Store** developer account (one-time fee), privacy practices form, submit for review | listing |
| Phase 3 | Google OAuth consent screen → "Publish app" (move out of Testing so anyone can sign in) | — |

## 4. What Claude can then do end to end

1. Create D1 `tlda`, apply migrations, set secrets, deploy the Worker, attach `api.tlda.app` (Cloudflare MCP + wrangler).
2. Create the Turnstile widget for `api.tlda.app` and store the keys (Cloudflare API MCP).
3. Create Stripe products/prices and the webhook endpoint, write the price IDs into config (Stripe MCP).
4. Build the extension, load it unpacked in Chrome, open a fixture job page, click Decode, assert the side panel result, screenshot each screen (Chrome DevTools MCP).
5. Run a Stripe test checkout with card `4242 4242 4242 4242`, confirm the webhook upgraded the plan in D1 (Playwright MCP + Stripe CLI + wrangler `d1 execute`).
6. Tail prod errors after a deploy and fix them (Cloudflare Observability MCP).

Task card P1-20 wires this into a repeatable `pnpm e2e` script.
