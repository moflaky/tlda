/**
 * `pnpm --filter api fit:sample -- --candidates <file.json> [--seed 1]`
 * LIVE and manual, never in CI. Picks 30 tuning + 100 held-out postings from a candidate list (the output of
 * a read-only D1 query), spread across greenhouse/lever/ashby and the six roles in R3, fetches each
 * description from the vendor's public API (at most 4 requests at a time, generic User-Agent, back off on
 * 429/5xx), strips the HTML and writes one JSON file per posting:
 *   scripts/.fit-labels/tune/<provider>-<id>.json   {id, provider, title, text}
 *   scripts/.fit-labels/holdout/<provider>-<id>.json
 * The directory is git-ignored: posting text is never committed.
 * `--out <dir>` overrides the output root. `--dry` prints the plan without fetching.
 * The candidates file is a JSON array of {id, provider, token, jobId, role, title}.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  HOLDOUT_COUNT,
  TUNE_COUNT,
  planSample,
  runSample,
  type Candidate,
  type SetName,
} from "./fit-sample-core";

const args = process.argv.slice(2);
const flag = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const candFile = flag("candidates");
if (!candFile) throw new Error("--candidates <file.json> is required");
const seed = Number(flag("seed") ?? 1);
const out = flag("out") ?? fileURLToPath(new URL("./.fit-labels/", import.meta.url));

const raw = JSON.parse(readFileSync(candFile, "utf8")) as Candidate[];
const plan = planSample(raw, seed);
const count = (set: SetName) => plan.slots.filter((s) => s.set === set).length;
console.log(
  `planned tune ${count("tune")}/${TUNE_COUNT}, holdout ${count("holdout")}/${HOLDOUT_COUNT}`,
);
if (args.includes("--dry")) process.exit(0);

for (const set of ["tune", "holdout"] as const) mkdirSync(`${out}/${set}`, { recursive: true });
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
// FIT_FETCH_PROXY routes requests through scripts/fetch-proxy (on Cloudflare) when this network refuses a host.
const proxy = process.env.FIT_FETCH_PROXY;
const viaProxy: typeof fetch = (u, i) =>
  fetch(proxy ? `${proxy}/?url=${encodeURIComponent(String(u))}` : u, i);
const result = await runSample(plan, { fetch: viaProxy, sleep }, (set, file) =>
  writeFileSync(
    `${out}/${set}/${file.provider}-${file.id}.json`,
    JSON.stringify(file) + "\n",
    "utf8",
  ),
);

const tally: Record<string, number> = {};
for (const d of result.done) {
  const k = `${d.set} ${d.stratum}`;
  tally[k] = (tally[k] ?? 0) + 1;
}
console.table(tally);
console.log(
  `fetched ${result.done.length}, failures ${result.failures.length}, unfilled ${result.unfilled}`,
);
for (const f of result.failures) console.log("failed", f.id, f.stratum, f.reason);
