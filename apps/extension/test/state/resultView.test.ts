import { describe, expect, it } from "vitest";
import { applyDecodeEvent, emptyView, type DecodeView } from "../../src/state/decodeView";
import {
  copyText,
  ghostCell,
  gistFor,
  isBadCombo,
  progressOf,
  requirementCounts,
  rowOrder,
  salaryCell,
  showUpsell,
  verdictDetail,
} from "../../src/state/resultView";
import {
  FLAGS,
  GHOST_HIGH,
  GHOST_LOW,
  GHOST_PENDING,
  GHOST_UNKNOWN,
  MATCH,
  REQUIREMENTS,
  SALARY_INFERRED,
  STATS_BELOW,
  STATS_LOCKED,
  STATS_NUMBERS,
} from "../../src/ui/gallery/fixtures";
import { JOB } from "./helpers";

const SALARY_LISTED = { ...SALARY_INFERRED, listed: true, basis: "listed" as const };
const SALARY_NONE = {
  ...SALARY_INFERRED,
  listed: false,
  low: null,
  high: null,
  basis: "unknown" as const,
  note: "",
};

/** A finished decode: the fixture set, 3 of 5 musts met, Kubernetes the gap, 4 of 6 met overall. */
const full = (over: Partial<DecodeView> = {}): DecodeView => ({
  ...emptyView(JOB, true),
  id: "d1",
  requirements: REQUIREMENTS,
  flags: FLAGS,
  salary: SALARY_LISTED,
  ghost: GHOST_LOW,
  company_stats: STATS_NUMBERS,
  match: MATCH,
  done: true,
  ...over,
});

describe("verdict detail (built client-side)", () => {
  it("counts musts met and names the first gap", () => {
    expect(verdictDetail(full())).toBe("You meet 3 of 5 musts; Kubernetes is the gap.");
  });

  it("ignores the model's verdictDetail and summary even when present", () => {
    const v = full({ match: { ...MATCH, verdictDetail: "MODEL PROSE" } });
    expect(verdictDetail(v)).not.toContain("MODEL");
    expect(copyText({ ...v, ...({ summary: ["OLD SUMMARY"] } as object) })).not.toMatch(
      /MODEL|OLD/,
    );
  });

  it("says 'all' when every must is met, and omits the gap", () => {
    const matches = MATCH.requirements.map((m) => ({ ...m, met: "yes" as const }));
    const v = full({ match: { ...MATCH, requirements: matches, gaps: [] } });
    expect(verdictDetail(v)).toBe("You meet all 5 musts.");
  });

  it("falls back to the first unmet must when the model lists no gaps", () => {
    const v = full({ match: { ...MATCH, gaps: [] } });
    expect(verdictDetail(v)).toBe("You meet 3 of 5 musts; Kubernetes is the gap.");
  });

  it("is null until both the match and the requirements are in", () => {
    expect(verdictDetail(full({ match: null }))).toBeNull();
    expect(verdictDetail(full({ requirements: null }))).toBeNull();
  });

  it("talks about requirements when the post has no musts", () => {
    const reqs = REQUIREMENTS.map((r) => ({ ...r, kind: "nice" as const }));
    expect(verdictDetail(full({ requirements: reqs }))).toMatch(/^You meet 4 of 6 requirements/);
  });

  it("requirementCounts counts yes only", () => {
    expect(requirementCounts(full())).toMatchObject({ total: 6, met: 4, musts: 5, mustsMet: 3 });
  });
});

describe("gist builders", () => {
  it("requirements: '{met} of {total} met · gap: {gap}'", () => {
    expect(gistFor("requirements", full())).toMatchObject({
      text: "4 of 6 met · gap: Kubernetes",
      accent: "gap: Kubernetes",
      expandable: true,
    });
  });

  it("requirements without a match shows what was found, never 'met'", () => {
    const g = gistFor("requirements", full({ match: null, hasResume: false }));
    expect(g.text).toBe("6 found · 5 must");
  });

  it("requirements skeleton until they arrive", () => {
    expect(gistFor("requirements", full({ requirements: null }))).toMatchObject({
      text: null,
      expandable: false,
    });
  });

  it("flags: '{n} to watch' counts warn and high only; with none it is a plain row", () => {
    expect(gistFor("flags", full()).text).toMatch(/^\d to watch$/);
    const positive = [{ phrase: "p", meaning: "m", severity: "positive" as const }];
    expect(gistFor("flags", full({ flags: positive }))).toMatchObject({
      text: "None to watch",
      expandable: false,
    });
  });

  it("flags: none found is a plain row (nothing to expand)", () => {
    expect(gistFor("flags", full({ flags: [] }))).toMatchObject({
      text: "None found. Nice.",
      expandable: false,
    });
  });

  it("salary: only Listed / Not listed · inferred range / Not listed", () => {
    expect(gistFor("salary", full()).text).toBe("Listed");
    expect(gistFor("salary", full({ salary: SALARY_INFERRED })).text).toBe(
      "Not listed · inferred range",
    );
    expect(gistFor("salary", full({ salary: SALARY_NONE }))).toMatchObject({
      text: "Not listed",
      expandable: false, // no range and no note
    });
    for (const salary of [SALARY_LISTED, SALARY_INFERRED, SALARY_NONE]) {
      expect(gistFor("salary", full({ salary })).text).not.toMatch(/fair|level/i);
    }
  });

  it("company: reports and rate, too few, locked, none", () => {
    expect(gistFor("company", full()).text).toBe("38 reports · 24% heard back");
    expect(gistFor("company", full({ company_stats: STATS_BELOW })).text).toBe(
      "Too few reports yet",
    );
    expect(gistFor("company", full({ company_stats: STATS_LOCKED })).text).toBe(
      "Share one outcome to unlock",
    );
    expect(gistFor("company", full({ company_stats: null }))).toMatchObject({
      text: "No company listed",
      expandable: false,
    });
    expect(gistFor("company", full({ company_stats: null, done: false })).text).toBeNull();
  });

  it("ghost reasons: raise / lower counts, pending, empty", () => {
    const g = gistFor("ghost", full());
    expect(g.text).toBe("1 raises risk · 2 lower it");
    expect(g.expandable).toBe(true);
    expect(gistFor("ghost", full({ ghost: GHOST_PENDING })).text).toBe("Checking careers page…");
    expect(gistFor("ghost", full({ ghost: GHOST_UNKNOWN }))).toMatchObject({
      text: "Not enough info",
      expandable: false, // 0 reasons: a plain row, no chevron
    });
    const one = {
      ...GHOST_LOW,
      signals: [
        ...GHOST_LOW.signals.filter((x) => x.points > 0).slice(0, 1),
        ...GHOST_LOW.signals.filter((x) => x.points < 0).slice(0, 1),
      ],
    };
    expect(gistFor("ghost", full({ ghost: one })).text).toBe("1 raises risk · 1 lowers it");
    const high = gistFor("ghost", full({ ghost: GHOST_HIGH }));
    expect(high.alert).toBe(true);
    expect(high.text).toMatch(/raise/);
  });

  it("every gist is at most 8 words", () => {
    const views = [
      full(),
      full({ salary: SALARY_INFERRED, company_stats: STATS_LOCKED, ghost: GHOST_HIGH }),
      full({ match: null, ghost: GHOST_PENDING }),
    ];
    for (const v of views) {
      for (const k of rowOrder(v)) {
        const words = (gistFor(k, v).text ?? "").split(/\s+/).filter((w) => /\w/.test(w));
        expect(words.length, `${k}: ${gistFor(k, v).text}`).toBeLessThanOrEqual(8);
      }
    }
  });
});

describe("strip cells", () => {
  it("ghost cell: skeleton, checking, then the level", () => {
    expect(ghostCell(full({ ghost: null }))).toBeNull();
    expect(ghostCell(full({ ghost: GHOST_PENDING }))).toMatchObject({ label: "Checking…" });
    expect(ghostCell(full({ ghost: GHOST_HIGH }))).toMatchObject({ label: "High", tone: "flag" });
  });

  it("salary cell: range when listed, 'Not listed' with the inferred range as caption", () => {
    expect(salaryCell(full())).toMatchObject({ caption: "Listed" });
    expect(salaryCell(full())!.value).toMatch(/\$/);
    const inferred = salaryCell(full({ salary: SALARY_INFERRED }))!;
    expect(inferred.value).toBe("Not listed");
    expect(inferred.caption).toMatch(/^Inferred \$/);
    expect(salaryCell(full({ salary: SALARY_NONE }))).toEqual({
      value: "Not listed",
      caption: "No estimate",
    });
    expect(salaryCell(full({ salary: null }))).toBeNull();
  });
});

describe("upsell rule and row order", () => {
  const low = (score: number) => full({ match: { ...MATCH, score } });

  it("hidden below fit 50, shown from 50", () => {
    expect(showUpsell(low(49))).toBe(false);
    expect(showUpsell(low(50))).toBe(true);
    expect(showUpsell(low(74))).toBe(true);
  });

  it("hidden without a fit score and on the example decode", () => {
    expect(showUpsell(full({ match: null }))).toBe(false);
    expect(showUpsell(full({ example: true }))).toBe(false);
  });

  it("low fit + high ghost: ghost row first, flag-soft verdict, alert accents", () => {
    const bad = full({ match: { ...MATCH, score: 31 }, ghost: GHOST_HIGH });
    expect(isBadCombo(bad)).toBe(true);
    expect(rowOrder(bad)[0]).toBe("ghost");
    expect(gistFor("ghost", bad).alert).toBe(true);
    expect(gistFor("flags", bad).alert).toBe(true);
  });

  it("high ghost with a good fit keeps the default order", () => {
    const v = full({ ghost: GHOST_HIGH });
    expect(isBadCombo(v)).toBe(false);
    expect(rowOrder(v)).toEqual(["requirements", "flags", "salary", "company", "ghost"]);
  });

  it("low fit with a low ghost risk keeps the default order", () => {
    expect(rowOrder(full({ match: { ...MATCH, score: 31 } }))[0]).toBe("requirements");
  });
});

describe("merged streaming state", () => {
  const sec = (key: string, data: unknown) => ({ event: "section", data: { key, data } }) as never;
  const meta = {
    event: "meta",
    data: { decodeId: "d1", cached: { analysis: false, match: false } },
  } as never;

  it("starts with every slot empty and the progress line at step 1 of 5", () => {
    const v = emptyView(JOB, true);
    for (const k of rowOrder(v)) expect(gistFor(k, v).text).toBeNull();
    expect(ghostCell(v)).toBeNull();
    expect(salaryCell(v)).toBeNull();
    expect(progressOf(v)).toEqual({ text: "Reading the post · 1 of 5", index: 1, total: 5 });
  });

  it("rows and cells fill in as sections arrive, in any order", () => {
    let v = emptyView(JOB, true);
    v = applyDecodeEvent(v, meta);
    v = applyDecodeEvent(v, sec("flags", FLAGS));
    v = applyDecodeEvent(v, sec("salary", SALARY_LISTED));
    expect(gistFor("flags", v).text).toMatch(/to watch/);
    expect(gistFor("salary", v).text).toBe("Listed");
    expect(gistFor("requirements", v).text).toBeNull(); // not yet
    v = applyDecodeEvent(v, sec("requirements", REQUIREMENTS));
    // No match yet: provisional gist, no made-up fit
    expect(gistFor("requirements", v).text).toBe("6 found · 5 must");
    expect(verdictDetail(v)).toBeNull();
    v = applyDecodeEvent(v, sec("match", MATCH));
    expect(gistFor("requirements", v).text).toBe("4 of 6 met · gap: Kubernetes");
  });

  it("progress advances with the sections and shrinks to 4 without a resume", () => {
    let v = emptyView(JOB, true);
    v = applyDecodeEvent(v, meta);
    v = applyDecodeEvent(v, sec("ghost", GHOST_LOW));
    expect(progressOf(v).text).toBe("Sorting musts from nices · 3 of 5");
    v = applyDecodeEvent(v, sec("requirements", REQUIREMENTS));
    expect(progressOf(v).text).toBe("Checking against your resume · 4 of 5");
    const noResume = applyDecodeEvent(
      applyDecodeEvent(applyDecodeEvent(emptyView(JOB, false), meta), sec("ghost", GHOST_LOW)),
      sec("requirements", REQUIREMENTS),
    );
    expect(progressOf(noResume)).toMatchObject({
      text: "Looking for red flags · 4 of 4",
      total: 4,
    });
  });

  it("the retired `summary` section is ignored", () => {
    const v = applyDecodeEvent(emptyView(JOB, true), sec("summary", ["a", "b", "c"]));
    expect(v).toEqual(emptyView(JOB, true));
  });

  it("copy text is built from gists", () => {
    const text = copyText(full());
    expect(text).toContain("Fit 74/100");
    expect(text).toContain("Requirements: 4 of 6 met · gap: Kubernetes");
  });
});
