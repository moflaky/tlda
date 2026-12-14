/**
 * `pnpm --filter api seed:load`: upsert data/companies.json into the LOCAL D1 (miniflare) database.
 * Local only, on purpose: this script never passes --remote.
 *
 * `pnpm --filter api seed:sql` (`--sql-only`) just writes apps/api/.wrangler/tmp/seed.sql and touches no
 * database; Matthew applies it to production with `wrangler d1 execute tlda --remote --file` (DEPLOY.md §2).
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

if (process.argv.includes("--sql-only")) {
  console.log(`wrote ${companies.length} companies to apps/api/.wrangler/tmp/seed.sql`);
  process.exit(0);
}

const run = (args: string[]) =>
  spawnSync("pnpm", ["exec", "wrangler", ...args], { cwd: api, stdio: "inherit", shell: true });

// Make sure the schema is there, then load. Both are --local.
let r = run(["d1", "migrations", "apply", "tlda", "--local"]);
if (r.status === 0)
  r = run(["d1", "execute", "tlda", "--local", "--file", ".wrangler/tmp/seed.sql"]);
if (r.status === 0) console.log(`loaded ${companies.length} companies into local D1`);
process.exit(r.status ?? 1);
