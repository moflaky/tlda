/**
 * Preflight before `wrangler deploy` (P2-11). Pure and offline: reads wrangler.toml and the
 * extension manifest, prints every failure, exits 1 if any. `pnpm --filter api deploy:check`.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The test-mode Pass price committed for local dev. Must not reach production. */
export const KNOWN_TEST_PRICE = "price_1UkHPZGzxmTrHEvFVPMKmXMF";

export interface Problem {
  check: string;
  message: string;
}

/** Value of a top-level-ish `KEY = "value"` line (ignores commented lines). */
export function tomlString(toml: string, key: string): string | undefined {
  const re = new RegExp(String.raw`^\s*${key}\s*=\s*"([^"]*)"`, "m");
  return re.exec(toml)?.[1];
}

export function extensionIdFromKey(keyB64: string): string {
  const hex = createHash("sha256").update(Buffer.from(keyB64, "base64")).digest("hex").slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");
}

export function runChecks(toml: string, manifest: { key?: unknown }): Problem[] {
  const out: Problem[] = [];
  const add = (check: string, message: string) => out.push({ check, message });

  const dbId = tomlString(toml, "database_id");
  if (!dbId || dbId.startsWith("REPLACE")) {
    add("database_id", "still the placeholder; run `wrangler d1 create tlda` and paste the id");
  }
  const price = tomlString(toml, "STRIPE_PRICE_PASS");
  if (!price) add("STRIPE_PRICE_PASS", "missing");
  else if (price === KNOWN_TEST_PRICE) {
    add("STRIPE_PRICE_PASS", "still the Stripe test-mode price; swap for the live price id");
  }
  if (tomlString(toml, "ALLOW_DEV_AUTH") !== "false") {
    add("ALLOW_DEV_AUTH", 'must be "false" in wrangler.toml');
  }
  const extId = tomlString(toml, "EXTENSION_ID");
  if (!extId) add("EXTENSION_ID", "missing from [vars]");
  else if (!/^[a-p]{32}$/.test(extId)) add("EXTENSION_ID", "not a valid 32-char extension id");
  if (typeof manifest.key !== "string" || manifest.key.length === 0) {
    add(
      "manifest.key",
      "apps/extension/manifest.json has no `key`; run apps/extension/scripts/genKey.mjs",
    );
  } else if (extId && extensionIdFromKey(manifest.key) !== extId) {
    add("EXTENSION_ID", "does not match the id derived from manifest.json `key`");
  }
  // `routes` may span lines; [^\]]* stays inside the array.
  const routes = /^\s*routes\s*=\s*\[[^\]]*\]/m.exec(toml)?.[0] ?? "";
  if (!/"api\.tlda\.app"/.test(routes)) {
    add("routes", "no api.tlda.app custom-domain route in wrangler.toml");
  }
  if (!/"tlda\.app"/.test(routes)) {
    add("routes", "no tlda.app (marketing site) custom-domain route in wrangler.toml");
  }
  return out;
}

function main() {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const manifest = JSON.parse(
    readFileSync(new URL("../../extension/manifest.json", import.meta.url), "utf8"),
  );
  const problems = runChecks(toml, manifest);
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
