import { describe, expect, it } from "vitest";
import { normalizeCompany, normalizeJobText, normalizeTitle } from "../../src/jobs";

describe("normalizeCompany", () => {
  it.each([
    ["Acme, Inc.", "acme"],
    ["ACME Inc", "acme"],
    ["acme", "acme"],
    ["Acme Corp.", "acme"],
    ["Acme Corporation", "acme"],
    ["Acme Co., Ltd.", "acme"],
    ["Acme LLC", "acme"],
    ["Acme GmbH", "acme"],
    ["Acme PLC", "acme"],
    ["  Acme   Company ", "acme"],
    ["Acme Logistics, Inc.", "acme logistics"],
    ["Acme-Logistics Inc", "acme logistics"],
    ["Macy's, Inc.", "macys"],
    ["Zoë Labs", "zoe labs"],
    ["Company", "company"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeCompany(input)).toBe(expected);
  });

  it("collapses all Acme variants to one key", () => {
    const keys = new Set(["Acme, Inc.", "ACME Inc", "acme", "Acme Corp"].map(normalizeCompany));
    expect(keys.size).toBe(1);
  });
});

describe("normalizeTitle", () => {
  it("collapses case, punctuation, parentheticals and abbreviations", () => {
    expect(normalizeTitle("Sr. Backend Engineer (Remote)")).toBe("senior backend engineer");
    expect(normalizeTitle("SENIOR  Backend-Engineer")).toBe("senior backend engineer");
  });
});

describe("normalizeJobText", () => {
  it("lowercases, strips punctuation, collapses whitespace", () => {
    expect(normalizeJobText("  Hello,\n\nWORLD!!  It's   fine. ")).toBe("hello world it s fine");
  });
  it("is idempotent", () => {
    const once = normalizeJobText("A  B, c-d");
    expect(normalizeJobText(once)).toBe(once);
  });
});
