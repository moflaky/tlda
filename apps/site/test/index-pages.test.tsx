import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LEADERBOARD_KEYS, type Leaderboards } from "@tlda/shared";
import { shareWords, wholePct } from "../src/share";
import { Ranked } from "../src/components/Ranked";
import { rangePositions } from "../src/components/PayRange";
import { fmtAgo } from "../src/format";
import {
  LB_EMPTY,
  LB_KEYS,
  LB_TAB_ORDER,
  leaderFigure,
  leaderMax,
  leaderWords,
  parseListKey,
} from "../src/leaderboards";
import { NAV } from "../src/Layout";
import LeaderboardsPage from "../src/pages/Leaderboards";
import Pay, { parsePayFilter, payQuery, payScope } from "../src/pages/Pay";
import { routeFor, TITLES } from "../src/routes";

const fixture = <T,>(name: string): T =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as T;

describe("leaderboards", () => {
  it("lists the same keys, in the same order, as the shared contract", () => {
    expect(LB_KEYS).toEqual([...LEADERBOARD_KEYS]);
    expect(Object.keys(LB_EMPTY)).toEqual([...LEADERBOARD_KEYS]);
  });

  it("puts every value in words with its unit", () => {
    expect(leaderWords("most_open", 412)).toBe("412 open postings");
    expect(leaderWords("most_open", 1)).toBe("1 open posting");
    expect(leaderWords("longest_median", 143)).toBe("open a median of 143 days");
    expect(leaderWords("most_reposted", 4)).toBe("reposted 4 times in 30 days");
    expect(leaderWords("most_reposted", 1)).toBe("reposted 1 time in 30 days");
    expect(leaderWords("pay_transparency", 91.4)).toBe("91% of postings checked list pay");
    expect(leaderWords("fastest_hiring", 22)).toBe(
      "22 more postings opened than closed in 30 days",
    );
    expect(leaderWords("fastest_hiring", -8)).toBe("8 more postings closed than opened in 30 days");
    expect(leaderWords("fastest_hiring", 0)).toBe("as many postings opened as closed in 30 days");
  });

  it("formats the figure and the bar scale", () => {
    expect(leaderFigure("pay_transparency", 91.4)).toBe("91%");
    expect(leaderFigure("fastest_hiring", -8)).toBe("−8");
    expect(leaderFigure("most_open", 1234)).toBe("1,234");
    const lb = fixture<Leaderboards>("leaderboards");
    expect(leaderMax("pay_transparency", lb.pay_transparency)).toBe(100);
    expect(leaderMax("fastest_hiring", lb.fastest_hiring)).toBe(22);
    expect(leaderMax("most_open", { label: "x", items: [] })).toBe(1);
  });

  it("links each company, shows the words, and designs the empty state", () => {
    const lb = fixture<Leaderboards>("leaderboards");
    const out = renderToStaticMarkup(
      <Ranked id="x" listKey="longest_median" list={lb.longest_median} />,
    );
    expect(out).toContain('href="/company/globex"');
    expect(out).toContain("open a median of 143 days");
    const limited = renderToStaticMarkup(
      <Ranked id="x" listKey="most_open" list={lb.most_open} limit={3} />,
    );
    expect(limited.match(/<tr/g)).toHaveLength(3);
    const empty = renderToStaticMarkup(
      <Ranked id="x" listKey="most_reposted" list={{ label: "x", items: [] }} />,
    );
    expect(empty).toContain("Nothing to rank yet");
    expect(empty).toContain(LB_EMPTY.most_reposted);
  });

  it("the page renders its heading while loading", () => {
    expect(renderToStaticMarkup(<LeaderboardsPage />)).toContain("<h1");
  });
});

describe("leaderboard tabs", () => {
  it("default to the first tab and accept only known keys", () => {
    expect(LB_TAB_ORDER).toHaveLength(5);
    expect([...LB_TAB_ORDER].sort()).toEqual([...LB_KEYS].sort());
    expect(parseListKey("")).toBe("longest_median");
    expect(parseListKey("?list=most_open")).toBe("most_open");
    expect(parseListKey("?list=nope")).toBe("longest_median");
  });
});

describe("relative times", () => {
  const now = Date.parse("2026-12-13T15:30:00Z");
  it.each([
    ["2026-12-13T15:29:40Z", "just now"],
    ["2026-12-13T15:35:00Z", "just now"],
    ["2026-12-13T15:29:00Z", "1 minute ago"],
    ["2026-12-13T15:00:00Z", "30 minutes ago"],
    ["2026-12-13T14:00:00Z", "1 hour ago"],
    ["2026-12-12T15:30:00Z", "1 day ago"],
    ["2026-12-10T15:30:00Z", "3 days ago"],
    ["2026-12-01T15:30:00Z", "Dec 1, 2026"],
    ["nonsense", "nonsense"],
  ])("%s is %s", (iso, words) => expect(fmtAgo(iso, now)).toBe(words));
});

describe("a share in words", () => {
  it.each([
    [8260, 25058, "1 in 3"],
    [50, 100, "1 in 2"],
    [10, 100, "1 in 10"],
    [37, 100, "37%"],
    [29, 100, "29%"],
    [70, 100, "70%"],
    [4, 100, "4%"],
    [3, 1000, "1%"],
    [997, 1000, "99%"],
    [10, 10, "100%"],
  ])("%i of %i is %s", (part, whole, words) => expect(shareWords(part, whole)?.text).toBe(words));
  it("has nothing to say about none", () => {
    expect(shareWords(0, 10)).toBeNull();
    expect(shareWords(1, 0)).toBeNull();
  });
  it("rounds to 0 or 100 only when exact", () => {
    expect([0, 0.4, 43.4, 99.6, 100].map(wholePct)).toEqual([0, 1, 43, 99, 100]);
  });
});

describe("pay filter in the address", () => {
  it("keeps role and state together and drops unknown values", () => {
    expect(parsePayFilter("?role=software&state=tx")).toEqual({ role: "software", state: "TX" });
    expect(parsePayFilter("?role=nope&state=ZZ")).toEqual({ role: "", state: "" });
    expect(parsePayFilter("")).toEqual({ role: "", state: "" });
  });
  it("builds the query", () => {
    expect(payQuery({ role: "software", state: "TX" })).toBe("?role=software&state=TX");
    expect(payQuery({ role: "", state: "TX" })).toBe("?state=TX");
    expect(payQuery({ role: "", state: "" })).toBe("");
  });
  it("names the scope", () => {
    expect(payScope({ role: "software", state: "TX" })).toBe("Software engineering roles in Texas");
    expect(payScope({ role: "", state: "TX" })).toBe("Roles in Texas");
    expect(payScope({ role: "data", state: "" })).toBe("Data roles");
    expect(payScope({ role: "", state: "" })).toBe("All roles");
  });
  it("renders the pickers and one h1 while loading", () => {
    const out = renderToStaticMarkup(<Pay />);
    expect(out.match(/<h1[ >]/g)).toHaveLength(1);
    expect(out).toContain("<select");
  });
});

describe("pay range positions", () => {
  it("keeps p25 < p50 < p75 inside the track", () => {
    const p = rangePositions(100, 150, 200);
    expect(p.p25).toBeLessThan(p.p50);
    expect(p.p50).toBeLessThan(p.p75);
    expect(p.p25).toBeGreaterThanOrEqual(0);
    expect(p.p75).toBeLessThanOrEqual(100);
  });
});

describe("navigation", () => {
  it("lists Find jobs, Pay check, Market, Companies and Method, on the same addresses as before", () => {
    expect(NAV.map((n) => n.label)).toEqual([
      "Find jobs",
      "Pay check",
      "Market",
      "Companies",
      "Method",
    ]);
    expect(NAV.map((n) => n.href)).toEqual(["/fit", "/pay", "/explore", "/leaderboards", "/about"]);
    for (const n of NAV) expect(routeFor(n.href).route).not.toBe("not-found");
  });
  it("routes and titles the new pages", () => {
    expect(routeFor("/leaderboards")).toEqual({ route: "leaderboards" });
    expect(routeFor("/pay/")).toEqual({ route: "pay" });
    expect(TITLES.pay).toContain("Pay check");
    expect(TITLES.leaderboards).toContain("Companies");
  });
});

describe("copy", () => {
  it("never labels a posting fake, real, ghost or a scam", () => {
    const lb = fixture<Leaderboards>("leaderboards");
    const out = LB_KEYS.map((k) =>
      renderToStaticMarkup(<Ranked id="x" listKey={k} list={lb[k]} />),
    ).join(" ");
    expect(out.replace(/<[^>]+>/g, " ")).not.toMatch(/\b(fake|real|ghost|scam)\w*/i);
  });
});
