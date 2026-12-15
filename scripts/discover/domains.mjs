// Stage 2b: find a company's own domain for boards whose posting URLs are ATS-hosted.
// Reads out/need-domain.json (written by select.mjs), re-fetches that board's public list endpoint once
// (with descriptions) and looks for a hostname mentioned in the posting text whose name matches the board token.
// Only ATS data is read; no company site is ever contacted. Cached in out/domains.jsonl ({domain:null} = not found).
import { politeGet, sleep, OUT, readJsonl, appendJsonl } from "./lib.mjs";
import { readFileSync } from "node:fs";

const cacheFile = new URL("domains.jsonl", OUT);
const done = new Set(readJsonl(cacheFile).map((r) => `${r.ats}/${r.token}`));
const todo = JSON.parse(readFileSync(new URL("need-domain.json", OUT), "utf8")).filter(
  (c) => !done.has(`${c.ats}/${c.token}`),
);
console.error(`${todo.length} boards to look up`);

const url = (c) =>
  ({
    greenhouse: `https://boards-api.greenhouse.io/v1/boards/${c.token}/jobs?content=true`,
    lever: `https://api.lever.co/v0/postings/${c.token}?mode=json`,
    ashby: `https://api.ashbyhq.com/posting-api/job-board/${c.token}`,
  })[c.ats];

const BAD =
  /(linkedin|twitter|x\.com|facebook|instagram|youtube|glassdoor|greenhouse|lever\.co|ashbyhq|google|apple\.com|microsoft|github|medium\.com|crunchbase|indeed|workable|eeoc|dol\.gov|w3\.org|schema\.org|amazonaws|cloudfront|wikipedia|tiktok|notion|zoom\.us|calendly|bit\.ly|goo\.gl|forbes|techcrunch|fortune|builtin|ycombinator|clutch\.co|trustpilot|g2\.com|bloomberg|reuters|nytimes|wsj\.com|cnbc|businesswire|prnewswire|gov$|\.edu$|opm\.gov|ca\.gov|dfeh|nyc\.gov|sfgov|colorado\.gov|wa\.gov|dir\.ca)/;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const reg = (h) => {
  const p = h
    .toLowerCase()
    .replace(/^www\./, "")
    .split(".");
  if (p.length <= 2) return p.join(".");
  return (
    /^(co|com|org|net)$/.test(p[p.length - 2]) && p[p.length - 1].length === 2
      ? p.slice(-3)
      : p.slice(-2)
  ).join(".");
};
function pick(token, text) {
  const t = norm(token).replace(/(hq|inc|labs?|app|careers|jobs)$/, "");
  const counts = {};
  for (const m of text.matchAll(
    /(?:https?:\/\/|www\.|\b)((?:[a-z0-9-]+\.)+(?:com|ai|io|co|org|net|app|dev|tech|bio|health|so|xyz|us|uk|de|ca|fm|gg|energy|systems|cloud|security|care|finance|bank|network|software|games|studio|world))\b/gi,
  )) {
    const d = reg(m[1]);
    if (BAD.test(d)) continue;
    counts[d] = (counts[d] ?? 0) + 1;
  }
  const ok = Object.entries(counts)
    .filter(([d]) => {
      const label = norm(d.split(".")[0]);
      return (
        label.length >= 3 &&
        t.length >= 3 &&
        (label === t ||
          (label.length >= 4 && t.length >= 4 && (label.startsWith(t) || t.startsWith(label))))
      );
    })
    .sort((a, b) => b[1] - a[1]);
  return ok[0]?.[0] ?? null;
}

let i = 0,
  n = 0;
async function worker() {
  while (i < todo.length) {
    const c = todo[i++];
    const r = await politeGet(url(c), { timeoutMs: 90000 });
    let domain = null;
    if (r.status === 200)
      domain = pick(c.token, r.text.replace(/\\u002F/gi, "/").replace(/\\\//g, "/"));
    if (r.status === 200 || r.status === 404)
      appendJsonl(cacheFile, { ats: c.ats, token: c.token, domain });
    if (++n % 50 === 0) console.error(`${n}/${todo.length}`);
    await sleep(300);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.error("done");
