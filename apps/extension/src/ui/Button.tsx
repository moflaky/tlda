import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx, FOCUS } from "./cx";
import { SpinnerIcon } from "./icons";

export type ButtonVariant = "inverse" | "primary" | "secondary" | "highlight" | "ghost";
/** default 44px, lg ~48px, hero ~52px (all >= the 44px touch target). */
export type ButtonSize = "compact" | "default" | "lg" | "hero";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and disables the button. */
  loading?: boolean;
  children: ReactNode;
}

const VARIANT: Record<ButtonVariant, string> = {
  /** Outlined, for ink surfaces (the toast). */
  inverse: "bg-transparent text-card border-graphite hover:bg-ink-2",
  primary: "bg-ink text-card border-ink hover:bg-ink-2",
  secondary: "bg-card text-ink border-ink hover:bg-paper",
  highlight: "bg-highlight text-on-highlight border-highlight hover:brightness-95",
  ghost: "bg-transparent text-ink border-transparent hover:bg-skeleton",
};
const SIZE: Record<ButtonSize, string> = {
  compact: "min-h-touch px-3 py-2 text-sm",
  default: "min-h-touch px-4 py-2 text-md",
  lg: "min-h-touch px-5 py-3 text-md",
  hero: "min-h-touch px-6 py-4 w-full text-md",
};

export function Button({
  variant = "primary",
  size = "default",
  loading = false,
  className,
  disabled,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-control border font-ui font-semibold",
        "disabled:cursor-default disabled:opacity-60",
        FOCUS,
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    >
      {loading ? <SpinnerIcon /> : null}
      {children}
    </button>
  );
}

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label"
> {
  /** Required: icon-only buttons have no visible text. */
  "aria-label": string;
  children: ReactNode;
}

/** Icon-only button. Visual icon is small, the hit area is the 44px touch target. */
export function IconButton({ className, type = "button", children, ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex min-h-touch min-w-touch items-center justify-center rounded-control text-ink",
        "hover:bg-skeleton disabled:opacity-60",
        FOCUS,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
