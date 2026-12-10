import { vi } from "vitest";
import { z } from "zod";
import {
  ApiErrorSchema,
  AuthResponseSchema,
  CompanyStatsSchema,
  GhostRiskSchema,
  JobAnalysisSchema,
  ResumeMatchSchema,
  UsageSchema,
  resumeHash,
  type DecodeEvent,
  type DecodeRequest,
  type JobAnalysis,
  type ResumeMatch,
} from "@tlda/shared";
import { createApp } from "../../src/index";
import type { Fetcher } from "../../src/careers";
import { REAL_POST } from "../jobs/fixtures";
import { testEnv } from "../helpers/db";
import { mockAts } from "../careers/helpers";

export const T0 = "2026-12-07T10:00:00.000Z";

export const ANALYSIS: JobAnalysis = {
  job: {
    title: "Senior Backend Engineer",
    company: "Northwind Freight",
    location: "Remote (US)",
    usState: null,
    remote: "remote",
    seniority: "senior",
  },
  requirements: [
    { id: "r1", text: "5+ years backend", kind: "must" },
    { id: "r2", text: "Queues and caching", kind: "must" },
    { id: "r3", text: "Routing experience", kind: "nice" },
  ],
  flags: [{ phrase: "on call rotation", meaning: "You carry a pager.", severity: "warn" }],
  salary: {
    listed: true,
    low: 150000,
    high: 185000,
    currency: "USD",
    period: "year",
    basis: "listed",
    note: "Listed in the post.",
  },
  evergreen: { detected: false, phrases: [] },
};

export const MATCH: ResumeMatch = {
  score: 82,
  verdict: "Worth applying. Meets both musts.",
  requirements: [
    { id: "r1", met: "yes", evidence: "7 years of backend" },
    { id: "r2", met: "yes", evidence: "Kafka and Redis" },
    { id: "r3", met: "no", evidence: null },
  ],
  gaps: ["Routing"],
};

export const RESUME_TEXT =
  "Backend engineer. 7 years building services in Go and TypeScript. Zebra-sentinel-91.";

const reply = (data: unknown, inTok = 1500, outTok = 400) =>
  new Response(
    JSON.stringify({
      content: [{ type: "text", text: JSON.stringify(data) }],
      usage: { input_tokens: inTok, output_tokens: outTok },
    }),
    { status: 200 },
  );

export interface ModelMock {
  fetch: typeof fetch;
  calls: { kind: "analyze" | "match"; model: string; url: string }[];
  fail: { match?: boolean; analyze?: boolean };
  matchDelayMs: number;
  /** Replace what the fake model returns (e.g. over-budget or legacy-shaped output). */
  output: { analysis?: unknown; match?: unknown };
}

/** Fake provider: routes by system prompt. Never touches the network. */
export function mockModel(): ModelMock {
  const m: ModelMock = {
    calls: [],
    fail: {},
    matchDelayMs: 0,
    output: {},
    fetch: vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { model: string; system: { text: string }[] };
      const kind = body.system
        .map((b) => b.text)
        .join(" ")
        .includes("decode job postings")
        ? "analyze"
        : "match";
      m.calls.push({ kind, model: body.model, url: String(url) });
      if (kind === "analyze")
        return m.fail.analyze ? reply("not an analysis") : reply(m.output.analysis ?? ANALYSIS);
      if (m.matchDelayMs) await new Promise((r) => setTimeout(r, m.matchDelayMs));
      return m.fail.match
        ? reply({ nope: true }, 800, 100)
        : reply(m.output.match ?? MATCH, 900, 200);
    }) as unknown as typeof fetch,
  };
  return m;
}

export function makeHarness(
  db: D1Database,
  opts: { careersFetch?: Fetcher; inlineMs?: number } = {},
) {
  const model = mockModel();
  const ats = mockAts();
  const app = createApp({
    decode: {
      modelFetch: model.fetch,
      careersFetch: opts.careersFetch ?? ats.fetch,
      careersInlineMs: opts.inlineMs ?? 1_000,
    },
  });
  const env = (over = {}) => testEnv(db, over);
  const request = (path: string, init: RequestInit = {}, over = {}) =>
    app.request(`/v1${path}`, init, env(over));
  async function login(email = "a@example.com", pass = false) {
    const res = await request("/auth/dev", {
      method: "POST",
      body: JSON.stringify({ email, pass }),
      headers: { "content-type": "application/json" },
    });
    return AuthResponseSchema.parse(await res.json());
  }
  const decode = (token: string, body: unknown, over = {}) =>
    request(
      "/decode",
      {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      },
      over,
    );
  return { app, model, ats, request, login, decode };
}

let n = 0;
/** A job request that hashes differently each call. */
export function jobReq(
  over: Partial<DecodeRequest["job"]> = {},
  text?: string,
): DecodeRequest["job"] {
  n++;
  return {
    url: `https://www.linkedin.com/jobs/view/${1000 + n}`,
    source: "linkedin",
    title: "Senior Backend Engineer",
    company: "Northwind Freight",
    text: text ?? `${REAL_POST}\n\nReference number ${n}.`,
    meta: {},
    ...over,
  };
}

export async function resumeReq(text = RESUME_TEXT) {
  return { text, hash: await resumeHash(text) };
}

/* SSE parsing, validated with the shared schemas (DecodeEvent is a type, so the schema lives here). */
const sectionSchemas = {
  job: JobAnalysisSchema.shape.job,
  summary: JobAnalysisSchema.shape.summary,
  requirements: JobAnalysisSchema.shape.requirements,
  flags: JobAnalysisSchema.shape.flags,
  salary: JobAnalysisSchema.shape.salary,
  ghost: GhostRiskSchema,
  company: CompanyStatsSchema,
  match: ResumeMatchSchema,
} as const;

const EventSchema = z.discriminatedUnion("event", [
  z.object({
    event: z.literal("meta"),
    data: z.object({
      decodeId: z.string(),
      cached: z.object({ analysis: z.boolean(), match: z.boolean() }),
      models: z.object({ analysis: z.string(), match: z.string().nullable() }),
    }),
  }),
  z.object({
    event: z.literal("section"),
    data: z.object({
      key: z.enum(Object.keys(sectionSchemas) as [keyof typeof sectionSchemas]),
      data: z.unknown(),
    }),
  }),
  z.object({ event: z.literal("done"), data: z.object({ usage: UsageSchema }) }),
  z.object({ event: z.literal("error"), data: ApiErrorSchema.shape.error }),
]);

export async function readEvents(res: Response): Promise<DecodeEvent[]> {
  const text = await res.text();
  return text
    .split("\n\n")
    .filter((b) => b.trim())
    .map((block) => {
      const ev = /^event: (.+)$/m.exec(block)![1];
      const data = JSON.parse(/^data: (.+)$/m.exec(block)![1]!) as unknown;
      const e = EventSchema.parse({ event: ev, data });
      if (e.event === "section") {
        sectionSchemas[e.data.key].parse(e.data.data);
      }
      return e as DecodeEvent;
    });
}

export const eventNames = (evs: DecodeEvent[]) =>
  evs.map((e) => (e.event === "section" ? `section:${e.data.key}` : e.event));
