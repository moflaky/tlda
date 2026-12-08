/**
 * Fictional job posts for the e2e pages. Everything here is made up (companies, boards, ids).
 * Each post renders as a saved LinkedIn / Greenhouse / Indeed(JSON-LD) page (see pages.ts) and is
 * served by the mock server, so no real job site is ever contacted.
 */

export type PageHost =
  "www.linkedin.com" | "boards.greenhouse.io" | "job-boards.greenhouse.io" | "www.indeed.com";

export interface FixtureJob {
  /** Short stable name used by specs. */
  key: string;
  host: PageHost;
  /** Path (and query) on the host, e.g. "/jobs/view/4100000001". */
  path: string;
  title: string;
  company: string;
  location: string;
  /** Plain paragraphs; section words ("Responsibilities", "Requirements") keep looksLikeJob happy. */
  paragraphs: string[];
  /** LinkedIn only: line under the title, e.g. "Reposted 5 weeks ago". */
  ageLabel?: string;
  applicants?: number;
  /** LinkedIn only: external Apply link target (the company's ATS page). Omit for Easy Apply. */
  applyUrl?: string;
  /** Indeed/JSON-LD only: ISO date. */
  datePosted?: string;
}

const FILLER = [
  "Our team ships weekly and reviews every change with a second engineer before it merges.",
  "You will work closely with product and design to turn rough ideas into small, finished pieces of software.",
  "We keep meetings short and write decisions down so that people in other time zones can follow along.",
  "New teammates pair with a buddy for their first month and own a real project by the end of it.",
  "Our customers are small businesses, and support tickets are read by the engineers who can fix them.",
  "We measure success by reliability and by how quickly we respond when something breaks in production.",
];

export function paragraphs(
  company: string,
  role: string,
  seed: number,
  extra: string[] = [],
): string[] {
  const filler = FILLER.map((s, i) => FILLER[(i + seed) % FILLER.length]!);
  return [
    `About ${company}. ${company} builds software for logistics and field teams. Fictional posting ${seed}, written for tests, for the ${role} role.`,
    ...filler.slice(0, 3),
    `Responsibilities. Design, build and run services that other teams depend on. Review code, improve test coverage and keep the build green. Join the on-call rotation one week in six. Reference ${seed}.`,
    ...filler.slice(3),
    `Requirements. 4+ years of professional experience with TypeScript or a similar language. Strong SQL skills and experience with queues and caching. Comfortable debugging production issues with logs and traces. Experience mentoring other engineers is a plus.`,
    `Qualifications. A degree is not required. Show us your work: side projects, open-source patches or a short write-up of a system you ran. We hire in the United States and Canada.`,
    `How to apply. Use the Apply button on this page. We reply to every applicant within ten working days and the process is two calls and one take-home of about two hours.`,
    ...extra,
  ];
}

const BF = "Brightwell Freight";
const GL = "Ghostly Systems";
const KL = "Kestrel Learning";

export const LINKEDIN_LIVE: FixtureJob = {
  key: "li-live",
  host: "www.linkedin.com",
  path: "/jobs/view/4100000001",
  title: "Senior Backend Engineer",
  company: BF,
  location: "Austin, TX",
  paragraphs: paragraphs(BF, "backend engineer", 1),
  ageLabel: "Reposted 5 weeks ago",
  applicants: 120,
  applyUrl: "https://boards.greenhouse.io/brightwellfreight/jobs/7100001",
};

/** Apply link points at a board that lists other jobs but not this one. */
export const LINKEDIN_MISSING: FixtureJob = {
  key: "li-missing",
  host: "www.linkedin.com",
  path: "/jobs/view/4100000002",
  title: "Platform Engineer",
  company: GL,
  location: "New York, NY",
  paragraphs: paragraphs(GL, "platform engineer", 2),
  ageLabel: "Reposted 9 weeks ago",
  applicants: 340,
  applyUrl: "https://boards.greenhouse.io/ghostlysystems/jobs/7200009",
};

/** Easy Apply: no external link and no board for this company. */
export const LINKEDIN_EASY: FixtureJob = {
  key: "li-easy",
  host: "www.linkedin.com",
  path: "/jobs/view/4100000003",
  title: "Junior Frontend Engineer",
  company: KL,
  location: "Minneapolis, MN",
  paragraphs: paragraphs(KL, "frontend engineer", 3),
  ageLabel: "3 days ago",
  applicants: 18,
};

export const GREENHOUSE_LIVE: FixtureJob = {
  key: "gh-live",
  host: "boards.greenhouse.io",
  path: "/tidewaterlabs/jobs/5100002",
  title: "Staff Platform Engineer",
  company: "Tidewater Labs",
  location: "Remote (US)",
  paragraphs: paragraphs("Tidewater Labs", "platform engineer", 4),
};

export const GREENHOUSE_NEW: FixtureJob = {
  key: "gh-new",
  host: "job-boards.greenhouse.io",
  path: "/lumenledger/jobs/5200003",
  title: "Backend Engineer, Invoicing",
  company: "Lumen Ledger",
  location: "Denver, CO",
  paragraphs: paragraphs("Lumen Ledger", "backend engineer", 5),
};

export const GREENHOUSE_THIRD: FixtureJob = {
  key: "gh-third",
  host: "boards.greenhouse.io",
  path: "/cedarhollow/jobs/5300004",
  title: "Support Engineer",
  company: "Cedar Hollow Software",
  location: "Remote (US)",
  paragraphs: paragraphs("Cedar Hollow Software", "support engineer", 6),
};

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
}

/** JSON-LD page on a host with no dedicated adapter (stands in for "any other job site"). */
export const JSONLD_JOB: FixtureJob = {
  key: "jsonld",
  host: "www.indeed.com",
  path: "/viewjob?jk=e2ejsonld0001",
  title: "Operations Data Analyst",
  company: "Ridgeline Home Services",
  location: "Columbus, OH",
  paragraphs: paragraphs("Ridgeline Home Services", "data analyst", 7),
  // Relative, not a fixed date: "posted recently" (a ghost reason this spec asserts) only
  // applies under 7 days, so a fixed date broke the run once the calendar passed it.
  datePosted: daysAgo(2),
};

/** Company with five shared outcomes in the dev seed: numbers show for a Pass user. */
export const STATS_NUMBERS_JOB: FixtureJob = {
  key: "stats-acme",
  host: "www.linkedin.com",
  path: "/jobs/view/4100000010",
  title: "Staff Software Engineer",
  company: "Acme, Inc.",
  location: "Remote (US)",
  paragraphs: paragraphs("Acme, Inc.", "software engineer", 10),
  ageLabel: "2 days ago",
  applicants: 40,
};

/** Company with two shared outcomes in the dev seed: below the threshold. */
export const STATS_BELOW_JOB: FixtureJob = {
  key: "stats-globex",
  host: "boards.greenhouse.io",
  path: "/globexcorp/jobs/5400010",
  title: "Product Designer",
  company: "Globex Corp",
  location: "New York, NY",
  paragraphs: paragraphs("Globex Corp", "product designer", 11),
};

/** Repost pair: same company and title, one paragraph reworded (not one the page cleaner strips), different URL. */
export const REPOST_ORIGINAL: FixtureJob = {
  key: "repost-a",
  host: "www.linkedin.com",
  path: "/jobs/view/4100000020",
  title: "Data Engineer",
  company: "Marlowe Analytics",
  location: "Chicago, IL",
  paragraphs: longBody("Marlowe Analytics", 20),
  ageLabel: "1 week ago",
  applicants: 60,
};
export const REPOST_AGAIN: FixtureJob = {
  ...REPOST_ORIGINAL,
  key: "repost-b",
  path: "/jobs/view/4100000021",
  paragraphs: longBody("Marlowe Analytics", 20).map((p) =>
    p.startsWith("Qualifications.")
      ? "Qualifications. A degree is not required. Show us your work: side projects or a short write-up of a system you ran. We hire in the United States."
      : p,
  ),
};

function longBody(company: string, seed: number): string[] {
  // Long enough that rewording one short paragraph moves the 64-bit simhash by <= 6 bits.
  const base = paragraphs(company, "data engineer", seed);
  const more = Array.from({ length: 6 }, (_, i) =>
    FILLER.map((s) => `${s} (${company}, note ${i + 1}).`).join(" "),
  );
  return [...base.slice(0, -1), ...more, base[base.length - 1]!];
}

export const ALL_PAGE_JOBS: FixtureJob[] = [
  LINKEDIN_LIVE,
  LINKEDIN_MISSING,
  LINKEDIN_EASY,
  GREENHOUSE_LIVE,
  GREENHOUSE_NEW,
  GREENHOUSE_THIRD,
  JSONLD_JOB,
  STATS_NUMBERS_JOB,
  STATS_BELOW_JOB,
  REPOST_ORIGINAL,
  REPOST_AGAIN,
];

/** Numbered Greenhouse-style jobs whose text is unique per index (quota and budget flows). */
export function numberedJob(n: number): FixtureJob {
  const company = `Quota Works ${n}`;
  return {
    key: `numbered-${n}`,
    host: "boards.greenhouse.io",
    path: `/quotaworks${n}/jobs/${6000000 + n}`,
    title: `Services Engineer ${n}`,
    company,
    location: "Remote (US)",
    paragraphs: paragraphs(company, "services engineer", 100 + n),
  };
}

export function jobText(job: FixtureJob): string {
  return job.paragraphs.join("\n\n");
}
