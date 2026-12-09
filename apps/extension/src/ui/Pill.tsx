import { cx, FOCUS } from "./cx";

export interface PillProps {
  onClick: () => void;
  /** "Decode" normally, "Decoded" once this job has a decode. */
  label?: "Decode" | "Decoded";
  /** Hidden while the side panel decode is running. */
  hidden?: boolean;
}

/**
 * Floating pill. Position (fixed, bottom-right 24px) belongs to its host, so it can be placed by
 * the content-script shadow root. Visual height is the 44px touch target (canvas draws 40px).
 */
export function Pill({ onClick, label = "Decode", hidden }: PillProps) {
  if (hidden) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={
        label === "Decode"
          ? "Decode this job with tl;da"
          : "Decoded: open this job's decode in tl;da"
      }
      className={cx(
        "inline-flex min-h-touch items-center gap-2 rounded-chip bg-ink py-2 pl-3 pr-4 font-ui text-sm font-semibold text-card shadow-pill",
        FOCUS,
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-5 items-center justify-center rounded-control bg-highlight font-display text-sm font-bold text-on-highlight"
      >
        ;
      </span>
      {label}
    </button>
  );
}
