import { splitHighlights } from "./highlight";

/**
 * `text` with the job's phrases marked. Plain React text nodes inside <mark>: nothing from the
 * model is ever parsed as HTML.
 */
export function Highlighted({ text, phrases }: { text: string; phrases: readonly string[] }) {
  return (
    <>
      {splitHighlights(text, phrases).map((seg, i) =>
        seg.marked ? (
          <mark key={i} className="rounded-control bg-highlight px-1 text-ink">
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}
