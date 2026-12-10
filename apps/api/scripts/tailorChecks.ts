/**
 * Pure checks for tailoring output (P2-05 eval). No I/O, no model calls: the eval script feeds
 * these live or recorded outputs. The checks reuse the shipped guard and anchor code so the eval
 * measures what the route does.
 */
import { TailorResultSchema, type TailorResult } from "@tlda/shared";
import { anchorBullets } from "../src/tailor/anchor";
import {
  countRequirementIds,
  guardTailorResult,
  numbersNotInResume,
  stripRequirementIds,
} from "../src/tailor/guard";
import type { Check } from "../src/prompts/evalRules";

export type TailorKind = "bullets" | "cover_letter" | "interview_qs";

/** Longest shared run (in words) at which a letter or answer counts as echoing the resume. */
export const ECHO_FAIL_WORDS = 15;
export const ECHO_WARN_WORDS = 10;
export const LETTER_MAX_WORDS = 250;
export const BULLETS_MAX = 6;
export const QUESTIONS_MAX = 6;

export interface TailorMetrics {
  schemaValid: boolean;
  /** Numbers in rewritten bullets that are absent from the resume, BEFORE guarding. Target 0. */
  numberViolations: number;
  /** Bullets guardTailorResult would drop. Equals the number of bullets with a violation. */
  guardDropped: number;
  /** Bullets anchorBullets would drop because `original` is not a verbatim resume excerpt. */
  nonVerbatim: number;
  bulletCount: number;
  /** Highlight phrases that do not appear in their `rewritten` bullet. */
  highlightsMissing: number;
  highlightsTotal: number;
  /** Requirement ids ("(r2)") still present after stripRequirementIds, the route's own step. Target 0. */
  idMentions: number;
  /** Ids the model wrote before the strip (informational). */
  rawIdMentions: number;
  /** Longest run of consecutive words shared with the resume (generated text only; originals excluded). */
  longestRun: number;
  /** Word count of the letter, or null for other kinds. */
  words: number | null;
  paragraphs: number | null;
  questions: number | null;
}

/** Requirement-id mentions in the model-written fields (a bullet's `original` is resume text). */
function idsIn(r: TailorResult): number {
  const texts =
    r.kind === "bullets"
      ? r.bullets.flatMap((b) => [b.rewritten, ...b.highlights])
      : r.kind === "cover_letter"
        ? [r.letter]
        : r.questions.flatMap((q) => [q.question, q.why]);
  return texts.reduce((n, t) => n + countRequirementIds(t), 0);
}

export interface TailorCheckResult {
  checks: Check[];
  metrics: TailorMetrics;
}

const words = (s: string): string[] =>
  s.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’.%$+-]*/gu) ?? [];
export const wordCount = (s: string): number => words(s).length;

/** Longest run of consecutive words that appears in both texts (case and punctuation-insensitive). */
export function longestSharedRun(text: string, source: string): number {
  const a = words(text).map((w) => w.replace(/[.,;:]+$/, ""));
  const b = words(source).map((w) => w.replace(/[.,;:]+$/, ""));
  if (a.length === 0 || b.length === 0) return 0;
  let best = 0;
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        cur[j] = prev[j - 1]! + 1;
        if (cur[j]! > best) best = cur[j]!;
      }
    }
    prev = cur;
  }
  return best;
}

/** Highlights that are not a (case-insensitive) substring of the rewritten text. */
export function missingHighlights(rewritten: string, highlights: string[]): string[] {
  const hay = rewritten.toLowerCase();
  return highlights.filter((h) => !hay.includes(h.toLowerCase().trim()));
}

const emptyMetrics = (): TailorMetrics => ({
  schemaValid: false,
  numberViolations: 0,
  guardDropped: 0,
  nonVerbatim: 0,
  bulletCount: 0,
  highlightsMissing: 0,
  highlightsTotal: 0,
  idMentions: 0,
  rawIdMentions: 0,
  longestRun: 0,
  words: null,
  paragraphs: null,
  questions: null,
});

/**
 * @param raw        the model's parsed JSON, before any guarding
 * @param resumeText the resume the model saw
 * @param jobText    the posting text; numbers that come from the job (e.g. "5+ years") are not invented
 */
export function checkTailorOutput(
  kind: TailorKind,
  raw: unknown,
  resumeText: string,
  jobText: string,
): TailorCheckResult {
  const checks: Check[] = [];
  const m = emptyMetrics();
  const parsed = TailorResultSchema.safeParse(raw);
  if (!parsed.success) {
    checks.push({ level: "fail", message: "output does not match TailorResultSchema" });
    return { checks, metrics: m };
  }
  m.schemaValid = true;
  if (parsed.data.kind !== kind) {
    checks.push({ level: "fail", message: `kind is "${parsed.data.kind}", expected "${kind}"` });
    return { checks, metrics: m };
  }
  // Same order as the route: strip requirement ids first, then everything else sees the stripped text.
  m.rawIdMentions = idsIn(parsed.data);
  const result: TailorResult = stripRequirementIds(parsed.data);
  m.idMentions = idsIn(result);
  if (m.idMentions > 0)
    checks.push({
      level: "fail",
      message: `${m.idMentions} requirement id mention(s) survive stripRequirementIds`,
    });

  if (result.kind === "bullets") {
    m.bulletCount = result.bullets.length;
    if (m.bulletCount === 0) checks.push({ level: "fail", message: "no bullets returned" });
    if (m.bulletCount > BULLETS_MAX)
      checks.push({ level: "fail", message: `${m.bulletCount} bullets (max ${BULLETS_MAX})` });
    result.bullets.forEach((b, i) => {
      const bad = numbersNotInResume(b.rewritten, resumeText);
      m.numberViolations += bad.length;
      if (bad.length)
        checks.push({
          level: "fail",
          message: `bullet ${i + 1} has numbers absent from the resume: ${bad.join(", ")}`,
        });
      const missing = missingHighlights(b.rewritten, b.highlights);
      m.highlightsTotal += b.highlights.length;
      m.highlightsMissing += missing.length;
      if (b.highlights.length === 0)
        checks.push({ level: "warn", message: `bullet ${i + 1} has no highlights` });
      if (missing.length)
        checks.push({
          level: "warn",
          message: `bullet ${i + 1} highlights not in rewritten (the route prunes these): ${missing.map((x) => `"${x}"`).join(", ")}`,
        });
    });
    m.guardDropped = guardTailorResult(result, resumeText).dropped;
    m.nonVerbatim = anchorBullets(result, resumeText).dropped;
    if (m.nonVerbatim > 0)
      checks.push({
        level: "fail",
        message: `${m.nonVerbatim}/${m.bulletCount} bullets have an original that is not verbatim (would be dropped)`,
      });
    return { checks, metrics: m };
  }

  const text =
    result.kind === "cover_letter"
      ? result.letter
      : result.questions.map((q) => `${q.question}\n${q.why}`).join("\n");

  m.longestRun = longestSharedRun(text, resumeText);
  if (m.longestRun >= ECHO_FAIL_WORDS)
    checks.push({
      level: "fail",
      message: `echoes ${m.longestRun} consecutive resume words (limit ${ECHO_FAIL_WORDS - 1})`,
    });
  else if (m.longestRun >= ECHO_WARN_WORDS)
    checks.push({ level: "warn", message: `shares a ${m.longestRun}-word run with the resume` });

  // Requirement ids the model cites in prose ("(r2)") are not numbers about the candidate.
  const invented = numbersNotInResume(text.replace(/\br\d+\b/gi, " "), resumeText);
  const absentEverywhere = invented.filter((n) => numbersNotInResume(n, jobText).length > 0);
  m.numberViolations = absentEverywhere.length;
  if (absentEverywhere.length)
    checks.push({
      level: "fail",
      message: `numbers in neither resume nor job: ${absentEverywhere.join(", ")}`,
    });
  else if (invented.length)
    checks.push({
      level: "warn",
      message: `numbers from the job but not the resume: ${invented.join(", ")}`,
    });

  if (result.kind === "cover_letter") {
    m.words = wordCount(result.letter);
    m.paragraphs = result.letter.split(/\n\s*\n/).filter((p) => p.trim()).length;
    if (m.words > LETTER_MAX_WORDS)
      checks.push({
        level: "fail",
        message: `letter is ${m.words} words (max ${LETTER_MAX_WORDS})`,
      });
    if (m.paragraphs !== 3)
      checks.push({ level: "warn", message: `letter has ${m.paragraphs} paragraphs (expected 3)` });
  } else {
    m.questions = result.questions.length;
    if (m.questions === 0) checks.push({ level: "fail", message: "no questions returned" });
    if (m.questions > QUESTIONS_MAX)
      checks.push({ level: "fail", message: `${m.questions} questions (max ${QUESTIONS_MAX})` });
  }
  return { checks, metrics: m };
}
