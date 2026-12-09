// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { linkedin } from "../src/adapters/linkedin";
import { NOW } from "./helpers";

const URL = "https://www.linkedin.com/jobs/search-results/?currentJobId=4000000001";
const DESC =
  "<div id='job-details'><p>Build and run the platform. ".repeat(1) +
  "We value reliability and clear writing.</p></div>";

function page(title: string, body = DESC): Document {
  const doc = document.implementation.createHTMLDocument(title);
  doc.body.innerHTML = body;
  return doc;
}

describe("linkedin: document.title fallback", () => {
  it("takes title and company from '{title} | {company} | LinkedIn' when the page has no top card", () => {
    const job = linkedin.extract(
      page("Software Engineer - Agentic AI | Fernhill Group | LinkedIn"),
      {
        url: URL,
        now: NOW,
      },
    )!;
    expect(job.title).toBe("Software Engineer - Agentic AI");
    expect(job.company).toBe("Fernhill Group");
  });

  it("ignores a notification count prefix and keeps a '|' inside the title", () => {
    const job = linkedin.extract(page("(2) Staff SRE | Platform | Fernhill | LinkedIn"), {
      url: URL,
      now: NOW,
    })!;
    expect(job.title).toBe("Staff SRE | Platform");
    expect(job.company).toBe("Fernhill");
  });

  it("leaves company empty when the title does not follow the pattern", () => {
    const doc = page("Jobs | LinkedIn", DESC.replace("<div", "<h1>Data Engineer</h1><div"));
    const job = linkedin.extract(doc, { url: URL, now: NOW })!;
    expect(job.title).toBe("Data Engineer");
    expect(job.company).toBeUndefined();
  });
});
