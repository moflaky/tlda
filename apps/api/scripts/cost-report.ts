/**
 * Daily cost report from the LOCAL D1. Run: pnpm --filter api cost:report [--day YYYY-MM-DD]
 *
 * Reads through `wrangler d1 execute tlda --local --json` rather than opening the miniflare
 * sqlite file: wrangler owns the persistence path (a hashed filename that changes with the
 * database id) and the WAL files, so this keeps working on Windows without guessing either.
 * All statements go in one invocation (wrangler's start-up dominates the run time). Read-only
 * SELECTs, no API key, no network, never remote (--local is hard-coded).
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dayKey } from "../src/lib/time";
import { now } from "../src/lib/clock";
import { DAY_RE, assemble, formatReport, reportQueries, type Row } from "./costReport";

function parseDay(argv: string[]): string {
  const i = argv.indexOf("--day");
  const day = i >= 0 ? argv[i + 1] : dayKey(now());
  if (!day || !DAY_RE.test(day)) {
    console.error("Usage: pnpm --filter api cost:report [--day YYYY-MM-DD]");
    process.exit(2);
  }
  return day;
}

const day = parseDay(process.argv.slice(2));
const queries = reportQueries(day).map((q) => q.replace(/\s+/g, " ").trim());
const apiDir = join(dirname(fileURLToPath(import.meta.url)), "..");

// shell: true so Windows resolves npx.cmd; the SQL contains no shell metacharacters we rely on,
// but it is quoted anyway.
const run = spawnSync(
  "npx",
  [
    "wrangler",
    "d1",
    "execute",
    "tlda",
    "--local",
    "--json",
    "--command",
    `"${queries.join("; ")}"`,
  ],
  { cwd: apiDir, encoding: "utf8", shell: true, maxBuffer: 16 * 1024 * 1024 },
);
if (run.status !== 0) {
  console.error("wrangler d1 execute failed. Did you run `pnpm --filter api db:migrate`?");
  console.error(run.stderr || run.stdout);
  process.exit(1);
}

// wrangler may print banner lines before the JSON array.
const start = run.stdout.indexOf("[");
let parsed: { results?: Row[] }[];
try {
  parsed = JSON.parse(run.stdout.slice(start));
} catch {
  console.error("Could not parse wrangler output.");
  process.exit(1);
}
console.log(
  formatReport(
    assemble(
      day,
      parsed.map((p) => p.results ?? []),
    ),
  ),
);
