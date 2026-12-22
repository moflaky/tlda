import { describe, expect, it } from "vitest";
import { FitIndexManifestSchema, FitIndexPartSchema } from "@tlda/shared";
import { FIT_MANIFEST, FIT_PARTS } from "../e2e/mock";
import {
  daysSince,
  findSkills,
  fitQuery,
  loosenHints,
  minChoices,
  parseFitSearch,
} from "../src/fit";
import { flattenParts, partsToFetch } from "../src/fitIndex";

describe("skills in common", () => {
  it("never offers more than the visitor picked, and ten at most", () => {
    expect(minChoices(2).map((m) => m.label)).toEqual(["At least 1", "All 2"]);
    expect(minChoices(4).map((m) => m.value)).toEqual(["1", "2", "3", "4"]);
    expect(minChoices(14).at(-1)).toEqual({ value: "10", label: "At least 10" });
  });
});

describe("fit address", () => {
  it("reads skills, min, remote and country", () => {
    const s = parseFitSearch("?skills=csharp,azure,react&min=3&remote=1&country=us");
    expect(s).toMatchObject({
      skills: ["csharp", "azure", "react"],
      min: 3,
      remote: true,
      country: "us",
      unknown: [],
    });
  });
  it("names unknown slugs, drops duplicates, clamps min", () => {
    const s = parseFitSearch("?skills=csharp,csharp,nope,Azure&min=99");
    expect(s.skills).toEqual(["csharp", "azure"]);
    expect(s.unknown).toEqual(["nope"]);
    expect(s.min).toBe(10);
    expect(parseFitSearch("?min=0").min).toBe(1);
    expect(parseFitSearch("?min=x").min).toBe(3);
  });
  it("ignores country unless remote is on", () => {
    expect(parseFitSearch("?country=us").country).toBe("any");
    expect(parseFitSearch("?remote=1&country=us").country).toBe("us");
  });
  it("builds the same query back, leaving defaults out", () => {
    const s = parseFitSearch("?skills=csharp,azure&min=2&remote=1&country=us");
    expect(fitQuery(s)).toBe("?skills=csharp,azure&min=2&remote=1&country=us");
    expect(fitQuery({ skills: [], min: 3, remote: false, country: "any", sort: "misses" })).toBe(
      "",
    );
    expect(fitQuery({ skills: ["go"], min: 3, remote: false, country: "us", sort: "misses" })).toBe(
      "?skills=go",
    );
  });
  it("keeps the sort, and falls back to the default for an unknown one", () => {
    expect(fitQuery(parseFitSearch("?skills=go&sort=pay"))).toBe("?skills=go&sort=pay");
    expect(parseFitSearch("?sort=nope").sort).toBe("misses");
    expect(parseFitSearch("").sort).toBe("misses");
  });
});

describe("skill search", () => {
  it("finds by label and alias, starts-with first", () => {
    expect(findSkills("c#")[0]?.slug).toBe("csharp");
    expect(findSkills("azu").map((s) => s.slug)).toContain("azure");
    expect(findSkills("  ")).toEqual([]);
    expect(findSkills("zzzzzz")).toEqual([]);
    // Picked skills are left out and the next matches take their place.
    const all = findSkills("a").map((s) => s.slug);
    const rest = findSkills("a", all.slice(0, 2)).map((s) => s.slug);
    expect(rest).toHaveLength(12);
    expect(rest.slice(0, 10)).toEqual(all.slice(2));
  });
});

describe("hints and dates", () => {
  it("names only the controls that are tightening", () => {
    expect(loosenHints({ skills: ["go"], min: 3, remote: false, country: "any" })).toEqual([
      "Add more skills.",
    ]);
    expect(
      loosenHints({ skills: ["go", "rust", "c"], min: 3, remote: true, country: "us" }),
    ).toEqual([
      "Lower the minimum.",
      "Look for remote jobs in any country.",
      "Look anywhere, not only remote.",
    ]);
  });
  it("counts whole days", () => {
    expect(daysSince("2026-12-01T00:00:00Z", Date.parse("2026-12-11T12:00:00Z"))).toBe(10);
    expect(daysSince("2027-01-01T00:00:00Z", Date.parse("2026-12-11T12:00:00Z"))).toBe(0);
  });
});

describe("index loading", () => {
  it("the mock matches the shared schemas", () => {
    expect(FitIndexManifestSchema.parse(FIT_MANIFEST)).toBeTruthy();
    for (const part of Object.values(FIT_PARTS)) {
      expect(FitIndexPartSchema.parse(part)).toBeTruthy();
    }
  });
  it("downloads only remote parts when remote only is on", () => {
    expect(partsToFetch(FIT_MANIFEST, true)).toEqual(["remote-1"]);
    expect(partsToFetch(FIT_MANIFEST, false)).toEqual(["remote-1", "onsite-1"]);
  });
  it("flattens parts and keeps each entry's company", () => {
    const idx = flattenParts(FIT_MANIFEST, [FIT_PARTS["remote-1"]!, FIT_PARTS["onsite-1"]!]);
    expect(idx.entries).toHaveLength(4);
    expect(idx.companyOf.get(idx.entries[1]!)?.slug).toBe("northwind");
  });
});
