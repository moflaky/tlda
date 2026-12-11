import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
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
  ])("mentions %s", (re) => expect(t).toMatch(re));
});

describe("terms", () => {
  it("is clearly marked as a draft awaiting review", () => {
    expect(text("terms")).toMatch(/Draft: these terms are awaiting review/);
  });
});
