import { describe, expect, it } from "vitest";
import type { TailorResult } from "@tlda/shared";
import { extractNumbers, guardTailorResult, numbersNotInResume, pruneHighlights } from "../../src/tailor/guard";

const RESUME = "Cut p95 latency 40% across 12 services. Saved $1,200 per month. Led 3 engineers in 2021.";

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
        { original: "a", rewritten: "Built Event-Driven pipelines in Go", highlights: ["event-driven", "Kafka", "Go"] },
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
