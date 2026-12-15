import { useId, useRef } from "react";
import type { Pay as PayData } from "@tlda/shared";
import { useApi } from "../api";
import { PayRange } from "../components/PayRange";
import { Async, Empty, Loading, PageHead, Section, SelectField } from "../components/ui";
import { fmtDate, fmtInt, fmtPct, plural } from "../format";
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
  const ok = data.status === "ok" ? data.data : null;
  const hasRange = ok !== null && ok.salary_p25 !== null && ok.salary_p50 !== null;
  return (
    <>
      <PageHead
        title="Posted pay"
        sub="What open postings list for pay, per year. Only postings that list a range count."
      />
      <Pickers filter={filter} options={options.current} go={go} />
      <Section
        id="pay-result-h"
        title={payScope(filter)}
        note={
          ok
            ? hasRange
              ? `From ${plural(ok.salary_n, "posted range")}.${ok.pct_with_salary === null ? "" : ` ${fmtPct(ok.pct_with_salary)} of postings checked list pay.`}`
              : undefined
            : undefined
        }
      >
        <Async
          state={data}
          loading={<Loading className="h-[calc(var(--tl-space-8)*8)]" label="Loading pay" />}
        >
          {(d) => <Result d={d} />}
        </Async>
      </Section>
    </>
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
      className="flex flex-wrap items-end gap-4 pb-8"
    >
      <SelectField
        id={`${id}-role`}
        label="Role"
        value={filter.role}
        onChange={(role) => go({ ...filter, role })}
      >
        <option value="">All roles</option>
        {[...roles].sort().map((r) => (
          <option key={r} value={r}>
            {roleLabel(r)}
          </option>
        ))}
      </SelectField>
      <SelectField
        id={`${id}-state`}
        label="State"
        value={filter.state}
        onChange={(state) => go({ ...filter, state })}
      >
        <option value="">All states</option>
        {[...states].sort().map((s) => (
          <option key={s} value={s}>
            {US_STATES[s] ?? s}
          </option>
        ))}
      </SelectField>
      {(filter.role || filter.state) && (
        <a className="more" href="/pay">
          Clear
        </a>
      )}
    </form>
  );
}

function Result({ d }: { d: PayData }) {
  const hasRange = d.salary_p25 !== null && d.salary_p50 !== null && d.salary_p75 !== null;
  const asOf = d.day ? ` As of ${fmtDate(d.day)}.` : "";
  return (
    <>
      {hasRange ? (
        <PayRange large p25={d.salary_p25!} p50={d.salary_p50!} p75={d.salary_p75!} />
      ) : (
        <Empty title="Fewer than 5 posted ranges">
          {d.salary_n === 0
            ? "No posted pay ranges for this choice yet, so no range is shown."
            : `Only ${plural(d.salary_n, "posted range")} for this choice, so no range is shown.`}{" "}
          Try a wider choice, such as a role without a state.
        </Empty>
      )}
      <p className="mt-6 text-base text-ink-2">
        {d.open_count === 0
          ? "No open postings for this choice."
          : `${plural(d.open_count, "open posting")}.${d.pct_with_salary === null ? "" : ` ${fmtPct(d.pct_with_salary)} of those checked for pay list a range.`}`}
        {d.open_count > 0 &&
          d.salary_n > 0 &&
          ` ${fmtInt(d.salary_n)} ${d.salary_n === 1 ? "range is" : "ranges are"} in US dollars per year.`}
        {hasRange && asOf}
      </p>
    </>
  );
}
