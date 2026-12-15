// Stage 3: pick boards from out/validated.jsonl and add them to data/companies.json (existing entries untouched).
// Usage: node select.mjs [--target 700] [--write]   (without --write: report only, no file changes)
import { OUT, readJsonl, politeGet, sleep, appendJsonl } from "./lib.mjs";
import { readFileSync, writeFileSync } from "node:fs";

const arg = (n, d) => {
  const i = process.argv.indexOf("--" + n);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const TARGET = arg("target", 700);
const WRITE = process.argv.includes("--write");
const file = new URL("../../data/companies.json", import.meta.url);
const existing = JSON.parse(readFileSync(file, "utf8"));
const exTokens = new Set(existing.map((c) => `${c.ats}/${c.board_token.toLowerCase()}`));
const exSlugs = new Set(existing.map((c) => c.slug));
const exDomains = new Set(existing.map((c) => c.domain));

const sizes = new Map(
  readJsonl(new URL("sizes.jsonl", OUT)).map((x) => [`${x.ats}/${x.token}`, x.bytes]),
);
const rows = readJsonl(new URL("validated.jsonl", OUT)).map((r) => ({
  ...r,
  bytes: r.bytes ?? sizes.get(`${r.ats}/${r.token}`),
}));
const doms = new Map(
  readJsonl(new URL("domains.jsonl", OUT)).map((x) => [`${x.ats}/${x.token}`, x.domain]),
);
const drop = {};
const bump = (k, n = 1) => (drop[k] = (drop[k] ?? 0) + n);

const ATS_HOST =
  /(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|myworkdayjobs\.com|icims\.com|jobvite\.com|bamboohr\.com|linkedin\.com|indeed\.com|google\.com|github\.io|notion\.site|notion\.so|breezy\.hr|recruitee\.com|teamtailor\.com|paylocity\.com|ultipro\.com|taleo\.net|applytojob\.com)/;
const AGENCY =
  /(staffing|recruit|talent|headhunt|executive[-_]?search|searchpartners|placement|manpower|randstad|adecco|kforce|roberthalf|insightglobal|aerotek|teksystems|jobot|workforce|hiringagency|jobboard|aggregat|remotejobs|careershub|outsourc|vettery|toptal|andela|crossover|wellfound|angellist|ycombinator|a16z|sequoia|greylock|lightspeed|ventures?|capital|portfolio|getonboard|olsson|benesch|dlrgroup|hearst|consult|accenture|engineeringand|federalservices|powerdigital|marketingagency|tegna|alten|langan|atwell)/i;
const TESTISH =
  /(^|[-_])(test|demo|sandbox|example|sample|staging|qa|internal|template|tmp|temp|foo|bar|placeholder)([-_]|\d|$)/i;
const TECH =
  /(engineer|developer|software|product|data|design|sales|account (exec|manager|director)|support|customer success|solutions|scientist|analyst|security|devops|sre\b|machine learning|\bml\b|marketing|growth|platform|architect|infrastructure|full[- ]?stack|backend|frontend|mobile|\bqa\b|technical|\bux\b|researcher|business development|\bsdr\b|\bbdr\b)/i;
const US =
  /(united states|\busa?\b|\bu\.s\.|remote|, ?(AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b|new york|san francisco|seattle|austin|boston|chicago|los angeles|denver|atlanta|miami|bay area|washington|portland|san diego|palo alto|mountain view|sunnyvale|nyc|\bsf\b|brooklyn|dallas|houston|philadelphia|pittsburgh|raleigh|salt lake|san jose|menlo park|redwood city|boulder|nashville|phoenix|minneapolis)/i;
const share = (arr, re) =>
  arr?.length ? arr.filter((x) => re.test(x ?? "")).length / arr.length : 0;
const cleanName = (s) =>
  s
    .replace(/[®™©]/g, "")
    .replace(/,?\s+(inc\.?|llc|ltd\.?|corporation|corp\.?|co\.)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
const tidy = (t) =>
  t
    .split(/[-_]/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

// 1. filter
const cand = [];
for (const r of rows) {
  if (exTokens.has(`${r.ats}/${r.token}`)) {
    bump("already in file");
    continue;
  }
  if (r.status === 404) {
    bump("board not found (404)");
    continue;
  }
  if (r.status !== 200) {
    bump(`fetch failed (status ${r.status})`);
    continue;
  }
  if (r.n < 10) {
    bump("fewer than 10 open postings");
    continue;
  }
  // Crawler ceilings: maxBoardJobs = 1,200 postings; Greenhouse lists over 1.5 MB, Lever/Ashby over 3 MB are skipped.
  if (r.n > 1200 || (r.bytes ?? 0) > (r.ats === "greenhouse" ? 1.5e6 : 3e6)) {
    bump("board over crawler size limit");
    continue;
  }
  if (AGENCY.test(r.token) || TESTISH.test(r.token)) {
    bump("agency/staffing/aggregator/test-like token");
    continue;
  }
  if (share(r.titles, /(recruiter|staffing|talent partner)/i) > 0.5) {
    bump("agency-like titles");
    continue;
  }
  const titleShare = share(r.titles, TECH),
    usShare = share(r.locs, US);
  if (titleShare < 0.4) {
    bump("not tech-role heavy (<40% tech titles)");
    continue;
  }
  if (usShare < 0.3) {
    bump("not US-relevant (<30% US/remote locations)");
    continue;
  }
  const own = Object.entries(r.hosts ?? {})
    .filter(([h]) => !ATS_HOST.test(h))
    .sort((a, b) => b[1] - a[1])[0];
  let d = own ? own[0].replace(/^(www|careers|jobs|boards|job-boards|apply)\./, "") : null;
  if (d) {
    const p = d.split(".");
    if (p.length > 2)
      d = (/^(co|com|org|net)$/.test(p[p.length - 2]) ? p.slice(-3) : p.slice(-2)).join(".");
  }
  r.domain = d ?? doms.get(`${r.ats}/${r.token}`) ?? null;
  r.score = Math.min(1, titleShare) + usShare + (r.n <= 500 ? 0.5 : 0);
  cand.push(r);
}

// 2. dedupe companies across ATSes / tokens: by domain, then by normalised token; keep the larger board
const norm = (s) =>
  s.replace(/(hq|inc|labs?|app|ai|careers|jobs|co)$/g, "").replace(/[^a-z0-9]/g, "");
const dedupe = (list, keyFn) => {
  const m = new Map();
  for (const r of list) {
    const k = keyFn(r);
    if (k == null) {
      m.set(Symbol(), r);
      continue;
    }
    const cur = m.get(k);
    if (cur) bump("duplicate company (kept larger board)");
    if (!cur || r.n > cur.n) m.set(k, r);
  }
  return [...m.values()];
};
let pool = dedupe(cand, (r) => r.domain);
pool = dedupe(pool, (r) => norm(r.token));
const keep = [];
const needDomain = pool
  .filter((r) => !r.domain && !doms.has(`${r.ats}/${r.token}`))
  .map((r) => ({ ats: r.ats, token: r.token }));
writeFileSync(new URL("need-domain.json", OUT), JSON.stringify(needDomain));
for (const r of pool) {
  if (!r.domain) {
    bump("no verifiable own-domain host (domain is required by the schema)");
    continue;
  }
  if (exDomains.has(r.domain)) {
    bump("company already in file (same domain)");
    continue;
  }
  keep.push(r);
}
keep.sort((a, b) => b.score - a.score || b.n - a.n);
const chosen = keep.slice(0, TARGET);
if (keep.length > chosen.length)
  bump(`over target (cut lowest-scoring)`, keep.length - chosen.length);

// 3. names: Greenhouse board name (one extra GET per accepted greenhouse board), else tidy token
const nameCache = new URL("names.jsonl", OUT);
const names = new Map(readJsonl(nameCache).map((x) => [x.token, x.name]));
if (WRITE) {
  for (const r of chosen.filter((r) => r.ats === "greenhouse" && !names.has(r.token))) {
    const res = await politeGet(`https://boards-api.greenhouse.io/v1/boards/${r.token}`);
    let name;
    try {
      name = JSON.parse(res.text).name ?? null;
    } catch {
      name = null;
    }
    names.set(r.token, name ?? "");
    appendJsonl(nameCache, { token: r.token, name: name ?? "" });
    await sleep(300);
  }
}
const slugs = new Set(exSlugs);
const added = [];
for (const r of chosen) {
  const name = cleanName((names.get(r.token) || "").trim() || tidy(r.token));
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || r.token;
  let slug = base,
    k = 2;
  while (slugs.has(slug)) slug = `${base}-${k++}`;
  slugs.add(slug);
  added.push({ entry: { slug, name, domain: r.domain, ats: r.ats, board_token: r.token }, n: r.n });
}
const merged = [...existing, ...added.map((a) => a.entry)].sort((a, b) =>
  a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0,
);

const stats = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return {
    count: s.length,
    total: s.reduce((a, b) => a + b, 0),
    median: s[Math.floor(s.length / 2)],
    p95: s[Math.floor(s.length * 0.95)],
  };
};
const byAts = {};
for (const a of added) (byAts[a.entry.ats] ??= []).push(a.n);
console.log("validated rows", rows.length, "\ndrops", drop);
console.log(
  "additions by ats",
  JSON.stringify(Object.fromEntries(Object.entries(byAts).map(([k, v]) => [k, stats(v)]))),
  "\nall",
  JSON.stringify(stats(added.map((a) => a.n))),
);
console.log(
  "largest 20:\n" +
    [...added]
      .sort((a, b) => b.n - a.n)
      .slice(0, 20)
      .map((a) => `${a.n}\t${a.entry.ats}\t${a.entry.name}\t${a.entry.domain}`)
      .join("\n"),
);
if (WRITE) {
  writeFileSync(file, JSON.stringify(merged, null, 2) + "\n", "utf8");
  console.log("wrote", merged.length, "entries");
}
