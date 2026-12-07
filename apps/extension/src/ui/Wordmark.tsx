import { cx } from "./cx";

/** "tl;" + "da" with a highlighter underlay on "da". */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="tl;da"
      className={cx("font-display text-xl font-bold text-ink", className)}
    >
      <span aria-hidden="true">tl;</span>
      <span
        aria-hidden="true"
        style={{ backgroundImage: "linear-gradient(transparent 58%, var(--tl-highlight) 58%)" }}
      >
        da
      </span>
    </span>
  );
}
