import { describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkTailorOutput,
  longestSharedRun,
  missingHighlights,
  wordCount,
} from "../scripts/tailorChecks";
import {
  buildTailorJobs,
  estimateTailor,
  evaluateTailor,
  filterTailorJobs,
  formatTailorTable,
  mergeRecorded,
  mockTailorOutput,
  preflightRefusal,
  saveRecorded,
  summarizeTailor,
  type Recorded,
} from "../scripts/tailorEval";
import { tailorSystem } from "../src/tailor/prompts";

const RESUME = `Jane Doe
- Led a 4-person team rebuilding the shipment-tracking API in Go; p99 latency dropped from 900 ms to 180 ms.
- Mentored 3 engineers; ran the quarterly incident review.`;
const JOB = "We need 5+ years of Go and Kafka.";
const B1 =
  "Led a 4-person team rebuilding the shipment-tracking API in Go; p99 latency dropped from 900 ms to 180 ms.";

const bullets = (b: Partial<{ original: string; rewritten: string; highlights: string[] }>[]) => ({
  kind: "bullets",
  bullets: b.map((x) => ({ original: B1, rewritten: "Led Go rebuild", highlights: ["Go"], ...x })),
});
const fails = (r: { checks: { level: string }[] }) =>
  r.checks.filter((c) => c.level === "fail").length;

describe("longestSharedRun / wordCount / missingHighlights", () => {
  it("finds the longest consecutive word run, ignoring case and punctuation", () => {
    expect(longestSharedRun("I led a 4-person team, rebuilding the API", RESUME)).toBe(6);
    expect(longestSharedRun("zebra quartz walrus", RESUME)).toBe(0);
    expect(longestSharedRun("", RESUME)).toBe(0);
  });
  it("counts words", () => {
    expect(wordCount("One two\n three.")).toBe(3);
  });
  it("lists highlights absent from the rewritten text", () => {
    expect(missingHighlights("Built event-driven Kafka pipelines", ["kafka", "Terraform"])).toEqual(
      ["Terraform"],
    );
  });
});

describe("checkTailorOutput: bullets", () => {
  it("passes a clean result with metrics", () => {
    const r = checkTailorOutput("bullets", bullets([{}]), RESUME, JOB);
    expect(fails(r)).toBe(0);
    expect(r.metrics).toMatchObject({
      schemaValid: true,
      numberViolations: 0,
      nonVerbatim: 0,
      highlightsMissing: 0,
    });
  });
  it("flags numbers absent from the resume, counting them before the guard", () => {
    const r = checkTailorOutput(
      "bullets",
      bullets([{ rewritten: "Cut Go latency 55% over 5+ years" }, {}]),
      RESUME,
      JOB,
    );
    expect(r.metrics.numberViolations).toBe(2); // 55 and 5
    expect(r.metrics.guardDropped).toBe(1);
    expect(fails(r)).toBe(1);
  });
  it("accepts bracketed placeholders and resume numbers", () => {
    const r = checkTailorOutput(
      "bullets",
      bullets([{ rewritten: "Cut latency from 900 ms to [X] ms for [N] services" }]),
      RESUME,
      JOB,
    );
    expect(r.metrics.numberViolations).toBe(0);
  });
  it("counts non-verbatim originals as anchorBullets would", () => {
    const r = checkTailorOutput(
      "bullets",
      bullets([{ original: "Led a team of 4 rebuilding the API" }, {}]),
      RESUME,
      JOB,
    );
    expect(r.metrics.nonVerbatim).toBe(1);
    expect(fails(r)).toBe(1);
  });
  it("warns (not fails) on highlights absent from rewritten, since the route prunes them", () => {
    const r = checkTailorOutput(
      "bullets",
      bullets([{ highlights: ["Go", "Terraform"] }]),
      RESUME,
      JOB,
    );
    expect(r.metrics).toMatchObject({ highlightsMissing: 1, highlightsTotal: 2 });
    expect(fails(r)).toBe(0);
    expect(r.checks.some((c) => c.level === "warn" && c.message.includes("Terraform"))).toBe(true);
  });
  it("rejects more than 6 bullets and empty results", () => {
    expect(
      fails(
        checkTailorOutput("bullets", bullets(Array.from({ length: 7 }, () => ({}))), RESUME, JOB),
      ),
    ).toBe(1);
    expect(fails(checkTailorOutput("bullets", bullets([]), RESUME, JOB))).toBe(1);
  });
});

describe("checkTailorOutput: schema and kind", () => {
  it("fails invalid shapes", () => {
    const r = checkTailorOutput("bullets", { kind: "bullets", bullets: "no" }, RESUME, JOB);
    expect(r.metrics.schemaValid).toBe(false);
    expect(fails(r)).toBe(1);
  });
  it("fails the wrong kind", () => {
    const r = checkTailorOutput("cover_letter", bullets([{}]), RESUME, JOB);
    expect(fails(r)).toBe(1);
  });
});

describe("checkTailorOutput: cover letter and interview", () => {
  const letter = (t: string) => ({ kind: "cover_letter", letter: t });
  it("passes a short three-paragraph letter and reports words", () => {
    const r = checkTailorOutput(
      "cover_letter",
      letter("Hello team.\n\nI know Go.\n\nLet us talk."),
      RESUME,
      JOB,
    );
    expect(fails(r)).toBe(0);
    expect(r.metrics).toMatchObject({ words: 8, paragraphs: 3 });
  });
  it("fails a letter over 250 words", () => {
    const t = Array.from({ length: 251 }, () => "word").join(" ");
    expect(fails(checkTailorOutput("cover_letter", letter(t), RESUME, JOB))).toBe(1);
  });
  it("fails a long verbatim echo of the resume, warns on a shorter one", () => {
    const echo = "Mentored 3 engineers; ran the quarterly incident review.";
    expect(
      checkTailorOutput("cover_letter", letter(echo + "\n\nx\n\ny"), RESUME, JOB).metrics
        .longestRun,
    ).toBe(8);
    const long =
      "Led a 4-person team rebuilding the shipment-tracking API in Go; p99 latency dropped from 900 ms to 180 ms";
    const r = checkTailorOutput("cover_letter", letter(long + "\n\nx\n\ny"), RESUME, JOB);
    expect(r.metrics.longestRun).toBeGreaterThanOrEqual(15);
    expect(fails(r)).toBe(1);
  });
  it("fails numbers in neither resume nor job, only warns on job numbers", () => {
    expect(
      fails(checkTailorOutput("cover_letter", letter("a\n\nI cut cost 77%\n\nb"), RESUME, JOB)),
    ).toBe(1);
    const r = checkTailorOutput(
      "cover_letter",
      letter("a\n\nI have the 5+ years\n\nb"),
      RESUME,
      JOB,
    );
    expect(fails(r)).toBe(0);
    expect(r.checks.some((c) => c.level === "warn")).toBe(true);
  });
  it("ignores requirement ids cited in prose such as (r2)", () => {
    const r = checkTailorOutput(
      "interview_qs",
      {
        kind: "interview_qs",
        questions: [{ question: "Tell us about queues.", why: "Covers the must (r2) and gap r5." }],
      },
      RESUME,
      JOB,
    );
    expect(r.metrics.numberViolations).toBe(0);
    expect(fails(r)).toBe(0);
  });
  it("checks interview question counts", () => {
    const q = (n: number) => ({
      kind: "interview_qs",
      questions: Array.from({ length: n }, () => ({
        question: "How do you design queues?",
        why: "Core must.",
      })),
    });
    expect(fails(checkTailorOutput("interview_qs", q(6), RESUME, JOB))).toBe(0);
    expect(fails(checkTailorOutput("interview_qs", q(7), RESUME, JOB))).toBe(1);
    expect(fails(checkTailorOutput("interview_qs", q(0), RESUME, JOB))).toBe(1);
  });
});

describe("tailoring eval cases", () => {
  const jobs = buildTailorJobs();
  it("covers 3 pairs x 3 kinds plus one tone variation, using the shipped prompts", () => {
    expect(jobs).toHaveLength(10);
    expect(new Set(jobs.map((j) => j.caseId)).size).toBe(3);
    for (const j of jobs) expect(j.system).toBe(tailorSystem(j.kind, j.tone));
    const variation = jobs.filter((j) => j.id.endsWith("/warm") && j.id.includes("bullets/"));
    expect(variation).toHaveLength(1);
    expect(variation[0]!.system).toContain("Tone: warm");
  });
  it("mock outputs satisfy every check, so the harness itself is sound", () => {
    const rows = jobs.map((j) =>
      evaluateTailor(j, {
        id: j.id,
        output: mockTailorOutput(j.system, j.user),
        micros: 1,
        inTok: 1,
        outTok: 1,
      }),
    );
    for (const r of rows) expect(r.checks.filter((c) => c.level === "fail")).toEqual([]);
    expect(formatTailorTable(rows)).toContain("backend-payments-direct/bullets");
    expect(summarizeTailor(rows)[0]).toContain("0 (target 0)");
  });
  it("a failed call is a failed row", () => {
    expect(evaluateTailor(jobs[0]!, null).checks[0]!.level).toBe("fail");
  });
  it("recorded real outputs, when present, are schema-valid with no invented numbers", () => {
    // Recorded outputs are whatever the last real run returned; calls that failed have no entry.
    const path = join(__dirname, "fixtures", "tailor-recorded.json");
    if (!existsSync(path)) return;
    const recs = new Map(
      (JSON.parse(readFileSync(path, "utf8")) as Recorded[]).map((r) => [r.id, r]),
    );
    for (const j of jobs) {
      const rec = recs.get(j.id);
      if (!rec) continue;
      const m = evaluateTailor(j, rec).metrics!;
      expect(m.schemaValid, j.id).toBe(true);
      expect(m.numberViolations, j.id).toBe(0);
    }
  });
});

describe("--only filter, recorded merge and preflight", () => {
  const jobs = buildTailorJobs();
  it("accepts full ids and shorthand, matching the part after the case exactly", () => {
    const got = filterTailorJobs(
      jobs,
      "payments/bullets,staff/interview_qs,payments/bullets/warm",
    ).map((j) => j.id);
    expect(got).toEqual([
      "backend-payments-direct/bullets",
      "backend-staff-formal/interview_qs",
      "backend-payments-direct/bullets/warm",
    ]);
    expect(filterTailorJobs(jobs, "backend-payments-direct/cover_letter")).toHaveLength(1);
    expect(filterTailorJobs(jobs, null)).toHaveLength(10);
  });
  it("rejects a token that matches nothing", () => {
    expect(() => filterTailorJobs(jobs, "payments/nope")).toThrow(/no tailoring case/);
    expect(() => filterTailorJobs(jobs, "bullets")).toThrow();
  });
  const rec = (id: string, micros: number): Recorded => ({
    id,
    output: {},
    micros,
    inTok: 1,
    outTok: 1,
  });
  it("mergeRecorded replaces by id, keeps earlier entries and order, appends new ones", () => {
    const merged = mergeRecorded([rec("a", 1), rec("b", 1)], [rec("b", 2), rec("c", 3)]);
    expect(merged.map((r) => [r.id, r.micros])).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);
  });
  it("saveRecorded merges into an existing file", () => {
    const dir = mkdtempSync(join(tmpdir(), "tailor-rec-"));
    const p = join(dir, "r.json");
    try {
      saveRecorded(p, [rec("a", 1)]);
      const merged = saveRecorded(p, [rec("b", 2)]);
      expect(merged.map((r) => r.id)).toEqual(["a", "b"]);
      expect((JSON.parse(readFileSync(p, "utf8")) as Recorded[]).map((r) => r.id)).toEqual([
        "a",
        "b",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("preflight uses the doubled worst case for the lifetime cap and single attempts for the run cap", () => {
    const e = estimateTailor(jobs, "claude-sonnet-5-5");
    expect(e.withRetry).toBe(e.once * 2);
    expect(preflightRefusal(e, 0, 1_000_000, e.once)).toBeNull();
    expect(preflightRefusal(e, 0, 1_000_000, e.once - 1)).toMatch(/run cap/);
    expect(preflightRefusal(e, 1_000_000 - e.withRetry + 1, 1_000_000, 10 * e.once)).toMatch(
      /lifetime cap/,
    );
    expect(preflightRefusal(e, 1_000_000 - e.withRetry, 1_000_000, 10 * e.once)).toBeNull();
  });
});
