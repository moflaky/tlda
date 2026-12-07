// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { clean, MAX_CHARS } from "../src/adapters/clean";
import { htmlToText } from "../src/adapters/dom";
import { loadPage } from "./helpers";

function rawBoilerplateText(): string {
  const doc = loadPage("boilerplate-heavy.html");
  return htmlToText(doc.querySelector("main")!);
}

const REQUIREMENT_LINES = [
  "- 6+ years of experience in infrastructure or platform engineering",
  "- Strong knowledge of Kubernetes and Linux internals",
  "- Experience with Terraform or similar tooling",
  "- Bachelor degree in computer science or equivalent experience",
  "- Ability to communicate clearly with distributed teams",
  "- Experience with eBPF",
  "- Prior open source contributions",
  "- Design and ship services in Go",
];

describe("clean", () => {
  const raw = rawBoilerplateText();
  const out = clean(raw);

  it("removes at least 20% of the boilerplate-heavy fixture", () => {
    expect(out.length).toBeLessThanOrEqual(raw.length * 0.8);
  });

  it("keeps every requirement line", () => {
    for (const line of REQUIREMENT_LINES) expect(out).toContain(line);
    expect(out).toContain("Requirements");
    expect(out).toContain("You will design and operate the control plane");
  });

  it("strips about-us, benefits, apply instructions, EEO and cookie text", () => {
    for (const gone of [
      "founded in 2014",
      "401(k) with 4% company match",
      "Learning stipend",
      "game nights",
      "please submit your resume",
      "equal opportunity employer",
      "reasonable accommodations",
      "cookie policy",
    ])
      expect(out.toLowerCase()).not.toContain(gone.toLowerCase());
  });

  it("is idempotent", () => {
    expect(clean(out)).toBe(out);
  });

  it("keeps requirement lines even when they sit under a benefits heading or mention EEO words", () => {
    const t =
      "Benefits\n- Health insurance\n- 5+ years of Rust experience\nEqual opportunity\nWe do not discriminate.";
    const o = clean(t);
    expect(o).toContain("5+ years of Rust experience");
    expect(o).not.toContain("Health insurance");
    expect(o).not.toContain("discriminate");
  });

  it("does not drop requirement bullets that mention applying or accommodations in other words", () => {
    const o = clean(
      "Requirements\n- Experience with cookies and sessions in web apps\n- Ability to apply statistics",
    );
    expect(o).toContain("Experience with cookies and sessions");
    expect(o).toContain("Ability to apply statistics");
  });

  it("falls back to light cleaning when a company-style heading would swallow the post", () => {
    const prose = Array.from(
      { length: 12 },
      (_, i) =>
        `Paragraph ${i} describes the work of the team, the systems it runs and how engineers collaborate day to day.`,
    ).join("\n");
    const post = ["About Larkspur Labs", prose, "Equal opportunity employer."].join("\n");
    const o = clean(post);
    expect(o.length).toBeGreaterThan(post.length * 0.7);
    expect(o).toContain("Paragraph 5 describes");
    expect(o).not.toMatch(/equal opportunity/i);
  });

  it("caps at 12k chars on a line boundary", () => {
    const long = Array.from({ length: 2000 }, (_, i) => `Line number ${i} of the description`).join(
      "\n",
    );
    const o = clean(long);
    expect(o.length).toBeLessThanOrEqual(MAX_CHARS);
    expect(o.length).toBeGreaterThan(MAX_CHARS * 0.9);
    expect(o.endsWith("description")).toBe(true);
  });
});
