import type { ReactNode } from "react";
import { Header, type HeaderProps } from "../../ui";
import { cx } from "../../ui/cx";

/** 52px header, scrolling body on paper (20px padding), optional sticky footer. */
export function Shell({
  header,
  children,
  footer,
  className,
}: {
  header: HeaderProps;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header {...header} />
      <main className={cx("flex flex-1 flex-col gap-4 p-5", className)}>{children}</main>
      {footer ? (
        <footer className="sticky bottom-0 border-t border-rule bg-card p-4">{footer}</footer>
      ) : null}
    </div>
  );
}

/** Dismissible message under the header (error map banners). */
export function Banner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-2 rounded-card border border-flag-soft bg-flag-soft p-3 font-ui text-sm text-flag-ink"
    >
      <span>{message}</span>
      <button
        type="button"
        aria-label="Dismiss message"
        onClick={onDismiss}
        className="inline-flex min-h-touch min-w-touch items-center justify-center rounded-control font-semibold focus-visible:outline-none focus-visible:shadow-focus"
      >
        {"×"}
      </button>
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs font-semibold uppercase text-graphite">{children}</p>;
}

export function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex min-h-touch cursor-pointer items-center justify-between gap-3 font-ui text-sm text-ink">
      <span>
        {label}
        {hint ? <span className="block text-xs text-graphite">{hint}</span> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 flex-none accent-ink focus-visible:outline-none focus-visible:shadow-focus"
      />
    </label>
  );
}
