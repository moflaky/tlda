import { describe, expect, it } from "vitest";
import { jobType, payFootnote } from "../src/pages/Posting";

describe("posting page head", () => {
  it("adds a pay note only when it says something the tag does not", () => {
    expect(payFootnote("year", "ats")).toBeNull();
    expect(payFootnote("hour", "ats")).toBe("Pay listed per hour.");
    expect(payFootnote("year", "parsed")).toBe("Pay read from the posting text.");
    expect(payFootnote("hour", "parsed")).toBe("Pay listed per hour, read from the posting text.");
  });

  it("writes job types as words", () => {
    expect(["FullTime", "PartTime", "full time", "Intern"].map(jobType)).toEqual([
      "Full-time",
      "Part-time",
      "Full-time",
      "Intern",
    ]);
  });
});
