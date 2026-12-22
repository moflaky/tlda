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
  /**
   * Skills the visitor lacks from one-of groups they already cover ("React or Vue" with only React gives
   * Vue). Not misses, but shown, because a posting often names its whole stack this way.
   */
  readonly others: readonly SkillSlug[];
  /** Nice-to-have skills the visitor lacks. Not misses. */
  readonly niceMissing: readonly SkillSlug[];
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
 * The mode the nightly index build writes into the manifest. "asks" (decision R11, 2026-12-21): asks for
 * vs nice to have, any-of groups kept, never worded "required".
 */
export const FIT_INDEX_MODE: FitMode = "asks";

/** The largest one index part may be, in bytes (D1 allows 2 MB a row). */
export const FIT_PART_MAX_BYTES = 1_500_000;

/** `any` keeps every posting. `us` keeps United States and "country not stated" postings. */
export type FitCountryFilter = "any" | "us";

/**
 * Result order. `misses` (the default) is fewest misses, then fewest `others`, then newest. `newest` and `oldest` use the posted
 * date, or first seen when there is none. `pay` is the top of the listed range. `years` is fewest years asked.
 */
export const FIT_SORTS = ["misses", "newest", "oldest", "pay", "years"] as const;
export type FitSort = (typeof FIT_SORTS)[number];

export interface FitOptions {
  /** Minimum counted matches. The effective minimum is `min(min, mine.size)`. */
  readonly min: number;
  /** When true, only postings marked remote show. */
  readonly remote: boolean;
  readonly country: FitCountryFilter;
  readonly mode: FitMode;
  /** Defaults to `misses`. */
  readonly sort?: FitSort;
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

  const missed = new Set(misses.flatMap((m) => (m.kind === "required" ? [m.skill] : m.options)));
  const others = [...new Set(o.flat())].filter((skill) => !mine.has(skill) && !missed.has(skill));
  const niceMissing = [...new Set(n)].filter(
    (skill) => !mine.has(skill) && !inPostingStrict.has(skill),
  );

  const yours: SkillSlug[] = [];
  const seen = new Set<SkillSlug>();
  for (const skill of [...required, ...o.flat(), ...n]) {
    if (mine.has(skill) && !seen.has(skill)) {
      seen.add(skill);
      yours.push(skill);
    }
  }

  return { yours, misses, nice, others, niceMissing, countedMatches: countedSet.size };
}

/** Mentions mode: nice-to-have skills become required for scoring. One-of groups stay as they are. */
function asMentions(entry: FitEntry): FitEntry {
  const { r, o, n, y } = entry.s;
  return { ...entry, s: { r: [...r, ...n], o, n: [], y } };
}

function postedOrSeen(entry: FitEntry): number {
  return Date.parse(entry.pa ?? entry.fs);
}

type Compare = (a: FitResult, b: FitResult) => number;

/** Fewest misses; between equals, fewest other listed skills the visitor lacks. */
const byMisses: Compare = (a, b) =>
  a.match.misses.length - b.match.misses.length || a.match.others.length - b.match.others.length;
const byNewest: Compare = (a, b) => postedOrSeen(b.entry) - postedOrSeen(a.entry);

function topPay(e: FitEntry): number | null {
  return e.p ? (e.p.hi ?? e.p.lo) : null;
}

/**
 * Amounts in different currencies cannot be compared without exchange rates, which we do not have. So US
 * dollar pay comes first, then each other currency as its own group by code, then postings that list no pay.
 */
const byPay: Compare = (a, b) => {
  const [x, y] = [topPay(a.entry), topPay(b.entry)];
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  const [cx, cy] = [a.entry.p!.cur, b.entry.p!.cur];
  if (cx !== cy) {
    if (cx === "USD") return -1;
    if (cy === "USD") return 1;
    return cx < cy ? -1 : 1;
  }
  return y - x;
};

/** Postings that state no years come last. */
const byYears: Compare = (a, b) => {
  const [x, y] = [a.entry.s.y, b.entry.s.y];
  if (x === null || y === null) return Number(x === null) - Number(y === null);
  return x - y;
};

const COMPARE: Record<FitSort, Compare> = {
  misses: (a, b) => byMisses(a, b) || byNewest(a, b),
  newest: (a, b) => byNewest(a, b) || byMisses(a, b),
  oldest: (a, b) => byNewest(b, a) || byMisses(a, b),
  pay: (a, b) => byPay(a, b) || byMisses(a, b) || byNewest(a, b),
  years: (a, b) => byYears(a, b) || byMisses(a, b) || byNewest(a, b),
};

/**
 * Filters and sorts the index for a visitor. Keeps postings whose counted matches reach
 * `min(opts.min, mine.size)`, then sorts by `opts.sort`. Ties keep their input order.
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

  results.sort(COMPARE[opts.sort ?? "misses"]);

  return results;
}
