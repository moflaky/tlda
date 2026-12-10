import { describe, expect, it } from "vitest";
import {
  JobAnalysisSchema,
  ResumeMatchSchema,
  stanceForScore,
  trimWords,
  VERDICT_STANCES,
  wordCount,
} from "../src";

describe("wordCount", () => {
  it("counts words, ignores bare symbols", () => {
    expect(wordCount("  one  two\nthree ")).toBe(3);
    expect(wordCount("Kubernetes · gap")).toBe(2);
    expect(wordCount("")).toBe(0);
  });
});

describe("trimWords", () => {
  it("leaves short text alone", () => {
    expect(trimWords("5+ years backend", 12)).toBe("5+ years backend");
  });
  it("cuts at a word boundary", () => {
    expect(trimWords("one two three four five", 3)).toBe("one two three");
  });
  it("drops dangling connectors and punctuation", () => {
    expect(trimWords("Experience with Kubernetes and Terraform", 4)).toBe(
      "Experience with Kubernetes",
    );
    expect(trimWords("Go, Rust, and C++ in production", 3)).toBe("Go, Rust");
  });
});

describe("stanceForScore", () => {
  it("maps bands to the three stances", () => {
    expect(stanceForScore(80)).toBe(VERDICT_STANCES[0]);
    expect(stanceForScore(60)).toBe(VERDICT_STANCES[0]);
    expect(stanceForScore(59)).toBe(VERDICT_STANCES[1]);
    expect(stanceForScore(40)).toBe(VERDICT_STANCES[1]);
    expect(stanceForScore(39)).toBe(VERDICT_STANCES[2]);
  });
});

describe("contract keeps old stored decodes parseable (P3-00)", () => {
  const job = {
    title: "T",
    company: null,
    location: null,
    usState: null,
    remote: "unknown",
    seniority: "mid",
  };
  const salary = {
    listed: false,
    low: null,
    high: null,
    currency: null,
    period: null,
    basis: "unknown",
    note: "",
  };
  const base = {
    job,
    requirements: [{ id: "r1", text: "x", kind: "must" }],
    flags: [],
    salary,
    evergreen: { detected: false, phrases: [] },
  };
  it("analysis parses with and without summary", () => {
    expect(JobAnalysisSchema.safeParse({ ...base, summary: ["a", "b", "c"] }).success).toBe(true);
    expect(JobAnalysisSchema.safeParse(base).success).toBe(true);
  });
  it("match parses with and without verdictDetail", () => {
    const m = { score: 70, verdict: "Worth applying.", requirements: [], gaps: [] };
    expect(ResumeMatchSchema.safeParse({ ...m, verdictDetail: "old" }).success).toBe(true);
    expect(ResumeMatchSchema.safeParse(m).success).toBe(true);
  });
});
