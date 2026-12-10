/**
 * Tailoring eval helpers (P2-05): builds the real prompts (tailorSystem / buildTailorUser), the
 * recorded-output file used by --dry, the mock model reply and the printed table.
 * Pure except load/save of the recorded file.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { worstCaseCallMicros, type Check } from "../src/prompts/evalRules";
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
  const make = (
    c: (typeof TAILOR_CASES)[number],
    kind: TailorKind,
    tone: TailorJob["tone"],
    suffix = "",
  ): TailorJob => ({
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
  if (!existsSync(path))
    throw new Error(`no recorded outputs at ${path}; run a real or --mock tailoring eval first`);
  return JSON.parse(readFileSync(path, "utf8")) as Recorded[];
}
/** Fresh entries replace same-id entries; earlier entries not in `fresh` are kept, in their original order. */
export function mergeRecorded(existing: Recorded[], fresh: Recorded[]): Recorded[] {
  const byId = new Map(fresh.map((r) => [r.id, r]));
  const kept = existing.map((e) => byId.get(e.id) ?? e);
  const have = new Set(existing.map((e) => e.id));
  return [...kept, ...fresh.filter((r) => !have.has(r.id))];
}

/** Writes `r` into the file, merging by id with whatever is already recorded. */
export function saveRecorded(path: string, r: Recorded[]): Recorded[] {
  const merged = mergeRecorded(
    existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Recorded[]) : [],
    r,
  );
  writeFileSync(path, JSON.stringify(merged, null, 2) + "\n");
  return merged;
}

/**
 * Keeps jobs matching any comma-separated token. A token is a full id ("backend-payments-direct/bullets")
 * or shorthand "<part of case id>/<kind>[/<tone>]" ("payments/bullets"); the part after the case must match
 * exactly, so "payments/bullets" does not select "payments/bullets/warm". Throws on a token that matches nothing.
 */
export function filterTailorJobs(jobs: TailorJob[], only: string | null): TailorJob[] {
  if (!only) return jobs;
  const tokens = only
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const matches = (j: TailorJob, t: string) => {
    if (j.id === t) return true;
    const i = t.indexOf("/");
    if (i < 0) return false;
    return j.caseId.includes(t.slice(0, i)) && j.id === `${j.caseId}/${t.slice(i + 1)}`;
  };
  for (const t of tokens)
    if (!jobs.some((j) => matches(j, t)))
      throw new Error(`--only: no tailoring case matches "${t}"`);
  return jobs.filter((j) => tokens.some((t) => matches(j, t)));
}

export interface TailorEstimate {
  /** Every call at max output tokens, one attempt each. */
  once: number;
  /** Same, with one retry per call: the bound the per-call guard uses. */
  withRetry: number;
}
export function estimateTailor(jobs: TailorJob[], model: string): TailorEstimate {
  const sumOf = (retry: boolean) =>
    jobs.reduce((n, j) => n + worstCaseCallMicros(model, j.kind, j.system + j.user, retry), 0);
  return { once: sumOf(false), withRetry: sumOf(true) };
}

/**
 * Pre-flight decision. The lifetime cap uses the doubled (retry) worst case, like the per-call guard.
 * The per-run cap is compared with the single-attempt bound only: the per-call guard enforces the run
 * cap dynamically against actual spend (aborting before any call whose doubled worst case no longer
 * fits), so doubling here would refuse runs the guard would complete. Returns a refusal or null.
 */
export function preflightRefusal(
  e: TailorEstimate,
  ledgerMicros: number,
  lifetimeCap: number,
  runBudget: number,
): string | null {
  if (ledgerMicros + e.withRetry > lifetimeCap)
    return `worst case with retries ${e.withRetry} plus ledger ${ledgerMicros} exceeds the lifetime cap ${lifetimeCap}`;
  if (e.once > runBudget) return `worst case ${e.once} exceeds the run cap ${runBudget}`;
  return null;
}

export interface TailorRow {
  job: TailorJob;
  rec: Recorded | null; // null when the call failed
  metrics: TailorMetrics | null;
  checks: Check[];
  /** Provider stop_reason of the final attempt; null/absent when unknown (e.g. mock). */
  stop?: string | null;
}

export function evaluateTailor(job: TailorJob, rec: Recorded | null): TailorRow {
  if (!rec)
    return { job, rec, metrics: null, checks: [{ level: "fail", message: "model call failed" }] };
  const r = checkTailorOutput(job.kind, rec.output, job.resumeText, job.jobText);
  return { job, rec, metrics: r.metrics, checks: r.checks };
}

const pad = (s: string | number, n: number) => String(s).padEnd(n);

export function formatTailorTable(rows: TailorRow[]): string {
  const cols = [44, 7, 6, 6, 6, 6, 6, 6, 8, 8, 11];
  const head = [
    "case/kind",
    "schema",
    "nums",
    "drop",
    "nonV",
    "hl-miss",
    "run",
    "words",
    "in/out",
    "micros",
    "stop",
  ];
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
    `Requirement ids written by the model: ${ms.reduce((s, x) => s + x.m.rawIdMentions, 0)}; surviving the route's strip: ${ms.reduce((s, x) => s + x.m.idMentions, 0)} (target 0)`,
    `Highlights missing from rewritten: ${hlMiss}/${hlTotal}`,
    `Longest shared resume run in letters/interview text: ${runs.length ? Math.max(...runs) : 0} words`,
    `Letter word counts: ${letters.length ? letters.join(", ") : "-"} (max 250)`,
  ];
}

/** Deterministic fake reply for --mock, built from the prompt so the check code is exercised end to end. */
export function mockTailorOutput(system: string, user: string): unknown {
  const resume = /<resume>\n([\s\S]*?)\n<\/resume>/.exec(user)?.[1] ?? "";
  const lines = resume
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => l.slice(2));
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
      letter:
        "Dear hiring team,\n\nI am writing about the role.\n\nMy background fits the core stack.\n\nI would welcome a conversation.",
    };
  return {
    kind: "interview_qs",
    questions: [{ question: "Tell us about a system you owned.", why: "Tests ownership." }],
  };
}

export type { Check };
