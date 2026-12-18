import { useId, useRef, useState } from "react";
import type { Pay as PayData } from "@tlda/shared";
import { useApi } from "../api";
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
import { fmtDate, fmtInt, fmtMoney, fmtPct, plural } from "../format";
import { navigate, useLocation, useTitle } from "../nav";
import { fmtOffer, offerGap, offerPlace, offerScale, offerWords, parseOffer } from "../pay";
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

/** The states shown in the comparison, when the API has rows for them. */
export const COMPARE_STATES = ["CA", "NY", "WA", "TX", "MA", "IL", "CO"];

export default function Pay() {
  const { search } = useLocation();
  const filter = parsePayFilter(search);
  const query = payQuery(filter);
  const data = useApi<PayData>(`/v1/pay${query}`);
  useTitle("Pay check · tl;da");
  // Keep the last known choices so the pickers do not empty while a new answer loads.
  const options = useRef<PayData["options"] | null>(null);
  if (data.status === "ok") options.current = data.data.options;
  const go = (next: PayFilter) => navigate(`/pay${payQuery(next)}`);
  const ok = data.status === "ok" ? data.data : null;
  const hasRange = ok !== null && ok.salary_p25 !== null && ok.salary_p50 !== null;
  return (
    <>
      <PageHead
        coral
        title="Pay check"
        sub="What open postings list for pay, per year, and where your offer lands. Only postings that list a range count."
      />
      <div className="w pt-6">
        <Pickers filter={filter} options={options.current} go={go} />
      </div>
      <div className="sec">
        <div className="w">
          <div className="paygrid">
            <Section
              id="pay-result-h"
              wrap={false}
              title={payScope(filter)}
              note={
                ok && hasRange
                  ? `From ${plural(ok.salary_n, "posted range")}.${ok.pct_with_salary === null ? "" : ` ${fmtPct(ok.pct_with_salary)} of postings checked list pay.`}`
                  : undefined
              }
            >
              <Async
                state={data}
                loading={<Loading className="h-[calc(var(--tl-space-8)*12)]" label="Loading pay" />}
              >
                {(d) => <Result d={d} />}
              </Async>
            </Section>
            <Places filter={filter} options={options.current} current={ok} go={go} />
          </div>
        </div>
      </div>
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
    <form onSubmit={(e) => e.preventDefault()} aria-label="Pay filters" className="filters">
      <div className="row">
        <span className="lab" aria-hidden="true">
          Role
        </span>
        <Chips
          label="Role"
          wrap
          value={filter.role}
          onChange={(role) => go({ ...filter, role })}
          items={[
            { value: "", label: "All roles" },
            ...[...roles].sort().map((r) => ({ value: r, label: roleLabel(r) })),
          ]}
        />
      </div>
      <div className="row">
        <span className="lab" aria-hidden="true">
          Where
        </span>
        <SelectField
          id={`${id}-state`}
          label="State"
          value={filter.state}
          bare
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
      </div>
    </form>
  );
}

function Result({ d }: { d: PayData }) {
  const hasRange = d.salary_p25 !== null && d.salary_p50 !== null && d.salary_p75 !== null;
  const asOf = d.day ? ` As of ${fmtDate(d.day)}.` : "";
  return (
    <>
      {hasRange ? (
        <>
          <p className="font-semibold text-ink-2 mb-3">Middle posted pay, per year</p>
          <div className="ptag num">{fmtMoney(d.salary_p50!)}</div>
          <OfferCheck
            key={`${d.salary_p25}-${d.salary_p50}-${d.salary_p75}`}
            p25={d.salary_p25!}
            p50={d.salary_p50!}
            p75={d.salary_p75!}
          />
          <div className="mt-6">
            <Facts label="Percentiles of posted pay">
              <Fact label="25th percentile" value={fmtMoney(d.salary_p25!)} />
              <Fact label="Median" value={fmtMoney(d.salary_p50!)} tone="pay-text" />
              <Fact label="75th percentile" value={fmtMoney(d.salary_p75!)} />
            </Facts>
          </div>
        </>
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

/**
 * The middle half of posted ranges as a green bar, a tick for the middle, and a dot for the visitor's
 * own offer. The dot is a native slider, so arrow keys work; the box beside it takes a typed figure.
 * Nothing is said about the offer until the visitor sets it.
 */
function OfferCheck({ p25, p50, p75 }: { p25: number; p50: number; p75: number }) {
  const uid = useId();
  const scale = offerScale(p25, p75);
  const start = Math.min(scale.max, Math.max(scale.min, Math.round(p50 / 100_000) * 1000));
  const [offer, setOffer] = useState(start);
  const [text, setText] = useState(fmtOffer(start));
  const [touched, setTouched] = useState(false);
  const place = offerPlace(offer, p25, p50, p75);
  return (
    <div>
      <div className="rangebar">
        <div className="track" />
        <div className="inner">
          <div
            className="mid"
            style={{
              left: `${scale.at(p25 / 100)}%`,
              width: `${scale.at(p75 / 100) - scale.at(p25 / 100)}%`,
            }}
          />
          <div className="med" style={{ left: `${scale.at(p50 / 100)}%` }} />
          <span className="lab" style={{ left: `${scale.at(p25 / 100)}%` }}>
            {fmtMoney(p25)}
          </span>
          <span className="lab" style={{ left: `${scale.at(p75 / 100)}%` }}>
            {fmtMoney(p75)}
          </span>
        </div>
        <input
          type="range"
          aria-label="Your offer, per year"
          aria-valuetext={`$${fmtOffer(offer)}`}
          min={scale.min}
          max={scale.max}
          step={1000}
          value={Math.min(scale.max, Math.max(scale.min, offer))}
          onChange={(e) => {
            const v = Number(e.target.value);
            setOffer(v);
            setText(fmtOffer(v));
            setTouched(true);
          }}
        />
      </div>
      <p className="text-sm text-ink-2">
        Green: the middle half of posted ranges. Tick: the middle. Dot: your offer.
      </p>
      <form className="offer" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor={`${uid}-offer`}>Your offer, per year</label>
        <span className="money">
          <span aria-hidden="true">$</span>
          <input
            id={`${uid}-offer`}
            inputMode="numeric"
            autoComplete="off"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              const v = parseOffer(e.target.value);
              if (v !== null) {
                setOffer(v);
                setTouched(true);
              }
            }}
            onBlur={() => setText(fmtOffer(offer))}
          />
        </span>
        <output className="verdict" htmlFor={`${uid}-offer`} aria-live="polite">
          {touched ? `${offerWords(place)} That is ${offerGap(offer, p50)}.` : ""}
        </output>
      </form>
    </div>
  );
}

/** The same role in other places: the middle posted pay for each state, on one scale. */
function Places({
  filter,
  options,
  current,
  go,
}: {
  filter: PayFilter;
  options: PayData["options"] | null;
  current: PayData | null;
  go: (f: PayFilter) => void;
}) {
  const states = COMPARE_STATES.filter((s) => options?.states.includes(s));
  const scaleTop = current?.salary_p75 ? current.salary_p75 * 1.5 : null;
  const title = `${filter.role ? roleLabel(filter.role) : "All roles"} in other places`;
  return (
    <section aria-labelledby="places-h">
      <h2 id="places-h" className="mb-3" style={{ fontSize: "var(--tl-text-xl)" }}>
        {title}
      </h2>
      {states.length === 0 ? (
        <Empty title="Nothing to compare yet">
          Places appear once there is posted pay for them.
        </Empty>
      ) : (
        <ul className="card">
          <PlaceRow filter={filter} state="" label="Anywhere" top={scaleTop} go={go} />
          {states.map((s) => (
            <PlaceRow
              key={s}
              filter={filter}
              state={s}
              label={US_STATES[s]!}
              top={scaleTop}
              go={go}
            />
          ))}
        </ul>
      )}
      <p className="text-sm text-ink-2 mt-3">
        Middle posted pay, per year. Bars share one scale. “Few” means fewer than 5 posted ranges.
      </p>
    </section>
  );
}

function PlaceRow({
  filter,
  state,
  label,
  top,
  go,
}: {
  filter: PayFilter;
  state: string;
  label: string;
  top: number | null;
  go: (f: PayFilter) => void;
}) {
  const next = { role: filter.role, state };
  const res = useApi<PayData>(`/v1/pay${payQuery(next)}`);
  const p50 = res.status === "ok" ? res.data.salary_p50 : null;
  const width = p50 !== null && top ? Math.min(100, (p50 / top) * 100) : 0;
  const on = filter.state === state;
  return (
    <li>
      <button
        type="button"
        className={`hb ${on ? "on" : ""}`}
        aria-pressed={on}
        onClick={() => go(next)}
      >
        <span>{label}</span>
        <span className="t" aria-hidden="true">
          {p50 !== null && <i className="full" style={{ width: `${width}%` }} />}
        </span>
        <span className="v">
          {res.status === "ok" ? (p50 === null ? "Few" : fmtMoney(p50)) : "…"}
        </span>
      </button>
    </li>
  );
}
