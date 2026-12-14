import { useId } from "react";
import type { Explore as ExploreData } from "@tlda/shared";
import { useApi } from "../api";
import { ChartFigure } from "../charts/ChartFigure";
import { DataTable } from "../charts/DataTable";
import { LineChart } from "../charts/LineChart";
import {
  Async,
  Empty,
  Eyebrow,
  Loading,
  PAGE,
  SectionHeading,
  Stat,
  StatGrid,
} from "../components/ui";
import { fmtDate, fmtInt, fmtMoney } from "../format";
import { navigate, useLocation, useTitle } from "../nav";
import { ROLE_KEYS, ROLE_LABELS, US_STATES } from "../roles";

export interface Filter {
  role: string;
  state: string;
  remote: boolean;
}

/** One filter at a time, like the API. If the address carries several, role wins, then state. */
export function parseFilter(search: string): Filter {
  const q = new URLSearchParams(search);
  const role = q.get("role") ?? "";
  const state = (q.get("state") ?? "").toUpperCase();
  const remote = q.get("remote") === "true";
  if (role in ROLE_LABELS) return { role, state: "", remote: false };
  if (state in US_STATES) return { role: "", state, remote: false };
  return { role: "", state: "", remote };
}

export function filterQuery(f: Filter): string {
  if (f.role) return `?role=${encodeURIComponent(f.role)}`;
  if (f.state) return `?state=${encodeURIComponent(f.state)}`;
  if (f.remote) return "?remote=true";
  return "";
}

function filterLabel(f: Filter): string {
  if (f.role) return ROLE_LABELS[f.role as keyof typeof ROLE_LABELS];
  if (f.state) return `Roles in ${US_STATES[f.state]}`;
  if (f.remote) return "Remote roles";
  return "All roles";
}

export default function Explore() {
  const { search } = useLocation();
  const filter = parseFilter(search);
  const query = filterQuery(filter);
  const data = useApi<ExploreData>(`/v1/explore${query}`);
  useTitle("Explore the market · tl;da");
  const go = (next: Filter) => navigate(`/explore${filterQuery(next)}`);
  return (
    <div className={`${PAGE} pt-8 md:pt-12 flex flex-col gap-12`}>
      <header className="flex flex-col gap-3">
        <Eyebrow>Explore</Eyebrow>
        <h1 className="m-0 font-display font-bold text-section leading-tight tracking-tight">
          Explore the market
        </h1>
        <p className="m-0 text-xl text-ink-2 max-w-prose">
          See how many roles are open, how long they stay up, and what pay is listed. Pick one
          filter at a time.
        </p>
      </header>

      <Filters filter={filter} go={go} />

      <section aria-labelledby="result-h" className="flex flex-col gap-8">
        <SectionHeading id="result-h">{filterLabel(filter)}</SectionHeading>
        <Async
          state={data}
          loading={<Loading className="h-[calc(var(--tl-space-8)*24)]" label="Loading numbers" />}
        >
          {(d) => <Result d={d} />}
        </Async>
      </section>
    </div>
  );
}

function Filters({ filter, go }: { filter: Filter; go: (f: Filter) => void }) {
  const id = useId();
  return (
    <form
      onSubmit={(e) => e.preventDefault()}
      className="m-0 grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-end bg-card border border-rule rounded-card p-5"
      aria-label="Filters"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-role`} className="font-semibold">
          Role
        </label>
        <select
          id={`${id}-role`}
          value={filter.role}
          onChange={(e) => go({ role: e.target.value, state: "", remote: false })}
          className="field"
        >
          <option value="">All roles</option>
          {ROLE_KEYS.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-state`} className="font-semibold">
          State
        </label>
        <select
          id={`${id}-state`}
          value={filter.state}
          onChange={(e) => go({ role: "", state: e.target.value, remote: false })}
          className="field"
        >
          <option value="">All states</option>
          {Object.entries(US_STATES).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <label className="inline-flex items-center gap-3 min-h-touch cursor-pointer">
        <input
          type="checkbox"
          checked={filter.remote}
          onChange={(e) => go({ role: "", state: "", remote: e.target.checked })}
          className="w-5 h-5 accent-match"
        />
        <span className="font-semibold">Remote only</span>
      </label>
    </form>
  );
}

function Result({ d }: { d: ExploreData }) {
  const s = d.series;
  const cur = d.current;
  if (!cur) return <Empty>Not enough data yet: no roles are tracked for this filter.</Empty>;
  const days = s.map((r) => r.day);
  const range = `${fmtDate(days[0])} to ${fmtDate(days[days.length - 1])}`;
  const hasPay = cur.salary_p25 !== null && cur.salary_p50 !== null && cur.salary_p75 !== null;
  return (
    <>
      <StatGrid label="Numbers for this filter">
        <Stat label="Open now" value={fmtInt(cur.open_count)} hint={`As of ${fmtDate(cur.day)}`} />
        <Stat label="Opened that day" value={fmtInt(cur.opened)} />
        <Stat label="Closed that day" value={fmtInt(cur.closed)} />
        <Stat
          label="Median days open"
          value={cur.median_days_open === null ? "—" : fmtInt(Math.round(cur.median_days_open))}
          hint="Roles open now"
        />
      </StatGrid>

      <div className="bg-card border border-rule rounded-card p-5 md:p-6 flex flex-col gap-4">
        <h3 className="m-0 font-display font-bold text-lg">Listed pay, per year</h3>
        {hasPay ? (
          <>
            <dl className="m-0 grid grid-cols-3 gap-4">
              {(
                [
                  ["25th percentile", cur.salary_p25],
                  ["Median", cur.salary_p50],
                  ["75th percentile", cur.salary_p75],
                ] as const
              ).map(([label, v]) => (
                <div key={label} className="flex flex-col gap-1">
                  <dt className="order-2 text-sm text-graphite">{label}</dt>
                  <dd className="order-1 m-0 font-display font-bold text-2xl tabular-nums leading-none">
                    {fmtMoney(v!)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="m-0 text-sm text-graphite">
              From {fmtInt(cur.salary_n)} postings with a pay range listed.
            </p>
          </>
        ) : (
          <p className="m-0 text-ink-2">Fewer than 5 postings with pay listed.</p>
        )}
      </div>

      {s.length < 2 ? (
        <Empty>Not enough data yet: tracking began {fmtDate(s[0]?.day)}.</Empty>
      ) : (
        <div className="flex flex-col gap-4">
          <ChartFigure title="Open roles" note={`Roles open at the end of each day, ${range}.`}>
            <LineChart
              days={days}
              values={s.map((r) => r.open_count)}
              summary={`Open roles per day, ${range}. From ${s[0]!.open_count} to ${cur.open_count}.`}
            />
            <DataTable
              caption="Open roles per day"
              columns={["Day", "Open", "Opened", "Closed"]}
              rows={s.map((r) => [fmtDate(r.day), r.open_count, r.opened, r.closed])}
            />
          </ChartFigure>
          <ChartFigure
            title="Median days open"
            note={`Median age of the roles open at the end of each day, ${range}.`}
          >
            <LineChart
              days={days}
              values={s.map((r) => r.median_days_open)}
              summary={`Median days open per day, ${range}.`}
            />
            <DataTable
              caption="Median days open per day"
              columns={["Day", "Median days open"]}
              rows={s.map((r) => [
                fmtDate(r.day),
                r.median_days_open === null ? "—" : Math.round(r.median_days_open),
              ])}
            />
          </ChartFigure>
        </div>
      )}
    </>
  );
}
