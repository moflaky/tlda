/**
 * Dev-only `?state=<name>` switch: open `chrome-extension://<id>/src/sidepanel/index.html?state=results`
 * in a tab of a `pnpm --filter extension dev` build. It only seeds the store with fixtures (no
 * network, no sign-in) so every screen state can be looked at. Loaded behind `__TLDA_DEV__`, so
 * production builds contain none of this.
 */
import type { DecodeSummary, JobInput, TailorResult } from "@tlda/shared";
import { emptyView, type DecodeView } from "../state/decodeView";
import {
  emptyEntry,
  initialTailor,
  tailorKey,
  type TailorEntry,
  type TailorState,
} from "../state/tailor";
import { DUPLICATE_BANNER, errorUi } from "../state/errors";
import { countStages } from "../state/tracker";
import { initialState, SESSION_ENDED_NOTICE, type AppState, type AppStore } from "../state/store";
import {
  FLAGS,
  FOLLOW_UPS,
  GHOST_HIGH,
  GHOST_LOW,
  GHOST_PENDING,
  GHOST_UNKNOWN,
  MATCH,
  REQUIREMENTS,
  GHOST_MEDIUM,
  SALARY_INFERRED,
  SALARY_LISTED,
  SALARY_UNKNOWN,
  STATS_BELOW,
  STATS_LOCKED,
  STATS_NUMBERS,
} from "../ui/gallery/fixtures";

const JOB: JobInput = {
  url: "https://boards.greenhouse.io/acme/jobs/1",
  source: "greenhouse",
  title: "Senior Backend Engineer",
  company: "Acme Logistics",
  location: "Remote (US)",
  text: "word ".repeat(1140),
  meta: { postedAt: "2026-12-01T00:00:00Z" },
};

const ME = {
  user: {
    id: "u1",
    email: "dev@example.com",
    plan: "free" as const,
    passExpiresAt: null,
    shareOutcomes: true,
    contributor: false,
  },
  usage: { used: 1, limit: 5, period: "2026-12-07", resetsAt: "2026-12-08T00:00:00Z" },
  tailorUsage: null,
  followUpsDue: 2,
};

const PASS_ME = {
  ...ME,
  user: { ...ME.user, plan: "pass" as const, passExpiresAt: "2027-01-17T00:00:00Z" },
  usage: { ...ME.usage, used: 40, limit: 40 },
  tailorUsage: { ...ME.usage, used: 0, limit: 15 },
};

const RESUME = {
  text: "Software Engineer II ...",
  hash: "0".repeat(64),
  fileName: "Jordan_Lee_Resume.pdf",
  updatedAt: "2026-12-07T12:00:00Z",
  title: "Software Engineer II",
  yearsExperience: 4.5,
  skills: ["C#", "ASP.NET Core", "Azure Functions", "SQL Server", "MongoDB"],
};

const full = (over: Partial<DecodeView> = {}): DecodeView => ({
  ...emptyView(JOB, true),
  id: "d1",
  cached: { analysis: false, match: false },
  job: {
    title: JOB.title,
    company: JOB.company ?? null,
    location: JOB.location ?? null,
    usState: null,
    remote: "remote",
    seniority: "senior",
  },
  requirements: REQUIREMENTS,
  flags: FLAGS,
  salary: SALARY_INFERRED,
  ghost: GHOST_LOW,
  company_stats: STATS_NUMBERS,
  match: MATCH,
  done: true,
  ...over,
});

const row = (i: number, over: Partial<DecodeSummary> = {}): DecodeSummary => ({
  id: `t${i}`,
  title: ["Integrations Engineer", "Staff Platform Engineer", "Backend Engineer"][i % 3]!,
  company: ["Northwind", "Contoso", "Fabrikam"][i % 3]!,
  score: i % 2 ? 78 : null,
  ghostLevel: i === 1 ? "high" : "low",
  hasHighFlag: false,
  status: i === 0 ? "applied" : "saved",
  statusUpdatedAt: "2026-12-05T12:00:00Z",
  createdAt: "2026-12-04T12:00:00Z",
  ...over,
});

/** A tracker state: counts always come from the full list, whatever the view shows. */
const trackerOf = (
  items: DecodeSummary[],
  over: Partial<AppState["tracker"]> = {},
  all: DecodeSummary[] = items,
): AppState["tracker"] => ({
  ...initialState().tracker,
  loaded: true,
  items,
  counts: countStages(all),
  ...over,
});

/** The mockup's list: a follow-up nudge, ghost signals, every score tone, no-resume dash. */
const TRACKER_ROWS: DecodeSummary[] = [
  row(10, {
    id: "tr1",
    title: "Software Engineer 2 (Full Stack)",
    company: "Datadog",
    location: "New York, NY",
    score: 72,
    status: "applied",
    statusUpdatedAt: "2026-11-28T12:00:00Z",
  }),
  row(11, {
    id: "tr2",
    title: "Senior C#/.NET Engineer",
    company: "Rokt",
    score: 78,
    status: "applied",
    ghostLevel: "medium",
    statusUpdatedAt: "2026-12-07T12:00:00Z",
  }),
  row(12, {
    id: "tr3",
    title: "Software Engineer – Agentic AI",
    company: "Glocomms",
    location: "San Francisco County, CA",
    score: 81,
    status: "saved",
    statusUpdatedAt: "2026-12-08T12:00:00Z",
  }),
  row(13, {
    id: "tr4",
    title: "Staff Engineer – AI Engineering",
    company: "GE Vernova",
    score: 54,
    status: "interviewing",
    statusUpdatedAt: "2026-12-05T12:00:00Z",
  }),
  row(14, {
    id: "tr5",
    title: "Software Development Engineer II",
    company: "Amazon",
    score: null,
    status: "withdrawn",
    ghostLevel: "high",
    statusUpdatedAt: "2026-12-03T12:00:00Z",
  }),
  row(15, {
    id: "tr6",
    title: "Backend Engineer, Payments",
    company: "Stripe",
    score: 66,
    status: "offer",
    statusUpdatedAt: "2026-12-02T12:00:00Z",
  }),
  row(16, {
    id: "tr7",
    title: "Platform Engineer",
    company: "Fabrikam",
    score: 40,
    status: "rejected",
    statusUpdatedAt: "2026-12-01T12:00:00Z",
  }),
  row(17, {
    id: "tr8",
    title: "Integrations Engineer",
    company: "Northwind",
    score: 70,
    status: "no_response",
    statusUpdatedAt: "2026-11-20T12:00:00Z",
  }),
];
const TRACKER_DUE = [
  {
    ...FOLLOW_UPS[0]!,
    decodeId: "tr1",
    title: "Software Engineer 2 (Full Stack)",
    company: "Datadog",
  },
];

const base = (over: Partial<AppState>): Partial<AppState> => ({
  ready: true,
  auth: { signedIn: true, signingIn: false, error: null },
  me: ME,
  resume: RESUME,
  ...over,
});

const TAILOR_BULLETS: TailorResult = {
  kind: "bullets",
  bullets: [
    {
      original: "Built order-tracking services in C# on Azure Functions.",
      rewritten:
        "Built order-tracking services in C# on Azure Functions, serving [X] requests a day for a team of [TEAM].",
      highlights: ["order-tracking", "Azure Functions"],
    },
    {
      original: "Moved a legacy batch job onto a queue.",
      rewritten: "Moved a legacy batch job onto a message queue, cutting run time by [N]%.",
      highlights: ["message queue"],
    },
  ],
};
const TAILOR_LETTER: TailorResult = {
  kind: "cover_letter",
  letter: [
    "Dear Acme Logistics team,",
    "I build shipment-tracking services on Azure Functions and SQL Server, which is the core of this role.",
    "The gap I would close first is Kafka: I have run queues in production and would ramp up quickly.",
    "Thank you for reading.",
  ].join("\n\n"),
};
const TAILOR_QS: TailorResult = {
  kind: "interview_qs",
  questions: [
    {
      question: "Tell us about a service you moved onto a queue.",
      why: "The post asks for event-driven experience.",
    },
    {
      question: "How have you handled an on-call week?",
      why: "The post mentions an on-call rotation.",
    },
  ],
};

/** A screen 7 state: Pass, resume saved, one entry for the open kind + tone. */
const tailorState = (
  kind: TailorState["kind"],
  entry: Partial<TailorEntry>,
  extra: Partial<TailorState> = {},
): Partial<AppState> =>
  base({
    screen: "tailor",
    me: PASS_ME,
    decode: full(),
    tailor: {
      ...initialTailor(),
      decodeId: "d1",
      kind,
      entries: { [tailorKey(kind, "direct")]: { ...emptyEntry(), ...entry } },
      ...extra,
    },
  });

const LONG_COMPANY = "Northwind Distributed Systems Group Inc."; // 40 characters
const UNBROKEN_COMPANY = "Northwindddddddddddddddddddddddddddddddd".slice(0, 40); // 40, no spaces to wrap at

/** 15 requirements (10 must, 5 nice), the longest of them a full sentence, and a match for each. */
const MANY_REQUIREMENTS = Array.from({ length: 15 }, (_, i) => ({
  id: `r${i + 1}`,
  text:
    i === 2
      ? "Five or more years designing, building and operating distributed backend services in production, including on-call ownership, capacity planning, incident reviews and cross-team API design"
      : i === 5
        ? "Supercalifragilisticexpialidocious-infrastructure-as-code-experience-with-Terraform-or-Pulumi"
        : `Requirement number ${i + 1}: ${["C# or Go", "message queues", "Azure or AWS", "SQL tuning", "Kubernetes"][i % 5]}`,
  kind: i < 10 ? ("must" as const) : ("nice" as const),
}));
const MANY_MATCHES = MANY_REQUIREMENTS.map((r, i) => ({
  id: r.id,
  met: (["yes", "partial", "no"] as const)[i % 3]!,
  evidence: null,
}));

const longSalary = (note: string) => ({
  ...SALARY_LISTED,
  low: 1_250_000,
  high: 1_875_000,
  currency: "USD",
  note,
});

/** Banner-kind codes from the DESIGN.md error map, one state each (`job-banner-<code>`). */
const BANNER_CODES = [
  "account_flagged",
  "not_a_job",
  "job_too_long",
  "rate_limited",
  "service_paused",
  "model_error",
  "invalid_request",
  "not_found",
] as const;
const bannerStates = (): Record<string, () => Partial<AppState>> => {
  const out: Record<string, () => Partial<AppState>> = {};
  for (const code of BANNER_CODES) {
    const ui = errorUi(code);
    const message = ui.kind === "banner" ? ui.message : "";
    out[`job-banner-${code}`] = () => base({ screen: "job", job: JOB, banner: { code, message } });
  }
  // duplicate: ignored while this panel streams; from a panel with no decode of its own it shows this.
  out["job-banner-duplicate"] = () =>
    base({ screen: "job", job: JOB, banner: { code: "duplicate", message: DUPLICATE_BANNER } });
  return out;
};

const STATES: Record<string, () => Partial<AppState>> = {
  ...bannerStates(),
  "welcome-session-expired": () => ({
    ready: true,
    screen: "welcome",
    notice: SESSION_ENDED_NOTICE,
  }),
  "resume-too-large": () =>
    base({
      screen: "resume",
      resume: null,
      resumeUi: {
        ...initialState().resumeUi,
        error: "That file is over 2 MB. Try a smaller one or paste the text.",
      },
    }),
  "job-offline": () => base({ screen: "job", job: JOB, offline: true }),
  "job-offline-decoded": () =>
    base({ screen: "job", job: JOB, alreadyDecodedId: "d1", offline: true }),
  "job-long": () =>
    base({
      screen: "job",
      job: {
        ...JOB,
        title: "Principal Distributed Systems Reliability Engineer, Payments Infrastructure",
        company: LONG_COMPANY,
        location: "Hybrid: Seattle, Washington or Remote within the Pacific Time zone",
      },
    }),
  "job-followups-4": () =>
    base({
      screen: "job",
      job: JOB,
      followUps: [...FOLLOW_UPS, { ...FOLLOW_UPS[0]!, decodeId: "d9", company: LONG_COMPANY }],
    }),
  "results-no-flags": () => base({ screen: "results", decode: full({ flags: [] }) }),
  // Only good news: "None to watch" is a plain row, like "None found. Nice.".
  "results-none-to-watch": () =>
    base({
      screen: "results",
      decode: full({
        flags: [
          {
            phrase: "Remote-first",
            meaning: "The team works remotely by default.",
            severity: "positive",
          },
        ],
      }),
    }),
  "results-15-requirements": () =>
    base({
      screen: "results",
      decode: full({
        requirements: MANY_REQUIREMENTS,
        match: { ...MATCH, requirements: MANY_MATCHES, gaps: ["Kubernetes", "SQL tuning"] },
      }),
    }),
  "results-15-requirements-no-resume": () =>
    base({
      screen: "results",
      resume: null,
      decode: full({ requirements: MANY_REQUIREMENTS, match: null, hasResume: false }),
    }),
  "results-long-unbroken-name": () =>
    base({
      screen: "results",
      decode: full({
        company: UNBROKEN_COMPANY,
        job: { ...full().job!, company: UNBROKEN_COMPANY },
      }),
    }),
  "results-long-flags": () =>
    base({
      screen: "results",
      decode: full({
        flags: [
          {
            phrase:
              "Must be comfortable operating independently in a fast-paced, ambiguous, high-growth environment",
            meaning:
              "Specs are thin and priorities change often. Expect to define the work yourself, and ask how success is measured in the first ninety days.",
            severity: "warn",
          },
          ...FLAGS.slice(1),
        ],
      }),
    }),
  "results-salary-listed": () =>
    base({ screen: "results", decode: full({ salary: SALARY_LISTED }) }),
  "results-salary-none": () =>
    base({ screen: "results", decode: full({ salary: SALARY_UNKNOWN }) }),
  "results-salary-long": () =>
    base({
      screen: "results",
      decode: full({
        salary: longSalary(
          "From the post: USD 1,250,000 to 1,875,000 a year, plus a sign-on bonus, annual bonus target and equity that vests over four years with a one-year cliff.",
        ),
      }),
    }),
  "results-ghost-medium": () => base({ screen: "results", decode: full({ ghost: GHOST_MEDIUM }) }),
  "results-pass": () => base({ screen: "results", me: PASS_ME, decode: full() }),
  "results-everything-long": () =>
    base({
      screen: "results",
      decode: full({
        company: UNBROKEN_COMPANY,
        job: { ...full().job!, company: UNBROKEN_COMPANY },
        requirements: MANY_REQUIREMENTS,
        match: { ...MATCH, requirements: MANY_MATCHES, gaps: ["Kubernetes"] },
        flags: [],
        salary: longSalary("Listed in the post."),
      }),
    }),
  "tracker-undo": () =>
    base({
      screen: "tracker",
      tracker: trackerOf(TRACKER_ROWS.slice(0, 3), {}, TRACKER_ROWS.slice(0, 4)),
      pendingDelete: { userId: "u1", item: TRACKER_ROWS[3]!, index: 3 },
    }),
  "tracker-error": () =>
    base({
      screen: "tracker",
      tracker: trackerOf(TRACKER_ROWS.slice(0, 2), {
        error: "Couldn’t reach tl;da. Check your connection and try again.",
      }),
    }),
  "tracker-pass": () =>
    base({ screen: "tracker", me: PASS_ME, tracker: trackerOf(TRACKER_ROWS.slice(0, 4)) }),
  "tracker-long": () => {
    // Worst case for a row: long title, 40-char company, a long status word plus a signal, no spaces to break at.
    const items = [
      row(0, {
        title: "Principal Distributed Systems Reliability Engineer, Payments Infrastructure",
        company: LONG_COMPANY,
        ghostLevel: "high",
        status: "interviewing",
      }),
      row(1, { company: UNBROKEN_COMPANY, status: "no_response", ghostLevel: "medium", score: 55 }),
      row(2, {
        company: null,
        title: "Staff Engineer",
        status: "interviewing",
        ghostLevel: "high",
      }),
      row(3, { title: "Principal".repeat(12), status: "applied", score: 91 }),
    ].map((r, n) => ({ ...r, id: `tl${n}` }));
    return base({
      screen: "tracker",
      tracker: trackerOf(items),
      followUps: [
        { ...FOLLOW_UPS[0]!, decodeId: "tl3", title: "Principal Engineer", company: "Fabrikam" },
      ],
    });
  },
  "tracker-filtered": () =>
    base({
      screen: "tracker",
      tracker: trackerOf(
        TRACKER_ROWS.filter((r) => r.status === "applied" && (r.score ?? 0) >= 70),
        { stage: "applied", extras: ["fit"] },
        TRACKER_ROWS,
      ),
    }),
  "tracker-search": () =>
    base({
      screen: "tracker",
      tracker: trackerOf([], { q: "zzz" }, TRACKER_ROWS),
    }),
  "pass-opening": () =>
    base({
      screen: "pass",
      gate: { code: "get_pass", headline: "generic" },
      checkout: { status: "opening", error: null },
    }),
  "pass-waiting": () =>
    base({
      screen: "pass",
      gate: { code: "get_pass", headline: "generic" },
      checkout: { status: "waiting", error: null },
    }),
  "pass-timeout": () =>
    base({
      screen: "pass",
      gate: { code: "get_pass", headline: "generic" },
      checkout: { status: "timeout", error: null },
    }),
  "pass-error": () =>
    base({
      screen: "pass",
      gate: { code: "get_pass", headline: "generic" },
      checkout: { status: "error", error: "Couldn’t open checkout. Try again in a moment." },
    }),
  "settings-sharing-error": () =>
    base({
      screen: "settings",
      sharing: { saving: false, error: "Couldn’t save that. Try again." },
    }),
  "settings-delete-error": () =>
    base({
      screen: "settings",
      account: {
        deleting: false,
        deleteError: "Couldn’t delete your account. Nothing was removed. Try again.",
        exporting: false,
        exportError: null,
      },
    }),

  welcome: () => ({ ready: true, screen: "welcome" }),
  "welcome-signing-in": () => ({
    ready: true,
    screen: "welcome",
    auth: { signedIn: false, signingIn: true, error: null },
  }),
  "welcome-error": () => ({
    ready: true,
    screen: "welcome",
    auth: { signedIn: false, signingIn: false, error: "Couldn't sign in. Is the API running?" },
  }),
  resume: () => base({ screen: "resume", resume: null }),
  "resume-drag": () =>
    base({
      screen: "resume",
      resume: null,
      resumeUi: { ...initialState().resumeUi, dragOver: true },
    }),
  "resume-parsing": () =>
    base({
      screen: "resume",
      resume: null,
      resumeUi: { ...initialState().resumeUi, parsing: true },
    }),
  "resume-error": () =>
    base({
      screen: "resume",
      resume: null,
      resumeUi: {
        ...initialState().resumeUi,
        error: "Couldn't read that file. Try a PDF or paste the text.",
      },
    }),
  "resume-paste": () =>
    base({
      screen: "resume",
      resume: null,
      resumeUi: { ...initialState().resumeUi, mode: "paste" },
    }),
  confirm: () => base({ screen: "confirm" }),
  "confirm-empty": () =>
    base({
      screen: "confirm",
      resume: { ...RESUME, title: null, yearsExperience: null, skills: [] },
    }),
  job: () => base({ screen: "job", job: JOB, jobChecked: true }),
  "job-no-resume": () => base({ screen: "job", job: JOB, resume: null, resumeSkipped: true }),
  "job-none": () => base({ screen: "job", job: null, jobChecked: true, recent: [row(0), row(1)] }),
  // Recent decodes with titles and companies that cannot wrap: each row truncates, never spills.
  "job-none-long": () =>
    base({
      screen: "job",
      job: null,
      jobChecked: true,
      recent: [
        row(0, { title: "Senior".padEnd(90, "r"), company: UNBROKEN_COMPANY }),
        row(1, {
          title: "Principal Distributed Systems Reliability Engineer, Payments Infrastructure",
        }),
      ],
    }),
  "job-decoded": () => base({ screen: "job", job: JOB, alreadyDecodedId: "d1" }),
  "job-banner": () =>
    base({
      screen: "job",
      job: JOB,
      banner: { code: "not_a_job", message: "This doesn't look like a job post." },
    }),
  "job-followups": () => base({ screen: "job", job: JOB, followUps: FOLLOW_UPS }),
  "job-pass": () =>
    base({
      screen: "job",
      job: JOB,
      me: {
        ...ME,
        user: { ...ME.user, plan: "pass", passExpiresAt: "2027-01-17T00:00:00Z" },
        usage: { ...ME.usage, limit: 40 },
      },
    }),
  decoding: () =>
    base({ screen: "decoding", decoding: true, decode: { ...emptyView(JOB, true), id: "d1" } }),
  "decoding-partial": () =>
    base({
      screen: "decoding",
      decoding: true,
      decode: { ...emptyView(JOB, true), id: "d1", requirements: REQUIREMENTS },
    }),
  results: () => base({ screen: "results", decode: full() }),
  "results-low-fit-ghost": () =>
    base({
      screen: "results",
      decode: full({
        match: { ...MATCH, score: 31, verdict: "Skip unless you know someone." },
        ghost: GHOST_HIGH,
      }),
    }),
  "results-long-name": () =>
    base({
      screen: "results",
      decode: full({
        company: "Northwind Distributed Systems Group Inc.",
        job: { ...full().job!, company: "Northwind Distributed Systems Group Inc." },
      }),
    }),
  "decoding-gists": () =>
    base({
      screen: "decoding",
      decoding: true,
      decode: {
        ...emptyView(JOB, true),
        id: "d1",
        requirements: REQUIREMENTS,
        flags: FLAGS,
        salary: SALARY_INFERRED,
        done: false,
      },
    }),
  "results-no-resume": () =>
    base({ screen: "results", resume: null, decode: full({ match: null, hasResume: false }) }),
  "results-ghost-pending": () =>
    base({ screen: "results", decode: full({ ghost: GHOST_PENDING, match: null, done: false }) }),
  "results-ghost-high": () => base({ screen: "results", decode: full({ ghost: GHOST_HIGH }) }),
  "results-ghost-unknown": () =>
    base({ screen: "results", decode: full({ ghost: GHOST_UNKNOWN }) }),
  "results-stats-locked": () =>
    base({ screen: "results", decode: full({ company_stats: STATS_LOCKED }) }),
  "results-stats-below": () =>
    base({ screen: "results", decode: full({ company_stats: STATS_BELOW }) }),
  "results-applied": () =>
    base({
      screen: "results",
      decode: full({ status: "applied", statusUpdatedAt: "2026-12-04T12:00:00Z" }),
    }),
  "results-example": () => base({ screen: "results", decode: full({ example: true }) }),
  "results-match-pending": () =>
    base({ screen: "results", decode: full({ match: null, done: false }) }),
  tracker: () =>
    base({
      screen: "tracker",
      tracker: trackerOf(TRACKER_ROWS, { nextCursor: "c1" }),
      followUps: TRACKER_DUE,
    }),
  "tracker-loading": () =>
    base({ screen: "tracker", tracker: { ...initialState().tracker, loading: true } }),
  "tracker-empty": () =>
    base({ screen: "tracker", tracker: { ...initialState().tracker, loaded: true } }),
  "tracker-no-results": () =>
    base({
      screen: "tracker",
      tracker: trackerOf([], { stage: "saved", extras: ["ghost"] }, TRACKER_ROWS),
    }),
  "tracker-loading-more": () =>
    base({
      screen: "tracker",
      tracker: trackerOf(
        TRACKER_ROWS.slice(0, 2),
        { nextCursor: "c1", loadingMore: true },
        TRACKER_ROWS,
      ),
    }),
  settings: () => base({ screen: "settings" }),
  "pass-quota": () =>
    base({
      screen: "pass",
      gate: { code: "quota_exceeded", headline: "quota", resetsAt: "2026-12-08T00:00:00Z" },
    }),
  "pass-generic": () =>
    base({ screen: "pass", gate: { code: "get_pass", headline: "generic", from: "export" } }),
  "pass-success": () =>
    base({
      screen: "pass",
      gate: { code: "get_pass", headline: "generic" },
      checkout: { status: "paid", error: null },
      me: PASS_ME,
    }),
  "pass-fair-use": () =>
    base({
      screen: "pass",
      gate: { code: "quota_exceeded", headline: "quota", resetsAt: "2026-12-08T00:00:00Z" },
      me: PASS_ME,
    }),
  tailor: () => tailorState("bullets", { result: TAILOR_BULLETS }),
  "tailor-loading": () => tailorState("bullets", { loading: true }),
  "tailor-regenerating": () => tailorState("bullets", { result: TAILOR_BULLETS, regenerating: 0 }),
  "tailor-empty": () => tailorState("bullets", { result: { kind: "bullets", bullets: [] } }),
  "tailor-letter": () => tailorState("cover_letter", { result: TAILOR_LETTER }),
  "tailor-questions": () => tailorState("interview_qs", { result: TAILOR_QS }),
  "tailor-quota": () =>
    tailorState("bullets", {
      result: TAILOR_BULLETS,
      error: { kind: "quota", resetsAt: "2026-12-08T00:00:00Z" },
    }),
  "tailor-busy": () => tailorState("bullets", { error: { kind: "busy" } }),
  "tailor-error": () =>
    tailorState("bullets", {
      error: { kind: "failed", message: "tl;da is having trouble right now. Nothing was charged." },
    }),
  "tailor-resume-off": () => tailorState("bullets", { error: { kind: "resume" } }),
  "tailor-resume-long": () => tailorState("bullets", { error: { kind: "resume_long" } }),
  "tailor-toast": () => tailorState("bullets", { result: TAILOR_BULLETS }, { toast: true }),
  "settings-pass": () => base({ screen: "settings", me: PASS_ME }),
  "pass-plan": () => base({ screen: "pass", gate: { code: "plan_required", headline: "tailor" } }),
  paused: () =>
    base({
      screen: "paused",
      gate: { code: "free_paused", headline: "paused", resetsAt: "2026-12-08T00:00:00Z" },
    }),
};

export const DEV_STATE_NAMES = Object.keys(STATES);
// The states audit (e2e/specs/states.spec.ts) reads the list from the page instead of importing this file.
(globalThis as { __TLDA_STATES__?: string[] }).__TLDA_STATES__ = DEV_STATE_NAMES;

/** Returns true when a `?state=` was applied (the caller then skips the normal start-up). */
export async function applyDevState(app: AppStore, search: string): Promise<boolean> {
  const params = new URLSearchParams(search);
  // ?theme=dark|light pins the theme for screenshots and the audits; anything else follows the system.
  const theme = params.get("theme");
  if (theme === "dark" || theme === "light")
    document.documentElement.setAttribute("data-theme", theme);
  const name = params.get("state");
  const make = name ? STATES[name] : undefined;
  if (!make) return false;
  app.store.setState({ ...initialState(), ...make() });
  return true;
}
