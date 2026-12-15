import { afterEach, describe, expect, it, vi } from "vitest";
import type { PostingDetail } from "@tlda/shared";
import { ApiFailure, clearApiCache, fetchJson } from "../src/api";
import { labelIndices, linePath, niceMax, ticks } from "../src/charts/scale";
import { fmtDate, fmtDays, fmtMoney, fmtNet, fmtPay, fmtPct, plural } from "../src/format";
import { isInternalLink } from "../src/nav";
import { filterQuery, parseFilter } from "../src/pages/Explore";
import { isBaseline, timeline } from "../src/pages/Posting";
import { ROLE_LABELS, roleLabel } from "../src/roles";

describe("format", () => {
  it("dates are UTC and short", () => {
    expect(fmtDate("2026-12-10")).toBe("Dec 10, 2026");
    expect(fmtDate("2026-12-10T23:59:00.000Z")).toBe("Dec 10, 2026");
    expect(fmtDate(null)).toBe("");
  });
  it("counts and signs", () => {
    expect(plural(1, "day")).toBe("1 day");
    expect(plural(1200, "role")).toBe("1,200 roles");
    expect(fmtDays(null)).toBe("—");
    expect(fmtDays(45)).toBe("45 days");
    expect(fmtNet(12)).toBe("+12");
    expect(fmtNet(-8)).toBe("−8");
    expect(fmtNet(0)).toBe("0");
    expect(fmtPct(71.4)).toBe("71%");
    expect(fmtPct(null)).toBe("—");
  });
  it("money is cents, compact", () => {
    expect(fmtMoney(15_000_000)).toBe("$150K");
    expect(fmtMoney(12_550_000)).toBe("$125.5K");
  });
  it("pay range", () => {
    const base = { currency: "USD", period: "year", source: "structured" } as const;
    expect(fmtPay({ ...base, min: 12_000_000, max: 15_000_000 })).toBe("$120K–$150K");
    expect(fmtPay({ ...base, min: 12_000_000, max: 12_000_000 })).toBe("$120K");
    expect(fmtPay({ ...base, min: null, max: 15_000_000 })).toBe("$150K");
    expect(fmtPay({ ...base, min: null, max: null })).toBeNull();
    expect(fmtPay(null)).toBeNull();
  });
});

describe("chart scale", () => {
  it("niceMax picks bounds with whole-number ticks", () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(3)).toBe(3);
    expect(niceMax(4.2)).toBe(5);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(62)).toBe(100);
    expect(niceMax(130)).toBe(200);
    expect(niceMax(4210)).toBe(5000);
  });
  it.each([1, 2, 3, 5, 10, 20, 40, 50, 100, 200, 400, 500, 5000])(
    "ticks of %i are whole",
    (top) => {
      const t = ticks(top);
      expect(t[0]).toBe(0);
      expect(t[t.length - 1]).toBe(top);
      expect(t.every(Number.isInteger)).toBe(true);
    },
  );
  it("lines break at nulls", () => {
    expect(
      linePath([
        { x: 0, y: 5 },
        { x: 1, y: 6 },
        { x: 2, y: null },
        { x: 3, y: 7 },
      ]),
    ).toBe("M0 5L1 6M3 7");
  });
  it("x labels include first and last", () => {
    expect(labelIndices(2, 5)).toEqual([0, 1]);
    expect(labelIndices(90, 3)).toEqual([0, 45, 89]);
    expect(labelIndices(0, 3)).toEqual([]);
  });
});

describe("roles", () => {
  it("labels every family and falls back to Other", () => {
    expect(roleLabel("ml_ai")).toBe(ROLE_LABELS.ml_ai);
    expect(roleLabel(null)).toBe("Other");
    expect(roleLabel("nonsense")).toBe("Other");
  });
});

describe("explore filter in the address", () => {
  it("round-trips one filter", () => {
    expect(parseFilter("?role=software")).toEqual({ role: "software", state: "", remote: false });
    expect(parseFilter("?state=ny")).toEqual({ role: "", state: "NY", remote: false });
    expect(parseFilter("?remote=true")).toEqual({ role: "", state: "", remote: true });
    expect(parseFilter("")).toEqual({ role: "", state: "", remote: false });
    expect(filterQuery({ role: "design", state: "", remote: false })).toBe("?role=design");
    expect(filterQuery({ role: "", state: "WY", remote: false })).toBe("?state=WY");
    expect(filterQuery({ role: "", state: "", remote: true })).toBe("?remote=true");
    expect(filterQuery({ role: "", state: "", remote: false })).toBe("");
  });
  it("keeps one filter when the address has several, and ignores junk", () => {
    expect(parseFilter("?role=software&state=NY&remote=true").role).toBe("software");
    expect(parseFilter("?state=NY&remote=true")).toEqual({ role: "", state: "NY", remote: false });
    expect(parseFilter("?role=bogus&state=ZZ")).toEqual({ role: "", state: "", remote: false });
  });
});

const detail = (events: PostingDetail["events"], over = {}): PostingDetail => ({
  posting: {
    id: 5,
    title: "Engineer",
    url: "https://x.example/5",
    department: null,
    location: null,
    remote: null,
    role: null,
    state: null,
    first_seen_at: "2026-10-01T09:00:00.000Z",
    posted_at: "2026-02-03T09:00:00.000Z",
    baseline: false,
    days_open: 100,
    closed_at: null,
    repost_count: 0,
    salary: null,
    pay_checked: true,
    company_slug: "a",
    company_name: "A",
    employment_type: null,
    missing_since: null,
    ...over,
  },
  events,
  repost_chain: [],
});

describe("posting timeline", () => {
  it("a posting flagged baseline was already open when tracking began", () => {
    const d = detail([], { baseline: true });
    expect(isBaseline(d)).toBe(true);
    const steps = timeline(d);
    expect(steps).toHaveLength(1);
    expect(steps[0]!.key).toBe("baseline");
  });
  it("a posting we saw open is not baseline, and edits list field names", () => {
    const d = detail([
      { kind: "opened", at: "2026-10-01T09:00:00.000Z", detail: null },
      { kind: "edited", at: "2026-10-05T09:00:00.000Z", detail: { fields: ["title", "salary"] } },
      { kind: "closed", at: "2026-10-09T09:00:00.000Z", detail: null },
      { kind: "reopened", at: "2026-10-10T09:00:00.000Z", detail: null },
    ]);
    expect(isBaseline(d)).toBe(false);
    expect(timeline(d).map((s) => s.key)).toEqual([
      "opened-0",
      "edited-1",
      "closed-2",
      "reopened-3",
    ]);
  });
  it("a posting with no events but no baseline flag is not described as baseline", () => {
    expect(isBaseline(detail([]))).toBe(false);
    expect(timeline(detail([]))).toEqual([]);
  });
});

describe("internal link detection", () => {
  const link = (href: string, target = "") => ({
    getAttribute: (n: string) => (n === "href" ? href : null),
    target,
    hasAttribute: () => false,
  });
  const click = (init: Partial<MouseEvent> = {}) => ({
    defaultPrevented: false,
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...init,
  });
  it("handles plain same-site clicks only", () => {
    expect(isInternalLink(link("/company/x"), click())).toBe(true);
    expect(isInternalLink(link("/company/x"), click({ ctrlKey: true }))).toBe(false);
    expect(isInternalLink(link("/company/x"), click({ button: 1 }))).toBe(false);
    expect(isInternalLink(link("/v1/feeds/companies/x.atom"), click())).toBe(false);
    expect(isInternalLink(link("//evil.example/x"), click())).toBe(false);
    expect(isInternalLink(link("https://example.com"), click())).toBe(false);
    expect(isInternalLink(link("/x", "_blank"), click())).toBe(false);
    expect(isInternalLink(link("#main"), click())).toBe(false);
  });
});

describe("fetchJson", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearApiCache();
  });
  const stub = (res: Response | Error) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        if (res instanceof Error) throw res;
        return res.clone();
      }),
    );
  const kind = async (p: Promise<unknown>) => {
    try {
      await p;
      return "ok";
    } catch (e) {
      return e instanceof ApiFailure ? e.failure.kind : "other";
    }
  };

  it("returns the body and caches it for the session", async () => {
    stub(Response.json({ a: 1 }));
    expect(await fetchJson("/v1/x")).toEqual({ a: 1 });
    expect(await fetchJson("/v1/x")).toEqual({ a: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("maps 404, 429 and 500", async () => {
    stub(new Response("{}", { status: 404 }));
    expect(await kind(fetchJson("/v1/a"))).toBe("not_found");
    stub(new Response("{}", { status: 429 }));
    expect(await kind(fetchJson("/v1/b"))).toBe("limited");
    stub(new Response("{}", { status: 503 }));
    expect(await kind(fetchJson("/v1/c"))).toBe("failed");
  });
  it("does not cache failures", async () => {
    stub(new Response("{}", { status: 503 }));
    expect(await kind(fetchJson("/v1/d"))).toBe("failed");
    stub(Response.json({ ok: true }));
    expect(await kind(fetchJson("/v1/d"))).toBe("ok");
  });
  it("a network error is a failure, not a crash", async () => {
    stub(new TypeError("network"));
    expect(await kind(fetchJson("/v1/e"))).toBe("failed");
  });
  it("bad JSON is a failure", async () => {
    stub(new Response("<html>", { status: 200 }));
    expect(await kind(fetchJson("/v1/f"))).toBe("failed");
  });
});
