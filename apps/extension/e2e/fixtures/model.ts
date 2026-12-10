/**
 * Canned model replies (Anthropic /v1/messages shape) for the mock provider. The Worker's own
 * Zod schemas validate them, so a drift in the contract fails the run instead of passing silently.
 */

export interface Usage {
  input_tokens: number;
  output_tokens: number;
}

export type Kind = "analyze" | "match" | "tailor";

/** Free tests keep costs tiny; the breaker flow asks for a heavy analysis (see mock.ts). */
export const USAGE: Record<Kind, Usage> = {
  analyze: { input_tokens: 1500, output_tokens: 400 },
  match: { input_tokens: 900, output_tokens: 200 },
  tailor: { input_tokens: 1800, output_tokens: 500 },
};

/** 120k output tokens on haiku = 60,000 micros: above FREE_DAILY_BUDGET_MICROS=50000 in one call. */
export const HEAVY_USAGE: Record<Kind, Usage> = {
  tailor: USAGE.tailor,
  analyze: { input_tokens: 1500, output_tokens: 120_000 },
  match: USAGE.match,
};

export function kindOf(system: string): Kind {
  if (system.includes("tailor their application")) return "tailor";
  return system.includes("decode job postings") ? "analyze" : "match";
}

/**
 * Tailoring reply (P2-05 prompts). Bullet `original`s are verbatim lines of the e2e resume
 * (support/panel.ts RESUME_TEXT) so the API's anchoring keeps them, and `rewritten` adds no
 * number the resume lacks, so the invented-number guard keeps them too.
 */
export function tailorFor(system: string) {
  if (system.includes('"kind":"cover_letter"')) {
    return { kind: "cover_letter", letter: "Hello, I would like to apply for this role." };
  }
  if (system.includes('"kind":"interview_qs"')) {
    return {
      kind: "interview_qs",
      questions: [
        { question: "How do you run a service on call?", why: "The post mentions on call." },
      ],
    };
  }
  return {
    kind: "bullets",
    bullets: [
      {
        original: "Led a team of five engineers.",
        rewritten: "Led a team of five engineers who ran the services other teams depend on.",
        highlights: ["services other teams depend on"],
      },
      {
        original: "7 years of experience building web platforms.",
        rewritten: "7 years of experience building and running web platforms in production.",
        highlights: ["running web platforms"],
      },
    ],
  };
}

function field(user: string, name: string): string {
  const m = new RegExp(`^${name}: (.*)$`, "m").exec(user);
  return (m?.[1] ?? "").trim();
}

const US_STATE = /,\s*([A-Z]{2})\b/;

export function analysisFor(user: string) {
  const location = field(user, "Location");
  const state = US_STATE.exec(location)?.[1] ?? null;
  return {
    job: {
      title: field(user, "Title") || "Software Engineer",
      company: field(user, "Company") || null,
      location: location || null,
      usState: state,
      remote: /remote/i.test(location) ? "remote" : "unknown",
      seniority: /senior|staff/i.test(field(user, "Title")) ? "senior" : "mid",
    },
    summary: [
      "Build and run backend services that other teams depend on.",
      "Small team, weekly releases, one week in six on call.",
      "Level means owning a service end to end.",
    ],
    requirements: [
      { id: "r1", text: "4+ years of professional experience", kind: "must" },
      { id: "r2", text: "Strong SQL skills", kind: "must" },
      { id: "r3", text: "Queues and caching experience", kind: "must" },
      { id: "r4", text: "Mentoring other engineers", kind: "nice" },
    ],
    flags: [
      { phrase: "one week in six", meaning: "You carry the pager regularly.", severity: "warn" },
    ],
    salary: {
      listed: false,
      low: null,
      high: null,
      currency: null,
      period: null,
      basis: "unknown",
      note: "No pay range in the post.",
    },
    evergreen: { detected: false, phrases: [] },
  };
}

export const MATCH = {
  score: 78,
  verdict: "Good fit. Worth applying.",
  verdictDetail: "3 of 3 musts met. Biggest gap: mentoring.",
  requirements: [
    { id: "r1", met: "yes", evidence: "7 years of experience" },
    { id: "r2", met: "yes", evidence: "PostgreSQL and SQL Server" },
    { id: "r3", met: "partial", evidence: "Redis in one project" },
    { id: "r4", met: "no", evidence: null },
  ],
  gaps: ["Mentoring"],
};

export function messageBody(data: unknown, usage: Usage) {
  return {
    id: "msg_e2e",
    type: "message",
    role: "assistant",
    content: [{ type: "text", text: JSON.stringify(data) }],
    usage,
  };
}
