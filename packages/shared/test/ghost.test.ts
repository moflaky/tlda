import { describe, expect, it } from "vitest";
import {
  GHOST_POINTS,
  WORD_BUDGETS,
  wordCount,
  computeGhostRisk,
  type CareersCheck,
  type CompanyStats,
  type GhostInputs,
} from "../src";

const NOW = new Date("2026-12-07T12:00:00.000Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

const careers = (o: Partial<CareersCheck> = {}): CareersCheck => ({
  status: "no_board",
  provider: null,
  boardUrl: null,
  matchedUrl: null,
  firstSeenOpenAt: null,
  closedAt: null,
  checkedAt: NOW.toISOString(),
  ...o,
});
const stats = (o: Partial<CompanyStats> = {}): CompanyStats => ({
  companyKey: "acme",
  companyName: "Acme",
  applied: 30,
  heardBack: 2,
  interviews: 1,
  noResponse: 28,
  responseRate: 0.05,
  belowThreshold: false,
  locked: false,
  window: "180d",
  ...o,
});
const base = (o: Partial<GhostInputs> = {}): GhostInputs => ({
  now: NOW,
  meta: {},
  analysis: {
    job: {
      title: "Eng",
      company: "Acme",
      location: null,
      usState: null,
      remote: "unknown",
      seniority: "unknown",
    },
    salary: {
      listed: true,
      low: null,
      high: null,
      currency: null,
      period: null,
      basis: "listed",
      note: "",
    },
    evergreen: { detected: false, phrases: [] },
  },
  careers: careers(),
  repostsSeen: 0,
  companyName: "Acme",
  companyStats: null,
  ...o,
});
const withAnalysis = (
  a: Partial<GhostInputs["analysis"]["job"]>,
  salaryListed: boolean,
  evergreen: string[] | null,
) => {
  const b = base();
  return {
    ...b.analysis,
    job: { ...b.analysis.job, ...a },
    salary: { ...b.analysis.salary, listed: salaryListed },
    evergreen: { detected: evergreen !== null, phrases: evergreen ?? [] },
  };
};
const keys = (r: ReturnType<typeof computeGhostRisk>) => r.signals.map((s) => s.key);

describe("ghost signal detail word budget (P3-00)", () => {
  it("every detail is at most 12 words, even with a long company name and quote", () => {
    const long =
      "Northwind Contoso Fabrikam Adventure Works Wide World Importers Holdings International";
    const r = computeGhostRisk(
      base({
        meta: { postedAt: daysAgo(90), repostedLabel: true },
        repostsSeen: 3,
        companyName: long,
        careers: careers({
          status: "closed",
          closedAt: daysAgo(3),
        }),
        companyStats: stats({ companyName: long }),
        analysis: withAnalysis({ usState: "NY" }, false, [
          "we are always looking for talented people to join our growing pipeline",
        ]),
      }),
    );
    expect(r.signals.length).toBeGreaterThanOrEqual(5);
    for (const s of r.signals) {
      expect(wordCount(s.detail), s.detail).toBeLessThanOrEqual(WORD_BUDGETS.ghostDetail);
      expect(s.detail.length).toBeGreaterThan(0);
    }
  });

  it("leaves short details untouched", () => {
    const r = computeGhostRisk(base({ meta: { postedAt: daysAgo(2) } }));
    expect(r.signals[0]!.detail).toBe("Posted 2 days ago");
  });
});

describe("computeGhostRisk", () => {
  it("ghosty post (old, reposted, not on board, evergreen, no salary in NY) -> high", () => {
    const r = computeGhostRisk(
      base({
        meta: { postedAt: daysAgo(90), repostedLabel: true },
        careers: careers({ status: "not_found" }),
        analysis: withAnalysis({ usState: "NY" }, false, ["always hiring"]),
      }),
    );
    expect(r.level).toBe("high");
    expect(keys(r)).toEqual([
      "posted_long_ago",
      "reposted_label",
      "not_on_company_board",
      "missing_required_salary",
      "evergreen_language",
    ]);
    expect(r.points).toBe(30 + 15 + 35 + 10 + 20);
    expect(r.computedAt).toBe(NOW.toISOString());
  });

  it("fresh + on board -> low", () => {
    const r = computeGhostRisk(
      base({ meta: { postedAt: daysAgo(2) }, careers: careers({ status: "found_open" }) }),
    );
    expect(r.level).toBe("low");
    expect(r.points).toBe(GHOST_POINTS.posted_recently + GHOST_POINTS.on_company_board);
    expect(r.signals[0]!.detail).toBe("Posted 2 days ago");
  });

  it("no evidence -> unknown", () => {
    const r = computeGhostRisk(base());
    expect(r.level).toBe("unknown");
    expect(r.signals).toEqual([]);
    expect(r.points).toBe(0);
  });

  it("pending careers check alone stays unknown", () => {
    expect(computeGhostRisk(base({ careers: careers({ status: "pending" }) })).level).toBe(
      "unknown",
    );
  });

  it("evergreen + missing salary only -> medium", () => {
    const r = computeGhostRisk(base({ analysis: withAnalysis({ usState: "CA" }, false, []) }));
    expect(r.level).toBe("medium");
    expect(r.points).toBe(30);
    expect(r.signals.find((s) => s.key === "evergreen_language")!.detail).toMatch(
      /no concrete team/,
    );
  });

  it("missing salary only (below medium, no strong evidence) -> unknown; not required state adds nothing", () => {
    expect(
      computeGhostRisk(base({ analysis: withAnalysis({ usState: "CA" }, false, null) })).level,
    ).toBe("unknown");
    expect(
      keys(computeGhostRisk(base({ analysis: withAnalysis({ usState: "TX" }, false, null) }))),
    ).toEqual([]);
    expect(
      keys(computeGhostRisk(base({ analysis: withAnalysis({ usState: "NY" }, true, null) }))),
    ).toEqual([]);
  });

  it("evergreen quote is used in the detail", () => {
    const r = computeGhostRisk(base({ analysis: withAnalysis({}, true, ["talent pool"]) }));
    expect(r.signals[0]!.detail).toContain("talent pool");
  });

  describe("long_open", () => {
    const run = (d: number) =>
      computeGhostRisk(
        base({ careers: careers({ status: "found_open", firstSeenOpenAt: daysAgo(d) }) }),
      );
    it("fires after 90 days on the board", () => {
      const r = run(91);
      expect(keys(r)).toEqual(["on_company_board", "long_open"]);
      expect(r.signals[1]!.detail).toContain("91 days");
    });
    it("does not fire at exactly 90 days", () =>
      expect(keys(run(90))).toEqual(["on_company_board"]));
    it("does not fire without firstSeenOpenAt", () => {
      expect(keys(computeGhostRisk(base({ careers: careers({ status: "found_open" }) })))).toEqual([
        "on_company_board",
      ]);
    });
  });

  describe("low_company_response", () => {
    const run = (s: CompanyStats | null) => keys(computeGhostRisk(base({ companyStats: s })));
    it("fires when unlocked, above threshold, n >= 20, rate < 10%", () => {
      expect(run(stats())).toEqual(["low_company_response"]);
    });
    it("not when locked", () => expect(run(stats({ locked: true }))).toEqual([]));
    it("not when below threshold", () => expect(run(stats({ belowThreshold: true }))).toEqual([]));
    it("not when n < 20", () => expect(run(stats({ applied: 19 }))).toEqual([]));
    it("fires at n = 20", () =>
      expect(run(stats({ applied: 20 }))).toEqual(["low_company_response"]));
    it("not when rate >= 10% or null", () => {
      expect(run(stats({ responseRate: 0.1 }))).toEqual([]);
      expect(run(stats({ responseRate: null }))).toEqual([]);
    });
    it("not with no stats", () => expect(run(null)).toEqual([]));
  });

  describe("post age", () => {
    const sig = (d: number) => computeGhostRisk(base({ meta: { postedAt: daysAgo(d) } })).signals;
    it("0 and 1 day wording, future dates clamp to 0", () => {
      expect(sig(0)[0]!.detail).toBe("Posted 0 days ago");
      expect(sig(1)[0]!.detail).toBe("Posted 1 day ago");
      expect(sig(-3)[0]!.detail).toBe("Posted 0 days ago");
    });
    it("7-30 days is neutral", () => {
      expect(sig(7)).toEqual([]);
      expect(sig(30)).toEqual([]);
    });
    it("31-60 days = 15, > 60 days = 30", () => {
      expect(sig(31)[0]!.points).toBe(15);
      expect(sig(60)[0]!.points).toBe(15);
      expect(sig(61)[0]!.points).toBe(30);
    });
  });

  describe("reposts", () => {
    it("seen reposts are capped at 2x and pluralised", () => {
      const one = computeGhostRisk(base({ repostsSeen: 1 })).signals[0]!;
      expect(one.points).toBe(20);
      expect(one.detail).toContain("1 time");
      expect(one.detail).not.toContain("times");
      const five = computeGhostRisk(base({ repostsSeen: 5 })).signals[0]!;
      expect(five.points).toBe(40);
      expect(five.detail).toContain("5 times");
    });
    it("repost evidence makes level evaluable", () => {
      expect(computeGhostRisk(base({ repostsSeen: 1 })).level).toBe("low");
    });
  });

  describe("careers status", () => {
    it("closed with and without closedAt", () => {
      const a = computeGhostRisk(
        base({ careers: careers({ status: "closed", closedAt: "2026-11-30T00:00:00Z" }) }),
      );
      expect(a.signals[0]!.detail).toContain("on 2026-11-30");
      expect(a.level).toBe("medium");
      const b = computeGhostRisk(base({ careers: careers({ status: "closed" }) }));
      expect(b.signals[0]!.detail).not.toContain(" on ");
    });
    it("falls back to 'the company' when name is null", () => {
      const r = computeGhostRisk(
        base({ companyName: null, careers: careers({ status: "not_found" }) }),
      );
      expect(r.signals[0]!.detail).toContain("the company");
    });
    it("no_board adds nothing", () =>
      expect(computeGhostRisk(base({ careers: careers({ status: "no_board" }) })).signals).toEqual(
        [],
      ));
  });

  it("level boundaries: 25 -> medium, 50 -> high", () => {
    // posted_long_ago(15) + missing_required_salary(10) = 25
    const mid = computeGhostRisk(
      base({
        meta: { postedAt: daysAgo(40) },
        analysis: withAnalysis({ usState: "NY" }, false, null),
      }),
    );
    expect(mid.points).toBe(25);
    expect(mid.level).toBe("medium");
    // not_on_company_board(35) + posted_long_ago(15) = 50
    const hi = computeGhostRisk(
      base({ meta: { postedAt: daysAgo(40) }, careers: careers({ status: "not_found" }) }),
    );
    expect(hi.points).toBe(50);
    expect(hi.level).toBe("high");
  });
});
