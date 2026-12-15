// Stage 1: collect board tokens from the Common Crawl URL index (index only; archived pages are never fetched).
// Usage: node cdx.mjs [CRAWL_ID ...]   (default CC-MAIN-2026-47)
import { politeGet, sleep, OUT, tokenFromUrl } from "./lib.mjs";
import { writeFileSync, existsSync, readFileSync } from "node:fs";

// Usage: node cdx.mjs [--only lever] [CRAWL_ID ...]   (merges into out/candidates.json)
const oi = process.argv.indexOf("--only");
const only = oi > 0 ? process.argv[oi + 1] : null;
const rest = process.argv.slice(2).filter((a, i, all) => a !== "--only" && all[i - 1] !== "--only");
const crawls = rest.length ? rest : ["CC-MAIN-2026-47"];
const patterns = [
  ["greenhouse", "boards.greenhouse.io/*"],
  ["greenhouse", "job-boards.greenhouse.io/*"],
  ["lever", "jobs.lever.co/*"],
  ["ashby", "jobs.ashbyhq.com/*"],
];
const found = new Map(); // "ats/token" -> { ats, token, hits }
const prev = new URL("candidates.json", OUT);
if (existsSync(prev))
  for (const e of JSON.parse(readFileSync(prev, "utf8"))) found.set(`${e.ats}/${e.token}`, e);
const stats = {};
for (const crawl of crawls) {
  for (const [, pat] of patterns) {
    if (only && !pat.includes(only)) continue;
    const base = `https://index.commoncrawl.org/${crawl}-index?url=${encodeURIComponent(pat)}&output=json&fl=url`;
    const np = await politeGet(base + "&showNumPages=true");
    await sleep(2000);
    let pages;
    try {
      pages = JSON.parse(np.text).pages;
    } catch {
      console.error(`skip ${crawl} ${pat}: status ${np.status}`);
      continue;
    }
    console.error(`${crawl} ${pat}: ${pages} pages`);
    for (let p = 0; p < pages; p++) {
      const r = await politeGet(`${base}&page=${p}`, { tries: 6, timeoutMs: 120000 });
      if (r.status !== 200) {
        console.error(`  page ${p} status ${r.status}, skipped`);
        await sleep(5000);
        continue;
      }
      let lines = 0;
      for (const line of r.text.split("\n")) {
        if (!line) continue;
        let url;
        try {
          url = JSON.parse(line).url;
        } catch {
          continue;
        }
        lines++;
        const t = tokenFromUrl(url);
        if (!t) continue;
        const k = `${t.ats}/${t.token}`;
        const e = found.get(k) ?? { ...t, hits: 0, sources: [] };
        e.hits++;
        if (!e.sources.includes(pat)) e.sources.push(pat);
        found.set(k, e);
        stats[`${crawl} ${pat}`] = (stats[`${crawl} ${pat}`] ?? 0) + 1;
      }
      console.error(`  page ${p + 1}/${pages}: ${lines} urls, ${found.size} unique tokens`);
      await sleep(3000);
    }
  }
}
writeFileSync(new URL("candidates.json", OUT), JSON.stringify([...found.values()], null, 0));
writeFileSync(
  new URL("cdx-stats.json", OUT),
  JSON.stringify({ crawls, urlsWithToken: stats }, null, 2),
);
const by = {};
for (const e of found.values()) by[e.ats] = (by[e.ats] ?? 0) + 1;
console.log("unique candidates", found.size, by);
