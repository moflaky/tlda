// Pure functions for audit.mjs: turn one public job-board response into evidence about who owns the board.
// No network, no file access. Unit tests: apps/api/test/discover/audit.test.ts.

/** Public list endpoint with descriptions: one GET per board holds everything the audit reads. */
export function boardUrl(c) {
  const t = encodeURIComponent(c.board_token);
  return {
    greenhouse: `https://boards-api.greenhouse.io/v1/boards/${t}/jobs?content=true`,
    lever: `https://api.lever.co/v0/postings/${t}?mode=json`,
    ashby: `https://api.ashbyhq.com/posting-api/job-board/${t}`,
  }[c.ats];
}

const ENT = { lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&" };
const codePoint = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ");
/** Entities decoded once; Greenhouse double-escapes its HTML, so callers apply this twice. */
const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => codePoint(Number(d)))
    .replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, n) => ENT[n]);
const asHtml = (s) => decode(decode(String(s ?? "")));
export const stripTags = (html) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** One shape for the three providers. `html` keeps link targets, `text` is what a reader sees. */
export function readBoard(ats, body) {
  const jobs = ats === "lever" ? body : body?.jobs;
  if (!Array.isArray(jobs)) throw new Error("unexpected response shape");
  return jobs.map((j) => {
    let html, location, url, org;
    if (ats === "greenhouse") {
      html = asHtml(j.content);
      location = j.location?.name;
      url = j.absolute_url;
      org = j.company_name;
    } else if (ats === "lever") {
      html = asHtml(
        [j.description, ...(j.lists ?? []).map((l) => `${l.text} ${l.content}`), j.additional].join(
          " ",
        ),
      );
      location = [j.categories?.location, j.country].filter(Boolean).join(", ");
      url = j.hostedUrl;
    } else {
      html = asHtml(j.descriptionHtml ?? j.descriptionPlain);
      location = j.location;
      url = j.jobUrl;
    }
    return {
      title: String((ats === "lever" ? j.text : j.title) ?? "").trim(),
      location: String(location ?? ""),
      url: String(url ?? ""),
      org: String(org ?? "").trim(),
      html,
      text: stripTags(html),
    };
  });
}

export const norm = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Registrable domain, without a public-suffix list: enough for "co.uk" and "com.br" style endings. */
export function registrable(host) {
  const p = host.toLowerCase().replace(/\.$/, "").split(".");
  const two =
    p.length > 2 && /^(co|com|org|net|gov|edu|ac)$/.test(p.at(-2)) && p.at(-1).length === 2;
  return p.slice(two ? -3 : -2).join(".");
}

const TLD =
  "com|ai|io|co|org|net|app|dev|tech|bio|health|so|xyz|us|uk|de|ca|fr|nl|eu|es|it|ch|se|br|in|au|fm|gg|tv|me|energy|systems|cloud|security|care|finance|bank|network|software|games|studio|world|space|inc|group|global|team|law|vc";
/** Hosts in links and e-mail addresses (any ending) and bare names with a common ending. */
const HOST_RE = new RegExp(
  `(?:https?://(?:[^\\s/@"'<>]*@)?|@)((?:[a-z0-9-]+\\.)+[a-z]{2,})|\\b((?:[a-z0-9-]+\\.)+(?:${TLD}))\\b`,
  "gi",
);
export const hostsIn = (s) =>
  new Set([...s.matchAll(HOST_RE)].map((m) => registrable(m[1] ?? m[2])));

/** Job boards, social networks, press and public bodies: never evidence of who the employer is. */
const NOISE =
  /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|linkedin\.com|twitter\.com|x\.com|facebook\.com|instagram\.com|youtube\.com|youtu\.be|glassdoor\.com|google\.com|goo\.gl|bit\.ly|apple\.com|github\.com|medium\.com|crunchbase\.com|indeed\.com|tiktok\.com|notion\.so|notion\.site|calendly\.com|zoom\.us|forbes\.com|techcrunch\.com|fortune\.com|builtin\.com|bloomberg\.com|reuters\.com|nytimes\.com|wsj\.com|cnbc\.com|businesswire\.com|prnewswire\.com|w3\.org|eeoc\.gov|dol\.gov|e-verify\.gov|getguru\.com|cloudfront\.net|amazonaws\.com|googleusercontent\.com|wikipedia\.org|vimeo\.com|metaview\.ai|brighthire\.ai|fbi\.gov|ftc\.gov|ic3\.gov|asp\.net|socket\.io|node\.js)$/i;

const STOP = {
  en: "the and you with for our will are this that",
  pt: "você para com uma não são nós dos seu mais",
  es: "los las para una del con que nuestro experiencia más",
  fr: "les des vous nous pour une dans avec est sur",
  de: "und die der du wir mit für ein das bei",
  nl: "een het van je wij voor met aan zijn bij",
};
const STOP_SETS = Object.entries(STOP).map(([k, v]) => [k, new Set(v.split(" "))]);
/** Most frequent stop-word set in the text; null when the text is too short to tell. */
export function language(text) {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  let best = null,
    top = 2;
  for (const [lang, set] of STOP_SETS) {
    const n = words.reduce((a, w) => a + (set.has(w) ? 1 : 0), 0);
    if (n > top) [best, top] = [lang, n];
  }
  return best;
}

const tally = (lists) => {
  const m = new Map();
  for (const l of lists) for (const x of l) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
};
const share = (n, d) => (d ? Math.round((100 * n) / d) / 100 : 0);

/**
 * Evidence and a 0-100 score that the board belongs to the owner of `c.domain`. A matching name alone is weak: the point
 * of the audit is two companies with one name. Counts are postings, not mentions, so one long posting cannot decide.
 */
export function assess(c, jobs) {
  const n = jobs.length;
  const domain = registrable(c.domain);
  const names = [...new Set([norm(c.name), norm(c.board_token)])].filter((x) => x.length >= 3);
  const perJob = jobs.map((j) => hostsIn(`${j.html} ${j.url}`));
  const domainJobs = perJob.filter((s) => s.has(domain)).length;
  const linkJobs = jobs.filter((j) => {
    try {
      return registrable(new URL(j.url).hostname) === domain;
    } catch {
      return false;
    }
  }).length;
  const hosts = tally(perJob).filter(([h]) => !NOISE.test(h));
  // Another domain with the same name in it: the sign of a namesake (neon.com.br against neon.tech).
  const rivals = hosts.filter(([h]) => {
    const label = norm(h.split(".")[0]);
    return h !== domain && label.length >= 3 && names.some((x) => label.includes(x));
  });
  const org = tally(jobs.filter((j) => j.org).map((j) => [j.org]))[0]?.[0] ?? null;
  const nameMatch = org === null ? null : names.some((x) => norm(org).includes(x));
  const nameJobs = jobs.filter((j) => norm(j.text).includes(norm(c.name))).length;
  const langs = tally(jobs.map((j) => [language(j.text)].filter(Boolean)));
  const foreign = langs.length > 0 && langs[0][0] !== "en";

  let score = 0;
  if (linkJobs > 0) score += 60;
  if (domainJobs > 0) score += 20 + Math.round(30 * Math.min(1, domainJobs / n / 0.5));
  if (nameMatch) score += 10;
  if (nameJobs / (n || 1) >= 0.5) score += 10;
  if (rivals.length && rivals[0][1] > domainJobs) score -= 40;
  if (foreign) score -= 20;
  score = n ? Math.max(0, Math.min(100, score)) : 0;

  return {
    slug: c.slug,
    name: c.name,
    domain: c.domain,
    ats: c.ats,
    board_token: c.board_token,
    score,
    postings: n,
    domain_share: share(domainJobs, n),
    link_share: share(linkJobs, n),
    name_share: share(nameJobs, n),
    board_name: org,
    rivals: rivals.slice(0, 4),
    hosts: hosts.slice(0, 6),
    languages: langs.slice(0, 2),
    locations: tally(jobs.map((j) => [j.location].filter(Boolean))).slice(0, 5),
    titles: jobs.slice(0, 4).map((j) => j.title),
    intro: intro(c, jobs),
  };
}

/** The first sentence that says what the company is, for the person reading the report. */
function intro(c, jobs) {
  const name = c.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `(?:about|at)?\\s*${name}[^.]{0,40}\\b(?:is|are|we|helps|provides|builds)\\b.{0,220}`,
    "i",
  );
  for (const j of jobs) {
    const m = j.text.match(re);
    if (m) return m[0].trim();
  }
  return jobs[0]?.text.slice(0, 260) ?? "";
}
