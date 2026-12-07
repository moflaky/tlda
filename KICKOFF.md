# Day 1 on the desktop

About 30 minutes of setup, then Claude Code starts on P1-01.

## 1. Put the repo somewhere permanent

```bash
mkdir -p ~/dev && cd ~/dev
unzip ~/Downloads/tlda-starter.zip && mv tlda-repo tlda && cd tlda
git init && git add -A && git commit -m "Starter pack: spec, design, contracts, task cards"
gh repo create tlda --private --source . --push      # optional but recommended
```

## 2. Tools

- Node 20+ and pnpm: `corepack enable`
- Claude Code: install it using the current instructions in the Claude Code docs, then run `claude` once to sign in
- Stripe CLI and Playwright's Chromium can wait until Phase 1's e2e task and Phase 2

## 3. Keys for Phase 1 (5 minutes)

1. **Claude Console** → create a workspace named `tl;da` → set a monthly spend limit ($15–20 for the POC) → add $10–20 of prepaid credit → turn auto-reload off → create an API key.
2. `cp apps/api/.dev.vars.example apps/api/.dev.vars` and fill in:
   - `ANTHROPIC_API_KEY` = the key
   - `JWT_SECRET` = output of `openssl rand -base64 32`
   - `IP_HASH_SALT` = output of `openssl rand -hex 16`
3. A free **Cloudflare** account (sign up now; `wrangler login` comes after P1-01 installs Wrangler).

`.dev.vars` is already in `.gitignore`; double-check with `git status` before your first push.

## 4. Start Claude Code

```bash
cd ~/dev/tlda && claude
```

- Approve the project MCP servers from `.mcp.json` when asked.
- `/mcp` → sign in to the Cloudflare servers. Leave Stripe for Phase 2; disable it for now to keep the tool list short.
- First prompt:

> Read CLAUDE.md, then implement P1-01 from docs/phases/PHASE-1-POC.md. Stop when its "Done when" passes and summarize.

Then one card at a time: P1-02, P1-03, … Review each summary, commit, move on. After P1-01 the API track (P1-02 → P1-12) and the extension track (P1-13 → P1-18) don't depend on each other, so you can run them in two terminals with `git worktree` if you want speed.

## 5. Things to verify as you go (flagged in the docs)

- Model IDs and prices in `packages/shared/src/models.ts` against the Claude pricing page.
- Greenhouse / Lever / Ashby public endpoint shapes (P1-08 records real responses as fixtures).
- `PAY_TRANSPARENCY_STATES` in `plans.ts` before launch.

## Links

- Design canvas: https://claude.ai/artifact/BMtGxfpZBZteNtRakJZeRs
- Spec: `docs/SPEC.md` · Screens: `docs/DESIGN.md` · Prompts: `docs/PROMPTS.md` · Accounts and connectors: `docs/CONNECTORS.md`
