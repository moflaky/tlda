import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import * as S from "../src";

const iso = "2026-12-07T12:00:00.000Z";
const hash = "a".repeat(64);
const job = {
  title: "Eng",
  company: "Acme",
  location: "NYC",
  usState: "NY",
  remote: "hybrid",
  seniority: "senior",
};
const salary = {
  listed: true,
  low: 100,
  high: 200,
  currency: "USD",
  period: "year",
  basis: "listed",
  note: "",
};
const analysis = {
  job,
  summary: ["a", "b", "c"],
  requirements: [{ id: "r1", text: "TS", kind: "must" }],
  flags: [{ phrase: "rockstar", meaning: "hype", severity: "warn" }],
  salary,
  evergreen: { detected: false, phrases: [] },
};
const careers = {
  status: "found_open",
  provider: "greenhouse",
  boardUrl: "https://boards.greenhouse.io/acme",
  matchedUrl: null,
  firstSeenOpenAt: null,
  closedAt: null,
  checkedAt: iso,
};
const ghost = {
  level: "low",
  points: -40,
  signals: [{ key: "on_company_board", points: -30, detail: "x" }],
  careers,
  computedAt: iso,
};
const stats = {
  companyKey: "acme",
  companyName: "Acme",
  applied: 10,
  heardBack: 2,
  interviews: 1,
  noResponse: 8,
  responseRate: 0.2,
  belowThreshold: false,
  locked: false,
  window: "180d",
};
const match = {
  score: 80,
  verdict: "Good",
  verdictDetail: "ok",
  requirements: [{ id: "r1", met: "yes", evidence: null }],
  gaps: [],
};
const jobInput = {
  url: "https://example.com/j/1",
  source: "greenhouse",
  title: "Eng",
  text: "body",
};
const user = {
  id: "u1",
  email: "a@b.co",
  plan: "free",
  passExpiresAt: null,
  shareOutcomes: true,
  contributor: false,
};
const usage = { used: 1, limit: 5, period: "2026-12-07", resetsAt: iso };
const resume = { text: "cv", hash };
const decodeResult = {
  id: "d1",
  jobUrl: "https://example.com/j/1",
  source: "lever",
  analysis,
  match: null,
  ghost,
  companyStats: null,
  status: "saved",
  models: { analysis: "claude-haiku-5-5", match: null },
  cached: { analysis: false, match: false },
  createdAt: iso,
};

// [name, schema, valid, invalid]
const cases: Array<[string, ZodType, unknown, unknown]> = [
  ["JobSource", S.JobSourceSchema, "lever", "monster"],
  ["UpdateMeRequest", S.UpdateMeRequestSchema, { shareOutcomes: false }, { shareOutcomes: "no" }],
  [
    "JobPageMeta",
    S.JobPageMetaSchema,
    { postedAt: iso, applyUrl: "https://x.com" },
    { applyUrl: "not a url" },
  ],
  ["JobInput", S.JobInputSchema, jobInput, { ...jobInput, text: "" }],
  ["ResumeInput", S.ResumeInputSchema, resume, { ...resume, hash: "XYZ" }],
  [
    "DecodeRequest",
    S.DecodeRequestSchema,
    { job: jobInput, resume },
    { job: { ...jobInput, url: "nope" } },
  ],
  ["JobAnalysis", S.JobAnalysisSchema, analysis, { ...analysis, summary: ["a", "b"] }],
  ["ResumeMatch", S.ResumeMatchSchema, match, { ...match, score: 101 }],
  ["AtsProvider", S.AtsProviderSchema, "ashby", "workday"],
  ["CareersCheck", S.CareersCheckSchema, careers, { ...careers, status: "maybe" }],
  ["GhostSignalKey", S.GhostSignalKeySchema, "long_open", "fake_job"],
  [
    "GhostSignal",
    S.GhostSignalSchema,
    ghost.signals[0],
    { key: "long_open", points: 1.5, detail: "x" },
  ],
  ["GhostRisk", S.GhostRiskSchema, ghost, { ...ghost, level: "fake" }],
  ["ApplicationStatus", S.ApplicationStatusSchema, "offer", "ghosted"],
  [
    "SetStatusRequest",
    S.SetStatusRequestSchema,
    { status: "applied", via: "copy_toast" },
    { status: "nope" },
  ],
  ["CompanyStats", S.CompanyStatsSchema, stats, { ...stats, window: "90d" }],
  [
    "FollowUp",
    S.FollowUpSchema,
    { decodeId: "d", title: "t", company: null, appliedAt: iso, dayMark: 7 },
    { decodeId: "d", title: "t", company: null, appliedAt: iso, dayMark: 8 },
  ],
  ["DecodeResult", S.DecodeResultSchema, decodeResult, { ...decodeResult, jobUrl: "bad" }],
  [
    "DecodeSummary",
    S.DecodeSummarySchema,
    {
      id: "d",
      title: "t",
      company: null,
      score: null,
      ghostLevel: "unknown",
      hasHighFlag: false,
      status: "saved",
      statusUpdatedAt: iso,
      createdAt: iso,
    },
    { id: "d" },
  ],
  ["TailorKind", S.TailorKindSchema, "bullets", "poem"],
  ["Tone", S.ToneSchema, "warm", "angry"],
  [
    "TailorRequest",
    S.TailorRequestSchema,
    { kind: "cover_letter", resume },
    { kind: "bullets", resume: { text: "", hash } },
  ],
  [
    "TailorResult",
    S.TailorResultSchema,
    { kind: "cover_letter", letter: "Hi" },
    { kind: "cover_letter", letter: "x".repeat(3_001) },
  ],
  ["Plan", S.PlanSchema, "pass", "enterprise"],
  ["User", S.UserSchema, user, { ...user, email: "nope" }],
  ["Usage", S.UsageSchema, usage, { ...usage, used: 1.5 }],
  [
    "MeResponse",
    S.MeResponseSchema,
    { user, usage, tailorUsage: null, followUpsDue: 0 },
    { user, usage, followUpsDue: 0 },
  ],
  [
    "AuthResponse",
    S.AuthResponseSchema,
    { accessToken: "a", refreshToken: "r", user },
    { accessToken: "a", user },
  ],
  ["ErrorCode", S.ErrorCodeSchema, "quota_exceeded", "teapot"],
  [
    "ApiError",
    S.ApiErrorSchema,
    { error: { code: "not_a_job", message: "m" } },
    { error: { code: "x", message: "m" } },
  ],
];

describe("schemas round-trip", () => {
  it("covers every exported *Schema", () => {
    const exported = Object.keys(S)
      .filter((k) => k.endsWith("Schema"))
      .sort();
    expect(cases.map(([n]) => `${n}Schema`).sort()).toEqual(exported);
  });

  it.each(cases)("%s: valid parses and re-parses identically", (_n, schema, valid) => {
    const first = schema.parse(valid);
    expect(schema.parse(JSON.parse(JSON.stringify(first)))).toEqual(first);
  });

  it.each(cases)("%s: invalid is rejected", (_n, schema, _v, invalid) => {
    expect(schema.safeParse(invalid).success).toBe(false);
  });

  it("applies defaults", () => {
    expect(S.JobInputSchema.parse(jobInput).meta).toEqual({});
    expect(S.SetStatusRequestSchema.parse({ status: "saved" }).via).toBe("manual");
    const t = S.TailorRequestSchema.parse({ kind: "bullets", resume });
    expect([t.tone, t.regenerate]).toEqual(["direct", false]);
  });
});
