/**
 * A share of a whole as a reader would say it: "1 in 3" when that is within 2 points of the truth, else "37%".
 * `one` says which verb goes with it: "1 in 3 jobs has", "37% of jobs have".
 */
export function shareWords(part: number, whole: number): { text: string; one: boolean } | null {
  if (whole <= 0 || part <= 0) return null;
  const p = part / whole;
  const n = Math.round(1 / p);
  if (n >= 2 && n <= 10 && Math.abs(1 / n - p) <= 0.02) return { text: `1 in ${n}`, one: true };
  return { text: `${wholePct(p * 100)}%`, one: false };
}

/** A whole percent that says 0 or 100 only when that is exactly true. */
export function wholePct(pct: number): number {
  if (pct <= 0) return 0;
  if (pct >= 100) return 100;
  return Math.min(99, Math.max(1, Math.round(pct)));
}
