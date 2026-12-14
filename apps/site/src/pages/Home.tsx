import type { Leaderboards, Pulse, PulseMover } from "@tlda/shared";
import { useApi, type ApiState } from "../api";
import { CompanySearch } from "../components/CompanySearch";
import { LeaderboardsTeaser, PayTeaser, RecentFeed } from "../components/HomeFeeds";
import {
  Async,
  Bar,
  Empty,
  Eyebrow,
  Loading,
  PAGE,
  SectionHeading,
  Stat,
  StatGrid,
} from "../components/ui";
import { fmtDate, fmtDays, fmtInt, fmtMoney, fmtNet, fmtPct, plural } from "../format";
import { useTitle } from "../nav";

/** Companies to suggest under the search box: the names already in today's numbers, no repeats. */
export function suggestedCompanies(p: Pulse, max = 6): { slug: string; name: string }[] {
  const seen = new Set<string>();
  const out: { slug: string; name: string }[] = [];
  const add = (slug: string, name: string) => {
    if (!seen.has(slug) && out.length < max) {
      seen.add(slug);
      out.push({ slug, name });
    }
  };
  p.hiring.forEach((c) => add(c.slug, c.name));
  p.longest_open.forEach((r) => add(r.company_slug, r.company_name));
  p.slowing.forEach((c) => add(c.slug, c.name));
  return out;
}

/**
 * The "Try" chips: the companies with the most open roles when that list exists, otherwise the
 * names already in today's numbers.
 */
export function chipCompanies(
  lb: Leaderboards | null,
  pulse: Pulse | null,
  max = 6,
): { slug: string; name: string }[] {
  const top = lb?.most_open.items ?? [];
  if (top.length > 0) return top.slice(0, max).map((c) => ({ slug: c.slug, name: c.name }));
  return pulse ? suggestedCompanies(pulse, max) : [];
}

export function Home() {
  useTitle("tl;da — Job Market Index");
  const pulse = useApi<Pulse>("/v1/pulse");
  const lb = useApi<Leaderboards>("/v1/leaderboards");
  return (
    <>
      <Hero pulse={pulse} lb={lb} />
      <div className={`${PAGE} flex flex-col gap-16 md:gap-20`}>
        <Async
          state={pulse}
          loading={
            <Loading className="h-[calc(var(--tl-space-8)*20)]" label="Loading the numbers" />
          }
        >
          {(p) => <PulseView pulse={p} lb={lb} />}
        </Async>
        <MethodNote />
      </div>
    </>
  );
}

function Hero({ pulse, lb }: { pulse: ApiState<Pulse>; lb: ApiState<Leaderboards> }) {
  const p = pulse.status === "ok" ? pulse.data : null;
  const median = p?.market?.median_days_open ?? null;
  const picks = chipCompanies(lb.status === "ok" ? lb.data : null, p);
  return (
    <section className={`${PAGE} pt-8 md:pt-14 pb-12 md:pb-16`}>
      <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-12 gap-x-8">
        <div className="md:col-span-11 lg:col-span-10 flex flex-col gap-5 md:gap-6">
          <p className="kicker-accent min-h-[1.5em]">
            Job Market Index
            {p?.as_of && <span className="text-graphite"> · Data as of {fmtDate(p.as_of)}</span>}
          </p>
          <h1 className="m-0 display text-hero leading-[1.04]">
            {pulse.status === "loading" ? (
              <>
                Tech roles stay open a median of{" "}
                <span
                  aria-hidden="true"
                  className="inline-block align-baseline w-[2.2ch] h-[0.8em] bg-skeleton skeleton rounded-control"
                />
                <span className="sr-only">some number of</span> days.
              </>
            ) : median === null ? (
              <>How long do tech roles stay open?</>
            ) : (
              <>
                Tech roles stay open a median of{" "}
                <span className="mark-under text-accent whitespace-nowrap">{fmtDays(median)}</span>.
              </>
            )}
          </h1>
          <p className="m-0 text-lg md:text-xl text-ink-2 max-w-prose">
            Counted from the public job boards of the companies we track. Look one up and see how
            long its roles stay open, what gets reposted and what pay is listed.
          </p>
          <div className="max-w-3xl pt-2">
            <CompanySearch variant="hero" />
          </div>
          <div className="flex items-center flex-wrap gap-2 min-h-touch">
            {picks.length > 0 && (
              <>
                <span className="kicker mr-1">Try</span>
                <ul className="m-0 p-0 list-none flex flex-wrap gap-2">
                  {picks.map((c) => (
                    <li key={c.slug}>
                      <a href={`/company/${c.slug}`} className="chip">
                        {c.name}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function PulseView({ pulse, lb }: { pulse: Pulse; lb: ApiState<Leaderboards> }) {
  if (!pulse.as_of || !pulse.market) {
    return (
      <Empty>
        The first daily summary has not run. Search for a company above to see its open roles.
      </Empty>
    );
  }
  const m = pulse.market;
  const pt = pulse.pay_transparency;
  const maxDays = Math.max(1, ...pulse.longest_open.map((r) => r.days_open ?? 0));
  return (
    <>
      <section aria-labelledby="numbers-h">
        <h2 id="numbers-h" className="sr-only">
          The market in four numbers
        </h2>
        <StatGrid label="Market numbers">
          <Stat
            label="Open now"
            value={fmtInt(m.open_count)}
            hint="Roles on tracked boards"
            href="/explore"
          />
          <Stat
            label="Median days open"
            value={m.median_days_open === null ? "—" : fmtInt(Math.round(m.median_days_open))}
            hint="Roles open now"
            href="/explore"
          />
          <Stat
            label="Median listed pay"
            value={m.salary_p50 === null ? "—" : fmtMoney(m.salary_p50)}
            hint={
              m.salary_p50 === null ? "Fewer than 5 pay ranges" : "Per year, roles that list pay"
            }
            href="/explore"
          />
          <Stat
            label="List a pay range"
            value={fmtPct(m.pct_with_salary)}
            hint="Share of open roles"
            href="/explore"
          />
        </StatGrid>
      </section>

      <section aria-labelledby="longest-h">
        <SectionHeading
          id="longest-h"
          kicker="Longest open"
          aside={<p className="m-0 text-sm text-graphite">Open roles, by days since first seen</p>}
        >
          Longest-open roles
        </SectionHeading>
        {pulse.longest_open.length === 0 ? (
          <Empty>No open role has a known start date yet.</Empty>
        ) : (
          <ol className="m-0 p-0 list-none">
            {pulse.longest_open.map((r, i) => (
              <li
                key={r.id}
                className="grid grid-cols-[2rem_minmax(0,1fr)_auto] md:grid-cols-[3rem_minmax(0,1.3fr)_minmax(8rem,1fr)_9.5rem] items-center gap-x-4 gap-y-2 py-4 border-b border-rule"
              >
                <span
                  aria-hidden="true"
                  className="font-display text-2xl md:text-3xl text-graphite"
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex flex-col">
                  <a
                    href={`/posting/${r.id}`}
                    className="font-semibold text-lg text-ink link w-fit py-1"
                  >
                    {r.title}
                  </a>
                  <span className="text-sm text-ink-2">
                    <a href={`/company/${r.company_slug}`} className="inline-flex py-2 underline">
                      {r.company_name}
                    </a>
                    {r.repost_count > 0 && (
                      <span className="text-graphite tabular-nums">
                        {" · "}Reposted {r.repost_count}
                        {"×"}
                      </span>
                    )}
                  </span>
                </div>
                <span className="num text-2xl md:text-3xl text-right whitespace-nowrap md:col-start-4 md:row-start-1">
                  {fmtDays(r.days_open)}
                  <span className="sr-only"> open</span>
                </span>
                <div className="col-start-2 col-span-2 md:col-span-1 md:col-start-3 md:row-start-1">
                  <Bar value={r.days_open ?? 0} max={maxDays} />
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="week-h">
        <SectionHeading id="week-h" kicker="This week">
          {fmtInt(pulse.week.opened)} roles opened. {fmtInt(pulse.week.closed)} closed.
        </SectionHeading>
        <p className="m-0 text-ink-2 max-w-prose">
          Counts for the last {plural(pulse.week.days, "day")}, as of {fmtDate(pulse.as_of)}. A role
          counts as closed after it is missing from two checks in a row.
        </p>
      </section>

      <div className="grid md:grid-cols-2 gap-x-12 gap-y-16">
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

      <RecentFeed />
      <LeaderboardsTeaser state={lb} />
      <PayTeaser />

      <section aria-labelledby="pay-h">
        <SectionHeading id="pay-h" kicker="Pay">
          Pay ranges listed
        </SectionHeading>
        {pt.pct_with_salary === null ? (
          <Empty>No data yet for states that require a pay range.</Empty>
        ) : (
          <div className="grid md:grid-cols-[auto_1fr] gap-x-10 gap-y-4 items-center">
            <p className="m-0 num text-stat text-accent">{fmtPct(pt.pct_with_salary)}</p>
            <div className="flex flex-col gap-3 max-w-prose">
              <Bar value={pt.pct_with_salary} max={100} />
              <p className="m-0 text-ink-2">
                of {plural(pt.open_count, "open role")} in {pt.states.join(", ")} list a pay range.
                Those states have pay-range rules for job postings.
              </p>
            </div>
          </div>
        )}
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
  const max = Math.max(1, ...items.map((c) => Math.abs(c.net)));
  return (
    <section aria-labelledby={id}>
      <SectionHeading id={id} kicker={note}>
        {title}
      </SectionHeading>
      {items.length === 0 ? (
        <Empty>Companies appear here once there are 30 days of counts.</Empty>
      ) : (
        <ol className="m-0 p-0 list-none">
          {items.map((c) => (
            <li
              key={c.slug}
              className="py-3 border-b border-rule grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 items-center"
            >
              <div className="min-w-0 flex flex-col">
                <a href={`/company/${c.slug}`} className="font-semibold text-ink link w-fit py-1">
                  {c.name}
                </a>
                <span className="text-sm text-graphite">
                  {fmtInt(c.opened)} opened, {fmtInt(c.closed)} closed
                </span>
              </div>
              <span className="num text-2xl text-right">
                {fmtNet(c.net)}
                <span className="sr-only"> net</span>
              </span>
              <div className="col-span-2">
                <Bar value={Math.abs(c.net)} max={max} tone={c.net >= 0 ? "series" : "accent"} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function MethodNote() {
  return (
    <aside
      aria-labelledby="method-h"
      className="border-t-2 border-ink pt-4 grid md:grid-cols-[1fr_auto] gap-6 items-center"
    >
      <div className="flex flex-col gap-2 max-w-prose">
        <Eyebrow>Method</Eyebrow>
        <h2 id="method-h" className="m-0 display text-xl">
          How these numbers are made
        </h2>
        <p className="m-0 text-ink-2">
          Every number comes from the public job boards of Greenhouse, Lever and Ashby, checked
          about once a day. The index shows what it saw and when. It does not judge any posting.
        </p>
      </div>
      <nav aria-label="More" className="flex gap-3 flex-wrap">
        <a href="/explore" className="btn-primary">
          Explore roles and states
        </a>
        <a href="/about" className="btn-outline">
          How the data is made
        </a>
      </nav>
    </aside>
  );
}
