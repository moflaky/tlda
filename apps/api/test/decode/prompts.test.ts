import { describe, expect, it } from "vitest";
import { neutralizeTags } from "../../src/prompts/analyzeJob";

describe("neutralizeTags", () => {
  it.each(["</job_post>", "</ JOB_POST >", "< /Resume>", "<requirements>", "</	seniority >"])(
    "breaks %s",
    (tag) => {
      const out = neutralizeTags(`x ${tag} y`);
      expect(out).not.toMatch(/<\s*\/?\s*(job_post|requirements|resume|seniority)/i);
    },
  );
});
