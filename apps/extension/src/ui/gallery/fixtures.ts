import type {
  CareersCheck,
  CompanyStats,
  FollowUp,
  GhostRisk,
  JobAnalysis,
  ResumeMatch,
} from "@tlda/shared";

export const NOW = new Date("2026-12-07T12:00:00Z");

const careers = (status: CareersCheck["status"]): CareersCheck => ({
  status,
  provider: status === "no_board" || status === "pending" ? null : "greenhouse",
  boardUrl: null,
  matchedUrl: null,
  firstSeenOpenAt: null,
  closedAt: null,
  checkedAt: "2026-12-07T12:00:00Z",
});

const base = { computedAt: "2026-12-07T12:00:00Z" };

export const GHOST_LOW: GhostRisk = {
  ...base,
  level: "low",
  points: -4,
  careers: careers("found_open"),
  signals: [
    { key: "on_company_board", points: -3, detail: "Live on Acme’s own careers page (Greenhouse)" },
    { key: "posted_recently", points: -1, detail: "Posted 6 days ago" },
    {
      key: "missing_required_salary",
      points: 1,
      detail: "No pay range, which NY usually requires",
    },
  ],
};
export const GHOST_MEDIUM: GhostRisk = {
  ...base,
  level: "medium",
  points: 2,
  careers: careers("no_board"),
  signals: [
    { key: "posted_long_ago", points: 2, detail: "Posted 41 days ago" },
    {
      key: "missing_required_salary",
      points: 1,
      detail: "No pay range, which Colorado usually requires",
    },
    { key: "posted_recently", points: -1, detail: "Marked as updated this week" },
  ],
};
export const GHOST_HIGH: GhostRisk = {
  ...base,
  level: "high",
  points: 9,
  careers: careers("not_found"),
  signals: [
    { key: "not_on_company_board", points: 4, detail: "Not listed on Contoso’s own careers page" },
    { key: "reposted_seen", points: 3, detail: "tl;da has seen this exact post re-listed 3 times" },
    { key: "posted_long_ago", points: 2, detail: "Posted 74 days ago" },
    {
      key: "evergreen_language",
      points: 2,
      detail: "Talent-pool wording: “always looking for great people”",
    },
    { key: "low_company_response", points: 2, detail: "Contoso replied to 6% of tl;da applicants" },
  ],
};
export const GHOST_UNKNOWN: GhostRisk = {
  ...base,
  level: "unknown",
  points: 0,
  careers: careers("no_board"),
  signals: [],
};
export const GHOST_PENDING: GhostRisk = {
  ...base,
  level: "medium",
  points: 2,
  careers: careers("pending"),
  signals: [{ key: "posted_long_ago", points: 2, detail: "Posted 41 days ago" }],
};
export const GHOST_CLOSED: GhostRisk = {
  ...base,
  level: "high",
  points: 6,
  careers: careers("closed"),
  signals: [
    {
      key: "closed_on_company_board",
      points: 6,
      detail: "Removed from Acme’s careers page on 2026-11-20",
    },
  ],
};

const stats = (over: Partial<CompanyStats>): CompanyStats => ({
  companyKey: "acme",
  companyName: "Acme",
  applied: 38,
  heardBack: 9,
  interviews: 4,
  noResponse: 29,
  responseRate: 9 / 38,
  belowThreshold: false,
  locked: false,
  window: "180d",
  ...over,
});
export const STATS_NUMBERS = stats({});
export const STATS_BELOW = stats({
  applied: 0, // the API withholds counts below CROWD.minReports
  heardBack: null,
  interviews: null,
  noResponse: null,
  responseRate: null,
  belowThreshold: true,
});
export const STATS_LOCKED = stats({
  heardBack: null,
  interviews: null,
  noResponse: null,
  responseRate: null,
  locked: true,
});

export const REQUIREMENTS: JobAnalysis["requirements"] = [
  { id: "r1", text: "5+ yrs backend (C# or Go)", kind: "must" },
  { id: "r2", text: "Event-driven / message queues", kind: "must" },
  { id: "r3", text: "Azure or AWS in production", kind: "must" },
  { id: "r4", text: "SQL performance tuning", kind: "must" },
  { id: "r5", text: "Kubernetes", kind: "must" },
  { id: "r6", text: "Healthcare / compliance domain", kind: "nice" },
];

export const MATCHES: ResumeMatch["requirements"] = [
  { id: "r1", met: "yes", evidence: null },
  { id: "r2", met: "yes", evidence: null },
  { id: "r3", met: "yes", evidence: null },
  { id: "r4", met: "partial", evidence: null },
  { id: "r5", met: "no", evidence: null },
  { id: "r6", met: "yes", evidence: null },
];

export const MATCH: ResumeMatch = {
  score: 74,
  verdict: "Good fit. Worth applying.",
  verdictDetail: "You hit 4 of 5 must-haves. The gap is Kubernetes, which they list twice.",
  requirements: MATCHES,
  gaps: ["Kubernetes"],
};

export const FLAGS: JobAnalysis["flags"] = [
  {
    phrase: "Comfortable with ambiguity",
    meaning: "Specs are thin. Expect to define the work yourself.",
    severity: "warn",
  },
  {
    phrase: "Participate in on-call rotation",
    meaning: "Rotation size isn’t stated. Ask how often.",
    severity: "high",
  },
  {
    phrase: "Remote (US)",
    meaning: "Truly remote: no office or travel mentioned. Good sign.",
    severity: "positive",
  },
  { phrase: "Competitive salary", meaning: "No number given.", severity: "info" },
];

export const SALARY_LISTED: JobAnalysis["salary"] = {
  listed: true,
  low: 140000,
  high: 175000,
  currency: "USD",
  period: "year",
  basis: "listed",
  note: "From the post. Excludes equity.",
};
export const SALARY_INFERRED: JobAnalysis["salary"] = {
  listed: false,
  low: 135000,
  high: 160000,
  currency: "USD",
  period: "year",
  basis: "inferred",
  note: "Not listed. Inferred from title, level and remote-US. Treat as a guess.",
};
export const SALARY_UNKNOWN: JobAnalysis["salary"] = {
  listed: false,
  low: null,
  high: null,
  currency: null,
  period: null,
  basis: "unknown",
  note: "No pay range in the post and not enough to infer one.",
};

export const FOLLOW_UPS: FollowUp[] = [
  {
    decodeId: "d1",
    title: "Integrations Engineer",
    company: "Northwind",
    appliedAt: "2026-11-30T12:00:00Z",
    dayMark: 7,
  },
  {
    decodeId: "d2",
    title: "Staff Platform Engineer",
    company: "Contoso",
    appliedAt: "2026-11-16T12:00:00Z",
    dayMark: 21,
  },
  {
    decodeId: "d3",
    title: "Product Engineer",
    company: "Initech",
    appliedAt: "2026-11-30T12:00:00Z",
    dayMark: 7,
  },
  {
    decodeId: "d4",
    title: "UI Engineer",
    company: "Hooli",
    appliedAt: "2026-11-30T12:00:00Z",
    dayMark: 7,
  },
  {
    decodeId: "d5",
    title: "Web Engineer",
    company: "Umbrella",
    appliedAt: "2026-11-30T12:00:00Z",
    dayMark: 7,
  },
];
