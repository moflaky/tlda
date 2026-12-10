import { cx } from "./cx";

export interface ScoreRingProps {
  /** 0-100. null renders the graphite "··" placeholder used while decoding. */
  score: number | null;
  size?: 64 | 96 | 120;
  /** Text shown in place of the number when score is null. Default "··" (still reading). */
  placeholder?: string;
  /** Accessible name when score is null. Default "Fit score pending". */
  nullLabel?: string;
}

const R = 50;
const CIRCUMFERENCE = 2 * Math.PI * R;

export function ScoreRing({
  score,
  size = 120,
  placeholder = "··",
  nullLabel = "Fit score pending",
}: ScoreRingProps) {
  const value = score === null ? 0 : Math.max(0, Math.min(100, score));
  const label = score === null ? nullLabel : `Fit score ${value} out of 100`;
  return (
    <div
      role="img"
      aria-label={label}
      className="relative inline-block flex-none"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true" focusable="false">
        <circle cx="60" cy="60" r={R} fill="none" strokeWidth="12" className="stroke-rule" />
        {score !== null && value > 0 ? (
          <circle
            cx="60"
            cy="60"
            r={R}
            fill="none"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - value / 100)}
            transform="rotate(-90 60 60)"
            data-ring-arc=""
            className={value < 50 ? "stroke-graphite" : "stroke-match"}
          />
        ) : null}
      </svg>
      <span
        aria-hidden="true"
        className={cx(
          "absolute inset-0 flex items-center justify-center font-display font-bold",
          score === null ? "text-graphite" : "text-ink",
          size === 120 ? "text-3xl" : size === 96 ? "text-2xl" : "text-xl",
        )}
      >
        {score === null ? placeholder : value}
      </span>
    </div>
  );
}
