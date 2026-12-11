import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { GOVERNING_LAW, LEGAL_UPDATED } from "../src/legal";
import { STORE_LIVE } from "../src/links";
import { routeFor, type Route } from "../src/routes";

const html = (route: Route) => renderToStaticMarkup(<App route={route} />);
const text = (route: Route) => html(route).replace(/<[^>]+>/g, " ");

describe("routeFor", () => {
  it.each([
    ["/", "home"],
    ["/privacy", "privacy"],
    ["/privacy/", "privacy"],
    ["/terms", "terms"],
    ["/v2/anything", "not-found"],
  ] as const)("%s → %s", (path, route) => expect(routeFor(path)).toBe(route));
});

describe("copy rules", () => {
  it.each(["home", "privacy", "terms"] as const)("%s never calls a job fake or real", (route) => {
    expect(text(route)).not.toMatch(/\bfake\b/i);
    expect(text(route)).not.toMatch(/\breal (job|post|listing)s?\b|\bjob is real\b/i);
    expect(text(route)).not.toMatch(/\btrial\b/i);
  });

  it("pricing is one-time, never a subscription that renews", () => {
    const t = text("home");
    expect(t).toContain("$19");
    expect(t).toMatch(/one-time · 60 days/);
    expect(t).not.toMatch(/monthly|yearly|per month|\/mo\b/i);
  });

  it("the FAQ uses native <details>", () => {
    expect(html("home").match(/<details/g)?.length).toBeGreaterThanOrEqual(5);
  });
});

describe("no runtime network", () => {
  it.each(["home", "privacy", "terms", "not-found"] as const)(
    "%s loads nothing from another origin",
    (route) => {
      expect(html(route)).not.toMatch(/<(img|script|link|iframe)[^>]+(src|href)="https?:/i);
    },
  );
});

describe("privacy policy matches the product (SPEC §11)", () => {
  const t = text("privacy");
  it.each([
    /never store it in our database/,
    /email address/,
    /at least 5 people/,
    /Share my outcomes anonymously/,
    /Stripe/,
    /Cloudflare/,
    /Anthropic/,
    /Clear history/,
    /Delete account and all data/,
    /Your rights/,
    /not for anyone under 16/,
    /sets no cookies/,
    /How long we keep data/,
  ])("mentions %s", (re) => expect(t).toMatch(re));
});

describe("terms", () => {
  const t = text("terms");
  it.each([
    /within 7 days of buying it and we’ll refund it in full/,
    /amount you paid us in the 12 months before the claim/,
    /at least 16 years old/,
    /never renews/,
  ])("states %s", (re) => expect(t).toMatch(re));
});

describe("legal pages are final", () => {
  it.each(["privacy", "terms"] as const)("%s has no draft banner and a real date", (route) => {
    expect(text(route)).not.toMatch(/draft|awaiting review|date of publication/i);
    expect(text(route)).toContain(LEGAL_UPDATED);
  });
  it("the only placeholder left is the governing law", () => {
    const placeholders = [...text("privacy"), ...text("terms")].join("").match(/\[[^\]]+\]/g) ?? [];
    expect([...new Set(placeholders)]).toEqual(
      GOVERNING_LAW.startsWith("[") ? [GOVERNING_LAW] : [],
    );
  });
});

describe("install buttons before the store listing", () => {
  it("say coming soon and never link nowhere", () => {
    const h = html("home");
    if (STORE_LIVE) return;
    expect(h).not.toContain("Add to Chrome");
    expect(h).toContain("Coming soon to Chrome");
    expect(h).toContain('id="install"');
    expect(html("privacy")).toContain('href="/#install"');
  });
});
