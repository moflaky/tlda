// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseApplicantCount } from "../src/adapters/dom";
import { applyButtonsFor } from "../src/adapters";
import { linkedin } from "../src/adapters/linkedin";
import { createOverlay } from "../src/content/overlay";
import { startContent } from "../src/content/controller";
import { DEFAULT_SETTINGS } from "../src/lib/settings";
import { loadPage, NOW } from "./helpers";

const VIEW = "https://www.linkedin.com/jobs/view/7001/";
const SEARCH = (id: string) =>
  `https://www.linkedin.com/jobs/search-results/?currentJobId=${id}&keywords=sre`;
const ctx = (url: string) => ({ url, now: NOW });

describe("linkedin 2026 markup (generated class names)", () => {
  it("parses 'Over 100 people clicked apply'", () => {
    expect(parseApplicantCount("Over 100 people clicked apply")).toBe(100);
  });

  it("/jobs/view: title from document.title, fields from the top card", () => {
    const doc = loadPage("linkedin-2026-view.html");
    const job = linkedin.extract(doc, ctx(VIEW))!;
    expect(job).toMatchObject({
      source: "linkedin",
      title: "Platform Reliability Engineer",
      company: "Brightloom",
      location: "Harbor Falls Area",
    });
    expect(job.meta).toEqual({
      postedAt: "2026-11-30",
      repostedLabel: true,
      applicantCount: 100,
      applyUrl: "https://jobs.brightloom.example/apply/42",
      easyApply: false,
    });
  });

  it("description excludes About the company and the '… more' button", () => {
    const job = linkedin.extract(loadPage("linkedin-2026-view.html"), ctx(VIEW))!;
    expect(job.text).toContain("4+ years running Kubernetes in production");
    expect(job.text).not.toMatch(/garage|About the company|more\s*$|…/);
  });

  it("does not count 'More jobs' cards or filter chips as apply buttons", () => {
    const doc = loadPage("linkedin-2026-view.html");
    const btns = applyButtonsFor(doc, VIEW);
    expect(btns).toHaveLength(1);
    expect(btns[0]!.getAttribute("aria-label")).toBe("Apply on company website");
  });

  it("search-results: title link for currentJobId, Easy Apply, list cards ignored", () => {
    const doc = loadPage("linkedin-2026-search.html");
    const job = linkedin.extract(doc, ctx(SEARCH("7001")))!;
    expect(job).toMatchObject({
      title: "Platform Reliability Engineer",
      company: "Brightloom",
      location: "Harbor Falls Area",
    });
    expect(job.meta).toEqual({
      postedAt: "2026-12-04",
      repostedLabel: true,
      applicantCount: 45,
      easyApply: true,
    });
    expect(job.text).toContain("Kubernetes in production");
    expect(job.text).not.toMatch(/must not leak|more/);
    expect(linkedin.applyButtons(doc)).toHaveLength(1);
  });

  it("falls back per field and never throws on odd pages", () => {
    const doc = new DOMParser().parseFromString(
      "<title>Jobs | LinkedIn</title><h2>About the job</h2><p>x</p>",
      "text/html",
    );
    expect(() => linkedin.extract(doc, ctx(SEARCH("1")))).not.toThrow();
    expect(linkedin.extract(doc, ctx(SEARCH("1")))).toBeNull();
    expect(linkedin.applyButtons(doc)).toEqual([]);
  });
});

describe("SPA job switch on the 2026 layout", () => {
  let stop: (() => void) | undefined;
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    stop?.();
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("re-detects when currentJobId and the detail pane change", async () => {
    document.body.innerHTML = loadPage("linkedin-2026-search.html").body.innerHTML;
    document.title = "Jobs | LinkedIn";
    const url = { v: SEARCH("7001") };
    const changes: (string | null)[] = [];
    const c = startContent({
      doc: document,
      win: window,
      overlay: createOverlay(document),
      getUrl: () => url.v,
      now: () => NOW,
      send: (async () => null) as never,
      getSettings: async () => DEFAULT_SETTINGS,
      onSettingsChange: () => () => undefined,
      onJobChange: (j) => changes.push(j?.title ?? null),
    });
    stop = c.stop;
    await vi.advanceTimersByTimeAsync(0);
    expect(c.current()?.title).toBe("Platform Reliability Engineer");

    url.v = SEARCH("7002");
    const pane = document.querySelector(".a3")!;
    const link = pane.querySelector<HTMLAnchorElement>("a.t7qq1")!;
    link.href = "/jobs/view/7002/";
    link.textContent = "Data Clerk";
    await vi.advanceTimersByTimeAsync(999);
    expect(c.current()?.title).toBe("Data Clerk");
    expect(c.current()?.url).toBe(SEARCH("7002"));
    expect(changes).toEqual(["Platform Reliability Engineer", "Data Clerk"]);
  });
});
