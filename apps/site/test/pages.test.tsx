import { describe, expect, it } from "vitest";
import { filterQuery, parseFilter } from "../src/pages/Explore";
import { comparisons } from "../src/pages/Posting";

describe("market filter in the address", () => {
  it("is one slice at a time: role wins, then state, then remote", () => {
    expect(parseFilter("?role=design&state=NY&remote=true")).toEqual({
      role: "design",
      state: "",
      remote: false,
    });
    expect(parseFilter("?state=ny&remote=true")).toEqual({ role: "", state: "NY", remote: false });
    expect(parseFilter("?remote=true")).toEqual({ role: "", state: "", remote: true });
    expect(parseFilter("?role=nope&state=ZZ")).toEqual({ role: "", state: "", remote: false });
  });
  it("builds the same query back", () => {
    expect(filterQuery({ role: "design", state: "", remote: false })).toBe("?role=design");
    expect(filterQuery({ role: "", state: "NY", remote: false })).toBe("?state=NY");
    expect(filterQuery({ role: "", state: "", remote: true })).toBe("?remote=true");
    expect(filterQuery({ role: "", state: "", remote: false })).toBe("");
  });
});

describe("posting comparisons", () => {
  it("lists this posting then the medians that exist", () => {
    expect(comparisons(412, { name: "Acme", median: 52.4 }, 48)).toEqual([
      { label: "This posting", days: 412, self: true },
      { label: "Acme, median", days: 52 },
      { label: "All postings, median", days: 48 },
    ]);
  });
  it("is empty without a posting age or without anything to compare", () => {
    expect(comparisons(null, { name: "A", median: 3 }, 4)).toEqual([]);
    expect(comparisons(10, { name: "A", median: null }, null)).toEqual([]);
  });
});
