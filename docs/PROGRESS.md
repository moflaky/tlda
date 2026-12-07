# Phase 1 progress

Source of truth for resuming. Updated after every card.
Branch: `phase-1` · Orchestrator: Claude (Opus) · Builders: `.claude/agents/*` (Sonnet)

## Done
| Card | Title | Commit | QA |
|---|---|---|---|
| — | Orchestration setup: agents, PROGRESS.md | 321e863 | n/a |
| P1-01 | Monorepo scaffold | 0cefa7b | pass (orchestrator re-ran install/typecheck/test/lint on Windows; contracts unchanged) |

## In progress
- P1-02 · Shared package tests (qa-engineer)
- P1-03 · Worker skeleton (api-engineer)

## Next up
- Then the API track (04 → 05 → 06 → 07 → 08/09 → 10 → 11 → 12) and the extension track (13 → 14 → 15 → 16 → 17 → 18), at most 2 agents at once on non-overlapping paths.

## Blockers for Matthew
- [ ] `apps/api/.dev.vars`: paste your Anthropic key into `ANTHROPIC_API_KEY` (JWT_SECRET and IP_HASH_SALT were generated locally). Needed by P1-12 (the only card that spends real API money).
- [ ] `npx wrangler login`: only if a card needs it. Local D1 doesn't, so probably not in Phase 1.
- [ ] Manual check of the extension on a real LinkedIn post (P1-15 / P1-18).

## Decisions
- 2026-12-07 · Session runs in the Claude chat app against the repo on Matthew's PC (G:\Coding_Projects\tlda-repo), not Claude Code. Agent definitions in `.claude/agents/` still work as-is in Claude Code for later sessions.
- 2026-12-07 · Repo was not under git. Initialized `main` with the starter pack (commit 4c813bb), working on `phase-1`.
- 2026-12-07 · pnpm 9 installed with `npm i -g pnpm@9 --prefix ~/.local` (corepack can't reach the registry from this environment).
- 2026-12-07 · `ccusage` can't see this session's usage. Usage is checked by asking Matthew for the numbers in Settings → Usage.
- 2026-12-07 · The `.mcp.json` servers (chrome-devtools, Cloudflare, Playwright MCP) aren't loaded in this session. Extension checks use Playwright from the repo (P1-20) plus Matthew's manual look.
- 2026-12-07 · Session moved to Claude Code desktop (Windows) to stop burning chat tokens. node_modules from the chat environment lacked Windows shims; reinstalled with `pnpm install`. `ccusage` here only sees Claude Code usage, not the earlier chat, so Matthew's numbers stay the source for the window.
- Contract changes: none yet.

## Spend (real API)
| Date | Card | Micros | Note |
|---|---|---|---|
| — | — | 0 | Budget for the session: 1,000,000 ($1.00) |

## Usage log
| When | 5-hour window | Weekly | Source |
|---|---|---|---|
| 2026-12-07 13:40 ET (after P1-01 build) | 51% (resets 16:40 ET) | 20% (resets Sun) | Matthew |
