// @vitest-environment node
import { readFileSync } from "node:fs";
import { resumeHash } from "@tlda/shared";
import { describe, expect, it, vi } from "vitest";
import { memoryKv } from "../src/lib/kv";
import {
  clearResume,
  getResume,
  parsePastedText,
  parseResumeFile,
  RESUME_MAX_BYTES,
  ResumeError,
  saveResume,
} from "../src/resume";

// pdf.js in Node needs the legacy build; production loads the modern build with a local worker.
vi.mock("../src/resume/pdfjs", async () => ({
  loadPdfjs: async () => import("pdfjs-dist/legacy/build/pdf.mjs"),
}));

const fixture = (name: string, type: string) =>
  new File([readFileSync(new URL(`./fixtures/resume/${name}`, import.meta.url))], name, { type });

describe("parseResumeFile", () => {
  it("parses a PDF", async () => {
    const r = await parseResumeFile(fixture("jordan-example.pdf", "application/pdf"));
    expect(r.text).toContain("Senior Software Engineer");
    expect(r.text).toContain("k8s");
    expect(r.hash).toBe(await resumeHash(r.text));
  });

  it("parses a DOCX", async () => {
    const r = await parseResumeFile(fixture("jordan-example.docx", ""));
    expect(r.text).toContain("Jordan Example");
    expect(r.text).toContain("PostgreSQL");
    expect(r.hash).toBe(await resumeHash(r.text));
  });

  it("rejects files over 2 MB with a typed error", async () => {
    const big = new File([new Uint8Array(RESUME_MAX_BYTES + 1)], "big.pdf", {
      type: "application/pdf",
    });
    await expect(parseResumeFile(big)).rejects.toMatchObject({ code: "too_large" });
    await expect(parseResumeFile(big)).rejects.toBeInstanceOf(ResumeError);
  });

  it("rejects other types and unreadable files", async () => {
    await expect(
      parseResumeFile(new File(["x"], "a.txt", { type: "text/plain" })),
    ).rejects.toMatchObject({
      code: "unsupported_type",
    });
    await expect(parseResumeFile(new File(["not a pdf"], "a.pdf"))).rejects.toMatchObject({
      code: "parse_failed",
    });
  });
});

describe("parsePastedText", () => {
  it("cleans, hashes with the shared function, and caps length", async () => {
    const r = await parsePastedText("  Jane  Doe\r\n\r\n\r\n\r\nEngineer ");
    expect(r.text).toBe("Jane Doe\n\nEngineer");
    expect(r.hash).toBe(await resumeHash(r.text));
    const long = await parsePastedText("word ".repeat(5000));
    expect(long.text.length).toBeLessThanOrEqual(8000);
    expect(long.truncated).toBe(true);
  });

  it("rejects empty text", async () => {
    await expect(parsePastedText(" \n ")).rejects.toMatchObject({ code: "empty" });
  });
});

describe("store", () => {
  it("saves with extracted fields and an injected clock, then clears", async () => {
    const kv = memoryKv();
    const parsed = await parsePastedText(
      "Senior Software Engineer\n7 years of experience\nSkills: React, k8s",
    );
    const saved = await saveResume(kv, parsed, {
      fileName: "cv.pdf",
      now: () => new Date("2026-03-01T00:00:00Z"),
    });
    expect(saved).toMatchObject({
      fileName: "cv.pdf",
      updatedAt: "2026-03-01T00:00:00.000Z",
      title: "Senior Software Engineer",
      yearsExperience: 7,
      hash: parsed.hash,
    });
    expect(saved.skills).toEqual(expect.arrayContaining(["React", "Kubernetes"]));
    expect(await getResume(kv)).toEqual(saved);
    await clearResume(kv);
    expect(await getResume(kv)).toBeNull();
  });
});
