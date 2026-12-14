import { describe, expect, it } from "vitest";
import { modeFor } from "../src/pages/Explore";
import { comparisons } from "../src/pages/Posting";

describe("explore tabs", () => {
  const none = { role: "", state: "", remote: false };
  it("follow the address, else the tab the visitor picked", () => {
    expect(modeFor({ ...none, role: "design" }, "all")).toBe("role");
    expect(modeFor({ ...none, state: "NY" }, "all")).toBe("state");
    expect(modeFor({ ...none, remote: true }, "role")).toBe("remote");
    expect(modeFor(none, "state")).toBe("state");
    expect(modeFor(none, "remote")).toBe("all");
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
