import type { ReactNode } from "react";
import { cx } from "./cx";

export type ChipTone = "plain" | "outline" | "ink" | "highlight" | "match" | "flag" | "graphite";

const TONE: Record<ChipTone, string> = {
  plain: "border-rule bg-card text-ink",
  outline: "border-rule-strong bg-card text-ink-2",
  ink: "border-ink bg-ink text-card",
  highlight: "border-highlight bg-highlight text-on-highlight",
  match: "border-match-soft bg-match-soft text-match-ink",
  flag: "border-flag-soft bg-flag-soft text-flag-ink",
  graphite: "border-rule-strong bg-skeleton text-graphite",
};

/** Non-interactive pill label. */
export function Chip({
  tone = "outline",
  className,
  children,
}: {
  tone?: ChipTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-chip border px-2 py-1 font-ui text-xs font-semibold",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export { TONE as CHIP_TONE };
