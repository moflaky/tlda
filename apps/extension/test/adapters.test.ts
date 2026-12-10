// @vitest-environment jsdom
import { JobInputSchema } from "@tlda/shared";
import { describe, expect, it } from "vitest";
import { applyButtonsFor, extractJob, pickAdapter } from "../src/adapters";
import { greenhouse } from "../src/adapters/greenhouse";
import { jsonld } from "../src/adapters/jsonld";
import { linkedin } from "../src/adapters/linkedin";
import { readability } from "../src/adapters/readability";
import { parseApplicantCount, resolveRelativeDate } from "../src/adapters/dom";
import { loadPage, NOW } from "./helpers";

const LI = "https://www.linkedin.com/jobs/view/3900000001/";
const ctx = (url: string) => ({ url, now: NOW });

describe("relative dates (injected clock)", () => {
  it("resolves common labels", () => {
    expect(resolveRelativeDate("3 days ago", NOW)).toBe("2026-12-04");
    expect(resolveRelativeDate("Reposted 2 weeks ago", NOW)).toBe("2026-11-23");
    expect(resolveRelativeDate("1 month ago", NOW)).toBe("2026-11-07");
    expect(resolveRelativeDate("5 hours ago", NOW)).toBe("2026-12-07");
    expect(resolveRelativeDate("yesterday", NOW)).toBe("2026-12-06");
    expect(resolveRelativeDate("Austin, TX", NOW)).toBeUndefined();
  });
  it("parses applicant counts", () => {
    expect(parseApplicantCount("Over 200 applicants")).toBe(200);
    expect(parseApplicantCount("1,250 applicants")).toBe(1250);
    expect(parseApplicantCount("Be among the first 25 applicants")).toBeUndefined();
  });
});

describe("linkedin adapter", () => {
  it("matches only /jobs on linkedin.com", () => {
    expect(linkedin.matches(LI)).toBe(true);
    expect(linkedin.matches("https://www.linkedin.com/jobs/search/?currentJobId=1")).toBe(true);
    expect(linkedin.matches("https://www.linkedin.com/feed/")).toBe(false);
    expect(linkedin.matches("https://example.com/jobs/1")).toBe(false);
  });

  it("job view with external apply and a reposted label", () => {
    const job = linkedin.extract(loadPage("linkedin-view-external.html"), ctx(LI))!;
    expect(JobInputSchema.safeParse(job).success).toBe(true);
    expect(job).toMatchObject({
      source: "linkedin",
      title: "Senior Data Engineer",
      company: "Brightwell Analytics",
      location: "Austin, TX",
    });
    expect(job.meta).toEqual({
      postedAt: "2026-11-23",
      repostedLabel: true,
      applicantCount: 100,
      applyUrl: "https://careers.brightwell.example/jobs/de-221?src=li",
      easyApply: false,
    });
    expect(job.text).toContain("5+ years of experience building data pipelines in Python");
    expect(job.text).not.toMatch(/equal opportunity|Unlimited PTO/i);
  });

  it("job view with Easy Apply", () => {
    const job = linkedin.extract(loadPage("linkedin-view-easyapply.html"), ctx(LI))!;
    expect(job.title).toBe("Product Designer");
    expect(job.location).toBe("Remote");
    expect(job.meta).toEqual({ postedAt: "2026-12-04", applicantCount: 47, easyApply: true });
    expect(job.meta.repostedLabel).toBeUndefined();
  });

  it("search-results right pane reads the detail pane, not the list cards", () => {
    const doc = loadPage("linkedin-search-pane.html");
    const url = "https://www.linkedin.com/jobs/search/?currentJobId=3900000003";
    const job = linkedin.extract(doc, ctx(url))!;
    expect(job.title).toBe("Platform Engineer");
    expect(job.company).toBe("Quillon Systems");
    expect(job.meta).toMatchObject({
      postedAt: "2026-11-07",
      repostedLabel: true,
      applicantCount: 200,
      easyApply: true,
    });
    const buttons = linkedin.applyButtons(doc);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.getAttribute("aria-label")).toMatch(/Platform Engineer at Quillon/);
  });

  it("applyButtons finds the external Apply link", () => {
    const btns = linkedin.applyButtons(loadPage("linkedin-view-external.html"));
    expect(btns.map((b) => b.tagName)).toEqual(["A"]);
  });

  it("rejects non-http(s) apply links (direct and wrapped)", () => {
    const page = (href: string) => {
      const doc = loadPage("linkedin-view-external.html");
      doc.querySelector("a.jobs-apply-button")!.setAttribute("href", href);
      return linkedin.extract(doc, ctx(LI))!.meta.applyUrl;
    };
    expect(page("javascript:alert(1)")).toBeUndefined();
    expect(page("mailto:jobs@example.com")).toBeUndefined();
    expect(page("data:text/html,<script>1</script>")).toBeUndefined();
    expect(
      page("https://www.linkedin.com/jobs/view/externalApply/1?url=javascript%3Aalert(1)"),
    ).toBeUndefined();
    expect(
      page("https://www.linkedin.com/jobs/view/externalApply/1?url=mailto%3Ax%40y.z"),
    ).toBeUndefined();
    expect(page("https://careers.example/apply")).toBe("https://careers.example/apply");
  });

  it("returns null on a page with no job", () => {
    const doc = new DOMParser().parseFromString("<body><p>feed</p></body>", "text/html");
    expect(linkedin.extract(doc, ctx(LI))).toBeNull();
  });
});

describe("greenhouse adapter", () => {
  it("matches both hosts", () => {
    expect(greenhouse.matches("https://job-boards.greenhouse.io/marlow/jobs/1")).toBe(true);
    expect(greenhouse.matches("https://boards.greenhouse.io/tamsin/jobs/2")).toBe(true);
    expect(greenhouse.matches("https://example.com")).toBe(false);
  });

  it("new job-boards layout", () => {
    const doc = loadPage("greenhouse-new.html");
    const job = greenhouse.extract(doc, ctx("https://job-boards.greenhouse.io/marlow/jobs/1"))!;
    expect(job).toMatchObject({
      source: "greenhouse",
      title: "Staff Backend Engineer",
      company: "Marlow & Finch",
      location: "Remote - US",
    });
    expect(job.meta.easyApply).toBe(false);
    expect(job.text).toContain("8+ years of backend engineering experience");
    expect(job.text).not.toContain("Home office stipend");
    expect(greenhouse.applyButtons(doc).length).toBeGreaterThan(0);
  });

  it("classic layout, enriched with JSON-LD dates via the registry", () => {
    const doc = loadPage("greenhouse-classic.html");
    const url = "https://boards.greenhouse.io/tamsin/jobs/2";
    const plain = greenhouse.extract(doc, ctx(url))!;
    expect(plain).toMatchObject({
      title: "QA Lead",
      company: "Tamsin Robotics",
      location: "Pittsburgh, PA",
    });
    expect(plain.meta.postedAt).toBeUndefined();
    const job = extractJob(doc, ctx(url))!;
    expect(job.source).toBe("greenhouse");
    expect(job.meta).toMatchObject({
      postedAt: "2026-11-20",
      validThrough: "2027-01-15T00:00:00Z",
      easyApply: false,
    });
    expect(greenhouse.applyButtons(doc)[0]!.id).toBe("apply_button");
  });
});

describe("jsonld adapter", () => {
  const url = "https://careers.osprey.example/jobs/123";
  it("reads a JobPosting with escaped HTML description", () => {
    const doc = loadPage("jsonld-careers.html");
    const job = jsonld.extract(doc, ctx(url))!;
    expect(job).toMatchObject({
      source: "jsonld",
      title: "Data Analyst",
      company: "Osprey Health",
      location: "Denver, CO, US",
    });
    expect(job.meta).toEqual({ postedAt: "2026-12-01", validThrough: "2027-02-01T23:59:00Z" });
    expect(job.text).toContain("2+ years of SQL experience");
    expect(job.text).not.toContain("<li>");
    expect(jsonld.applyButtons(doc)[0]!.textContent).toBe("Apply now");
  });

  it("handles @graph, array @type, string org and remote", () => {
    const doc = loadPage("jsonld-graph-remote.html");
    const job = jsonld.extract(doc, ctx("https://calder.example/careers/9"))!;
    expect(job).toMatchObject({
      title: "Support Engineer",
      company: "Calder Cloud",
      location: "Remote",
    });
    expect(job.meta.postedAt).toBe("2026-10-30T09:00:00Z");
    expect(job.text).toContain("3 years of experience in support engineering");
  });

  it("returns null without JSON-LD or with malformed JSON-LD", () => {
    const doc = new DOMParser().parseFromString(
      '<head><script type="application/ld+json">{oops</script></head><body>x</body>',
      "text/html",
    );
    expect(jsonld.extract(doc, ctx(url))).toBeNull();
  });
});

describe("readability adapter", () => {
  it("extracts main content without nav, cookie banner or footer", () => {
    const doc = loadPage("readability-plain.html");
    const job = readability.extract(doc, ctx("https://gannet.example/jobs/wom"))!;
    expect(job).toMatchObject({
      source: "readability",
      title: "Warehouse Operations Manager",
      company: "Gannet Logistics",
    });
    expect(job.meta).toEqual({});
    expect(job.text).toContain("5 years of warehouse management experience");
    expect(job.text).toContain("Ability to lift 50 lbs");
    expect(job.text).not.toMatch(/Copyright|cookies|Home/);
    expect(readability.applyButtons(doc)[0]!.textContent).toBe("Apply now");
  });

  it("boilerplate-heavy page still yields a job", () => {
    const job = readability.extract(
      loadPage("boilerplate-heavy.html"),
      ctx("https://larkspur.example/jobs/1"),
    )!;
    expect(job.title).toBe("Senior Platform Engineer");
  });
});

describe("registry", () => {
  it("picks the first matching adapter", () => {
    expect(pickAdapter(LI).name).toBe("linkedin");
    expect(pickAdapter("https://boards.greenhouse.io/a/jobs/1").name).toBe("greenhouse");
    expect(pickAdapter("https://careers.example/jobs/1").name).toBe("jsonld");
  });

  it("falls through jsonld to readability when there is no JSON-LD", () => {
    const job = extractJob(
      loadPage("readability-plain.html"),
      ctx("https://gannet.example/jobs/wom"),
    )!;
    expect(job.source).toBe("readability");
  });

  it("uses jsonld on a generic page", () => {
    const job = extractJob(
      loadPage("jsonld-careers.html"),
      ctx("https://careers.osprey.example/j/1"),
    )!;
    expect(job.source).toBe("jsonld");
  });

  it("applyButtonsFor delegates by URL", () => {
    expect(applyButtonsFor(loadPage("linkedin-view-easyapply.html"), LI)).toHaveLength(1);
  });
});
