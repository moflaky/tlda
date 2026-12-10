import { describe, expect, it } from "vitest";
import type { TailorResult } from "@tlda/shared";
import {
  countRequirementIds,
  extractNumbers,
  guardTailorResult,
  numbersNotInResume,
  pruneHighlights,
  stripIdsFromText,
  stripRequirementIds,
} from "../../src/tailor/guard";

const RESUME =
  "Cut p95 latency 40% across 12 services. Saved $1,200 per month. Led 3 engineers in 2021.";

describe("extractNumbers", () => {
  it("reads digits, percentages, currency and thousands separators", () => {
    expect(extractNumbers("40% of $1,200.50 in 2021, S3")).toEqual(["40", "1200.50", "2021", "3"]);
  });
  it("normalizes trailing zero decimals", () => {
    expect(extractNumbers("3.0 and 3")).toEqual(["3", "3"]);
  });
  it("ignores placeholders and plain words", () => {
    expect(extractNumbers("Cut costs by [X]% across [N] teams")).toEqual([]);
  });
});

describe("numbersNotInResume", () => {
  it("is empty when every number appears in the resume", () => {
    expect(numbersNotInResume("Cut latency 40% over 12 services", RESUME)).toEqual([]);
  });
  it("treats $1,200 and 1200 and 1,200 alike", () => {
    expect(numbersNotInResume("Saved 1200 monthly", RESUME)).toEqual([]);
  });
  it("matches by digits across units (2M vs 2)", () => {
    expect(numbersNotInResume("Grew to $2M", "Grew revenue to 2 million")).toEqual([]);
  });
  it("reports invented numbers once each", () => {
    expect(numbersNotInResume("Cut 55% and 55% of 99 things", RESUME)).toEqual(["55", "99"]);
  });
  it("does not accept a substring of a longer resume number", () => {
    expect(numbersNotInResume("Led 20 people", RESUME)).toEqual(["20"]);
  });
  it("lets placeholders through", () => {
    expect(numbersNotInResume("Led [N] engineers, saving $[X]", RESUME)).toEqual([]);
  });
});

describe("guardTailorResult", () => {
  const bullets: TailorResult = {
    kind: "bullets",
    bullets: [
      { original: "a", rewritten: "Cut p95 latency 40% across 12 services", highlights: [] },
      { original: "b", rewritten: "Cut costs 75% with caching", highlights: [] },
      { original: "c", rewritten: "Led [N] engineers", highlights: [] },
    ],
  };
  it("drops only the bullets with an invented number", () => {
    const out = guardTailorResult(bullets, RESUME);
    expect(out.dropped).toBe(1);
    if (out.result.kind !== "bullets") throw new Error();
    expect(out.result.bullets.map((b) => b.original)).toEqual(["a", "c"]);
  });
  it("passes other kinds through untouched", () => {
    const letter: TailorResult = { kind: "cover_letter", letter: "I cut costs 99%." };
    expect(guardTailorResult(letter, RESUME)).toEqual({ result: letter, dropped: 0 });
  });
});

describe("pruneHighlights", () => {
  it("keeps only highlights present in rewritten, case-insensitively", () => {
    const r: TailorResult = {
      kind: "bullets",
      bullets: [
        {
          original: "a",
          rewritten: "Built Event-Driven pipelines in Go",
          highlights: ["event-driven", "Kafka", "Go"],
        },
      ],
    };
    const out = pruneHighlights(r);
    if (out.kind !== "bullets") throw new Error();
    expect(out.bullets[0]!.highlights).toEqual(["event-driven", "Go"]);
  });
  it("passes other kinds through", () => {
    const q: TailorResult = { kind: "interview_qs", questions: [] };
    expect(pruneHighlights(q)).toBe(q);
  });
});

describe("stripIdsFromText / stripRequirementIds", () => {
  const s = stripIdsFromText;
  it("removes parenthesised and bracketed groups of lowercase ids with the space before them", () => {
    expect(s("Covers the must (r2) well.")).toBe("Covers the must well.");
    expect(s("Covers it [r1, r3].")).toBe("Covers it.");
    expect(s("Gap (r2)?")).toBe("Gap?");
    expect(s("A (r1/r4), B (r1 and r2), C (r1 or r2), D (r1–r3), E (r1-r3), F (r1; r2).")).toBe(
      "A, B, C, D, E, F.",
    );
  });
  it("a group opening a line takes its trailing space; paragraph breaks stay", () => {
    expect(s("(r1) Opens here.\n\n[r2] And here (r3).")).toBe("Opens here.\n\nAnd here.");
  });
  it("tidies only at the removal site, never elsewhere in the field", () => {
    expect(s("odd  spacing , kept (r2) as is  ")).toBe("odd  spacing , kept as is  ");
    expect(s("  odd  spacing , kept ")).toBe("  odd  spacing , kept ");
  });
  it("keeps upper case, bare and mixed content (QA probes)", () => {
    for (const t of [
      "Stored in object storage (R2) at the edge.",
      "Q1 r2 results were up.",
      "path/r2/x",
      "mail me@r2.com",
      "Use r2, r3 and r4.",
      "HR1 form",
      "r2d2 and R2-D2",
      "(r2 plans)",
      "(see r2 and the docs)",
      "[r1, foo]",
      "(r123)",
      "(R1)",
    ])
      expect(s(t)).toBe(t);
  });
  it("only parenthesised forms change when mixed with the probes", () => {
    expect(s("Use r2, r3 and r4 (r2) on path/r2/x for Cloudflare (R2).")).toBe(
      "Use r2, r3 and r4 on path/r2/x for Cloudflare (R2).",
    );
  });
  it("counts id groups only", () => {
    expect(countRequirementIds("(r1) and r2, [r3, r4] HR1 (R5)")).toBe(2);
  });
  it("strips every text field of every kind but never a bullet's original", () => {
    const b = stripRequirementIds({
      kind: "bullets",
      bullets: [
        {
          original: "Met (r2) target",
          rewritten: "Did it (r2)",
          highlights: ["queues (r1)", "(r3)"],
        },
      ],
    });
    expect(b).toEqual({
      kind: "bullets",
      bullets: [{ original: "Met (r2) target", rewritten: "Did it", highlights: ["queues"] }],
    });
    expect(stripRequirementIds({ kind: "cover_letter", letter: "Hi (r1).\n\nBye (r2)." })).toEqual({
      kind: "cover_letter",
      letter: "Hi.\n\nBye.",
    });
    expect(
      stripRequirementIds({
        kind: "interview_qs",
        questions: [{ question: "Why (r5)?", why: "Probes (r4)." }],
      }),
    ).toEqual({ kind: "interview_qs", questions: [{ question: "Why?", why: "Probes." }] });
  });
  it("drops a bullet or question that becomes empty, and keeps a letter that would", () => {
    expect(
      stripRequirementIds({
        kind: "bullets",
        bullets: [
          { original: "a", rewritten: "(r1)", highlights: [] },
          { original: "b", rewritten: "Kept", highlights: [] },
        ],
      }),
    ).toEqual({ kind: "bullets", bullets: [{ original: "b", rewritten: "Kept", highlights: [] }] });
    expect(
      stripRequirementIds({
        kind: "interview_qs",
        questions: [
          { question: "[r2]", why: "x" },
          { question: "Real?", why: "(r1)" },
        ],
      }),
    ).toEqual({ kind: "interview_qs", questions: [{ question: "Real?", why: "" }] });
    expect(stripRequirementIds({ kind: "cover_letter", letter: "(r1)" })).toEqual({
      kind: "cover_letter",
      letter: "(r1)",
    });
  });
});
