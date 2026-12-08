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
