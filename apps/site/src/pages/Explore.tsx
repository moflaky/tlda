import { useId } from "react";
import type { Explore as ExploreData } from "@tlda/shared";
import { useApi, type ApiState } from "../api";
import { BarChart } from "../charts/BarChart";
import { ChartFigure } from "../charts/ChartFigure";
import { DataTable } from "../charts/DataTable";
import { LineChart } from "../charts/LineChart";
import { PayRange } from "../components/PayRange";
import {
  Async,
  Chips,
  Empty,
  Fact,
  Facts,
  Loading,
  PageHead,
  Section,
  SelectField,
} from "../components/ui";
import { fmtDate, fmtDays, fmtInt, fmtMoney, plural } from "../format";
import { navigate, useLocation, useTitle } from "../nav";
import { ROLE_KEYS, ROLE_LABELS, US_STATES } from "../roles";
import { likeForLike, likeForLikeChange } from "../trend";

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
  useTitle("Market · tl;da");
  const go = (next: Filter) => navigate(`/explore${filterQuery(next)}`);
  return (
    <>
      <PageHead
        coral
        title="Market"
        sub="All companies together. Pick one slice at a time: a role, a state, or remote."
      />
      <div className="w pt-6">
        <Filters filter={filter} go={go} />
      </div>
      <Section id="result-h" title={filterLabel(filter)} note={asOfNote(data)}>
        <Async
          state={data}
          loading={<Loading className="h-[calc(var(--tl-space-8)*8)]" label="Loading numbers" />}
        >
          {(d) => <Result d={d} />}
        </Async>
      </Section>
      <Charts data={data} />
    </>
  );
}

function asOfNote(state: ApiState<ExploreData>): string | undefined {
  return state.status === "ok" && state.data.current
    ? `As of ${fmtDate(state.data.current.day)}.`
    : undefined;
}

const ROLE_ITEMS = [
  { value: "", label: "All roles" },
  ...ROLE_KEYS.map((r) => ({ value: r as string, label: ROLE_LABELS[r] })),
];

/**
 * One filter at a time, like the API: picking a role clears the state or remote choice, and the other
 * way round. The role chips and the where chips read from the address, so a shared link opens as sent.
 */
function Filters({ filter, go }: { filter: Filter; go: (f: Filter) => void }) {
  const id = useId();
  const where = filter.remote ? "remote" : filter.state ? "state" : "any";
  return (
    <form onSubmit={(e) => e.preventDefault()} className="filters" aria-label="Filters">
      <div className="row">
        <span className="lab" aria-hidden="true">
          Role
        </span>
        <Chips
          label="Role"
          wrap
          value={filter.role}
          items={ROLE_ITEMS}
          onChange={(role) => go({ role, state: "", remote: false })}
        />
      </div>
      <div className="row">
        <span className="lab" aria-hidden="true">
          Where
        </span>
        <Chips
          label="Where"
          value={where}
          items={[
            { value: "any", label: "Anywhere" },
            { value: "remote", label: "Remote" },
          ]}
          onChange={(w) => go({ role: "", state: "", remote: w === "remote" })}
        />
        <SelectField
          id={`${id}-state`}
          label="State"
          value={filter.state}
          minWidth="200px"
          bare
          onChange={(state) => go({ role: "", state, remote: false })}
        >
          <option value="">Choose a state</option>
          {Object.entries(US_STATES).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </SelectField>
      </div>
    </form>
  );
}

function Result({ d }: { d: ExploreData }) {
  const cur = d.current;
  if (!cur)
    return <Empty>No roles are tracked for this filter yet. Try another role or state.</Empty>;
  const s = d.series;
  const change = likeForLikeChange(s);
  const hasPay = cur.salary_p25 !== null && cur.salary_p50 !== null && cur.salary_p75 !== null;
  return (
    <>
      <Facts label="Numbers for this filter">
        <Fact label="open postings" value={fmtInt(cur.open_count)} />
        <Fact label="median time open" value={fmtDays(cur.median_days_open)} />
        {change !== null && (
          <Fact
            label={`open, vs ${plural(s.length - 1, "day")} ago`}
            value={`${change > 0 ? "▲ " : change < 0 ? "▼ " : ""}${Math.abs(change).toFixed(1)}%`}
          />
        )}
        <Fact
          label="median posted pay"
          value={cur.salary_p50 === null ? "—" : fmtMoney(cur.salary_p50)}
          tone={cur.salary_p50 === null ? undefined : "pay-text"}
        />
      </Facts>
      <div className="card mt-6">
        {hasPay ? (
          <PayRange
            p25={cur.salary_p25!}
            p50={cur.salary_p50!}
            p75={cur.salary_p75!}
            note={`Middle 50% of ${fmtInt(cur.salary_n)} postings with a pay range listed. Per year.`}
          />
        ) : (
          <Empty title="Fewer than 5 pay ranges">
            Fewer than 5 postings with pay listed, so no range is shown.
          </Empty>
        )}
      </div>
    </>
  );
}

function Charts({ data }: { data: ApiState<ExploreData> }) {
  if (data.status !== "ok" || !data.data.current) return null;
  const s = data.data.series;
  if (s.length < 2)
    return (
      <Section id="trend-h" title="Over time">
        <Empty>
          Tracking began {fmtDate(s[0]?.day)}. A trend needs at least two daily summaries.
        </Empty>
      </Section>
    );
  const days = s.map((r) => r.day);
  const open = likeForLike(s);
  const range = `${fmtDate(days[0])} to ${fmtDate(days[days.length - 1])}`;
  return (
    <>
      <Section id="open-h" title="Open postings" note={`Last ${s.length} days.`}>
        <ChartFigure
          title="Open postings"
          note={`Postings open each day, ${range}. Worked back from today by postings opened and closed, so adding a company does not count as growth.`}
        >
          <LineChart
            days={days}
            values={open}
            summary={`Open postings per day, ${range}. From ${open[0]!} to ${open[open.length - 1]!}.`}
          />
          <DataTable
            caption="Open postings per day"
            columns={["Day", "Open", "Opened", "Closed"]}
            rows={s.map((r, i) => [fmtDate(r.day), open[i]!, r.opened, r.closed])}
          />
        </ChartFigure>
      </Section>
      <Section id="flow-h" title="Opened and closed" note="Per day.">
        <ChartFigure title="Opened and closed" note="Postings opened and closed each day.">
          <BarChart
            days={days}
            up={s.map((r) => r.opened)}
            down={s.map((r) => r.closed)}
            summary={`Postings opened and closed per day, ${range}.`}
          />
          <DataTable
            caption="Postings opened and closed per day"
            columns={["Day", "Opened", "Closed"]}
            rows={s.map((r) => [fmtDate(r.day), r.opened, r.closed])}
          />
        </ChartFigure>
      </Section>
      <Section id="median-h" title="Median time open" note="Of the postings open each day.">
        <ChartFigure
          title="Median days open"
          note={`Median age of the postings open at the end of each day, ${range}. Adding companies can move it.`}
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
      </Section>
    </>
  );
}
