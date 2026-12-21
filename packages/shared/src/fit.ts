import type { FitEntry } from "./fitSchemas";
import type { SkillSlug } from "./skills";

/**
 * Stack-fit matching and sorting (spec R6). Pure: no clock, no network, no DOM.
 * The browser runs `fitResults` over the downloaded index; the same code is tested here.
 */

/**
 * A miss is a required skill the visitor lacks (`required`), or a one-of group with none of their
 * skills (`one_of`, shown as "a or b"). Each one-of group is one miss.
 */
export type FitMiss =
  | { readonly kind: "required"; readonly skill: SkillSlug }
  | { readonly kind: "one_of"; readonly options: readonly SkillSlug[] };

export interface FitMatch {
  /** The visitor's skills that appear anywhere in the posting (required, one-of or nice), in posting order. */
  readonly yours: readonly SkillSlug[];
  readonly misses: readonly FitMiss[];
  /** The visitor's skills that appear only as nice-to-have. Not counted toward the minimum. */
  readonly nice: readonly SkillSlug[];
  /** Distinct visitor skills found in `required` or `one_of`. These count toward the minimum. */
  readonly countedMatches: number;
}

export interface FitResult {
  readonly entry: FitEntry;
  readonly match: FitMatch;
}

/**
 * `classes` keeps required, one-of and nice-to-have apart. `asks` scores the same way but the site
 * words it as "asks for" and does not claim "required" (any-of grouping is the weak part).
 * `mentions` merges required and nice.
 */
export type FitMode = "classes" | "asks" | "mentions";

/**
 * The mode the nightly index build writes into the manifest. "mentions" because the accuracy check passed only
 * mentions-only; flip to "classes" when a retune passes the class-level check.
 */
export const FIT_INDEX_MODE: FitMode = "mentions";

/** The largest one index part may be, in bytes (D1 allows 2 MB a row). */
export const FIT_PART_MAX_BYTES = 1_500_000;

/** `any` keeps every posting. `us` keeps United States and "country not stated" postings. */
export type FitCountryFilter = "any" | "us";

export interface FitOptions {
  /** Minimum counted matches. The effective minimum is `min(min, mine.size)`. */
  readonly min: number;
  /** When true, only postings marked remote show. */
  readonly remote: boolean;
  readonly country: FitCountryFilter;
  readonly mode: FitMode;
}

/** Scores one posting against the visitor's skills. */
export function matchPosting(entry: FitEntry, mine: Set<SkillSlug>): FitMatch {
  const { r, o, n } = entry.s;

  const required = [...new Set(r)];
  const countedSet = new Set<SkillSlug>();
  const misses: FitMiss[] = [];

  for (const skill of required) {
    if (mine.has(skill)) countedSet.add(skill);
    else misses.push({ kind: "required", skill });
  }

  for (const group of o) {
    if (group.length === 0) continue;
    const hits = group.filter((skill) => mine.has(skill));
    if (hits.length === 0) {
      misses.push({ kind: "one_of", options: [...group] });
    } else {
      for (const skill of hits) countedSet.add(skill);
    }
  }

  const inPostingStrict = new Set<SkillSlug>([...required, ...o.flat()]);
  const nice = [...new Set(n)].filter(
    (skill) => mine.has(skill) && !inPostingStrict.has(skill),
  );

  const yours: SkillSlug[] = [];
  const seen = new Set<SkillSlug>();
  for (const skill of [...required, ...o.flat(), ...n]) {
    if (mine.has(skill) && !seen.has(skill)) {
      seen.add(skill);
      yours.push(skill);
    }
  }

  return { yours, misses, nice, countedMatches: countedSet.size };
}

/** Mentions mode: nice-to-have skills become required for scoring. One-of groups stay as they are. */
function asMentions(entry: FitEntry): FitEntry {
  const { r, o, n, y } = entry.s;
  return { ...entry, s: { r: [...r, ...n], o, n: [], y } };
}

function postedOrSeen(entry: FitEntry): number {
  return Date.parse(entry.pa ?? entry.fs);
}

/**
 * Filters and sorts the index for a visitor. Keeps postings whose counted matches reach
 * `min(opts.min, mine.size)`, then sorts by fewest misses, then newest posted date (first seen when
 * there is none). Ties keep their input order.
 */
export function fitResults(
  entries: readonly FitEntry[],
  mine: Set<SkillSlug>,
  opts: FitOptions,
): FitResult[] {
  const threshold = Math.min(opts.min, mine.size);
  const results: FitResult[] = [];

  for (const entry of entries) {
    if (opts.remote && !entry.r) continue;
    if (opts.country === "us" && entry.k === "other") continue;

    const scored = opts.mode === "mentions" ? asMentions(entry) : entry;
    const match = matchPosting(scored, mine);
    if (match.countedMatches < threshold) continue;

    results.push({ entry, match });
  }

  results.sort(
    (a, b) =>
      a.match.misses.length - b.match.misses.length ||
      postedOrSeen(b.entry) - postedOrSeen(a.entry),
  );

  return results;
}
