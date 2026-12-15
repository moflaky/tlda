// Removes entries that earlier runs added (never the original seed, see BASE_COUNT slugs via git) when their board is over
// the crawler ceilings (1,200 postings; Greenhouse > 1.5 MB, Lever/Ashby > 3 MB list responses).
// For Ashby/Lever boards with >= 150 postings and no recorded size it measures the list response once (one GET).
// Usage: node prune.mjs <path-to-original-companies.json> [--write]
import { readFileSync, writeFileSync } from "node:fs";
import { politeGet, OUT, readJsonl, appendJsonl, sleep } from "./lib.mjs";

const orig = new Set(JSON.parse(readFileSync(process.argv[2], "utf8")).map((c) => c.slug));
const file = new URL("../../data/companies.json", import.meta.url);
const all = JSON.parse(readFileSync(file, "utf8"));
const sizes = new Map(
  readJsonl(new URL("sizes.jsonl", OUT)).map((x) => [`${x.ats}/${x.token}`, x.bytes]),
);
const rows = new Map(
  readJsonl(new URL("validated.jsonl", OUT)).map((r) => [
    `${r.ats}/${r.token}`,
    { ...r, bytes: r.bytes ?? sizes.get(`${r.ats}/${r.token}`) },
  ]),
);
const url = (c) =>
  ({
    lever: `https://api.lever.co/v0/postings/${c.board_token}?mode=json`,
    ashby: `https://api.ashbyhq.com/posting-api/job-board/${c.board_token}`,
  })[c.ats];
const drop = new Set();
for (const c of all) {
  if (orig.has(c.slug)) continue;
  const r = rows.get(`${c.ats}/${c.board_token}`);
  if (!r) continue;
  let bytes = r.bytes;
  if (bytes == null && c.ats !== "greenhouse" && r.n >= 150) {
    bytes = (await politeGet(url(c), { timeoutMs: 60000 })).text.length;
    appendJsonl(new URL("sizes.jsonl", OUT), { ats: c.ats, token: c.board_token, bytes });
    await sleep(300);
  }
  if (r.n > 1200 || (bytes ?? 0) > (c.ats === "greenhouse" ? 1.5e6 : 3e6)) {
    console.log("drop", c.slug, r.n, bytes);
    drop.add(c.slug);
  }
}
if (process.argv.includes("--write"))
  writeFileSync(
    file,
    JSON.stringify(
      all.filter((c) => !drop.has(c.slug)),
      null,
      2,
    ) + "\n",
    "utf8",
  );
console.log("pruned", drop.size);
