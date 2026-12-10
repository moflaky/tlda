/**
 * Post-validation for tailored bullets (P2-05): a rewritten bullet may not contain a number that
 * is absent from the resume. Unknown numbers must be bracketed placeholders ([X], [N], [TEAM]).
 * Pure and dependency-free so the eval script can reuse it.
 *
 * Policy on violation: the offending bullet is DROPPED (not retried), so a bad generation costs
 * no second model call and never shows an invented figure. Numbers are compared by their digits
 * only: "$2M", "2%" and "2" are the same number; "1,200" equals "1200".
 */
import type { TailorResult } from "@tlda/shared";

/** Every number in the text, digits only: commas removed, decimals kept ("1,200.5" -> "1200.5"). */
export function extractNumbers(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    out.push(m[0].replace(/,/g, "").replace(/\.0+$/, ""));
  }
  return out;
}

/** Numbers in `text` that do not appear anywhere in `resumeText`. Empty means clean. */
export function numbersNotInResume(text: string, resumeText: string): string[] {
  const known = new Set(extractNumbers(resumeText));
  return [...new Set(extractNumbers(text).filter((n) => !known.has(n)))];
}

type Bullets = Extract<TailorResult, { kind: "bullets" }>;

export interface GuardOutcome {
  result: TailorResult;
  /** How many bullets were removed. Count only; never the text. */
  dropped: number;
}

/** Drops every rewritten bullet that contains a number absent from the resume. Other kinds pass through. */
export function guardTailorResult(result: TailorResult, resumeText: string): GuardOutcome {
  if (result.kind !== "bullets") return { result, dropped: 0 };
  const kept: Bullets["bullets"] = result.bullets.filter(
    (b) => numbersNotInResume(b.rewritten, resumeText).length === 0,
  );
  return {
    result: { kind: "bullets", bullets: kept },
    dropped: result.bullets.length - kept.length,
  };
}

/**
 * Drops every highlight phrase that does not appear (case-insensitive) in its own bullet's
 * `rewritten` text. The model sometimes lists phrases it did not use. Other kinds pass through.
 */
export function pruneHighlights(result: TailorResult): TailorResult {
  if (result.kind !== "bullets") return result;
  return {
    kind: "bullets",
    bullets: result.bullets.map((b) => {
      const hay = b.rewritten.toLowerCase();
      return { ...b, highlights: b.highlights.filter((h) => hay.includes(h.trim().toLowerCase())) };
    }),
  };
}

/* ───────────── requirement ids ───────────── */

// A parenthesised or bracketed group made only of lowercase ids and separators:
// "(r2)", "[r1, r3]", "(r1 or r2)", "(r1–r3)", "(r1/r4)", "(r1; r2)". Upper case "(R2)" is real content
// (Cloudflare R2) and is kept. Bare ids are not stripped; the prompt rule covers those.
const GROUP = String.raw`[(\[][ \t]*r\d{1,2}(?:[ \t]*(?:[,/;–-]|\band\b|\bor\b)[ \t]*r\d{1,2})*[ \t]*[)\]]`;
const GROUP_AT_LINE_START = new RegExp(String.raw`(^|\n)[ \t]*${GROUP}[ \t]*`, "g");
const GROUP_INLINE = new RegExp(String.raw`[ \t]*${GROUP}`, "g");

/**
 * Removes requirement-id groups. Whitespace is tidied only at the removal site: the space before the
 * group goes with it (so "gap (r2)." becomes "gap."); a group opening a line takes its trailing space.
 */
export function stripIdsFromText(text: string): string {
  return text.replace(GROUP_AT_LINE_START, "$1").replace(GROUP_INLINE, "");
}

/** Counts id groups in the text (the eval counts survivors after stripping). */
export function countRequirementIds(text: string): number {
  return text.match(new RegExp(GROUP, "g"))?.length ?? 0;
}

/**
 * Strips requirement-id groups from every model-written text field of every kind. A bullet's `original`
 * is left alone: it is resume text and must stay verbatim for anchoring. A bullet or question whose text
 * becomes empty is dropped; a letter that would become empty is kept as the model wrote it.
 */
export function stripRequirementIds(result: TailorResult): TailorResult {
  switch (result.kind) {
    case "bullets":
      return {
        kind: "bullets",
        bullets: result.bullets
          .map((b) => ({
            original: b.original,
            rewritten: stripIdsFromText(b.rewritten),
            highlights: b.highlights.map(stripIdsFromText).filter((h) => h.trim().length > 0),
          }))
          .filter((b) => b.rewritten.trim().length > 0),
      };
    case "cover_letter": {
      const letter = stripIdsFromText(result.letter);
      return { kind: "cover_letter", letter: letter.trim().length > 0 ? letter : result.letter };
    }
    case "interview_qs":
      return {
        kind: "interview_qs",
        questions: result.questions
          .map((q) => ({ question: stripIdsFromText(q.question), why: stripIdsFromText(q.why) }))
          .filter((q) => q.question.trim().length > 0),
      };
  }
}
