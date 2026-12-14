import { useId, useRef } from "react";
import type { Pay as PayData } from "@tlda/shared";
import { useApi } from "../api";
import { PayRange } from "../components/PayRange";
import { Async, Bar, Empty, Eyebrow, Loading, PAGE, SectionHeading } from "../components/ui";
import { fmtDate, fmtInt, fmtMoney, fmtPct, plural } from "../format";
import { navigate, useLocation, useTitle } from "../nav";
import { ROLE_LABELS, US_STATES, roleLabel } from "../roles";

export interface PayFilter {
  role: string;
  state: string;
}

/** Role and state may be set together here. Unknown values are dropped. */
export function parsePayFilter(search: string): PayFilter {
  const q = new URLSearchParams(search);
  const role = q.get("role") ?? "";
  const state = (q.get("state") ?? "").toUpperCase();
  return {
    role: role in ROLE_LABELS ? role : "",
    state: state in US_STATES ? state : "",
  };
}

/** `?role=software&state=TX`, either or neither. Empty string for the whole market. */
export function payQuery(f: PayFilter): string {
  const q = new URLSearchParams();
  if (f.role) q.set("role", f.role);
  if (f.state) q.set("state", f.state);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** "Software engineering roles in Texas", "Roles in Texas", "All roles". */
export function payScope(f: PayFilter): string {
  const where = f.state ? ` in ${US_STATES[f.state]}` : "";
  if (f.role) return `${ROLE_LABELS[f.role as keyof typeof ROLE_LABELS]} roles${where}`;
  return f.state ? `Roles${where}` : "All roles";
}

export default function Pay() {
  const { search } = useLocation();
  const filter = parsePayFilter(search);
  const query = payQuery(filter);
  const data = useApi<PayData>(`/v1/pay${query}`);
  useTitle("Pay checker · tl;da");
  // Keep the last known choices so the pickers do not empty while a new answer loads.
  const options = useRef<PayData["options"] | null>(null);
  if (data.status === "ok") options.current = data.data.options;
  const go = (next: PayFilter) => navigate(`/pay${payQuery(next)}`);
  return (
    <div className={`${PAGE} pt-8 md:pt-12 flex flex-col gap-10 md:gap-14`}>
      <header className="flex flex-col gap-4 max-w-4xl">
        <Eyebrow accent>Pay checker</Eyebrow>
        <h1 className="m-0 display text-hero leading-[1.04]">What do these roles list for pay?</h1>
        <p className="m-0 text-lg md:text-xl text-ink-2 max-w-prose">
          Pick a role, a state, or both. We show the pay ranges that postings list, per year.
        </p>
      </header>
      <Pickers filter={filter} options={options.current} go={go} />
      <section aria-labelledby="pay-result-h" className="flex flex-col gap-8">
        <SectionHeading id="pay-result-h" kicker="Showing">
          {payScope(filter)}
        </SectionHeading>
        <Async
          state={data}
          loading={<Loading className="h-[calc(var(--tl-space-8)*14)]" label="Loading pay" />}
        >
          {(d) => <Result d={d} filter={filter} />}
        </Async>
      </section>
    </div>
  );
}

function Pickers({
  filter,
  options,
  go,
}: {
  filter: PayFilter;
  options: PayData["options"] | null;
  go: (f: PayFilter) => void;
}) {
  const id = useId();
  // Only combinations the API has rows for; keep the current pick visible either way.
  const roles = new Set(options?.roles ?? []);
  if (filter.role) roles.add(filter.role);
  const states = new Set(options?.states ?? []);
  if (filter.state) states.add(filter.state);
  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      aria-label="Pay filters"
      className="m-0 grid gap-4 md:grid-cols-2 bg-frame rounded-card p-5 md:p-6"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-role`} className="kicker">
          Role
        </label>
        <select
          id={`${id}-role`}
          value={filter.role}
          onChange={(e) => go({ ...filter, role: e.target.value })}
          className="field"
        >
          <option value="">All roles</option>
          {[...roles].sort().map((r) => (
            <option key={r} value={r}>
              {roleLabel(r)}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-state`} className="kicker">
          State
        </label>
        <select
          id={`${id}-state`}
          value={filter.state}
          onChange={(e) => go({ ...filter, state: e.target.value })}
          className="field"
        >
          <option value="">All states</option>
          {[...states].sort().map((s) => (
            <option key={s} value={s}>
              {US_STATES[s] ?? s}
            </option>
          ))}
        </select>
      </div>
    </form>
  );
}

function Result({ d, filter }: { d: PayData; filter: PayFilter }) {
  const hasRange = d.salary_p25 !== null && d.salary_p50 !== null && d.salary_p75 !== null;
  const asOf = d.day ? `As of ${fmtDate(d.day)}.` : "";
  return (
    <>
      {hasRange ? (
        <>
          <p className="m-0 display text-section leading-tight max-w-3xl">
            {payScope(filter)} list a middle pay of{" "}
            <span className="mark-under text-accent whitespace-nowrap">
              {fmtMoney(d.salary_p50!)}
            </span>{" "}
            a year.
          </p>
          <PayRange
            large
            p25={d.salary_p25!}
            p50={d.salary_p50!}
            p75={d.salary_p75!}
            n={d.salary_n}
            note={`From ${plural(d.salary_n, "posted range")}. Per year. Half of them fall between the 25th and 75th percentile. ${asOf}`}
          />
        </>
      ) : (
        <Empty title="Fewer than 5 posted ranges">
          {d.salary_n === 0
            ? "No posted pay ranges for this choice yet, so no range is shown."
            : `Only ${plural(d.salary_n, "posted range")} for this choice, so no range is shown.`}{" "}
          Try a wider choice, such as a role without a state.
        </Empty>
      )}
      <div className="grid md:grid-cols-[auto_1fr] gap-x-10 gap-y-4 items-center border-t border-rule pt-6">
        <p className="m-0 num text-stat text-accent">{fmtPct(d.pct_with_salary)}</p>
        <div className="flex flex-col gap-3 max-w-prose">
          <Bar value={d.pct_with_salary ?? 0} max={100} />
          <p className="m-0 text-ink-2">
            {d.open_count === 0
              ? "No open roles for this choice."
              : `of ${plural(d.open_count, "open role")} list a pay range${d.pct_with_salary === null ? " (not enough data)" : ""}.`}{" "}
            {d.open_count > 0 && d.salary_n > 0 && (
              <span className="text-graphite">
                {fmtInt(d.salary_n)} {d.salary_n === 1 ? "range is" : "ranges are"} in US dollars
                per year.
              </span>
            )}
          </p>
        </div>
      </div>
    </>
  );
}
