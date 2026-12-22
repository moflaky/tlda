/**
 * `pnpm --filter api backfill:fit [--max-rows 20000] [--dry-run] [--local]`
 * Tags the open, qualifying postings that have no current stack-fit tags, from this machine (SF-10B).
 *  1. Reads pending postings with paged read-only `wrangler d1 execute tlda --remote --json` queries.
 *  2. Fetches each BOARD once (Greenhouse `jobs?content=true`, Lever list, Ashby board), at most 4 at a time, generic
 *     User-Agent, back-off on 429/5xx. FIT_FETCH_PROXY routes requests through scripts/fetch-proxy as in fit:sample.
 *  3. Runs the Worker's own tag builder and writes guarded UPDATEs to scripts/.fit-backfill/*.sql (git-ignored).
 *  4. Applies them with `wrangler d1 execute tlda --remote --file`, about 500 statements per file. Stops at --max-rows.
 * `--dry-run` writes the files and prints counts but applies nothing. `--local` targets local D1 (testing).
 * Resumable: a re-run reads only what is still pending.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chunk, groupByBoard, pendingSql, runBackfill, type PendingRow } from "./fitBackfill-core";

const args = process.argv.slice(2);
const flag = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dryRun = args.includes("--dry-run");
const local = args.includes("--local");
const maxRows = Number(flag("max-rows") ?? 20_000);
if (!Number.isInteger(maxRows) || maxRows < 1)
  throw new Error("--max-rows must be a positive integer");
const PAGE = 2000;
const CHUNK = 500;
const apiDir = fileURLToPath(new URL("..", import.meta.url));
const outDir = fileURLToPath(new URL("./.fit-backfill/", import.meta.url));
const wrangler = fileURLToPath(
  new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url),
);
const target = local ? "--local" : "--remote";

function d1(extra: string[]): string {
  // Node runs wrangler directly: no shell, so SQL passed with --command needs no quoting on any platform.
  const r = spawnSync(process.execPath, [wrangler, "d1", "execute", "tlda", target, ...extra], {
    cwd: apiDir,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`wrangler failed: ${(r.stderr || r.stdout).slice(0, 500)}`);
  return r.stdout;
}

mkdirSync(outDir, { recursive: true });
/** `--command`, not `--file`: against remote D1 a file returns only a summary, never rows. */
function readPage(afterId: number): PendingRow[] {
  const parsed = JSON.parse(d1(["--json", "--command", pendingSql(afterId, PAGE)])) as {
    results?: PendingRow[];
  }[];
  return parsed[0]?.results ?? [];
}

const pending: PendingRow[] = [];
for (let after = 0; ;) {
  const page = readPage(after);
  pending.push(...page);
  if (page.length < PAGE) break;
  after = page[page.length - 1]!.id;
}
const groups = groupByBoard(pending);
console.log(
  `pending ${pending.length} postings on ${groups.length} boards (${target.slice(2)} D1)`,
);

const proxy = process.env.FIT_FETCH_PROXY;
const LEVER_GAP_MS = 1000;
let leverNext = 0;
/** api.lever.co/robots.txt asks for `Crawl-delay: 1`, so Lever requests start at least a second apart. */
async function leverTurn(): Promise<void> {
  const at = Math.max(Date.now(), leverNext);
  leverNext = at + LEVER_GAP_MS;
  await new Promise<void>((r) => setTimeout(r, at - Date.now()));
}
const viaProxy = async (u: string, i?: RequestInit) => {
  if (/^api\.(eu\.)?lever\.co$/.test(new URL(u).hostname)) await leverTurn();
  return fetch(proxy ? `${proxy}/?url=${encodeURIComponent(u)}` : u, i);
};
const result = await runBackfill(groups, maxRows, {
  fetch: viaProxy,
  sleep: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
});

const files = chunk(result.statements, CHUNK);
let written = 0;
files.forEach((stmts, i) => {
  const file = `${outDir}fit-${String(i + 1).padStart(3, "0")}.sql`;
  writeFileSync(file, stmts.join("\n") + "\n", "utf8");
  if (!dryRun) {
    d1(["--file", file]);
    written += stmts.length;
    console.log(`applied ${file} (${stmts.length} statements)`);
  }
});

console.log(
  [
    `boards fetched: ${result.boards} (failed: ${result.failedBoards})`,
    `postings fetched: ${result.fetched}`,
    `tagged: ${result.tagged}`,
    `untagged (not found on the board): ${result.untagged}`,
    dryRun
      ? `rows written: 0 (dry run, ${files.length} SQL files in ${outDir})`
      : `rows written: ${written}`,
  ].join("\n"),
);
