/**
 * Resume text is never persisted, and that includes the `original` excerpts of tailored bullets.
 * On save each `original` is replaced by character offsets into the whitespace-normalized resume;
 * on read the offsets are sliced from the resume the request carries (its hash was verified, so it
 * is the same resume). A bullet whose `original` is not a verbatim excerpt is dropped.
 * Pure: no I/O.
 */
import { z } from "zod";
import type { TailorResult } from "@tlda/shared";

type Bullets = Extract<TailorResult, { kind: "bullets" }>;

/** Whitespace-only normalization (case and punctuation kept so excerpts read as written). */
export const squash = (s: string): string => s.replace(/\s+/g, " ").trim();

export const StoredBulletsSchema = z.object({
  kind: z.literal("bullets"),
  bullets: z.array(
    z.object({
      start: z.number().int().min(0),
      end: z.number().int().min(1),
      rewritten: z.string(),
      highlights: z.array(z.string()),
    }),
  ),
});
export type StoredBullets = z.infer<typeof StoredBulletsSchema>;

export interface AnchorOutcome {
  /** What the caller receives: `original` is the normalized resume slice. */
  result: Bullets;
  /** What is saved: offsets only. */
  stored: StoredBullets;
  /** Bullets removed because `original` was not in the resume. Count only. */
  dropped: number;
}

export function anchorBullets(result: Bullets, resumeText: string): AnchorOutcome {
  const norm = squash(resumeText);
  const bullets: Bullets["bullets"] = [];
  const stored: StoredBullets["bullets"] = [];
  for (const b of result.bullets) {
    const needle = squash(b.original);
    const start = needle ? norm.indexOf(needle) : -1;
    if (start < 0) continue;
    const end = start + needle.length;
    stored.push({ start, end, rewritten: b.rewritten, highlights: b.highlights });
    bullets.push({
      original: norm.slice(start, end),
      rewritten: b.rewritten,
      highlights: b.highlights,
    });
  }
  return {
    result: { kind: "bullets", bullets },
    stored: { kind: "bullets", bullets: stored },
    dropped: result.bullets.length - bullets.length,
  };
}

/** Null when an offset falls outside the resume (stale row), which the caller treats as a cache miss. */
export function rehydrateBullets(stored: StoredBullets, resumeText: string): Bullets | null {
  const norm = squash(resumeText);
  const out: Bullets["bullets"] = [];
  for (const b of stored.bullets) {
    if (b.end > norm.length || b.start >= b.end) return null;
    out.push({
      original: norm.slice(b.start, b.end),
      rewritten: b.rewritten,
      highlights: b.highlights,
    });
  }
  return { kind: "bullets", bullets: out };
}
