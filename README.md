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

## Costs to expect

Hosting $0 (Cloudflare free tier). AI is the only meaningful cost: roughly $0.0005–0.001 per free decode and about $0.01 per Pass decode (premium fit scoring) with the shared job cache; careers checks and crowd stats cost no AI. A free-tier daily budget plus a provider-side monthly cap bound the worst case. Details: SPEC §4.
