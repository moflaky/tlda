import { readFileSync } from "node:fs";
import type { Page, Route } from "@playwright/test";
import type { FitEntry, FitIndexManifest, FitIndexPart } from "@tlda/shared";

export const fixtureText = (name: string): string =>
  readFileSync(new URL(`../test/fixtures/${name}.json`, import.meta.url), "utf8");

const json = (route: Route, name: string, status = 200) =>
  route.fulfill({ status, contentType: "application/json", body: fixtureText(name) });

const notFound = (route: Route) =>
  route.fulfill({
    status: 404,
    contentType: "application/json",
    body: JSON.stringify({ error: { code: "not_found", message: "Not found" } }),
  });

const fitEntry = (
  i: number,
  t: string,
  c: number,
  o: Partial<FitEntry> & Pick<FitEntry, "s">,
): FitEntry => ({
  i,
  t,
  c,
  u: `https://boards.example.com/${i}`,
  l: "Remote",
  r: true,
  k: "unstated",
  p: null,
  pa: null,
  fs: "2026-12-01T00:00:00.000Z",
  rp: 0,
  fc: false,
  ...o,
});

/** Mock stack-fit index (SF-11 serves the real one). Checked against the shared schemas in test/fit.test.ts. */
export const FIT_MANIFEST: FitIndexManifest = {
  version: 1,
  builtAt: "2026-12-20T03:00:00.000Z",
  mode: "classes",
  parts: [
    { name: "remote-1", remote: true, bytes: 2000, count: 3 },
    { name: "onsite-1", remote: false, bytes: 1000, count: 1 },
  ],
};

const FIT_COMPANIES = [
  { name: "Acme Robotics", slug: "acme-robotics", lc: "2026-12-20T02:00:00.000Z" },
  { name: "Northwind", slug: "northwind", lc: null },
];

export const FIT_PARTS: Record<string, FitIndexPart> = {
  "remote-1": {
    companies: FIT_COMPANIES,
    entries: [
      fitEntry(5001, "Senior .NET Engineer", 0, {
        k: "us",
        l: "Remote - US",
        pa: "2026-11-20T00:00:00.000Z",
        rp: 2,
        s: { r: ["csharp", "azure"], o: [["sql", "postgresql"]], n: ["docker"], y: 5 },
        p: { lo: 15000000, hi: 18000000, cur: "USD", per: "year" },
      }),
      fitEntry(5002, "Backend Engineer", 1, {
        s: { r: ["csharp", "sql", "kafka"], o: [], n: ["azure"], y: null },
      }),
      fitEntry(5003, "Platform Engineer", 0, {
        k: "other",
        l: "Remote (Canada)",
        s: { r: ["csharp", "azure", "terraform"], o: [], n: [], y: 3 },
      }),
    ],
  },
  "onsite-1": {
    companies: FIT_COMPANIES,
    entries: [
      fitEntry(5004, "Full Stack Engineer", 1, {
        r: false,
        k: "us",
        l: "Austin, TX",
        s: { r: ["react", "typescript", "csharp"], o: [], n: [], y: 2 },
      }),
    ],
  },
};

const fitJson = (body: unknown) => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** Calls the page made to /v1, in order, so tests can assert on them. */
export type ApiLog = string[];

/**
 * Answers every `/v1` request from fixture JSON (validated against the shared schemas in
 * test/fixtures.test.ts), so e2e needs neither the Worker nor the network. Register a later
 * `page.route("**\/v1/pulse", ...)` in a test to override one endpoint.
 */
export async function mockApi(page: Page): Promise<ApiLog> {
  const log: ApiLog = [];
  await page.route("**/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const q = url.searchParams;
    log.push(`${path}${url.search}`);

    if (path === "/v1/fit/index") return route.fulfill(fitJson(FIT_MANIFEST));
    const fp = /^\/v1\/fit\/index\/([^/]+)$/.exec(path);
    if (fp) {
      const part = FIT_PARTS[fp[1]!];
      return part ? route.fulfill(fitJson(part)) : notFound(route);
    }
    if (path === "/v1/pulse") return json(route, "pulse");
    if (path === "/v1/leaderboards") return json(route, "leaderboards");
    if (path === "/v1/recent") return json(route, "recent");
    if (path === "/v1/pay") {
      if (q.get("role") === "software" && q.get("state") === "TX")
        return json(route, "pay-software-tx");
      if (q.get("role") === "design" && q.get("state") === "WY")
        return json(route, "pay-design-wy");
      return json(route, "pay-all");
    }
    if (path === "/v1/companies") {
      const term = (q.get("q") ?? "").toLowerCase();
      return json(route, term.includes("acm") ? "companies-search" : "companies-none");
    }
    let m = /^\/v1\/companies\/([^/]+)\/postings$/.exec(path);
    if (m) {
      if (m[1] === "fresh-co" || m[1] === "queued-co") return json(route, "postings-empty");
      if (m[1] !== "acme-robotics") return notFound(route);
      if (q.get("status") === "closed") return json(route, "postings-closed");
      if (q.get("age") === "over_year") return json(route, "postings-over-year");
      return json(route, q.get("cursor") ? "postings-open-2" : "postings-open-1");
    }
    m = /^\/v1\/companies\/([^/]+)$/.exec(path);
    if (m) {
      if (m[1] === "acme-robotics") return json(route, "company-acme");
      if (m[1] === "fresh-co") return json(route, "company-fresh");
      if (m[1] === "queued-co") return json(route, "company-queued");
      return notFound(route);
    }
    m = /^\/v1\/postings\/(\d+)$/.exec(path);
    if (m) {
      const names: Record<string, string> = {
        "1001": "posting-repost",
        "1002": "posting-baseline",
        "900": "posting-closed",
      };
      return names[m[1]!] ? json(route, names[m[1]!]!) : notFound(route);
    }
    if (path === "/v1/explore") {
      if (q.get("role") === "software") return json(route, "explore-role-software");
      if (q.get("state") === "WY") return json(route, "explore-state-wy");
      if (q.get("remote") === "true") return json(route, "explore-remote");
      return json(route, "explore-all");
    }
    return notFound(route);
  });
  return log;
}
