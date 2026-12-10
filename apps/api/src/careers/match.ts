import { CAREERS_CHECK } from "@tlda/shared";
import { normalizeTitle } from "../jobs/normalize";
import type { BoardJob } from "./types";

const tokens = (s: string): Set<string> => new Set(normalizeTitle(s).split(" ").filter(Boolean));

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Overlap coefficient: "New York, NY" vs "New York, NY (HQ)" should count as the same place. */
function locationScore(a: string | null | undefined, b: string | null): number {
  if (!a || !b) return 0;
  const ta = tokens(a);
  const tb = tokens(b);
  const min = Math.min(ta.size, tb.size);
  if (min === 0) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / min;
}

export interface MatchQuery {
  /** The ATS's own id when the apply URL or page revealed it. */
  id?: string | null | undefined;
  title: string;
  location?: string | null | undefined;
}

/**
 * SPEC §4.2: exact ATS id when known (no title fallback: a known id that's absent means gone),
 * otherwise normalized-title token Jaccard >= threshold, ties broken by location similarity.
 */
export function matchJob(jobs: readonly BoardJob[], q: MatchQuery): BoardJob | null {
  if (q.id) return jobs.find((j) => j.id === q.id) ?? null;
  const want = tokens(q.title);
  let best: { job: BoardJob; title: number; loc: number } | null = null;
  for (const job of jobs) {
    const title = jaccard(want, tokens(job.title));
    if (title < CAREERS_CHECK.titleMatchThreshold) continue;
    const loc = locationScore(q.location, job.location);
    if (!best || title > best.title || (title === best.title && loc > best.loc)) {
      best = { job, title, loc };
    }
  }
  return best?.job ?? null;
}
