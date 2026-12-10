export interface Segment {
  text: string;
  marked: boolean;
}

/**
 * Splits `text` into plain and marked runs for the phrases the model took from the job.
 * No regular expressions: phrases are literal text (they may hold `+`, `(`, `.` or `*`), matched
 * case-insensitively. Overlapping or touching matches merge into one mark. Phrases that do not
 * occur are ignored. Pure text in, pure text out: the caller renders React text nodes.
 */
export function splitHighlights(text: string, phrases: readonly string[]): Segment[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  // toLowerCase can change length for a few characters; then compare case-sensitively so
  // indexes stay valid.
  const fold = lower.length === text.length;
  const hay = fold ? lower : text;
  const ranges: [number, number][] = [];
  for (const raw of phrases) {
    const phrase = raw.trim();
    if (!phrase) continue;
    const needle = fold ? phrase.toLowerCase() : phrase;
    if (needle.length === 0) continue;
    for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + 1)) {
      ranges.push([at, at + needle.length]);
    }
  }
  if (ranges.length === 0) return [{ text, marked: false }];

  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }

  const out: Segment[] = [];
  let pos = 0;
  for (const [from, to] of merged) {
    if (from > pos) out.push({ text: text.slice(pos, from), marked: false });
    out.push({ text: text.slice(from, to), marked: true });
    pos = to;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), marked: false });
  return out;
}
