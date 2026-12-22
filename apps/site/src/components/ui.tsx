import { useId, useRef, useState, type ReactNode } from "react";
import type { ApiState, Failure } from "../api";
import { ageBucket, ageDistribution, type AgeBucket } from "../age";
import { fmtDays, fmtInt } from "../format";
import { useInView } from "../useInView";

/** Container width and gutters shared by every page (the `.w` class in styles.css). */
export const PAGE = "w";

/** Six tile colors, picked by a stable hash of the company slug. Written out so the class scan sees them. */
const TILES = ["tile-1", "tile-2", "tile-3", "tile-4", "tile-5", "tile-6"] as const;

/** The same company always gets the same tile color. */
export function tileClass(key: string): string {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TILES[h % TILES.length]!;
}

/** First letter or digit of a name, upper case. */
export function initial(name: string): string {
  const m = /[\p{L}\p{N}]/u.exec(name);
  return m ? m[0].toUpperCase() : "?";
}

/** A company's monogram tile. Decorative: the name is always printed beside it. */
export function Monogram({
  name,
  slug,
  size = "",
}: {
  name: string;
  slug: string;
  size?: "" | "sm" | "lg";
}) {
  return (
    <span className={`tile ${size} ${tileClass(slug)}`.replace("  ", " ")} aria-hidden="true">
      {initial(name)}
    </span>
  );
}

/** A row of pill buttons, one pressed. For filters; the group has a name for screen readers. */
export function Chips<T extends string>({
  label,
  value,
  onChange,
  items,
  wrap = false,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  items: ReadonlyArray<{ value: T; label: ReactNode; count?: number }>;
  wrap?: boolean;
}) {
  return (
    <div className={wrap ? "chips wrap" : "chips"} role="group" aria-label={label}>
      {items.map((i) => (
        <button
          key={i.value}
          type="button"
          aria-pressed={i.value === value}
          onClick={() => onChange(i.value)}
        >
          {i.label}
          {i.count !== undefined && <span className="c">{fmtInt(i.count)}</span>}
        </button>
      ))}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton-box skeleton ${className}`} />;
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
    <div role="alert" className="notice flex flex-col items-start gap-3 max-w-prose">
      <p className="font-medium">
        {failure.kind === "offline" ? "You are offline." : "Something went wrong."}
      </p>
      <p className="text-ink-2">{failure.message}</p>
      <button type="button" onClick={retry} className="btn">
        Try again
      </button>
    </div>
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
    <div className="empty flex flex-col items-start gap-1">
      <p>{title}</p>
      <p className="max-w-prose">{children}</p>
      {action}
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

/**
 * A page head: optional crumb, the one h1, and a plain sub line. `coral` is the brand field used by the
 * data pages; the default is a plain head for detail pages.
 */
export function PageHead({
  crumb,
  title,
  sub,
  children,
  coral = false,
  burst = false,
}: {
  crumb?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  coral?: boolean;
  /** Draw the sunburst behind a coral head. */
  burst?: boolean;
}) {
  const body = (
    <>
      {crumb && <p className="crumb">{crumb}</p>}
      <h1>{title}</h1>
      {sub && (coral ? <p>{sub}</p> : <p className="sub">{sub}</p>)}
      {children}
    </>
  );
  return coral ? (
    <div className={burst ? "hero-sm burst" : "hero-sm"}>
      <div className="w">{body}</div>
    </div>
  ) : (
    <div className="w">
      <div className="head">{body}</div>
    </div>
  );
}

/**
 * A page section with a display heading, an optional quiet line and an optional link on the right.
 * The heading names the region for screen readers. `wrap={false}` skips the page container, for
 * sections inside a column.
 */
export function Section({
  id,
  title,
  note,
  action,
  children,
  wrap = true,
  tight = false,
}: {
  id: string;
  title: ReactNode;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  wrap?: boolean;
  tight?: boolean;
}) {
  const inner = (
    <>
      <div className="sh">
        <div>
          <h2 id={id}>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </>
  );
  return (
    <section aria-labelledby={id} className={wrap ? `sec ${tight ? "tight" : ""}`.trim() : "mt-8"}>
      {wrap ? <div className="w">{inner}</div> : inner}
    </section>
  );
}

/** Days open as a small pill: a colored dot and the number. Unknown ages print a dash. */
export function AgePill({
  days,
  prefix = "",
}: {
  days: number | null | undefined;
  /** Words before the number, such as "Open ". */
  prefix?: string;
}) {
  if (days === null || days === undefined) return <span className="text-ink-3">—</span>;
  return (
    <span className={`age ${ageBucket(days)}`}>
      {prefix}
      {fmtDays(days)}
    </span>
  );
}

/** A horizontal bar whose length is `value / max`. Decorative: the number is always printed beside it. */
export function Bar({
  value,
  max,
  tone,
}: {
  value: number;
  max: number;
  /** An age bucket, "pay", "up", "down" or "acc" (coral). Plain ink-grey when absent. */
  tone?: AgeBucket | "pay" | "up" | "down" | "acc";
}) {
  const pct = max > 0 ? Math.max(2, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div aria-hidden="true" className={`bar ${tone ?? ""}`}>
      <b className="bar-grow" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Key facts as small tiles: a big mono number over a small label. */
export function Facts({
  label,
  children,
  narrow = false,
}: {
  label: string;
  children: ReactNode;
  /** Two columns, for the company side panel. */
  narrow?: boolean;
}) {
  return (
    <dl aria-label={label} className={narrow ? "kvs" : "kvs wide"}>
      {children}
    </dl>
  );
}

export function Fact({
  label,
  value,
  tone,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: "up" | "down" | "pay-text";
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={tone}>{value}</dd>
    </div>
  );
}

/**
 * The age distribution as one stacked bar with a legend that prints each count. The picture is
 * described in words for screen readers; the legend carries the numbers.
 */
export function AgeStack({ days }: { days: ReadonlyArray<number | null> }) {
  const shares = ageDistribution(days);
  const known = shares.reduce((n, s) => n + s.count, 0);
  const words = shares.map((s) => `${s.label.toLowerCase()} ${s.pct}%`).join(", ");
  return (
    <div>
      <div className="stack" role="img" aria-label={`Open postings by age: ${words}`}>
        {shares
          .filter((s) => s.count > 0)
          .map((s) => (
            <i
              key={s.key}
              className={`bg-${s.key}`}
              style={{ width: `${(s.count / known) * 100}%` }}
            />
          ))}
      </div>
      <ul className="legend">
        {shares.map((s) => (
          <li key={s.key}>
            <span>
              <i className={`bg-${s.key}`} aria-hidden="true" />
              {s.label} · {fmtInt(s.count)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A button that shows or hides what follows it. Children mount only while open, so they can fetch lazily. */
export function Fold({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="fold">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <span>{label}</span>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M4 6l4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && <div id={id}>{children}</div>}
    </div>
  );
}

/**
 * One bar for every filter and sort on a page: a few labelled dropdowns joined into a single block.
 * Each cell is a native select, so a phone opens its own picker and nothing needs a sheet.
 */
export function FilterBar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <form onSubmit={(e) => e.preventDefault()} aria-label={label} className="fbar">
      {children}
    </form>
  );
}

/** One cell of the filter bar: a small label over the current choice. The whole cell is the control. */
export function FilterSelect<T extends string>({
  label,
  value,
  onChange,
  items,
  wide = false,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  items: ReadonlyArray<{ value: T; label: string }>;
  /** Takes a row of its own on a phone, for long choices. */
  wide?: boolean;
}) {
  const id = useId();
  return (
    <div className={wide ? "fcell wide" : "fcell"}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {items.map((i) => (
          <option key={i.value} value={i.value}>
            {i.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A labelled native select in the `.select` look. */
export function SelectField({
  id,
  label,
  value,
  onChange,
  children,
  minWidth,
  bare = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  minWidth?: string;
  /** Keep the label for screen readers only, when the controls beside it already say it. */
  bare?: boolean;
}) {
  return (
    <div className={bare ? "field bare" : "field"}>
      <label htmlFor={id} className={bare ? "sr-only" : undefined}>
        {label}
      </label>
      <span className="select" style={minWidth ? { minWidth } : undefined}>
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {children}
        </select>
      </span>
    </div>
  );
}

/**
 * Renders its children once they are near the screen, and holds `height` until then. Keeps the first
 * paint of a long page light: charts far below the fold are built when the visitor scrolls to them.
 */
export function Deferred({ height, children }: { height: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, "500px");
  if (seen) return <>{children}</>;
  return <div ref={ref} style={{ height }} aria-hidden="true" />;
}
