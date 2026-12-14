import type { ReactNode } from "react";
import type { ApiState, Failure } from "../api";

/** Container width and gutters shared by every page. */
export const PAGE = "mx-auto max-w-page px-4 md:px-8";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`bg-skeleton rounded-card skeleton ${className}`} />;
}

/** Loading placeholder with a fixed height, so the page does not jump when data arrives. */
export function Loading({
  className = "h-24",
  label = "Loading",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <div aria-busy="true">
      <span role="status" className="sr-only">
        {label}
      </span>
      <Skeleton className={className} />
    </div>
  );
}

export function ErrorState({ failure, retry }: { failure: Failure; retry: () => void }) {
  return (
    <div
      role="alert"
      className="bg-accent-soft border-l-4 border-accent rounded-control p-6 flex flex-col items-start gap-3"
    >
      <p className="m-0 display text-xl">
        {failure.kind === "offline" ? "You are offline." : "Something went wrong."}
      </p>
      <p className="m-0 text-ink-2">{failure.message}</p>
      <button type="button" onClick={retry} className="btn-dark">
        Try again
      </button>
    </div>
  );
}

/** A flat line that stops short: the shape of "the data has not got there yet". */
function EmptyMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 48"
      width="96"
      height="48"
      className="shrink-0 hidden sm:block"
    >
      <line x1="0" x2="96" y1="44" y2="44" className="stroke-rule-strong" strokeWidth="1" />
      <path
        d="M2 36 L22 30 L40 33 L58 20"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-series"
      />
      <path
        d="M58 20 L96 8"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="1 6"
        className="stroke-graphite"
      />
      <circle cx="58" cy="20" r="4" className="fill-accent" />
    </svg>
  );
}

/** The designed "nothing to show yet" panel: a title, one plain sentence, an optional next step. */
export function Empty({
  children,
  title = "Not enough data yet",
  action,
}: {
  children: ReactNode;
  title?: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-dashed border-rule-strong rounded-card px-5 py-6 md:px-8 md:py-8 flex items-center gap-6">
      <EmptyMark />
      <div className="flex flex-col gap-2 items-start">
        <p className="m-0 display text-xl leading-tight">{title}</p>
        <p className="m-0 text-ink-2 max-w-prose">{children}</p>
        {action}
      </div>
    </div>
  );
}

/** Renders the loading, error and data states of a useApi result. */
export function Async<T>({
  state,
  loading,
  children,
}: {
  state: ApiState<T>;
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (state.status === "error") return <ErrorState failure={state.failure} retry={state.retry} />;
  if (state.status === "ok") return <>{children(state.data)}</>;
  return <>{loading ?? <Loading />}</>;
}

/** Small-caps label above a headline. */
export function Eyebrow({ children, accent = false }: { children: ReactNode; accent?: boolean }) {
  return <p className={accent ? "kicker-accent" : "kicker"}>{children}</p>;
}

/** A section opener: heavy rule, kicker-sized label optional, serif heading, aside on the right. */
export function SectionHeading({
  id,
  children,
  aside,
  kicker,
}: {
  id: string;
  children: ReactNode;
  aside?: ReactNode;
  kicker?: string;
}) {
  return (
    <div className="section-rule mb-5 flex items-end justify-between gap-4 flex-wrap">
      <div className="flex flex-col gap-1">
        {kicker && <Eyebrow>{kicker}</Eyebrow>}
        <h2 id={id} className="m-0 display text-section leading-tight">
          {children}
        </h2>
      </div>
      {aside}
    </div>
  );
}

/**
 * A big number with a one-line caption. With `href` the caption is a link stretched over the whole
 * cell, so the cell is one tap target and the number is read with its caption.
 */
export function Stat({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
}) {
  return (
    <div
      className={`relative flex flex-col gap-2 py-5 md:py-6 px-1 md:px-5 md:first:pl-0 border-rule max-md:[&:nth-child(n+3)]:border-t ${href ? "group" : ""}`}
    >
      <dt className="order-2 text-sm text-ink-2">
        {href ? (
          <a
            href={href}
            className="no-underline group-hover:underline after:absolute after:inset-0 after:content-['']"
          >
            {label}
          </a>
        ) : (
          label
        )}
      </dt>
      <dd className="order-1 m-0 num text-stat">{value}</dd>
      {hint && <dd className="order-3 m-0 text-xs text-graphite">{hint}</dd>}
    </div>
  );
}

/** The key-number strip: rules above and below, hairlines between. */
export function StatGrid({ children, label }: { children: ReactNode; label: string }) {
  return (
    <dl
      aria-label={label}
      className="m-0 grid grid-cols-2 md:grid-cols-4 gap-x-4 md:gap-x-0 border-y-2 border-ink md:divide-x md:divide-rule"
    >
      {children}
    </dl>
  );
}

/** A horizontal bar whose length is `value / max`. Decorative: the number is always printed beside it. */
export function Bar({
  value,
  max,
  tone = "accent",
}: {
  value: number;
  max: number;
  tone?: "accent" | "series";
}) {
  const pct = max > 0 ? Math.max(2, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div aria-hidden="true" className="h-3 w-full bg-frame rounded-chip overflow-hidden">
      <div
        className={`h-full rounded-chip bar-grow ${tone === "accent" ? "bg-accent" : "bg-series"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
