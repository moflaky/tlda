import { describe, expect, it } from "vitest";
import { extractJobFacts } from "../src/jobFacts";

describe("extractJobFacts", () => {
  it.each([
    ["Must hold an active Secret clearance.", ["clearance"]],
    ["US Citizenship is required.", ["uscitizen"]],
    ["We are not able to provide visa sponsorship for this position.", ["nosponsor"]],
    ["Visa sponsorship: we sponsor visas!", ["sponsor"]],
    ["Join the on-call rotation.", ["oncall"]],
    ["Bachelor's degree in Computer Science.", ["degree"]],
  ])("reads %j", (text, facts) => {
    expect(extractJobFacts(text)).toEqual(facts);
  });

  it.each([
    "US Secret Clearance preferred.",
    "No security clearance is needed.",
    "US Citizenship may be required for some projects.",
    "We consider applicants regardless of citizenship.",
    "Lucid may but is not obligated to sponsor work visas.",
    "We sponsor local meetups.",
    "Bachelor's degree in Computer Science or equivalent practical experience.",
    "A Master's degree is a plus.",
  ])("says nothing for %j", (text) => {
    expect(extractJobFacts(text)).toEqual([]);
  });

  it("says nothing about sponsorship when the posting says both", () => {
    expect(extractJobFacts("We sponsor visas.\nWe do not sponsor visas for interns.")).toEqual([]);
  });
});
