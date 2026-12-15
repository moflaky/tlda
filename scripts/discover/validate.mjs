// Stage 2: one GET per candidate against the public ATS list endpoints. Results cached in out/validated.jsonl
// (re-runs skip cached candidates). Usage: node validate.mjs [--max 3000] [--concurrency 4] [--ats lever]
import { politeGet, sleep, OUT, readJsonl, appendJsonl } from "./lib.mjs";
import { readFileSync } from "node:fs";

const arg = (n, d) => {
  const i = process.argv.indexOf("--" + n);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const MAX = arg("max", 3000);
const onlyAts = process.argv.includes("--ats")
  ? process.argv[process.argv.indexOf("--ats") + 1]
  : null;
const CONC = Math.min(4, arg("concurrency", 4));
const cacheFile = new URL("validated.jsonl", OUT);
const cache = new Set(readJsonl(cacheFile).map((r) => `${r.ats}/${r.token}`));
const existing = new Set(
  JSON.parse(readFileSync(new URL("../../data/companies.json", import.meta.url), "utf8")).map(
    (c) => `${c.ats}/${c.board_token.toLowerCase()}`,
  ),
);
const cands = JSON.parse(readFileSync(new URL("candidates.json", OUT), "utf8"))
  .filter((c) => !existing.has(`${c.ats}/${c.token}`) && (!onlyAts || c.ats === onlyAts))
  .sort((a, b) => b.hits - a.hits)
  .slice(0, MAX);
const todo = cands.filter((c) => !cache.has(`${c.ats}/${c.token}`));
console.error(`${cands.length} candidates in scope, ${todo.length} to fetch`);

const url = (c) =>
  ({
    greenhouse: `https://boards-api.greenhouse.io/v1/boards/${c.token}/jobs`,
    lever: `https://api.lever.co/v0/postings/${c.token}?mode=json`,
    ashby: `https://api.ashbyhq.com/posting-api/job-board/${c.token}`,
  })[c.ats];

const hostOf = (u) => {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return null;
  }
};

function summarize(c, data) {
  let jobs;
  if (c.ats === "greenhouse")
    jobs = (data.jobs ?? []).map((j) => ({
      t: j.title,
      l: j.location?.name ?? "",
      u: j.absolute_url,
      d: "",
    }));
  else if (c.ats === "lever")
    jobs = (Array.isArray(data) ? data : []).map((j) => ({
      t: j.text,
      l: j.categories?.location ?? (j.categories?.allLocations ?? []).join(";"),
      u: j.hostedUrl,
      d: j.categories?.team ?? "",
    }));
  else
    jobs = (data.jobs ?? [])
      .filter((j) => j.isListed !== false)
      .map((j) => ({
        t: j.title,
        l: [j.location, j.address?.postalAddress?.addressCountry].filter(Boolean).join(" "),
        u: j.jobUrl,
        d: j.department ?? j.team ?? "",
      }));
  const hosts = {};
  for (const j of jobs) {
    const h = hostOf(j.u);
    if (h) hosts[h] = (hosts[h] ?? 0) + 1;
  }
  return {
    n: jobs.length,
    titles: jobs.slice(0, 40).map((j) => j.t),
    locs: jobs.slice(0, 80).map((j) => j.l),
    depts: [...new Set(jobs.map((j) => j.d).filter(Boolean))].slice(0, 15),
    hosts,
    sampleUrl: jobs[0]?.u ?? null,
  };
}

let i = 0,
  done = 0;
async function worker() {
  while (i < todo.length) {
    const c = todo[i++];
    const r = await politeGet(url(c), { timeoutMs: 45000 });
    const rec = {
      ats: c.ats,
      token: c.token,
      hits: c.hits,
      status: r.status,
      bytes: r.text.length,
    };
    if (r.status === 200) {
      try {
        Object.assign(rec, summarize(c, JSON.parse(r.text)));
      } catch {
        rec.status = -1;
      }
    }
    appendJsonl(cacheFile, rec);
    if (++done % 100 === 0) console.error(`${done}/${todo.length}`);
    await sleep(250);
  }
}
await Promise.all(Array.from({ length: CONC }, worker));
console.error("validated", done);
