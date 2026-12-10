import { describe, expect, it } from "vitest";
import {
  VERDICT_STANCES,
  WORD_BUDGETS as B,
  wordCount,
  type JobAnalysis,
  type ResumeMatch,
} from "@tlda/shared";
import { guardAnalysis, guardGap, guardMatch, guardVerdict } from "../../src/prompts/budgets";
import { ANALYZE_JOB_SYSTEM } from "../../src/prompts/analyzeJob";
import { MATCH_RESUME_SYSTEM, matchSchemaFor } from "../../src/prompts/matchResume";

const words = (n: number, w = "word") => Array.from({ length: n }, (_, i) => `${w}${i}`).join(" ");

const analysis = (over: Partial<JobAnalysis> = {}): JobAnalysis => ({
  job: {
    title: "T",
    company: null,
    location: null,
    usState: null,
    remote: "unknown",
    seniority: "mid",
  },
  requirements: [{ id: "r1", text: "Go", kind: "must" }],
  flags: [],
  salary: {
    listed: false,
    low: null,
    high: null,
    currency: null,
    period: null,
    basis: "unknown",
    note: "",
  },
  evergreen: { detected: false, phrases: [] },
  ...over,
});
const match = (over: Partial<ResumeMatch> = {}): ResumeMatch => ({
  score: 70,
  verdict: "Worth applying. Strong backend match.",
  requirements: [{ id: "r1", met: "yes", evidence: "Built Go services" }],
  gaps: [],
  ...over,
});

describe("guardAnalysis", () => {
  it("leaves within-budget output untouched and reports nothing", () => {
    const a = analysis({
      requirements: [{ id: "r1", text: words(12), kind: "must" }],
      flags: [{ phrase: words(8), meaning: words(12), severity: "warn" }],
      salary: { ...analysis().salary, note: words(10) },
      evergreen: { detected: true, phrases: [words(8), "pipeline"] },
    });
    const seen: string[] = [];
    expect(guardAnalysis(a, (f) => seen.push(f))).toEqual(a);
    expect(seen).toEqual([]);
  });

  it("trims every over-budget field and reports each", () => {
    const a = analysis({
      requirements: [{ id: "r1", text: words(30), kind: "must" }],
      flags: [{ phrase: words(20), meaning: words(40), severity: "warn" }],
      salary: { ...analysis().salary, note: words(25) },
      evergreen: { detected: true, phrases: [words(20), words(3), words(3)] },
    });
    const seen: string[] = [];
    const g = guardAnalysis(a, (f) => seen.push(f));
    expect(wordCount(g.requirements[0]!.text)).toBe(B.requirementText);
    expect(wordCount(g.flags[0]!.phrase)).toBe(B.flagPhrase);
    expect(wordCount(g.flags[0]!.meaning)).toBe(B.flagMeaning);
    expect(wordCount(g.salary.note)).toBe(B.salaryNote);
    expect(g.evergreen.phrases).toHaveLength(B.evergreenPhrasesMax);
    expect(wordCount(g.evergreen.phrases[0]!)).toBe(B.evergreenPhrase);
    expect(seen).toEqual([
      "requirements[0].text",
      "flags[0].phrase",
      "flags[0].meaning",
      "salary.note",
      "evergreen.phrases[0]",
    ]);
  });

  it("a trimmed flag phrase stays an exact quote of the post", () => {
    const post =
      "we need a rockstar ninja who can wear many hats and thrive in chaos every single day";
    const g = guardAnalysis(
      analysis({ flags: [{ phrase: post, meaning: "x", severity: "info" }] }),
    );
    expect(post.includes(g.flags[0]!.phrase)).toBe(true);
  });

  it("keeps the 4 most severe flags, in reading order", () => {
    const f = (phrase: string, severity: "positive" | "info" | "warn" | "high") => ({
      phrase,
      meaning: "m",
      severity,
    });
    const g = guardAnalysis(
      analysis({
        flags: [
          f("a", "info"),
          f("b", "high"),
          f("c", "positive"),
          f("d", "warn"),
          f("e", "info"),
          f("f", "warn"),
        ],
      }),
    );
    expect(g.flags.map((x) => x.phrase)).toEqual(["b", "c", "d", "f"]);
  });

  it("drops summary even if the model sends it", () => {
    const g = guardAnalysis(analysis({ summary: ["a", "b", "c"] }));
    expect("summary" in g).toBe(false);
  });
});

describe("guardGap", () => {
  it("turns sentences into short noun phrases", () => {
    expect(guardGap("No Kubernetes experience in production")).toBe("Kubernetes");
    expect(guardGap("Lack of leadership experience")).toBe("Leadership");
    expect(guardGap("Kubernetes")).toBe("Kubernetes");
    expect(wordCount(guardGap("Distributed systems design at large scale"))).toBeLessThanOrEqual(
      B.gap,
    );
  });
  it("never empties a gap", () => {
    expect(guardGap("Experience")).toBe("Experience");
  });
});

describe("guardVerdict", () => {
  it("keeps a valid stance and trims to 15 words", () => {
    const v = guardVerdict(`Stretch. ${words(30)}`, 50);
    expect(v.startsWith("Stretch.")).toBe(true);
    expect(wordCount(v)).toBeLessThanOrEqual(B.verdict);
  });
  it("accepts every stance at a score that matches it", () => {
    for (const [s, score] of [
      [VERDICT_STANCES[0], 80],
      [VERDICT_STANCES[1], 50],
      [VERDICT_STANCES[2], 20],
    ] as const)
      expect(guardVerdict(`${s} Because.`, score)).toBe(`${s} Because.`);
  });
  it("replaces a missing or invented stance with the one for the score", () => {
    const seen: string[] = [];
    expect(guardVerdict("Good fit. Worth applying.", 80, (f) => seen.push(f))).toBe(
      "Worth applying.",
    );
    expect(guardVerdict("Definitely apply now", 45)).toBe("Stretch.");
    expect(guardVerdict("", 10)).toBe("Skip unless you know someone.");
    expect(seen).toEqual(["verdict"]);
  });
  it("matches the stance case-insensitively but writes the canonical casing", () => {
    expect(guardVerdict("worth applying. solid", 70)).toBe("Worth applying. solid");
  });
});

describe("guardMatch", () => {
  it("drops verdictDetail, trims evidence, cleans and dedupes gaps", () => {
    const g = guardMatch(
      match({
        verdictDetail: "old text",
        requirements: [
          { id: "r1", met: "yes", evidence: words(30) },
          { id: "r2", met: "no", evidence: null },
        ],
        gaps: ["No Kubernetes experience", "Kubernetes", "Terraform"],
      }),
    );
    expect("verdictDetail" in g).toBe(false);
    expect(wordCount(g.requirements[0]!.evidence!)).toBe(B.evidence);
    expect(g.requirements[1]!.evidence).toBeNull();
    expect(g.gaps).toEqual(["Kubernetes", "Terraform"]);
  });
  it("is idempotent", () => {
    const once = guardMatch(
      match({ verdict: `Stretch. ${words(30)}`, gaps: ["No Go experience at all"] }),
    );
    expect(guardMatch(once)).toEqual(once);
  });
  it("aligns entries to the analysis ids: reorders, drops unknown and duplicate ids, leaves omissions out", () => {
    const trims: string[] = [];
    const g = guardMatch(
      match({
        requirements: [
          { id: "r3", met: "no", evidence: null },
          { id: "r9", met: "yes", evidence: "invented" },
          { id: "r1", met: "yes", evidence: "Go" },
          { id: "r1", met: "no", evidence: null },
        ],
      }),
      (t) => trims.push(t),
      ["r1", "r2", "r3"],
    );
    expect(g.requirements.map((r) => [r.id, r.met])).toEqual([
      ["r1", "yes"],
      ["r3", "no"],
    ]);
    expect(trims).toContain("requirements(aligned)");
  });
  it("does not report alignment when the match already lines up", () => {
    const trims: string[] = [];
    guardMatch(match(), (t) => trims.push(t), ["r1"]);
    expect(trims).not.toContain("requirements(aligned)");
  });
});

describe("prompts state the P3-00 budgets", () => {
  it("analyze_job has no summary and the new limits", () => {
    expect(ANALYZE_JOB_SYSTEM).not.toMatch(/"summary"/);
    for (const s of ["≤ 12 words", "≤ 8 words", "0–4", "≤ 10 words", "max 2"])
      expect(ANALYZE_JOB_SYSTEM).toContain(s);
  });
  it("match_resume has no verdictDetail and lists the stances", () => {
    expect(MATCH_RESUME_SYSTEM).not.toContain("verdictDetail");
    for (const s of VERDICT_STANCES) expect(MATCH_RESUME_SYSTEM).toContain(s);
    expect(MATCH_RESUME_SYSTEM).toContain("≤ 15 words");
    expect(MATCH_RESUME_SYSTEM).toContain("≤ 4 words");
  });
});

describe("matchSchemaFor", () => {
  const reply = (ids: string[]) => ({
    score: 50,
    verdict: "Stretch. Some gaps.",
    requirements: ids.map((id) => ({ id, met: "no", evidence: null })),
    gaps: [],
  });
  it("accepts a reply that covers every requirement id", () => {
    expect(matchSchemaFor(["r1", "r2"]).safeParse(reply(["r1", "r2"])).success).toBe(true);
  });
  it("rejects a reply that skips ids and names them, so the client retries", () => {
    const r = matchSchemaFor(["r1", "r2", "r3"]).safeParse(reply(["r1"]));
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("missing r2, r3");
  });
});

describe("guardVerdict stance must match the score", () => {
  it("replaces a stance that disagrees with the score and drops its reason", () => {
    expect(guardVerdict("Worth applying. Great match overall.", 30)).toBe(
      "Skip unless you know someone.",
    );
    expect(guardVerdict("Skip unless you know someone. Weak.", 85)).toBe("Worth applying.");
  });
  it("keeps a matching stance and its reason", () => {
    expect(guardVerdict("Stretch. Missing Kubernetes.", 50)).toBe("Stretch. Missing Kubernetes.");
  });
});
