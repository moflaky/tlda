import { describe, expect, it } from "vitest";
import { fitResults, matchPosting, type FitEntry, type FitOptions, type FitSkills } from "../src";
import type { SkillSlug } from "../src";

function entry(overrides: Partial<FitEntry> & { s?: Partial<FitSkills> } = {}): FitEntry {
  const { s, ...rest } = overrides;
  return {
    i: 1,
    t: "Engineer",
    c: 0,
    u: "https://boards.example.com/acme/jobs/1",
    l: "Remote - US",
    r: true,
    k: "us",
    p: null,
    pa: "2026-12-01T00:00:00.000Z",
    fs: "2026-12-02T00:00:00.000Z",
    rp: 0,
    fc: false,
    ...rest,
    s: { r: [], o: [], n: [], y: null, ...s },
  };
}

function mine(...skills: SkillSlug[]): Set<SkillSlug> {
  return new Set(skills);
}

const base: FitOptions = { min: 3, remote: false, country: "any", mode: "classes" };

describe("matchPosting", () => {
  it("counts required and one-of matches and lists every match in posting order", () => {
    const e = entry({
      s: { r: ["typescript", "react"], o: [["java", "python"]], n: ["graphql"], y: 3 },
    });
    const m = matchPosting(e, mine("react", "python", "graphql", "rust"));
    expect(m.yours).toEqual(["react", "python", "graphql"]);
    expect(m.countedMatches).toBe(2);
    expect(m.nice).toEqual(["graphql"]);
    expect(m.misses).toEqual([{ kind: "required", skill: "typescript" }]);
  });

  it("records a one-of group with none of yours as one miss shown as options", () => {
    const e = entry({ s: { r: [], o: [["java", "python", "csharp"]], n: [], y: null } });
    const m = matchPosting(e, mine("rust"));
    expect(m.misses).toEqual([{ kind: "one_of", options: ["java", "python", "csharp"] }]);
    expect(m.countedMatches).toBe(0);
  });

  it("counts one-of groups as covered when any one skill is yours, with no miss", () => {
    const e = entry({ s: { r: [], o: [["java", "python"]], n: [], y: null } });
    const m = matchPosting(e, mine("java"));
    expect(m.misses).toEqual([]);
    expect(m.countedMatches).toBe(1);
  });

  it("does not count nice-to-have matches toward countedMatches", () => {
    const e = entry({ s: { r: [], o: [], n: ["graphql", "grpc"], y: null } });
    const m = matchPosting(e, mine("graphql", "grpc"));
    expect(m.countedMatches).toBe(0);
    expect(m.nice).toEqual(["graphql", "grpc"]);
    expect(m.misses).toEqual([]);
  });

  it("counts a distinct skill once even when it is repeated", () => {
    const e = entry({ s: { r: ["react", "react"], o: [["react", "vue"]], n: [], y: null } });
    const m = matchPosting(e, mine("react"));
    expect(m.countedMatches).toBe(1);
    expect(m.yours).toEqual(["react"]);
  });

  it("does not list a nice skill twice when the posting also requires it", () => {
    const e = entry({ s: { r: ["react"], o: [], n: ["react"], y: null } });
    const m = matchPosting(e, mine("react"));
    expect(m.nice).toEqual([]);
    expect(m.yours).toEqual(["react"]);
  });

  it("ignores empty one-of groups", () => {
    const e = entry({ s: { r: [], o: [[]], n: [], y: null } });
    expect(matchPosting(e, mine("java")).misses).toEqual([]);
  });
});

describe("fitResults filtering", () => {
  const strong = entry({
    i: 1,
    s: { r: ["typescript", "react", "graphql"], o: [], n: [], y: null },
  });
  const weak = entry({ i: 2, s: { r: ["typescript"], o: [], n: [], y: null } });

  it("applies the default minimum of 3 when the visitor has enough skills", () => {
    const out = fitResults([strong, weak], mine("typescript", "react", "graphql"), base);
    expect(out.map((r) => r.entry.i)).toEqual([1]);
  });

  it("caps the minimum at the number of skills entered", () => {
    // Visitor has 1 skill. min 3 becomes 1, so a posting with one match shows.
    // `weak` has no misses and sorts first; `strong` has two required misses.
    const out = fitResults([strong, weak], mine("typescript"), base);
    expect(out.map((r) => r.entry.i)).toEqual([2, 1]);
  });

  it("does not let nice-to-have matches reach the minimum", () => {
    const niceOnly = entry({
      i: 3,
      s: { r: [], o: [], n: ["typescript", "react", "graphql"], y: null },
    });
    const out = fitResults([niceOnly], mine("typescript", "react", "graphql"), {
      ...base,
      min: 1,
    });
    expect(out).toEqual([]);
  });

  it("counts one-of matches toward the minimum", () => {
    const oneOf = entry({ i: 4, s: { r: [], o: [["java", "python"]], n: [], y: null } });
    const out = fitResults([oneOf], mine("python", "rust"), { ...base, min: 1 });
    expect(out.map((r) => r.entry.i)).toEqual([4]);
  });

  it("with remote on keeps only remote postings", () => {
    const onsite = entry({ i: 5, r: false, s: { r: ["react"], o: [], n: [], y: null } });
    const remote = entry({ i: 6, r: true, s: { r: ["react"], o: [], n: [], y: null } });
    const out = fitResults([onsite, remote], mine("react"), { ...base, min: 1, remote: true });
    expect(out.map((r) => r.entry.i)).toEqual([6]);
  });

  it("with country us drops other-country postings and keeps unstated ones", () => {
    const us = entry({ i: 7, k: "us", s: { r: ["react"], o: [], n: [], y: null } });
    const unstated = entry({ i: 8, k: "unstated", s: { r: ["react"], o: [], n: [], y: null } });
    const other = entry({ i: 9, k: "other", s: { r: ["react"], o: [], n: [], y: null } });
    const out = fitResults([us, unstated, other], mine("react"), {
      ...base,
      min: 1,
      country: "us",
    });
    expect(out.map((r) => r.entry.i)).toEqual([7, 8]);
  });

  it("with country any keeps other-country postings", () => {
    const other = entry({ i: 9, k: "other", s: { r: ["react"], o: [], n: [], y: null } });
    const out = fitResults([other], mine("react"), { ...base, min: 1, country: "any" });
    expect(out.map((r) => r.entry.i)).toEqual([9]);
  });
});

describe("fitResults sorting", () => {
  const needsJava = entry({
    i: 10,
    pa: "2026-11-01T00:00:00.000Z",
    s: { r: ["react"], o: [["java", "python"]], n: [], y: null },
  });
  const clean = entry({
    i: 11,
    pa: "2026-10-01T00:00:00.000Z",
    s: { r: ["react"], o: [], n: [], y: null },
  });

  it("puts fewer misses first, even when the posting is older", () => {
    const out = fitResults([needsJava, clean], mine("react"), { ...base, min: 1 });
    expect(out.map((r) => r.entry.i)).toEqual([11, 10]);
  });

  it("breaks ties by newest posted date", () => {
    const older = entry({
      i: 20,
      pa: "2026-01-01T00:00:00.000Z",
      s: { r: ["react"], o: [], n: [], y: null },
    });
    const newer = entry({
      i: 21,
      pa: "2026-06-01T00:00:00.000Z",
      s: { r: ["react"], o: [], n: [], y: null },
    });
    const out = fitResults([older, newer], mine("react"), { ...base, min: 1 });
    expect(out.map((r) => r.entry.i)).toEqual([21, 20]);
  });

  it("uses first seen when there is no posted date, against posted dates of other postings", () => {
    const noDate = entry({
      i: 30,
      pa: null,
      fs: "2026-09-01T00:00:00.000Z",
      s: { r: ["react"], o: [], n: [], y: null },
    });
    const dated = entry({
      i: 31,
      pa: "2026-08-01T00:00:00.000Z",
      s: { r: ["react"], o: [], n: [], y: null },
    });
    const out = fitResults([dated, noDate], mine("react"), { ...base, min: 1 });
    expect(out.map((r) => r.entry.i)).toEqual([30, 31]);
  });

  it("keeps input order when misses and dates tie", () => {
    const a = entry({
      i: 40,
      pa: "2026-05-01T00:00:00.000Z",
      s: { r: ["react"], o: [], n: [], y: null },
    });
    const b = entry({
      i: 41,
      pa: "2026-05-01T00:00:00.000Z",
      s: { r: ["react"], o: [], n: [], y: null },
    });
    expect(fitResults([a, b], mine("react"), { ...base, min: 1 }).map((r) => r.entry.i)).toEqual([
      40, 41,
    ]);
    expect(fitResults([b, a], mine("react"), { ...base, min: 1 }).map((r) => r.entry.i)).toEqual([
      41, 40,
    ]);
  });
});

describe("fitResults modes", () => {
  const nice = entry({
    i: 50,
    pa: "2026-12-01T00:00:00.000Z",
    s: { r: ["react"], o: [], n: ["graphql"], y: null },
  });

  it("classes mode: a missing nice-to-have is not a miss", () => {
    const [res] = fitResults([nice], mine("react"), { ...base, min: 1, mode: "classes" });
    expect(res?.match.misses).toEqual([]);
    expect(res?.match.nice).toEqual([]);
  });

  it("mentions mode: required and nice merge, so a missing nice-to-have is a miss", () => {
    const [res] = fitResults([nice], mine("react"), { ...base, min: 1, mode: "mentions" });
    expect(res?.match.misses).toEqual([{ kind: "required", skill: "graphql" }]);
    expect(res?.match.countedMatches).toBe(1);
  });

  it("mentions mode: a nice skill you have counts toward the minimum", () => {
    const [res] = fitResults([nice], mine("react", "graphql"), {
      ...base,
      min: 2,
      mode: "mentions",
    });
    expect(res?.match.countedMatches).toBe(2);
    expect(res?.match.misses).toEqual([]);
  });

  it("mentions mode: one-of groups stay as one-of misses", () => {
    const e = entry({ i: 51, s: { r: [], o: [["java", "python"]], n: ["graphql"], y: null } });
    const [res] = fitResults([e], mine("graphql"), { ...base, min: 1, mode: "mentions" });
    expect(res?.match.misses).toEqual([{ kind: "one_of", options: ["java", "python"] }]);
  });

  it("classes mode does not change the entry it returns", () => {
    const [res] = fitResults([nice], mine("react"), { ...base, min: 1, mode: "mentions" });
    expect(res?.entry).toBe(nice);
    expect(nice.s.n).toEqual(["graphql"]);
  });
});

describe("fitResults asks mode", () => {
  const e = entry({
    i: 60,
    s: { r: ["react"], o: [["java", "python"]], n: ["graphql"], y: 5 },
  });
  const asks = { ...base, min: 1, mode: "asks" as const };

  it("counts matches and keeps nice-to-have separate", () => {
    const [res] = fitResults([e], mine("react", "graphql"), asks);
    expect(res?.match.countedMatches).toBe(1);
    expect(res?.match.nice).toEqual(["graphql"]);
    expect(res?.match.misses).toEqual([{ kind: "one_of", options: ["java", "python"] }]);
  });

  it("counts an any-of group as one miss", () => {
    const [res] = fitResults([e], mine("react"), asks);
    expect(res?.match.misses).toHaveLength(1);
  });

  it("a missing nice-to-have is not a miss, and the minimum ignores nice", () => {
    expect(fitResults([e], mine("graphql"), asks)).toEqual([]);
    const [res] = fitResults([e], mine("react"), asks);
    expect(res?.match.misses.some((m) => m.kind === "required")).toBe(false);
  });

  it("matches classes mode scoring and keeps the entry", () => {
    const a = fitResults([e], mine("react", "java"), asks);
    const c = fitResults([e], mine("react", "java"), { ...asks, mode: "classes" });
    expect(a[0]?.match).toEqual(c[0]?.match);
    expect(a[0]?.entry).toBe(e);
    expect(a[0]?.entry.s.y).toBe(5);
  });
});

describe("fitResults with no skills entered", () => {
  it("returns every posting that passes the other filters, with no misses from an empty set", () => {
    const e = entry({ s: { r: ["react"], o: [], n: [], y: null } });
    const out = fitResults([e], mine(), base);
    expect(out).toHaveLength(1);
    expect(out[0]?.match.misses).toEqual([{ kind: "required", skill: "react" }]);
  });
});

describe("fitResults sort option", () => {
  const pay = (hi: number | null, cur = "USD", lo: number | null = 1): FitEntry["p"] => ({
    lo,
    hi,
    cur,
    per: "year",
  });
  const s: FitSkills = { r: ["react"], o: [], n: [], y: null };
  const ids = (list: FitEntry[], sort: FitOptions["sort"]) =>
    fitResults(list, mine("react"), { ...base, min: 1, sort }).map((r) => r.entry.i);

  it("newest and oldest use the posted date, or first seen without one", () => {
    const list = [
      entry({ i: 1, s, pa: "2026-12-05T00:00:00.000Z" }),
      entry({ i: 2, s, pa: null, fs: "2026-12-10T00:00:00.000Z" }),
      entry({ i: 3, s: { ...s, r: ["react", "go"] }, pa: "2026-12-20T00:00:00.000Z" }),
    ];
    expect(ids(list, "newest")).toEqual([3, 2, 1]);
    expect(ids(list, "oldest")).toEqual([1, 2, 3]);
    expect(ids(list, undefined)).toEqual([2, 1, 3]);
  });

  it("pay: US dollars first, other currencies grouped, no pay last", () => {
    const list = [
      entry({ i: 1, s }),
      entry({ i: 2, s, p: pay(500_000_000, "INR") }),
      entry({ i: 3, s, p: pay(10_000_000) }),
      entry({ i: 4, s, p: pay(9_000_000, "EUR") }),
      entry({ i: 5, s, p: pay(null, "USD", 20_000_000) }),
      entry({ i: 6, s, p: pay(600_000_000, "INR") }),
      entry({ i: 7, s, p: pay(null, "USD", null) }),
    ];
    expect(ids(list, "pay")).toEqual([5, 3, 4, 6, 2, 1, 7]);
  });

  it("years: fewest first, unstated last", () => {
    const list = [
      entry({ i: 1, s }),
      entry({ i: 2, s: { ...s, y: 5 } }),
      entry({ i: 3, s: { ...s, y: 0 } }),
    ];
    expect(ids(list, "years")).toEqual([3, 2, 1]);
  });
});

describe("skills listed beyond the ones you cover", () => {
  const phantom = entry({
    s: { r: [], o: [["go", "nodejs", "kafka"]], n: ["docker", "nodejs"], y: null },
  });

  it("names the other options of a covered group and the missing nice-to-haves, without counting them", () => {
    const m = matchPosting(phantom, mine("nodejs"));
    expect(m.misses).toEqual([]);
    expect(m.others).toEqual(["go", "kafka"]);
    expect(m.niceMissing).toEqual(["docker"]);
  });

  it("does not repeat a skill that is already a miss", () => {
    const e = entry({
      s: {
        r: ["kafka"],
        o: [
          ["go", "kafka"],
          ["java", "go"],
        ],
        n: [],
        y: null,
      },
    });
    const m = matchPosting(e, mine("go"));
    expect(m.misses).toEqual([{ kind: "required", skill: "kafka" }]);
    expect(m.others).toEqual(["java"]);
  });

  it("ranks a full match above a newer posting that lists more", () => {
    const full = entry({
      i: 2,
      s: { r: ["nodejs"], o: [], n: [], y: null },
      pa: "2026-11-01T00:00:00.000Z",
    });
    const out = fitResults([{ ...phantom, i: 1 }, full], mine("nodejs"), { ...base, min: 1 });
    expect(out.map((r) => r.entry.i)).toEqual([2, 1]);
  });
});
