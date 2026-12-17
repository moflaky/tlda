import type { ReactNode } from "react";
import type { Pulse, Recent } from "@tlda/shared";
import { useApi } from "../api";
import { CompanySearch } from "../components/CompanySearch";
import { Async, Empty, Loading } from "../components/ui";
import { fmtAgo, fmtDays, fmtInt, fmtMoney, fmtShortDate, plural } from "../format";
import { useTitle } from "../nav";
import { shareWords, wholePct } from "../share";

export function Home() {
  useTitle("tl;da — Job Market Index");
  const pulse = useApi<Pulse>("/v1/pulse");
  const p = pulse.status === "ok" ? pulse.data : null;
  return (
    <>
      <div className="hero">
        <Headline
          loading={pulse.status === "loading"}
          overYear={p?.market ? (p.ages?.over_year ?? 0) : 0}
        />
        <CompanySearch variant="hero" />
        <p className="meta">
          {p?.market ? (
            <>
              <i className="live" aria-hidden="true" />
              <span>
                <b>{fmtInt(p.market.open_count)}</b> open jobs
              </span>
              {p.ages && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    <b>{fmtInt(p.ages.companies)}</b>{" "}
                    {p.ages.companies === 1 ? "company" : "companies"}
                  </span>
                </>
              )}
              {p.as_of && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>as of {fmtShortDate(p.as_of)}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>each board checked daily</span>
            </>
          ) : (
            <span>Each board checked daily</span>
          )}
        </p>
      </div>
      <Async
        state={pulse}
        loading={<Loading className="h-[calc(var(--tl-space-8)*16)]" label="Loading the numbers" />}
      >
        {(d) => <Claims pulse={d} />}
      </Async>
    </>
  );
}

/** The live number is the headline. While it loads its space is held, so the search box does not move. */
function Headline({ loading, overYear }: { loading: boolean; overYear: number }) {
  if (loading)
    return (
      <h1>
        <span className="invisible" aria-hidden="true">
          1,000 open jobs we track were posted over a year ago.{" "}
        </span>
        <em>Check before you apply.</em>
      </h1>
    );
  if (overYear === 0)
    return (
      <h1>
        Look up a company before you apply. <em>See how long its jobs stay posted.</em>
      </h1>
    );
  return (
    <h1>
      <span className="old-text">{plural(overYear, "open job")}</span> we track{" "}
      {overYear === 1 ? "was" : "were"} posted over a year ago. <em>Check before you apply.</em>
    </h1>
  );
}

/** One fact in a sentence, with a line of support and the page that has the rest. */
function Claim({
  id,
  claim,
  href,
  link,
  children,
}: {
  id: string;
  claim: ReactNode;
  href: string;
  link: string;
  children?: ReactNode;
}) {
  return (
    <section className="claim" aria-labelledby={id}>
      <h2 id={id}>{claim}</h2>
      <div>
        {children && <p>{children}</p>}
        <a className="more" href={href}>
          {link} →
        </a>
      </div>
    </section>
  );
}

function Claims({ pulse }: { pulse: Pulse }) {
  const recent = useApi<Recent>("/v1/recent");
  const { market: m, ages, week } = pulse;
  if (!pulse.as_of || !m) {
    return (
      <Empty>
        The first daily summary has not run. Search for a company above to see its open postings.
      </Empty>
    );
  }
  const old = ages ? shareWords(ages.over_90, m.open_count) : null;
  const unlisted = m.pct_with_salary === null ? null : wholePct(100 - m.pct_with_salary);
  const newest = recent.status === "ok" ? recent.data.opened[0] : undefined;
  return (
    <>
      {old && ages && (
        <Claim
          id="old-h"
          href="/leaderboards"
          link="See which companies"
          claim={
            <>
              <span className="old-text">{old.text}</span>{" "}
              {old.one ? "open jobs we track has" : "of open jobs we track have"} been up for three
              months or longer.
            </>
          }
        >
          That's <b>{plural(ages.over_90, "job")}</b>.
          {ages.over_year_avg_days !== null && (
            <>
              {" "}
              The ones over a year old were posted <b>{fmtDays(ages.over_year_avg_days)}</b> ago on
              average.
            </>
          )}
        </Claim>
      )}
      {unlisted !== null && unlisted > 0 && (
        <Claim
          id="pay-h"
          href="/pay"
          link="Look up your role and state"
          claim={
            <>
              <span className="pay-text">{unlisted}%</span> of the jobs we checked don't say what
              they pay.
            </>
          }
        >
          {/* Falsy, not null: a response cached before this field existed has no value at all. */}
          {!!pulse.software_salary_p50 && (
            <>
              When software engineering jobs do list it, the typical midpoint is{" "}
              <b>{fmtMoney(Math.round(pulse.software_salary_p50 / 100_000) * 100_000)}</b>.
            </>
          )}
        </Claim>
      )}
      {week.opened + week.closed > 0 && (
        <Claim
          id="week-h"
          href="/explore"
          link="Explore the market"
          claim={
            <>
              <span className="up">{plural(week.opened, "job")}</span> opened and{" "}
              {week.closed === 0 ? "none" : fmtInt(week.closed)} came down{" "}
              {week.since ? `since ${fmtShortDate(week.since)}` : `in the last ${week.days} days`}.
            </>
          }
        >
          {newest && (
            <>
              Newest:{" "}
              <a className="link" href={`/posting/${newest.id}`}>
                {newest.title}
              </a>{" "}
              at {newest.company_name}, {fmtAgo(newest.at)}.
            </>
          )}
        </Claim>
      )}
    </>
  );
}
