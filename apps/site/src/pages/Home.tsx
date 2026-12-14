import { useEffect, useId, useState } from "react";
import type { CompaniesPage, Pulse, PulseMover } from "@tlda/shared";
import { useApi } from "../api";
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
import { fmtDate, fmtDays, fmtInt, fmtNet, fmtPct, plural } from "../format";
import { useTitle } from "../nav";

export function Home() {
  useTitle("tl;da — Job Market Index");
  const pulse = useApi<Pulse>("/v1/pulse");
  return (
    <>
      <section className={`${PAGE} pt-8 md:pt-16 pb-12 flex flex-col gap-6`}>
        <Eyebrow>Job Market Index</Eyebrow>
        <h1 className="m-0 font-display font-bold text-hero leading-none tracking-tight max-w-prose">
          How long do tech jobs stay <span className="mark-under">open</span>?
        </h1>
        <p className="m-0 text-xl text-ink-2 max-w-prose">
          A free index built from public job boards. It shows dates and counts: when roles opened,
          how long they stay up, which get reposted, and what pay is listed.
        </p>
        <CompanySearch />
      </section>

      <div className={`${PAGE} flex flex-col gap-16`}>
        <Async
          state={pulse}
          loading={<Loading className="h-[calc(var(--tl-space-8)*20)]" label="Loading the pulse" />}
        >
          {(p) => <PulseView pulse={p} />}
        </Async>
        <nav aria-label="More" className="flex gap-3 flex-wrap">
          <a href="/explore" className="btn-primary">
            Explore roles and states
          </a>
          <a href="/about" className="btn-outline">
            How the data is made
          </a>
        </nav>
      </div>
    </>
  );
}

function PulseView({ pulse }: { pulse: Pulse }) {
  if (!pulse.as_of || !pulse.market) {
    return (
      <Empty>
        Not enough data yet: the first daily summary has not run. Search for a company above to see
        its open roles.
      </Empty>
    );
  }
  const m = pulse.market;
  const pt = pulse.pay_transparency;
  return (
    <>
      <section aria-labelledby="pulse-h" className="flex flex-col gap-4">
        <SectionHeading
          id="pulse-h"
          aside={<p className="m-0 text-sm text-graphite">Data as of {fmtDate(pulse.as_of)}</p>}
        >
          This week
        </SectionHeading>
        <StatGrid label="Market numbers">
          <Stat label="Open now" value={fmtInt(m.open_count)} hint="Roles on tracked boards" />
          <Stat label={`Opened, last ${pulse.week.days} days`} value={fmtInt(pulse.week.opened)} />
          <Stat label={`Closed, last ${pulse.week.days} days`} value={fmtInt(pulse.week.closed)} />
          <Stat
            label="Median days open"
            value={m.median_days_open === null ? "—" : fmtInt(Math.round(m.median_days_open))}
            hint="Roles open now"
          />
        </StatGrid>
      </section>

      <section aria-labelledby="longest-h">
        <SectionHeading id="longest-h">Longest-open roles</SectionHeading>
        {pulse.longest_open.length === 0 ? (
          <Empty>Not enough data yet: no open role has a known start date.</Empty>
        ) : (
          <ol className="m-0 p-0 list-none bg-card border border-rule rounded-card divide-y divide-rule">
            {pulse.longest_open.map((r) => (
              <li
                key={r.id}
                className="px-5 py-3 flex items-center justify-between gap-4 flex-wrap"
              >
                <div className="min-w-0 flex flex-col">
                  <a href={`/posting/${r.id}`} className="font-semibold text-ink link w-fit py-1">
                    {r.title}
                  </a>
                  <a href={`/company/${r.company_slug}`} className="text-sm text-ink-2 w-fit py-1">
                    {r.company_name}
                  </a>
                  {r.repost_count > 0 && (
                    <span className="text-sm text-graphite tabular-nums">
                      Reposted {r.repost_count}
                      {"\u00d7"}
                    </span>
                  )}
                </div>
                <span className="font-display font-bold text-xl tabular-nums whitespace-nowrap">
                  {fmtDays(r.days_open)}
                  <span className="sr-only"> open</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="grid md:grid-cols-2 gap-8">
        <Movers
          id="hiring-h"
          title="Hiring"
          note="Net new roles, last 30 days"
          items={pulse.hiring}
        />
        <Movers
          id="slowing-h"
          title="Slowing"
          note="Net change, last 30 days"
          items={pulse.slowing}
        />
      </div>

      <section aria-labelledby="pay-h">
        <SectionHeading id="pay-h">Pay ranges listed</SectionHeading>
        <div className="bg-card border border-rule rounded-card p-5 md:p-6 flex flex-col gap-3">
          {pt.pct_with_salary === null ? (
            <p className="m-0 text-ink-2">
              Not enough data yet for states that require a pay range.
            </p>
          ) : (
            <>
              <p className="m-0 font-display font-bold text-3xl leading-none tabular-nums">
                {fmtPct(pt.pct_with_salary)}
              </p>
              <p className="m-0 text-ink-2">
                of {plural(pt.open_count, "open role")} in {pt.states.join(", ")} list a pay range.
                Those states have pay-range rules for job postings.
              </p>
            </>
          )}
        </div>
      </section>
    </>
  );
}

function Movers({
  id,
  title,
  note,
  items,
}: {
  id: string;
  title: string;
  note: string;
  items: PulseMover[];
}) {
  return (
    <section aria-labelledby={id}>
      <SectionHeading id={id}>{title}</SectionHeading>
      <p className="m-0 mb-3 text-sm text-graphite">{note}</p>
      {items.length === 0 ? (
        <Empty>Not enough data yet.</Empty>
      ) : (
        <ol className="m-0 p-0 list-none bg-card border border-rule rounded-card divide-y divide-rule">
          {items.map((c) => (
            <li key={c.slug} className="px-5 py-3 flex items-center justify-between gap-4">
              <div className="min-w-0 flex flex-col">
                <a href={`/company/${c.slug}`} className="font-semibold text-ink link w-fit py-1">
                  {c.name}
                </a>
                <span className="text-sm text-graphite">
                  {fmtInt(c.opened)} opened, {fmtInt(c.closed)} closed
                </span>
              </div>
              <span className="font-display font-bold text-xl tabular-nums">
                {fmtNet(c.net)}
                <span className="sr-only"> net</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function CompanySearch() {
  const id = useId();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);
  const res = useApi<CompaniesPage>(term ? `/v1/companies?q=${encodeURIComponent(term)}` : null);
  const shown = res.status === "ok" ? res.data.items.slice(0, 8) : [];
  return (
    <form
      role="search"
      aria-label="Companies"
      onSubmit={(e) => e.preventDefault()}
      className="max-w-prose flex flex-col gap-2"
    >
      <label htmlFor={id} className="font-semibold">
        Search companies
      </label>
      <input
        id={id}
        type="search"
        name="q"
        value={q}
        maxLength={60}
        autoComplete="off"
        placeholder="Try “stripe”"
        onChange={(e) => setQ(e.target.value)}
        aria-describedby={`${id}-status`}
        className="field text-lg"
      />
      <div id={`${id}-status`} role="status" className="text-sm text-graphite min-h-[1.5em]">
        {term && res.status === "loading" && "Searching…"}
        {res.status === "error" && (
          <>
            {res.failure.message}{" "}
            <button type="button" onClick={res.retry} className="underline min-h-touch px-2">
              Try again
            </button>
          </>
        )}
        {res.status === "ok" &&
          (shown.length === 0
            ? `No companies match “${term}”.`
            : `${plural(res.data.items.length, "company", "companies")}${res.data.next_cursor ? " or more" : ""} found.`)}
      </div>
      {shown.length > 0 && (
        <ul className="m-0 p-0 list-none bg-card border border-rule rounded-card divide-y divide-rule">
          {shown.map((c) => (
            <li key={c.slug}>
              <a
                href={`/company/${c.slug}`}
                className="flex items-center justify-between gap-4 min-h-touch px-4 py-2 no-underline hover:bg-skeleton"
              >
                <span className="font-semibold">{c.name}</span>
                <span className="text-sm text-graphite tabular-nums">
                  {plural(c.open_count, "open role")}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
