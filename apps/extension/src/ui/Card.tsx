import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

/** White surface, 1px rule, radius 14. No shadow (the pill is the only exception). */
export function Card({
  className,
  emphasis = false,
  children,
  ...rest
}: HTMLAttributes<HTMLElement> & {
  children: ReactNode;
  /** Ink border, for the card that needs attention. */ emphasis?: boolean;
}) {
  return (
    <section
      className={cx(
        "rounded-card border bg-card p-4 text-ink",
        emphasis ? "border-ink" : "border-rule",
        className,
      )}
      {...rest}
    >
      {children}
    </section>
  );
}
