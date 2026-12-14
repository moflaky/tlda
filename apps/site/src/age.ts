/**
 * How long a posting has been open, in the four steps the site colors. One place for the rule so the
 * pill, the bars and the stacked bar always agree.
 *   a1  under 1 month   (fewer than 30 days)
 *   a2  1 to 3 months   (30 to 89 days)
 *   a3  3 to 12 months  (90 to 364 days)
 *   a4  1 year or more  (365 days and up)
 * Color is never the only signal: every pill prints the number of days.
 */
export type AgeBucket = "a1" | "a2" | "a3" | "a4";

export const AGE_BUCKETS: ReadonlyArray<{ key: AgeBucket; label: string; from: number }> = [
  { key: "a1", label: "Under 1 month", from: 0 },
  { key: "a2", label: "1–3 months", from: 30 },
  { key: "a3", label: "3–12 months", from: 90 },
  { key: "a4", label: "Over 1 year", from: 365 },
];

/** The bucket for a number of days open. Negative or fractional input is clamped and rounded down. */
export function ageBucket(days: number): AgeBucket {
  const d = Math.max(0, Math.floor(days));
  if (d >= 365) return "a4";
  if (d >= 90) return "a3";
  if (d >= 30) return "a2";
  return "a1";
}

export interface AgeShare {
  key: AgeBucket;
  label: string;
  count: number;
  /** Whole-number share of the postings with a known age; the four shares add up to 100 (or all 0). */
  pct: number;
}

/**
 * Count postings per bucket. Unknown ages (null) are left out of both the counts and the shares.
 * Shares are rounded with the largest-remainder method so they always add up to 100.
 */
export function ageDistribution(days: ReadonlyArray<number | null>): AgeShare[] {
  const counts: Record<AgeBucket, number> = { a1: 0, a2: 0, a3: 0, a4: 0 };
  let total = 0;
  for (const d of days) {
    if (d === null || !Number.isFinite(d)) continue;
    counts[ageBucket(d)]++;
    total++;
  }
  const raw = AGE_BUCKETS.map((b) => (total ? (counts[b.key] / total) * 100 : 0));
  const pct = raw.map(Math.floor);
  let left = total ? 100 - pct.reduce((a, b) => a + b, 0) : 0;
  [...raw.keys()]
    .sort((a, b) => raw[b]! - Math.floor(raw[b]!) - (raw[a]! - Math.floor(raw[a]!)) || a - b)
    .forEach((i) => {
      if (left > 0) {
        pct[i]!++;
        left--;
      }
    });
  return AGE_BUCKETS.map((b, i) => ({
    key: b.key,
    label: b.label,
    count: counts[b.key],
    pct: pct[i]!,
  }));
}
