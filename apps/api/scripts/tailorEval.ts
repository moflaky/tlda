/**
 * Tailoring eval helpers (P2-05): builds the real prompts (tailorSystem / buildTailorUser), the
 * recorded-output file used by --dry, the mock model reply and the printed table.
 * Pure except load/save of the recorded file.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Check } from "../src/prompts/evalRules";
import { buildTailorUser, tailorSystem } from "../src/tailor/prompts";
import { TAILOR_CASES, TAILOR_KINDS, TONE_VARIATION } from "../test/fixtures/tailor";
import { checkTailorOutput, type TailorKind, type TailorMetrics } from "./tailorChecks";

export interface TailorJob {
  id: string; // e.g. "backend-payments-direct/bullets" or ".../bullets/warm"
  caseId: string;
  kind: TailorKind;
  tone: "direct" | "formal" | "warm";
  system: string;
  user: string;
  resumeText: string;
  jobText: string;
}

/** 3 job/resume pairs x 3 kinds with the case tone, plus one tone variation. */
export function buildTailorJobs(): TailorJob[] {
  const make = (c: (typeof TAILOR_CASES)[number], kind: TailorKind, tone: TailorJob["tone"], suffix = ""): TailorJob => ({
    id: `${c.id}/${kind}${suffix}`,
    caseId: c.id,
    kind,
    tone,
    system: tailorSystem(kind, tone),
    user: buildTailorUser({ analysis: c.analysis, match: c.match, resumeText: c.resume.text }),
    resumeText: c.resume.text,
    jobText: c.job.job.text,
  });
  const jobs = TAILOR_CASES.flatMap((c) => TAILOR_KINDS.map((k) => make(c, k, c.tone)));
  const base = TAILOR_CASES.find((c) => c.id === TONE_VARIATION.caseId)!;
  jobs.push(make(base, TONE_VARIATION.kind, TONE_VARIATION.tone, `/${TONE_VARIATION.tone}`));
  return jobs;
}

export interface Recorded {
  id: string;
  output: unknown; // raw parsed JSON from the model
  micros: number;
  inTok: number;
  outTok: number;
}

export function loadRecorded(path: string): Recorded[] {
  if (!existsSync(path)) throw new Error(`no recorded outputs at ${path}; run a real or --mock tailoring eval first`);
  return JSON.parse(readFileSync(path, "utf8")) as Recorded[];
}
export const saveRecorded = (path: string, r: Recorded[]) =>
  writeFileSync(path, JSON.stringify(r, null, 2) + "\n");

export interface TailorRow {
  job: TailorJob;
  rec: Recorded | null; // null when the call failed
  metrics: TailorMetrics | null;
  checks: Check[];
  /** Provider stop_reason of the final attempt; null/absent when unknown (e.g. mock). */
  stop?: string | null;
}

export function evaluateTailor(job: TailorJob, rec: Recorded | null): TailorRow {
  if (!rec) return { job, rec, metrics: null, checks: [{ level: "fail", message: "model call failed" }] };
  const r = checkTailorOutput(job.kind, rec.output, job.resumeText, job.jobText);
  return { job, rec, metrics: r.metrics, checks: r.checks };
}

const pad = (s: string | number, n: number) => String(s).padEnd(n);

export function formatTailorTable(rows: TailorRow[]): string {
  const cols = [44, 7, 6, 6, 6, 6, 6, 6, 8, 8, 11];
  const head = ["case/kind", "schema", "nums", "drop", "nonV", "hl-miss", "run", "words", "in/out", "micros", "stop"];
  const lines = [head.map((h, i) => pad(h, cols[i]!)).join(" ")];
  for (const { job, rec, metrics: m, stop } of rows) {
    const cells = [
      job.id,
      m ? (m.schemaValid ? "ok" : "BAD") : "-",
      m?.numberViolations ?? "-",
      m?.guardDropped ?? "-",
      m && job.kind === "bullets" ? m.nonVerbatim : "-",
      m && job.kind === "bullets" ? m.highlightsMissing : "-",
      m && job.kind !== "bullets" ? m.longestRun : "-",
      m?.words ?? "-",
      rec ? `${rec.inTok}/${rec.outTok}` : "-",
      rec?.micros ?? "-",
      stop ?? "-",
    ];
    lines.push(cells.map((c, i) => pad(c, cols[i]!)).join(" "));
  }
  return lines.join("\n");
}

/** Summary lines over all rows. */
export function summarizeTailor(rows: TailorRow[]): string[] {
  const ms = rows.flatMap((r) => (r.metrics ? [{ kind: r.job.kind, m: r.metrics }] : []));
  const bullets = ms.filter((x) => x.kind === "bullets");
  const bulletTotal = bullets.reduce((s, x) => s + x.m.bulletCount, 0);
  const nonV = bullets.reduce((s, x) => s + x.m.nonVerbatim, 0);
  const nums = ms.reduce((s, x) => s + x.m.numberViolations, 0);
  const dropped = bullets.reduce((s, x) => s + x.m.guardDropped, 0);
  const hlMiss = bullets.reduce((s, x) => s + x.m.highlightsMissing, 0);
  const hlTotal = bullets.reduce((s, x) => s + x.m.highlightsTotal, 0);
  const runs = ms.filter((x) => x.kind !== "bullets").map((x) => x.m.longestRun);
  const letters = ms.filter((x) => x.m.words !== null).map((x) => x.m.words!);
  return [
    `Number violations before guarding: ${nums} (target 0); bullets guardTailorResult would drop: ${dropped}/${bulletTotal}`,
    `Non-verbatim originals anchorBullets would drop: ${nonV}/${bulletTotal} (${bulletTotal ? ((nonV / bulletTotal) * 100).toFixed(1) : "0.0"}%)`,
    `Highlights missing from rewritten: ${hlMiss}/${hlTotal}`,
    `Longest shared resume run in letters/interview text: ${runs.length ? Math.max(...runs) : 0} words`,
    `Letter word counts: ${letters.length ? letters.join(", ") : "-"} (max 250)`,
  ];
}

/** Deterministic fake reply for --mock, built from the prompt so the check code is exercised end to end. */
export function mockTailorOutput(system: string, user: string): unknown {
  const resume = /<resume>\n([\s\S]*?)\n<\/resume>/.exec(user)?.[1] ?? "";
  const lines = resume.split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2));
  if (system.includes('"kind":"bullets"'))
    return {
      kind: "bullets",
      bullets: lines.slice(0, 3).map((o) => ({
        original: o,
        rewritten: `Delivered: ${o.replace(/\d+/g, "[N]")}`,
        highlights: ["Delivered"],
      })),
    };
  if (system.includes('"kind":"cover_letter"'))
    return {
      kind: "cover_letter",
      letter: "Dear hiring team,\n\nI am writing about the role.\n\nMy background fits the core stack.\n\nI would welcome a conversation.",
    };
  return {
    kind: "interview_qs",
    questions: [{ question: "Tell us about a system you owned.", why: "Tests ownership." }],
  };
}

export type { Check };
