import type { ReactNode } from "react";
import type { ApiState, Failure } from "../api";

/** Container width and gutters shared by every page. */
export const PAGE = "mx-auto max-w-page px-6";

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
      className="bg-card border border-rule rounded-card p-6 flex flex-col items-start gap-3"
    >
      <p className="m-0 font-semibold">
        {failure.kind === "offline" ? "You are offline." : "Something went wrong."}
      </p>
      <p className="m-0 text-ink-2">{failure.message}</p>
      <button type="button" onClick={retry} className="btn-outline">
        Try again
      </button>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 bg-card border border-dashed border-rule-strong rounded-card p-6 text-ink-2">
      {children}
    </p>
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

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 text-xs font-semibold tracking-wide uppercase text-graphite">{children}</p>
  );
}

export function SectionHeading({
  id,
  children,
  aside,
}: {
  id: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-4 flex-wrap mb-4">
      <h2 id={id} className="m-0 font-display font-bold text-2xl leading-tight tracking-tight">
        {children}
      </h2>
      {aside}
    </div>
  );
}

/** A headline number: big, tabular, with a plain label. */
export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="bg-card border border-rule rounded-card p-5 flex flex-col gap-2">
      <dt className="order-2 text-sm text-graphite">{label}</dt>
      <dd className="order-1 m-0 font-display font-bold text-3xl leading-none tabular-nums">
        {value}
      </dd>
      {hint && <dd className="order-3 m-0 text-xs text-graphite">{hint}</dd>}
    </div>
  );
}

export function StatGrid({ children, label }: { children: ReactNode; label: string }) {
  return (
    <dl aria-label={label} className="m-0 grid grid-cols-2 md:grid-cols-4 gap-3">
      {children}
    </dl>
  );
}
