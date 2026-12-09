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
import { initialState, type AppState, type AppStore } from "../state/store";
import {
  FLAGS,
  FOLLOW_UPS,
  GHOST_HIGH,
  GHOST_LOW,
  GHOST_PENDING,
  GHOST_UNKNOWN,
  MATCH,
  REQUIREMENTS,
  SALARY_INFERRED,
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

const STATES: Record<string, () => Partial<AppState>> = {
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
      tracker: {
        ...initialState().tracker,
        loaded: true,
        items: [row(0), row(1), row(2), row(3, { statusUpdatedAt: "2026-11-20T12:00:00Z" })],
        nextCursor: "c1",
      },
      followUps: FOLLOW_UPS.slice(0, 1),
    }),
  "tracker-loading": () =>
    base({ screen: "tracker", tracker: { ...initialState().tracker, loading: true } }),
  "tracker-empty": () =>
    base({ screen: "tracker", tracker: { ...initialState().tracker, loaded: true } }),
  "tracker-no-results": () =>
    base({
      screen: "tracker",
      tracker: { ...initialState().tracker, loaded: true, filter: "ghost" },
    }),
  "tracker-loading-more": () =>
    base({
      screen: "tracker",
      tracker: {
        ...initialState().tracker,
        loaded: true,
        items: [row(0), row(1)],
        nextCursor: "c1",
        loadingMore: true,
      },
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

/** Returns true when a `?state=` was applied (the caller then skips the normal start-up). */
export async function applyDevState(app: AppStore, search: string): Promise<boolean> {
  const name = new URLSearchParams(search).get("state");
  const make = name ? STATES[name] : undefined;
  if (!make) return false;
  app.store.setState({ ...initialState(), ...make() });
  return true;
}
