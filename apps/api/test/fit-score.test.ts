import { describe, expect, it } from "vitest";
import {
  classMap,
  emptyCounts,
  scorePosting,
  summarise,
  verdict,
  type Tagged,
} from "../scripts/fit-score-core";

const t = (p: Partial<Tagged>): Tagged => ({
  required: [],
  one_of: [],
  nice: [],
  years: null,
  ...p,
});

describe("fit score math", () => {
  it("counts precision, recall and class accuracy per skill on a posting", () => {
    const truth = t({ required: ["a", "b"], one_of: [["c", "d"]], nice: ["e"] });
    const got = t({ required: ["a", "c"], nice: ["b", "x"] });
    const c = emptyCounts();
    scorePosting("p", truth, got, "full", c);
    // a right; c and b found with the wrong class; x extra; d and e missed
    expect(c).toMatchObject({ tp: 3, fp: 1, fn: 2, classRight: 1 });
    const s = summarise(c);
    expect(s.precision).toBeCloseTo(3 / 4);
    expect(s.recall).toBeCloseTo(3 / 5);
    expect(s.classAccuracy).toBeCloseTo(1 / 3);
  });

  it("mentions-only merges required and nice but keeps one_of", () => {
    const truth = t({ required: ["a"], one_of: [["c"]], nice: ["e"] });
    const got = t({ nice: ["a"], required: ["e"], one_of: [["c"]] });
    const full = emptyCounts();
    const men = emptyCounts();
    scorePosting("p", truth, got, "full", full);
    scorePosting("p", truth, got, "mentions", men);
    expect(full.classRight).toBe(1);
    expect(men.classRight).toBe(3);
    expect(classMap(truth, "mentions").get("a")).toBe("mention");
  });

  it("strongest class wins when a skill appears twice", () => {
    expect(classMap(t({ required: ["a"], nice: ["a"], one_of: [["a"]] })).get("a")).toBe(
      "required",
    );
  });

  it("years accuracy only counts postings where years were extracted", () => {
    const c = emptyCounts();
    scorePosting("1", t({ years: 5 }), t({ years: 5 }), "full", c);
    scorePosting("2", t({ years: 3 }), t({ years: 4 }), "full", c);
    scorePosting("3", t({ years: 3 }), t({}), "full", c);
    scorePosting("4", t({}), t({ years: 2 }), "full", c);
    expect(c.years).toEqual({ right: 1, of: 3 });
  });

  it("returns null for empty denominators and applies the gate", () => {
    expect(summarise(emptyCounts()).precision).toBeNull();
    const mk = (precision: number, recall: number, classAccuracy: number) => ({
      precision,
      recall,
      classAccuracy,
      yearsAccuracy: 1,
      counts: emptyCounts(),
    });
    expect(verdict(mk(0.95, 0.95, 0.95))).toBe("go");
    expect(verdict(mk(0.95, 0.9, 0.8))).toBe("go-mentions-only");
    expect(verdict(mk(0.89, 0.95, 0.95))).toBe("stop");
    expect(verdict(mk(0.95, 0.5, 0.95))).toBe("stop");
  });
});
