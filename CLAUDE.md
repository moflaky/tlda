# tl;da — agent instructions

tl;da (too long; didn't apply) is a Chrome extension that tells job seekers whether a post is worth their time: ghost-job risk with reasons (including a check of the company's own careers page), real requirements, red flags, salary signal, a fit score against their resume, and company response rates pooled from users. It also tracks applications and follows up. Free plan + a one-time $19 / 60-day Job Hunt Pass.

Read these before writing code:

1. `docs/SPEC.md`: architecture, API, data model, cost and abuse rules. This is the source of truth.
2. `docs/DESIGN.md`: tokens, components, and every screen with its states.
3. `docs/PROMPTS.md`: the model calls, their inputs, and their JSON output.
4. The current phase file in `docs/phases/`. Work one task card at a time, in order, unless a card says it can run in parallel.

The visual design lives on the design canvas: https://claude.ai/artifact/BMtGxfpZBZteNtRakJZeRs (screens are numbered 1–11; DESIGN.md uses the same numbers).

## Repo layout

```
apps/
  api/          Cloudflare Worker (Hono + Drizzle + D1). Also serves apps/site build as static assets.
  extension/    Chrome MV3 extension (React + Vite + CRXJS + Tailwind)
  site/         Marketing SPA (Vite + React) — Phase 3
packages/
  shared/       Zod schemas, TS types, constants (plans, limits, prices). Imported by api + extension.
  ui/           tokens.css + Tailwind preset shared by extension and site
docs/
```

## Commands

```
pnpm install
pnpm -r typecheck
pnpm -r test
pnpm --filter api dev            # wrangler dev, local D1, http://localhost:8787
pnpm --filter api db:migrate     # wrangler d1 migrations apply tlda --local
pnpm --filter extension dev      # vite build --watch → load apps/extension/dist unpacked
```

## Tools you have

See `docs/CONNECTORS.md`. Project MCP servers (`.mcp.json`): Cloudflare (bindings, API, observability, docs), Stripe, Chrome DevTools (with extension tools), Playwright. CLIs: `wrangler`, `stripe`, `gh`, `pnpm`.
- Prefer CLIs for repeatable steps that belong in scripts (migrations, deploys, `stripe listen`); use MCP servers for one-off setup and debugging.
- Stripe: test mode only unless the task card says live. Never create live-mode objects on your own.
- Cloudflare: never delete a D1 database, Worker or DNS record without asking.
- After any extension change, rebuild, then `reload_extension` (chrome-devtools MCP) and check the side panel before calling the task done.
- If a step needs a human (see "Human-only steps" in CONNECTORS.md), stop and list exactly what to do and which value to paste where.

## Rules

- **Contracts first.** Request/response shapes, plan limits and model names come from `packages/shared`. Never redefine a type locally. If a contract must change, change it in `packages/shared` and note it in the task's PR summary.
- **No model call without the gate.** Every route that calls a model goes through `guardedModelCall()` (task P1-07): validate → rate limit → quota → spend breaker → call → record cost. Writing a direct `fetch` to a model provider anywhere else is a bug.
- **Ghost risk is rules, not AI.** Scoring lives only in `packages/shared/src/ghost.ts` with weights in `plans.ts`. Never label a job "fake" or "real" in code, copy or API fields; show the level and its reasons.
- **No scraping of third-party job sites.** Outside data comes only from the page the user is on and the ATS vendors' public job-board APIs (Greenhouse, Lever, Ashby).
- **Crowd stats respect the threshold.** Company outcome counts are null below `CROWD.minReports`, never per job, never with user identity.
- **Resume text is never persisted server-side.** Not in D1, not in logs. Log hashes and token counts only.
- **Money is integer micro-dollars** (`1_000_000 = $1`). No floats for money.
- **Secrets** live in `.dev.vars` locally and `wrangler secret` in prod. Never in the extension bundle. The extension only knows `API_BASE_URL`.
- **Styling** uses tokens from `packages/ui/tokens.css` via the Tailwind preset. No raw hex values in components.
- **Accessibility:** real `<button>`/`<a>`, `aria-label` on icon-only buttons, 44px touch targets, visible focus ring.
- Keep the extension's permissions exactly as in `apps/extension/manifest.json`. Adding a permission needs a note in the PR summary (Web Store reviewers check this).

## Definition of done (every task)

- Acceptance criteria in the task card all pass.
- `pnpm -r typecheck` and `pnpm -r test` pass.
- New logic has unit tests (Vitest). Worker routes are tested with `@cloudflare/vitest-pool-workers` or Hono's `app.request()`.
- Summary lists: what changed, how to try it, anything deferred.
