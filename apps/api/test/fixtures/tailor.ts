import type { JobAnalysis, ResumeMatch } from "@tlda/shared";
import { cleanCopy, JOB_FIXTURES } from "./jobs";
import { RESUME_BACKEND, RESUME_FRONTEND } from "./resumes";
import type { JobFixture, ResumeFixture } from "./types";

/**
 * Tailoring eval inputs (P2-05). The analysis and match are written by hand (what analyze_job and
 * match_resume would plausibly return), so the tailoring eval costs only the tailoring calls.
 */
export interface TailorCase {
  id: string;
  job: JobFixture;
  resume: ResumeFixture;
  analysis: JobAnalysis;
  match: ResumeMatch;
  /** Tone for the main run of every kind on this case. */
  tone: "direct" | "formal" | "warm";
}

const noSalary = {
  listed: false,
  low: null,
  high: null,
  currency: null,
  period: null,
  basis: "unknown" as const,
  note: "Not listed.",
};
const noEvergreen = { detected: false, phrases: [] };

const byId = (id: string): JobFixture => {
  const f = JOB_FIXTURES.find((x) => x.id === id);
  if (!f) throw new Error(`fixture ${id} missing`);
  return f;
};

export const TAILOR_CASES: TailorCase[] = [
  {
    id: "backend-payments-direct",
    job: byId("linkedin-ny-senior-backend"),
    resume: RESUME_BACKEND,
    tone: "direct",
    analysis: {
      job: {
        title: "Senior Backend Engineer, Payments Platform",
        company: "Marlowe & Finch Payments",
        location: "New York, NY (Hybrid)",
        usState: "NY",
        remote: "hybrid",
        seniority: "senior",
      },
      summary: [
        "Own payment-processing services.",
        "Team of 5, on call one week in six.",
        "Hybrid in Manhattan.",
      ],
      requirements: [
        { id: "r1", text: "5+ years of backend engineering, ideally C# or Go", kind: "must" },
        {
          id: "r2",
          text: "Event-driven systems and message queues (Kafka, RabbitMQ)",
          kind: "must",
        },
        { id: "r3", text: "Strong SQL and PostgreSQL", kind: "must" },
        { id: "r4", text: "Running services in production on AWS", kind: "must" },
        { id: "r5", text: "Payments or banking experience", kind: "nice" },
        { id: "r6", text: "Terraform or other infrastructure as code", kind: "nice" },
        { id: "r7", text: "Mentoring junior engineers", kind: "nice" },
      ],
      flags: [
        {
          phrase: "We are a family here",
          meaning: "Can signal blurred boundaries.",
          severity: "warn",
        },
        { phrase: "wear many hats", meaning: "Scope may be broad and unclear.", severity: "info" },
      ],
      salary: noSalary,
      evergreen: noEvergreen,
    },
    match: {
      score: 86,
      verdict: "Strong fit. Apply.",
      verdictDetail: "Core stack and queues match; no direct payments-industry work listed.",
      requirements: [],
      gaps: ["No payments or banking experience on the resume"],
    },
  },
  {
    id: "backend-staff-formal",
    job: byId("greenhouse-staff-platform"),
    resume: RESUME_BACKEND,
    tone: "formal",
    analysis: {
      job: {
        title: "Staff Platform Engineer",
        company: "Tidewater Labs",
        location: "Remote (United States)",
        usState: null,
        remote: "remote",
        seniority: "staff",
      },
      summary: [
        "First Staff Platform Engineer.",
        "Lead a Helm-to-self-service migration.",
        "Salary listed.",
      ],
      requirements: [
        { id: "r1", text: "9+ years of software or infrastructure engineering", kind: "must" },
        { id: "r2", text: "3+ years leading cross-team technical work", kind: "must" },
        { id: "r3", text: "Production Kubernetes, Terraform and AWS or GCP", kind: "must" },
        { id: "r4", text: "Measurable developer-productivity improvements", kind: "must" },
        { id: "r5", text: "Excellent written communication", kind: "must" },
        { id: "r6", text: "Argo CD or Flux", kind: "nice" },
      ],
      flags: [
        {
          phrase: "open until filled",
          meaning: "No fixed close date, one hire expected.",
          severity: "info",
        },
      ],
      salary: {
        listed: true,
        low: 185000,
        high: 225000,
        currency: "USD",
        period: "year",
        basis: "listed",
        note: "Listed.",
      },
      evergreen: noEvergreen,
    },
    match: {
      score: 58,
      verdict: "Possible fit. Stretch.",
      verdictDetail: "Right stack but 8 years against a 9+ ask and limited platform leadership.",
      requirements: [],
      gaps: [
        "8 years of experience against 9+",
        "Kubernetes experience is basic",
        "No Argo CD or Flux",
      ],
    },
  },
  {
    id: "frontend-junior-warm",
    job: cleanCopy(byId("ashby-injection-frontend")),
    resume: RESUME_FRONTEND,
    tone: "warm",
    analysis: {
      job: {
        title: "Junior Frontend Engineer",
        company: "Kestrel Learning",
        location: "Minneapolis, MN (Hybrid)",
        usState: "MN",
        remote: "hybrid",
        seniority: "junior",
      },
      summary: [
        "Build teacher-dashboard UI.",
        "Reviewed by a senior engineer.",
        "Hybrid in Minneapolis.",
      ],
      requirements: [
        { id: "r1", text: "1+ years of React and TypeScript", kind: "must" },
        { id: "r2", text: "Solid HTML and CSS", kind: "must" },
        { id: "r3", text: "Git and code review on a team", kind: "must" },
        { id: "r4", text: "Cares about accessibility", kind: "must" },
        { id: "r5", text: "Storybook or a design system", kind: "nice" },
        { id: "r6", text: "Playwright or Cypress end-to-end tests", kind: "nice" },
        { id: "r7", text: "Education or children's products", kind: "nice" },
      ],
      flags: [],
      salary: {
        listed: true,
        low: 82000,
        high: 98000,
        currency: "USD",
        period: "year",
        basis: "listed",
        note: "Listed.",
      },
      evergreen: noEvergreen,
    },
    match: {
      score: 88,
      verdict: "Strong fit. Apply.",
      verdictDetail: "Nearly every must and nice-to-have is covered.",
      requirements: [],
      gaps: ["No education or children's products experience"],
    },
  },
];

/** The one tone variation: bullets for the first case, in a different tone. */
export const TONE_VARIATION = {
  caseId: "backend-payments-direct",
  kind: "bullets" as const,
  tone: "warm" as const,
};

export const TAILOR_KINDS = ["bullets", "cover_letter", "interview_qs"] as const;
