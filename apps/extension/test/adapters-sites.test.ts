// @vitest-environment jsdom
import { JobInputSchema } from "@tlda/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyButtonsFor, extractJob, pickAdapter } from "../src/adapters";
import { ashby } from "../src/adapters/ashby";
import { indeed } from "../src/adapters/indeed";
import { lever } from "../src/adapters/lever";
import { workday } from "../src/adapters/workday";
import { startContent } from "../src/content/controller";
import { createOverlay } from "../src/content/overlay";
import { waitForElement } from "../src/content/waitFor";
import { DEFAULT_SETTINGS } from "../src/lib/settings";
import { loadPage, NOW } from "./helpers";

const ctx = (url: string) => ({ url, now: NOW });

const IND = "https://www.indeed.com/viewjob?jk=abc123";
const IND_PANE = "https://www.indeed.com/jobs?q=accountant&vjk=def456";
const LEV = "https://jobs.lever.co/quillmark/6b1f1d1e-1c2a-4b3c-8d4e-5f6a7b8c9d0e";
const LEV2 = "https://jobs.lever.co/tidewater/0a1b2c3d-1111-2222-3333-444455556666";
const ASH = "https://jobs.ashbyhq.com/northgate/3f1c2d3e-aaaa-bbbb-cccc-111122223333";
const ASH2 = "https://jobs.ashbyhq.com/brightloom/9a8b7c6d-1111-2222-3333-444455556666";
const WD =
  "https://alderwood.wd5.myworkdayjobs.com/en-US/alderwood/job/Omaha/Regional-Claims-Adjuster_R-1042";
const WD2 = "https://fenwick.wd1.myworkdayjobs.com/Careers/job/Chicago/Treasury-Analyst_R-77";

describe("matches()", () => {
  it("indeed", () => {
    expect(indeed.matches(IND)).toBe(true);
    expect(indeed.matches(IND_PANE)).toBe(true);
    expect(indeed.matches("https://www.indeed.com/")).toBe(false);
    expect(indeed.matches("https://notindeed.com/viewjob")).toBe(false);
  });
  it("lever", () => {
    expect(lever.matches(LEV)).toBe(true);
    expect(lever.matches("https://jobs.lever.co/quillmark")).toBe(false);
    expect(lever.matches("https://lever.co/x/y")).toBe(false);
  });
  it("ashby", () => {
    expect(ashby.matches(ASH)).toBe(true);
    expect(ashby.matches("https://jobs.ashbyhq.com/northgate")).toBe(false);
  });
  it("workday", () => {
    expect(workday.matches(WD)).toBe(true);
    expect(workday.matches("https://alderwood.wd5.myworkdayjobs.com/en-US/alderwood")).toBe(false);
    expect(workday.matches("https://myworkdayjobs.com.evil.example/job/x")).toBe(false);
  });
  it("registry routes each host to its adapter", () => {
    expect(pickAdapter(IND).name).toBe("indeed");
    expect(pickAdapter(LEV).name).toBe("lever");
    expect(pickAdapter(ASH).name).toBe("ashby");
    expect(pickAdapter(WD).name).toBe("workday");
  });
});

describe("indeed adapter", () => {
  it("viewjob with Indeed Apply", () => {
    const doc = loadPage("indeed-viewjob-easy.html");
    const job = indeed.extract(doc, ctx(IND))!;
    expect(JobInputSchema.safeParse(job).success).toBe(true);
    expect(job).toMatchObject({
      source: "indeed",
      company: "Copperline Logistics",
      location: "Tulsa, OK 74103",
    });
    expect(job.title).toContain("Warehouse Operations Lead");
    expect(job.meta).toEqual({ postedAt: "2026-12-03", easyApply: true });
    expect(job.text).toContain("3+ years leading a warehouse shift");
    expect(applyButtonsFor(doc, IND).map((b) => b.id)).toEqual(["indeedApplyButton"]);
  });

  it("search pane: external apply, ignores result cards", () => {
    const doc = loadPage("indeed-search-pane-external.html");
    const job = indeed.extract(doc, ctx(IND_PANE))!;
    expect(job).toMatchObject({
      title: "Staff Accountant",
      company: "Hollis & Pike CPAs",
      location: "Remote",
    });
    expect(job.meta).toEqual({
      postedAt: "2026-12-07",
      applyUrl: "https://careers.hollispike.example/apply/sa-77",
      easyApply: false,
    });
    const btns = indeed.applyButtons(doc);
    expect(btns).toHaveLength(1);
    expect(btns[0]!.textContent).toBe("Apply on company site");
  });

  it("falls back to the document title when testids are gone", () => {
    const doc = loadPage("indeed-viewjob-easy.html");
    doc.querySelectorAll("[data-testid]").forEach((e) => e.removeAttribute("data-testid"));
    doc.querySelector("h1")!.remove();
    const job = indeed.extract(doc, ctx(IND))!;
    expect(job).toMatchObject({
      title: "Warehouse Operations Lead",
      company: "Copperline Logistics",
      location: "Tulsa, OK",
    });
  });

  it("returns null without a description and never throws", () => {
    const doc = loadPage("indeed-viewjob-easy.html");
    doc.querySelector("#jobDescriptionText")!.remove();
    expect(indeed.extract(doc, ctx(IND))).toBeNull();
    expect(indeed.extract(new DOMParser().parseFromString("", "text/html"), ctx(IND))).toBeNull();
  });
});

describe("lever adapter", () => {
  it("posting page", () => {
    const doc = loadPage("lever-posting.html");
    const job = lever.extract(doc, ctx(LEV))!;
    expect(JobInputSchema.safeParse(job).success).toBe(true);
    expect(job).toMatchObject({
      source: "lever",
      title: "Senior Platform Engineer",
      company: "Quillmark",
      location: "Denver, CO · Hybrid",
      meta: { easyApply: false },
    });
    expect(job.text).toContain("Operate three production clusters");
    expect(job.text).toContain("6+ years of infrastructure experience");
    expect(job.text).not.toMatch(/equal opportunity/i);
    expect(lever.applyButtons(doc)).toHaveLength(1);
  });

  it("falls back to JSON-LD company, else leaves it undefined", () => {
    const doc = loadPage("lever-posting-ld.html");
    const job = extractJob(doc, ctx(LEV2))!;
    expect(job).toMatchObject({
      source: "lever",
      title: "Data Analyst",
      company: "Tidewater Labs",
      location: "Remote - US",
    });
    expect(job.meta.postedAt).toBe("2026-11-20"); // enriched from JSON-LD
    doc.querySelector("script")!.remove();
    doc.title = "";
    expect(lever.extract(doc, ctx(LEV2))!.company).toBeUndefined();
  });

  it("returns null on a page with no description", () => {
    const doc = new DOMParser().parseFromString("<h2>Hi</h2>", "text/html");
    expect(lever.extract(doc, ctx(LEV))).toBeNull();
  });
});

describe("ashby adapter", () => {
  it("posting with generated class names", () => {
    const doc = loadPage("ashby-posting.html");
    const job = ashby.extract(doc, ctx(ASH))!;
    expect(JobInputSchema.safeParse(job).success).toBe(true);
    expect(job).toMatchObject({
      source: "ashby",
      title: "Product Designer",
      company: "Northgate Robotics",
      location: "Boston, MA",
    });
    expect(job.text).toContain("4+ years designing complex tools");
    const btns = ashby.applyButtons(doc);
    expect(btns).toHaveLength(1);
    expect(btns[0]!.getAttribute("href")).toMatch(/\/application$/);
  });

  it("works with no class names at all", () => {
    const doc = loadPage("ashby-no-classes.html");
    const job = ashby.extract(doc, ctx(ASH2))!;
    expect(job).toMatchObject({
      title: "Support Engineer",
      company: "Brightloom",
      location: "Remote (Europe)",
    });
    expect(job.text).toContain("HL7");
    expect(applyButtonsFor(doc, ASH2)).toHaveLength(1);
  });

  it("is null before the overview renders", () => {
    const doc = new DOMParser().parseFromString("<div id='root'></div>", "text/html");
    expect(ashby.extract(doc, ctx(ASH))).toBeNull();
  });
});

describe("workday adapter", () => {
  it("job page via data-automation-id", () => {
    const doc = loadPage("workday-job.html");
    const job = workday.extract(doc, ctx(WD))!;
    expect(JobInputSchema.safeParse(job).success).toBe(true);
    expect(job).toMatchObject({
      source: "workday",
      title: "Regional Claims Adjuster",
      company: "Alderwood Mutual",
    });
    expect(job.location).toContain("Omaha, NE");
    expect(job.meta).toEqual({ postedAt: "2026-11-30", easyApply: false });
    expect(job.text).toContain("2+ years of claims experience");
    expect(workday.applyButtons(doc)).toHaveLength(1);
  });

  it("without JSON-LD the company is undefined", () => {
    const job = workday.extract(loadPage("workday-job-nold.html"), ctx(WD2))!;
    expect(job).toMatchObject({
      title: "Treasury Analyst",
      location: "Chicago, IL",
    });
    expect(job.company).toBeUndefined();
    expect(job.meta.postedAt).toBe("2026-12-07");
  });

  it("is null until the description node exists", () => {
    expect(workday.extract(loadPage("workday-loading.html"), ctx(WD2))).toBeNull();
  });
});

describe("waitForElement", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("resolves true as soon as the node appears", async () => {
    const p = waitForElement(document, "#late", 5000);
    await vi.advanceTimersByTimeAsync(1000);
    document.body.insertAdjacentHTML("beforeend", "<div id='late'></div>");
    await expect(p).resolves.toBe(true);
  });
  it("resolves false after the timeout", async () => {
    const p = waitForElement(document, "#never", 5000);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(p).resolves.toBe(false);
  });
  it("resolves immediately when already present", async () => {
    document.body.innerHTML = "<div id='here'></div>";
    await expect(waitForElement(document, "#here")).resolves.toBe(true);
  });
});

describe("controller on a slow Workday render", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.head.innerHTML = "";
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("detects the job after the description arrives, well past the 3 s settle window", async () => {
    document.body.innerHTML = loadPage("workday-loading.html").body.innerHTML;
    const c = startContent({
      doc: document,
      win: window,
      overlay: createOverlay(document),
      getUrl: () => WD2,
      now: () => NOW,
      send: (async () => null) as never,
      getSettings: async () => DEFAULT_SETTINGS,
      onSettingsChange: () => () => undefined,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(c.current()).toBeNull();

    await vi.advanceTimersByTimeAsync(4500); // still loading, beyond settleMs
    expect(c.current()).toBeNull();

    document.body.innerHTML = loadPage("workday-job-nold.html").body.innerHTML; // render completes
    await vi.advanceTimersByTimeAsync(1000);
    expect(c.current()?.title).toBe("Treasury Analyst");
    c.stop();
  });
});

describe("live-structure fixtures", () => {
  it("indeed pane: vj-job-title, company-info-metadata, heading sibling, applystart redirect", () => {
    const doc = loadPage("indeed-live-pane.html");
    const job = indeed.extract(doc, ctx("https://www.indeed.com/jobs?q=loan&vjk=zzz999"))!;
    expect(job).toMatchObject({
      source: "indeed",
      title: "Loan Processor",
      company: "MAPLE BEND CREDIT UNION",
      location: "51 Orchard Lane, Fairhaven, WA 98225",
    });
    expect(job.text).toContain("2+ years of loan processing experience");
    expect(job.meta).toEqual({ easyApply: false }); // redirector href: no applyUrl
    expect(indeed.applyButtons(doc).map((b) => b.getAttribute("data-testid"))).toEqual([
      "viewjob-apply",
    ]);
    const easy = loadPage("indeed-live-pane.html");
    easy.querySelector("[data-testid='viewjob-apply']")!.textContent = "Apply now";
    expect(
      indeed.extract(easy, ctx("https://www.indeed.com/jobs?q=loan&vjk=zzz999"))!.meta.easyApply,
    ).toBe(true);
  });

  it("lever: requirements section is kept, categories parsed, logo suffix stripped", () => {
    const doc = loadPage("lever-live.html");
    const job = lever.extract(
      doc,
      ctx("https://jobs.lever.co/stonebridge/c0ffee00-1111-2222-3333-444455556666"),
    )!;
    expect(job).toMatchObject({
      title: "Administrative Business Partner",
      company: "Stonebridge Systems",
      location: "London, United Kingdom · On-site",
    });
    expect(job.text).toContain("support the regional director");
    expect(job.text.indexOf("regional director")).toBeLessThan(
      job.text.indexOf("3+ years supporting"),
    );
    expect(lever.applyButtons(doc)).toHaveLength(2);
    // categories-only markup still yields a location and workplace
    doc.querySelectorAll(".location, .workplaceTypes").forEach((e) => e.remove());
    doc.querySelector(".posting-categories")!.innerHTML =
      "London, United Kingdom / Administrative / Full-time / On-site";
    expect(
      lever.extract(
        doc,
        ctx("https://jobs.lever.co/stonebridge/c0ffee00-1111-2222-3333-444455556666"),
      )!.location,
    ).toBe("London, United Kingdom · On-site");
  });

  it("ashby: stable description class, label/value fields", () => {
    const doc = loadPage("ashby-live.html");
    const job = ashby.extract(
      doc,
      ctx("https://jobs.ashbyhq.com/kestrel/aa11bb22-0000-1111-2222-333344445555"),
    )!;
    expect(job).toMatchObject({
      title: "Research Engineer",
      company: "Kestrel AI",
      location: "San Francisco",
    });
    expect(job.text).toContain("Strong PyTorch");
    expect(job.text).not.toContain("Offers Equity");
    expect(ashby.applyButtons(doc).length).toBeGreaterThanOrEqual(1);
  });

  it("workday: joins locations, strips the entity code, prefers JSON-LD datePosted", () => {
    const doc = loadPage("workday-live.html");
    const job = workday.extract(
      doc,
      ctx(
        "https://orbitron.wd5.myworkdayjobs.com/en-US/orbitron/job/Santa-Clara/Systems-Technician_JR100",
      ),
    )!;
    expect(job).toMatchObject({
      title: "Systems Technician",
      company: "Orbitron Industries USA",
      location: "US, CA, Santa Clara; US, CO, Remote",
    });
    expect(job.meta.postedAt).toBe("2026-12-07");
    // hidden label with no <dd>: label is dropped from the value
    doc.querySelectorAll("script").forEach((s) => s.remove());
    doc.querySelector("[data-automation-id='postedOn']")!.innerHTML =
      "<span>posted on</span><span>Posted 3 Days Ago</span>";
    expect(
      workday.extract(
        doc,
        ctx("https://orbitron.wd5.myworkdayjobs.com/en-US/orbitron/job/x/y_JR1"),
      )!.meta.postedAt,
    ).toBe("2026-12-04");
  });
});
