/**
 * `pnpm --filter api seed:load`: upsert data/companies.json into the LOCAL D1 (miniflare) database.
 * Local only, on purpose: loading remote D1 is I4 and done with Matthew. This script never passes --remote.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseSeed, seedSql } from "../src/crawl/seed";

const api = new URL("../", import.meta.url);
const file = new URL("../../../data/companies.json", import.meta.url);

const { companies, errors } = parseSeed(JSON.parse(readFileSync(file, "utf8")));
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

mkdirSync(new URL(".wrangler/tmp/", api), { recursive: true });
const sqlFile = new URL(".wrangler/tmp/seed.sql", api);
writeFileSync(sqlFile, seedSql(companies, new Date().toISOString()) + "\n", "utf8");

const run = (args: string[]) =>
  spawnSync("pnpm", ["exec", "wrangler", ...args], { cwd: api, stdio: "inherit", shell: true });

// Make sure the schema is there, then load. Both are --local.
let r = run(["d1", "migrations", "apply", "tlda", "--local"]);
if (r.status === 0)
  r = run(["d1", "execute", "tlda", "--local", "--file", ".wrangler/tmp/seed.sql"]);
if (r.status === 0) console.log(`loaded ${companies.length} companies into local D1`);
process.exit(r.status ?? 1);
