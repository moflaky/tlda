/**
 * Preflight before `wrangler deploy`. Pure and offline: reads wrangler.toml, prints every failure,
 * exits 1 if any. `pnpm --filter api deploy:check`.
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface Problem {
  check: string;
  message: string;
}

/** Value of a top-level-ish `KEY = "value"` line (ignores commented lines). */
export function tomlString(toml: string, key: string): string | undefined {
  const re = new RegExp(String.raw`^\s*${key}\s*=\s*"([^"]*)"`, "m");
  return re.exec(toml)?.[1];
}

export function runChecks(toml: string): Problem[] {
  const out: Problem[] = [];
  const add = (check: string, message: string) => out.push({ check, message });

  const dbId = tomlString(toml, "database_id");
  if (!dbId || dbId.startsWith("REPLACE")) {
    add("database_id", "still the placeholder; run `wrangler d1 create tlda` and paste the id");
  }
  // The fake clock must never be switchable on in production.
  for (const key of ["ALLOW_DEV_CLOCK", "FAKE_NOW", "CLOCK_OFFSET_DAYS", "ATS_BASE_URL_OVERRIDE"]) {
    if (tomlString(toml, key) !== undefined) {
      add(key, "dev-only: set it in .dev.vars, never in wrangler.toml");
    }
  }
  // `routes` may span lines; [^\]]* stays inside the array.
  const routes = /^\s*routes\s*=\s*\[[^\]]*\]/m.exec(toml)?.[0] ?? "";
  if (!/"tlda\.app"/.test(routes)) {
    add("routes", "no tlda.app custom-domain route in wrangler.toml");
  }
  return out;
}

function main() {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const problems = runChecks(toml);
  if (!existsSync(new URL("../../site/dist/index.html", import.meta.url))) {
    problems.push({
      check: "site",
      message: "apps/site/dist is missing; run `pnpm --filter site build`",
    });
  }
  if (problems.length === 0) {
    console.log("deploy:check ok");
    return;
  }
  for (const p of problems) console.error(`FAIL ${p.check}: ${p.message}`);
  process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
