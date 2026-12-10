import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const PROD_API_BASE = "https://api.tlda.app/v1";

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

/**
 * Problems in a production build: the bundle must reference the prod API and must not carry a
 * localhost URL. manifest.json is skipped for the localhost check (its host_permissions list the
 * dev origin by contract) but must keep its fixed `key`.
 */
export function checkProdBuild(distDir, apiBase = PROD_API_BASE) {
  const problems = [];
  let foundBase = false;
  for (const file of walk(distDir)) {
    if (!/\.(js|html|css)$/.test(file)) continue;
    const text = readFileSync(file, "utf8");
    if (text.includes(apiBase)) foundBase = true;
    if (/localhost|127\.0\.0\.1/.test(text)) problems.push(`${file} references localhost`);
  }
  if (!foundBase) problems.push(`no file references ${apiBase}`);
  const manifest = JSON.parse(readFileSync(join(distDir, "manifest.json"), "utf8"));
  if (!manifest.key) problems.push("dist/manifest.json has no key");
  return problems;
}
