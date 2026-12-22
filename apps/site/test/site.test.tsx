import { SKILLS } from "@tlda/shared";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Layout } from "../src/Layout";
import { FIT_EXAMPLE, parseFitSearch } from "../src/fit";
import About from "../src/pages/About";
import { Home } from "../src/pages/Home";
import NotFound from "../src/pages/NotFound";
import Privacy from "../src/pages/Privacy";
import Terms from "../src/pages/Terms";
import { routeFor } from "../src/routes";

// React escapes quotes, apostrophes and ampersands in markup. Decode them so the copy reads as typed.
const text = (el: ReactElement) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const html = (el: ReactElement) => renderToStaticMarkup(el);

describe("routeFor", () => {
  it.each([
    ["/", { route: "home" }],
    ["/explore", { route: "explore" }],
    ["/explore/", { route: "explore" }],
    ["/about", { route: "about" }],
    ["/privacy", { route: "privacy" }],
    ["/privacy/", { route: "privacy" }],
    ["/terms", { route: "terms" }],
    ["/company/acme-robotics", { route: "company", param: "acme-robotics" }],
    ["/company/acme-robotics/", { route: "company", param: "acme-robotics" }],
    ["/posting/1001", { route: "posting", param: "1001" }],
    ["/company/Bad Slug", { route: "not-found" }],
    ["/company/", { route: "not-found" }],
    ["/posting/abc", { route: "not-found" }],
    ["/posting/1/2", { route: "not-found" }],
    ["/v2/anything", { route: "not-found" }],
  ] as const)("%s", (path, match) => expect(routeFor(path)).toEqual(match));
});

describe("pages render with one h1 and landmarks", () => {
  it.each([
    ["home", <Home key="h" />],
    ["about", <About key="a" />],
    ["privacy", <Privacy key="p" />],
    ["terms", <Terms key="t" />],
    ["not-found", <NotFound key="n" />],
  ] as const)("%s", (_name, page) => {
    const out = html(<Layout>{page}</Layout>);
    expect(out.match(/<h1[ >]/g)).toHaveLength(1);
    expect(out).toContain("<header");
    expect(out).toContain('<main id="main"');
    expect(out).toContain("<footer");
    expect(out).toContain('<nav aria-label="Main"');
  });
});

describe("copy rules", () => {
  it.each([
    ["home", <Home key="h" />],
    ["about", <About key="a" />],
    ["privacy", <Privacy key="p" />],
    ["terms", <Terms key="t" />],
  ] as const)("%s never labels a posting fake, real, ghost or a scam", (_n, page) => {
    expect(text(<Layout>{page}</Layout>)).not.toMatch(/\b(fake|real|ghost|scam)\w*/i);
  });
});

describe("no runtime network", () => {
  it.each([
    ["home", <Home key="h" />],
    ["about", <About key="a" />],
    ["privacy", <Privacy key="p" />],
    ["terms", <Terms key="t" />],
    ["not-found", <NotFound key="n" />],
  ] as const)("%s loads nothing from another origin", (_n, page) => {
    expect(html(<Layout>{page}</Layout>)).not.toMatch(
      /<(img|script|link|iframe)[^>]+(src|href)="https?:/i,
    );
  });
});

describe("legal text", () => {
  it("privacy: no accounts, cookies, tracking or ads; hashed IPs; public APIs", () => {
    const t = text(<Privacy />);
    expect(t).toMatch(/no accounts, no payments, no cookies, no tracking and no ads/);
    expect(t).toMatch(/salted hash of your IP address/);
    expect(t).toMatch(/public job-board APIs/);
    expect(t).toContain("Last updated 2026-12-21");
  });

  it("privacy: names the browser storage keys and the /fit address rule", () => {
    const t = text(<Privacy />);
    expect(t).toMatch(/last visit in localStorage/);
    expect(t).toMatch(/kept in sessionStorage, for the tab only/);
    expect(t).toMatch(/Your skills are never sent to tl;da's API/);
    expect(t).toMatch(/bookmarked \/fit\?skills=… link still reaches Cloudflare/);
  });

  it("terms: no warranty and New York law", () => {
    const t = text(<Terms />);
    expect(t).toMatch(/without warranty/);
    expect(t).toMatch(/State of New York/);
    expect(t).toContain("Last updated 2026-12-15");
  });
});

describe("about", () => {
  it("explains closed, reposted, days open, baseline and pay", () => {
    const t = text(<About />);
    expect(t).toMatch(/missing from two checks in a row/i);
    expect(t).toMatch(/within the last 90 days/);
    expect(t).toMatch(/Time open/);
    expect(t).toMatch(/Already open when tracking began/);
    expect(t).toMatch(/US-format amounts/);
    expect(t).toMatch(/does not judge whether a job is genuine/);
    expect(html(<About />)).toContain("data/companies.json");
  });

  it("stack fit: states the method, the measured figures and the AI-labelled line", () => {
    const t = text(<About />);
    expect(t).toMatch(/Stack fit/);
    expect(t).toMatch(/No AI is used in the product/);
    expect(t).toContain(`The list has ${SKILLS.length} skills`);
    expect(t).toMatch(/They cover the 108 skills the list had then/);
    expect(t).toMatch(/never store a description/);
    expect(t).toMatch(/"Also asks for"/);
    expect(t).toMatch(/"Nice to have"/);
    expect(t).toMatch(/"X or Y"/);
    expect(t).toMatch(/Precision: 94\.2%/);
    expect(t).toMatch(/Recall: 96\.0%/);
    expect(t).toMatch(/91\.2%/);
    expect(t).toMatch(/Years: 97\.0%/);
    expect(t).toMatch(/74\.8%/);
    expect(t).toContain(
      "Checked against AI-labelled postings (two labellers and an adjudicator), not human-reviewed.",
    );
    expect(t).toMatch(/Boards on other job systems/);
    expect(t).toMatch(/updated once a day/);
  });
});

describe("home", () => {
  it("links to the stack fit page, whose example search parses to known skills", () => {
    const out = html(<Home />);
    const href = FIT_EXAMPLE;
    expect(out).toContain('href="/fit"');
    expect(text(<Home />)).toMatch(/Find jobs for your stack/);
    const parsed = parseFitSearch(href.slice(href.indexOf("?")));
    expect(parsed.unknown).toEqual([]);
    expect(parsed.skills).toEqual(["typescript", "react", "nodejs", "postgresql"]);
    expect(parsed.min).toBe(3);
    expect(parsed.remote).toBe(true);
    expect(parsed.country).toBe("us");
  });
});
