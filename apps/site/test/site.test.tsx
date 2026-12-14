import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { routeFor, type Route } from "../src/routes";

const html = (route: Route) => renderToStaticMarkup(<App route={route} />);
const text = (route: Route) =>
  html(route)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

describe("routeFor", () => {
  it.each([
    ["/", "home"],
    ["/privacy", "privacy"],
    ["/privacy/", "privacy"],
    ["/terms", "terms"],
    ["/v2/anything", "not-found"],
  ] as const)("%s → %s", (path, route) => expect(routeFor(path)).toBe(route));
});

describe("landing placeholder", () => {
  it("names the product and says it is coming soon", () => {
    const t = text("home");
    expect(t).toContain("tl;da — Job Market Index");
    expect(t).toContain("A free, public index of tech job postings from public job boards");
    expect(t).toContain("Coming soon.");
  });

  it("has no pricing, install buttons or sign-in", () => {
    expect(text("home")).not.toMatch(/\$\d|pricing|install|chrome|sign in|add to/i);
  });
});

describe("copy rules", () => {
  it.each(["home", "privacy", "terms"] as const)(
    "%s never labels a posting fake or real",
    (route) => {
      expect(text(route)).not.toMatch(/\bfake\b/i);
      expect(text(route)).not.toMatch(/\breal (job|post|listing)s?\b|\bjob is real\b/i);
    },
  );
});

describe("no runtime network", () => {
  it.each(["home", "privacy", "terms", "not-found"] as const)(
    "%s loads nothing from another origin",
    (route) => {
      expect(html(route)).not.toMatch(/<(img|script|link|iframe)[^>]+(src|href)="https?:/i);
    },
  );
});

describe("interim legal text", () => {
  it("privacy: no payments or accounts, public APIs, no tracking cookies", () => {
    const t = text("privacy");
    expect(t).toMatch(/no accounts and takes no payments/);
    expect(t).toMatch(/public job-board APIs/);
    expect(t).toMatch(/no tracking cookies/);
  });

  it("terms: clearly marked as a draft awaiting review", () => {
    expect(text("terms")).toMatch(/Draft: these terms are awaiting review/);
  });
});
