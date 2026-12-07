// `pnpm e2e:live`: same runner, real Anthropic API + real ATS boards. Costs real money; needs
// E2E_ANTHROPIC_API_KEY in the environment (it is never read from apps/api/.dev.vars).
import { spawnSync } from "node:child_process";

if (!process.env.E2E_ANTHROPIC_API_KEY) {
  console.error("e2e:live needs E2E_ANTHROPIC_API_KEY set in the environment.");
  process.exit(1);
}
const r = spawnSync("pnpm", ["exec", "playwright", "test", "-c", "e2e/playwright.config.ts"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, E2E_LIVE: "1" },
});
process.exit(r.status ?? 1);
