import { ALL_PAGE_JOBS, numberedJob, type FixtureJob, type PageHost } from "./jobs";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const paras = (job: FixtureJob) => job.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("\n");

/** Saved-page markup shaped like LinkedIn's logged-out job view (selectors the adapter knows). */
function linkedin(job: FixtureJob): string {
  const apply = job.applyUrl
    ? `<a class="apply-button" href="/jobs/view/externalApply/${job.path.split("/").pop()}?url=${encodeURIComponent(job.applyUrl)}">Apply</a>`
    : `<button class="jobs-apply-button" aria-label="Easy Apply to ${esc(job.title)}">Easy Apply</button>`;
  const sub = [
    job.location,
    job.ageLabel,
    job.applicants ? `Over ${job.applicants} applicants` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(job.title)} | ${esc(job.company)} | LinkedIn</title></head>
<body><main class="job-view-layout">
<h1 class="top-card-layout__title">${esc(job.title)}</h1>
<a class="topcard__org-name-link" href="#">${esc(job.company)}</a>
<div class="top-card-layout__first-subline">${esc(sub)}</div>
${apply}
<div class="description__text"><div class="show-more-less-html__markup">
${paras(job)}
</div></div></main></body></html>`;
}

/** Classic boards.greenhouse.io layout (and the new job-boards one) with an in-page Apply anchor. */
function greenhouse(job: FixtureJob): string {
  const modern = job.host === "job-boards.greenhouse.io";
  const head = modern
    ? `<div class="job__header"><h1 class="job__title">${esc(job.title)}</h1><div class="job__location">${esc(job.location)}</div><a class="btn" href="#app">Apply</a></div>
<div class="job__description">${paras(job)}</div>`
    : `<div id="header"><h1 class="app-title">${esc(job.title)}</h1><span class="company-name">at ${esc(job.company)}</span><div class="location">${esc(job.location)}</div></div>
<a id="apply_button" href="#app">Apply</a>
<div id="content"><div class="body">${paras(job)}</div></div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Job Application for ${esc(job.title)} at ${esc(job.company)}</title></head>
<body>${head}<div id="app"><h2>Apply for this job</h2></div></body></html>`;
}

/** Any other site: a JSON-LD JobPosting (what the Alt+Shift+D path reads). */
function jsonld(job: FixtureJob): string {
  const posting = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: job.paragraphs.map((p) => `<p>${esc(p)}</p>`).join(""),
    datePosted: job.datePosted,
    hiringOrganization: { "@type": "Organization", name: job.company },
    jobLocation: {
      "@type": "Place",
      address: { "@type": "PostalAddress", addressLocality: job.location },
    },
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(job.title)}</title>
<script type="application/ld+json">${JSON.stringify(posting).replace(/</g, "\u003c")}</script></head>
<body><h1>${esc(job.title)}</h1><a href="#apply">Apply now</a></body></html>`;
}

export function renderJob(job: FixtureJob): string {
  if (job.host === "www.linkedin.com") return linkedin(job);
  if (job.host === "www.indeed.com") return jsonld(job);
  return greenhouse(job);
}

const keyOf = (host: string, path: string) => `${host}${path}`;
const CATALOG = new Map(ALL_PAGE_JOBS.map((j) => [keyOf(j.host, j.path), j]));

/** The page for `https://{host}{path}` or null. Numbered jobs are generated on demand. */
export function findPage(host: string, pathWithSearch: string): string | null {
  // A LinkedIn page the manifest does not match: the starting point of a client-side navigation.
  if (host === "www.linkedin.com" && /^\/feed\/?$/.test(pathWithSearch)) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>(1) Feed | LinkedIn</title></head><body><main id="root"><h1>Feed</h1></main></body></html>`;
  }
  const known = CATALOG.get(keyOf(host, pathWithSearch));
  if (known) return renderJob(known);
  const m = /^\/quotaworks(\d+)\/jobs\/\d+$/.exec(pathWithSearch);
  if (m && host === "boards.greenhouse.io") return renderJob(numberedJob(Number(m[1])));
  return null;
}

export function pageUrl(job: FixtureJob): string {
  return `https://${job.host}${job.path}`;
}

export const PAGE_HOSTS: readonly PageHost[] = [
  "www.linkedin.com",
  "boards.greenhouse.io",
  "job-boards.greenhouse.io",
  "www.indeed.com",
];
