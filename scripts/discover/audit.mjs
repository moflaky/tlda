// Audits data/companies.json: does each board belong to the company at the listed domain, or to a namesake?
// One GET per board to the public ATS list API (nothing else is contacted), cached in out/audit/. Read-only: it never
// edits companies.json. The score only sorts the list for a person; see README.md "Audit".
// Usage: node audit.mjs [--only slug,slug] [--below 60] [--offline]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { OUT, politeGet, sleep } from "./lib.mjs";
import { assess, boardUrl, readBoard } from "./audit-lib.mjs";

const arg = (n) => {
  const i = process.argv.indexOf("--" + n);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const offline = process.argv.includes("--offline");
const below = Number(arg("below") ?? 60);
const only = arg("only")?.split(",");
const CACHE = new URL("audit/", OUT);
mkdirSync(CACHE, { recursive: true });
const cacheFile = (c) => new URL(`${c.ats}-${encodeURIComponent(c.board_token)}.json.gz`, CACHE);

const file = new URL("../../data/companies.json", import.meta.url);
const list = JSON.parse(readFileSync(file, "utf8")).filter((c) => !only || only.includes(c.slug));

/** Starts are spaced 300 ms apart over all workers, so never more than 4 requests a second. Retries back off on their own. */
let next = 0;
const slot = async () => {
  const at = Math.max(Date.now(), next);
  next = at + 300;
  await sleep(at - Date.now());
};

async function load(c) {
  const f = cacheFile(c);
  if (existsSync(f)) return { status: 200, text: gunzipSync(readFileSync(f)).toString("utf8") };
  if (offline) return { status: -1, text: "" };
  await slot();
  const r = await politeGet(boardUrl(c), { timeoutMs: 90000 });
  if (r.status === 200) writeFileSync(f, gzipSync(r.text));
  return r;
}

const rows = [];
const failed = [];
let i = 0;
async function worker() {
  while (i < list.length) {
    const c = list[i++];
    const r = await load(c);
    try {
      if (r.status !== 200) throw new Error(r.status === -1 ? "not cached" : `status ${r.status}`);
      rows.push(assess(c, readBoard(c.ats, JSON.parse(r.text))));
    } catch (e) {
      failed.push({ slug: c.slug, ats: c.ats, board_token: c.board_token, error: e.message });
    }
    if ((rows.length + failed.length) % 100 === 0)
      console.error(`${rows.length + failed.length}/${list.length}`);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

rows.sort((a, b) => a.score - b.score || (a.slug < b.slug ? -1 : 1));
writeFileSync(new URL("audit.json", OUT), JSON.stringify({ rows, failed }, null, 2) + "\n");
const pairs = (xs) => xs.map(([k, v]) => `${k} ${v}`).join(", ");
for (const r of rows.filter((r) => r.score < below))
  console.log(
    `${r.score}\t${r.slug}\t${r.domain}\t${r.ats}/${r.board_token}\tpostings ${r.postings}` +
      `\n\tdomain in ${(r.domain_share * 100) | 0}%, board name ${r.board_name ?? "-"}, language ${pairs(r.languages)}` +
      `\n\thosts: ${pairs(r.hosts)}\n\tlocations: ${pairs(r.locations)}\n\t${r.intro}`,
  );
console.log(
  `\n${rows.length} boards read, ${rows.filter((r) => r.score < below).length} below ${below}, ${failed.length} failed`,
);
for (const f of failed) console.log(`failed\t${f.slug}\t${f.ats}/${f.board_token}\t${f.error}`);
console.log("full evidence: scripts/discover/out/audit.json");
