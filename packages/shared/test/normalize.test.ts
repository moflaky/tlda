import { describe, expect, it } from "vitest";
import { normalizeLocation, normalizeTitle } from "../src/normalize";

describe("normalizeTitle", () => {
  it.each([
    ["Software Engineer", "software engineer"],
    ["  Senior   Software Engineer!! ", "senior software engineer"],
    ["Sr. Software Engineer", "senior software engineer"],
    ["Jr Data Analyst", "junior data analyst"],
    ["Software Engineer (Remote)", "software engineer"],
    ["Software Engineer [R12345]", "software engineer"],
    ["Software Engineer - R12345", "software engineer"],
    ["Software Engineer – REQ-4410", "software engineer"],
    ["Software Engineer | 2024-117", "software engineer"],
    ["Software Engineer #4521", "software engineer"],
    ["R12345 Software Engineer", "software engineer"],
    ["Engineer, Backend - Payments", "engineer backend payments"],
    ["Engineer II", "engineer ii"],
    ["Café Manager", "cafe manager"],
    ["Staff Engineer - L5", "staff engineer l5"],
    ["401k Plan Specialist", "401k plan specialist"],
  ])("%s", (input, expected) => {
    expect(normalizeTitle(input)).toBe(expected);
  });

  it("gives the same key for a role re-posted with a new requisition", () => {
    expect(normalizeTitle("Sr. Software Engineer (R100200)")).toBe(
      normalizeTitle("Senior Software Engineer - R300400"),
    );
  });

  it("is idempotent", () => {
    const t = normalizeTitle("Sr. Software Engineer (Remote) - R12345");
    expect(normalizeTitle(t)).toBe(t);
  });
});

describe("normalizeLocation", () => {
  it.each([
    ["Remote", "remote", true, null, null],
    ["remote", "remote", true, null, null],
    ["Remote - US", "remote", true, null, null],
    ["Remote (United States)", "remote", true, null, null],
    ["Remote, USA", "remote", true, null, null],
    ["Fully Remote - North America", "remote", true, null, null],
    ["Anywhere (Remote)", "remote", true, null, null],
    ["Remote - CA", "remote", true, null, "CA"],
    ["Remote - San Francisco, CA", "san francisco, ca", true, "san francisco", "CA"],
    ["San Francisco, CA", "san francisco, ca", false, "san francisco", "CA"],
    ["San Francisco, CA, USA", "san francisco, ca", false, "san francisco", "CA"],
    ["San Francisco, California, United States", "san francisco, ca", false, "san francisco", "CA"],
    ["  new york,  ny ", "new york, ny", false, "new york", "NY"],
    ["Washington, DC", "washington, dc", false, "washington", "DC"],
    ["Austin, Texas", "austin, tx", false, "austin", "TX"],
    ["London, United Kingdom", "london, united kingdom", false, null, null],
    ["New York, NY (HQ)", "new york, ny", false, "new york", "NY"],
    ["Berlin", "berlin", false, null, null],
    ["Zürich, Switzerland", "zurich, switzerland", false, null, null],
    ["United States", "united states", false, null, null],
  ])("%s", (input, norm, remote, city, state) => {
    expect(normalizeLocation(input)).toEqual({ norm, remote, city, state });
  });

  it("normalizes several locations one by one and sorts them", () => {
    const a = normalizeLocation("San Francisco, CA; New York, NY");
    const b = normalizeLocation("New York, New York | San Francisco, California");
    expect(a).toEqual({
      norm: "new york, ny; san francisco, ca",
      remote: false,
      city: null,
      state: null,
    });
    expect(b.norm).toBe(a.norm);
  });

  it("flags remote when one of several locations is remote", () => {
    expect(normalizeLocation("Remote; Austin, TX")).toMatchObject({
      norm: "austin, tx; remote",
      remote: true,
    });
  });

  it("keeps a remote part with a foreign place", () => {
    expect(normalizeLocation("Remote - Germany")).toMatchObject({ norm: "germany", remote: true });
  });

  it("returns an empty key for blank input", () => {
    expect(normalizeLocation("  ;  ")).toEqual({
      norm: "",
      remote: false,
      city: null,
      state: null,
    });
  });
});
