import { describe, expect, it } from "vitest";
import {
  FitEntrySchema,
  FitIndexManifestSchema,
  FitIndexPartSchema,
  FitSkillsSchema,
  type FitEntry,
  type FitIndexManifest,
  type FitIndexPart,
  type FitSkills,
} from "../src";

const skills: FitSkills = {
  r: ["typescript", "react"],
  o: [["java", "python"]],
  n: ["graphql"],
  y: 5,
};

const entry: FitEntry = {
  i: 101,
  t: "Platform Engineer",
  c: 0,
  u: "https://boards.example.com/acme/jobs/101",
  l: "Remote - US",
  r: true,
  k: "us",
  s: skills,
  p: { lo: 15000000, hi: 19000000, cur: "USD", per: "year" },
  pa: "2026-12-01T00:00:00.000Z",
  fs: "2026-12-02T08:00:00.000Z",
  rp: 0,
  fc: false,
};

const part: FitIndexPart = {
  companies: [{ name: "Acme", slug: "acme", lc: "2026-12-20T06:00:00.000Z" }],
  entries: [entry],
};

const manifest: FitIndexManifest = {
  version: 3,
  builtAt: "2026-12-21T04:00:00.000Z",
  mode: "classes",
  parts: [{ name: "remote-0", remote: true, bytes: 980000, count: 4100 }],
};

describe("FitSkillsSchema", () => {
  it("parses the compact skills shape", () => {
    expect(FitSkillsSchema.parse(skills)).toEqual(skills);
    expect(FitSkillsSchema.parse({ r: [], o: [], n: [], y: null }).y).toBeNull();
  });
  it("rejects missing keys, negative years and non-array groups", () => {
    expect(FitSkillsSchema.safeParse({ r: [], o: [], n: [] }).success).toBe(false);
    expect(FitSkillsSchema.safeParse({ r: [], o: [], n: [], y: -1 }).success).toBe(false);
    expect(FitSkillsSchema.safeParse({ r: [], o: ["java"], n: [], y: null }).success).toBe(false);
  });
});

describe("FitEntrySchema", () => {
  it("parses a hand-written entry", () => {
    expect(FitEntrySchema.parse(entry)).toEqual(entry);
  });
  it("accepts null location, pay and posted date", () => {
    const parsed = FitEntrySchema.parse({ ...entry, l: null, p: null, pa: null });
    expect(parsed.p).toBeNull();
    expect(parsed.pa).toBeNull();
  });
  it("carries firstCrawl as a boolean", () => {
    expect(FitEntrySchema.parse({ ...entry, fc: true }).fc).toBe(true);
    expect(FitEntrySchema.safeParse({ ...entry, fc: "yes" }).success).toBe(false);
  });
  it("rejects a bad country, non-integer money and a bad date", () => {
    expect(FitEntrySchema.safeParse({ ...entry, k: "ca" }).success).toBe(false);
    expect(FitEntrySchema.safeParse({ ...entry, p: { ...entry.p, lo: 150.5 } }).success).toBe(
      false,
    );
    expect(FitEntrySchema.safeParse({ ...entry, fs: "yesterday" }).success).toBe(false);
  });
  it("rejects a repost count that is negative or fractional", () => {
    expect(FitEntrySchema.safeParse({ ...entry, rp: -1 }).success).toBe(false);
    expect(FitEntrySchema.safeParse({ ...entry, rp: 1.5 }).success).toBe(false);
  });
  it("rejects a pay period outside the three known periods", () => {
    expect(FitEntrySchema.safeParse({ ...entry, p: { ...entry.p, per: "week" } }).success).toBe(
      false,
    );
  });
});

describe("FitIndexPartSchema", () => {
  it("parses a part with its companies listed once", () => {
    expect(FitIndexPartSchema.parse(part)).toEqual(part);
  });
  it("rejects an entry with a missing key", () => {
    const { t: _t, ...noTitle } = entry;
    expect(
      FitIndexPartSchema.safeParse({ companies: part.companies, entries: [noTitle] }).success,
    ).toBe(false);
  });
  it("accepts an empty part", () => {
    expect(FitIndexPartSchema.parse({ companies: [], entries: [] }).entries).toEqual([]);
  });
});

describe("FitIndexManifestSchema", () => {
  it("parses a manifest in each mode", () => {
    expect(FitIndexManifestSchema.parse(manifest)).toEqual(manifest);
    expect(FitIndexManifestSchema.parse({ ...manifest, mode: "mentions" }).mode).toBe("mentions");
    expect(FitIndexManifestSchema.parse({ ...manifest, mode: "asks" }).mode).toBe("asks");
  });
  it("rejects an unknown mode and a non-positive version", () => {
    expect(FitIndexManifestSchema.safeParse({ ...manifest, mode: "both" }).success).toBe(false);
    expect(FitIndexManifestSchema.safeParse({ ...manifest, version: 0 }).success).toBe(false);
  });
  it("rejects a part with a fractional count", () => {
    const bad = { ...manifest, parts: [{ ...manifest.parts[0], count: 2.5 }] };
    expect(FitIndexManifestSchema.safeParse(bad).success).toBe(false);
  });
});
