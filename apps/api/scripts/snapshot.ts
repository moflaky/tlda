/**
 * Saves API answers from the local D1 into the site build, for `src/lib/snapshot.ts` to serve while D1 is over its
 * daily limit. Run after `pnpm --filter site build` and before the deploy: `pnpm --filter api snapshot`.
 * The local D1 must hold a copy of production. The output is in dist, so it is never committed.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getPlatformProxy } from "wrangler";
import type { Pay } from "@tlda/shared";
import type { Env } from "../src/env";
import { createApp } from "../src/index";
import { snapshotPath } from "../src/lib/snapshot";

const DIST = fileURLToPath(new URL("../../site/dist", import.meta.url));
const proxy = await getPlatformProxy<Env>({
  configPath: fileURLToPath(new URL("../wrangler.toml", import.meta.url)),
});
const env = proxy.env;
const app = createApp({ cache: null, limiter: null });
mkdirSync(`${DIST}/snapshot`, { recursive: true });

let saved = 0;
let skipped = 0;
async function save<T>(path: string): Promise<T | null> {
  const url = new URL(path, "https://tlda.app");
  const file = snapshotPath(url);
  const res = await app.request(url.pathname + url.search, {}, { ...env, ASSETS: undefined });
  if (!file || res.status !== 200) {
    skipped++;
    return null;
  }
  const body = await res.text();
  writeFileSync(DIST + file, body);
  saved++;
  return JSON.parse(body) as T;
}

const manifest = await save<{ parts: { name: string }[] }>("/v1/fit/index");
for (const p of manifest?.parts ?? []) await save(`/v1/fit/index/${p.name}`);
for (const p of ["pulse", "leaderboards", "recent", "companies", "explore"]) await save(`/v1/${p}`);
for (const r of ["true", "false"]) await save(`/v1/explore?remote=${r}`);
const { roles, states } = (await save<Pay>("/v1/pay"))?.options ?? { roles: [], states: [] };
for (const route of ["explore", "pay"]) {
  for (const r of roles) await save(`/v1/${route}?role=${r}`);
  for (const s of states) await save(`/v1/${route}?state=${s}`);
}
for (const r of roles) for (const s of states) await save(`/v1/pay?role=${r}&state=${s}`);
const slugs = await env.DB.prepare("SELECT slug FROM companies WHERE retired_at IS NULL").all<{
  slug: string;
}>();
for (const { slug } of slugs.results) await save(`/v1/companies/${slug}`);
await proxy.dispose();
console.log(`snapshot: ${saved} saved, ${skipped} skipped`);
if (!manifest) process.exit(1);
