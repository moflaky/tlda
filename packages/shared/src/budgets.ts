/**
 * Word budgets for model-written copy (P3-00, scan-first result). The prompts state these, the
 * server-side guard (apps/api/src/prompts/budgets.ts) enforces them, and the eval reports them.
 */

export const WORD_BUDGETS = {
  requirementText: 12,
  flagMeaning: 12,
  flagPhrase: 8, // an exact quote from the post
  flagsMax: 4,
  salaryNote: 10,
  evergreenPhrase: 8,
  evergreenPhrasesMax: 2,
  verdict: 15,
  evidence: 12,
  gap: 4, // a noun phrase, quoted in the requirements gist
  ghostDetail: 12,
} as const;

/** The only openers a verdict may have. Order is best to worst. */
export const VERDICT_STANCES = ["Worth applying.", "Stretch.", "Skip unless you know someone."] as const;
export type VerdictStance = (typeof VERDICT_STANCES)[number];

/** Stance implied by a fit score: 60+ worth applying, 40-59 stretch, below 40 skip. */
export function stanceForScore(score: number): VerdictStance {
  return score >= 60 ? VERDICT_STANCES[0] : score >= 40 ? VERDICT_STANCES[1] : VERDICT_STANCES[2];
}

/** Whitespace-separated word count (a symbol-only token such as "·" does not count). */
export function wordCount(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

const TRAILING_JUNK = /[\s,;:\-–—(/&+]+$/u;
const DANGLING = /\s+(?:and|or|of|with|in|for|to|the|a|an|on|at|by|as|plus|including)$/iu;

/** Cuts `text` to at most `max` words at a word boundary, dropping dangling punctuation and connectors. */
export function trimWords(text: string, max: number): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (wordCount(t) <= max) return t;
  const parts = t.split(" ");
  let kept = "";
  let n = 0;
  for (const p of parts) {
    const w = /[\p{L}\p{N}]/u.test(p) ? 1 : 0;
    if (n + w > max) break;
    kept = kept ? `${kept} ${p}` : p;
    n += w;
  }
  let prev: string;
  do {
    prev = kept;
    kept = kept.replace(TRAILING_JUNK, "").replace(DANGLING, "");
  } while (kept !== prev);
  return kept;
}
