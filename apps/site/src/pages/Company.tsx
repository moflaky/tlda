import { useEffect, useState } from "react";
import type { CompanyDetail, PostingSummary } from "@tlda/shared";
import { usePaged, useApi } from "../api";
import { BarChart } from "../charts/BarChart";
import { ChartFigure } from "../charts/ChartFigure";
import { DataTable } from "../charts/DataTable";
import { LineChart } from "../charts/LineChart";
import { PostingsTable } from "../components/PostingsTable";
import {
  Async,
  Empty,
  ErrorState,
  Eyebrow,
  Loading,
  PAGE,
  SectionHeading,
  Stat,
  StatGrid,
} from "../components/ui";
import { ATS_NAMES, fmtDate, fmtDays, fmtInt, fmtMoney, plural } from "../format";
import { useTitle } from "../nav";
import { roleLabel } from "../roles";
import { NotFoundView } from "./NotFound";

const STATUS_TEXT: Record<string, string> = {
  missing: "The company's job board was not found at the last check.",
  error: "The last check did not finish.",
  too_large: "This board is too large to track on the free tier.",
};

export default function Company({ slug }: { slug: string }) {
  const detail = useApi<CompanyDetail>(`/v1/companies/${slug}`);
  useTitle(
    detail.status === "ok" ? `${detail.data.company.name} open roles · tl;da` : "Company · tl;da",
  );
  if (detail.status === "error" && detail.failure.kind === "not_found")
    return <NotFoundView what="company" />;
  return (
    <div className={`${PAGE} pt-8 md:pt-12 flex flex-col gap-12 md:gap-16`}>
      <Async
        state={detail}
        loading={<Loading className="h-[calc(var(--tl-space-8)*30)]" label="Loading company" />}
      >
        {(d) => <CompanyView d={d} />}
      </Async>
    </div>
  );
}

/** Adds `<link rel="alternate" type="application/atom+xml">` to the head while the page is open. */
function useFeedLink(href: string, title: string) {
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "alternate";
    link.type = "application/atom+xml";
    link.href = href;
    link.title = title;
    document.head.appendChild(link);
    return () => link.remove();
  }, [href, title]);
}

function CompanyView({ d }: { d: CompanyDetail }) {
  const { company, series } = d;
  useFeedLink(d.feed_url, `${company.name} postings`);
  const opened = series.reduce((s, r) => s + r.opened, 0);
  const closed = series.reduce((s, r) => s + r.closed, 0);
  const latest = series[series.length - 1];
  const status = company.last_status && company.last_status !== "ok" ? company.last_status : null;
  return (
    <>
      <header className="flex flex-col gap-4 max-w-4xl">
        <Eyebrow accent>Company · {ATS_NAMES[company.ats] ?? company.ats} board</Eyebrow>
        <h1 className="m-0 display text-hero leading-[1.04]">{company.name}</h1>
        <p className="m-0 text-xl text-ink-2 max-w-prose">
          {company.open_count === 0 ? (
            <>No open roles on its board right now.</>
          ) : (
            <>
              <span className="font-display font-bold text-accent">
                {plural(company.open_count, "open role")}
              </span>
              {latest?.median_days_open != null && (
                <>
                  , open a median of{" "}
                  <span className="font-display font-bold text-ink">
                    {fmtDays(latest.median_days_open)}
                  </span>
                </>
              )}
              .
            </>
          )}
        </p>
        <p className="m-0 text-sm text-graphite flex flex-wrap items-center gap-x-4">
          {company.domain && (
            <a
              href={`https://${company.domain}`}
              rel="noopener noreferrer"
              target="_blank"
              className="link inline-flex items-center min-h-touch"
            >
              {company.domain}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          )}
          <span>Board on {ATS_NAMES[company.ats] ?? company.ats}</span>
          <span>Tracked since {fmtDate(company.tracked_since)}</span>
          {company.last_ok_at && <span>Last checked {fmtDate(company.last_ok_at)}</span>}
        </p>
        {status && (
          <p className="m-0 text-ink bg-accent-soft border-l-4 border-accent px-4 py-3 rounded-control">
            {STATUS_TEXT[status] ?? "The last check did not finish."}
          </p>
        )}
      </header>

      <StatGrid label={`${company.name} numbers`}>
        <Stat label="Open now" value={fmtInt(company.open_count)} />
        <Stat label={`Opened, last ${series.length} days`} value={fmtInt(opened)} />
        <Stat label={`Closed, last ${series.length} days`} value={fmtInt(closed)} />
        <Stat
          label="Median days open"
          value={
            latest?.median_days_open == null ? "—" : fmtInt(Math.round(latest.median_days_open))
          }
          hint="Roles open now"
        />
      </StatGrid>

      <Roles slug={company.slug} name={company.name} openCount={company.open_count} />

      <section aria-labelledby="trend-h">
        <SectionHeading id="trend-h" kicker="Trend">
          Hiring trend
        </SectionHeading>
        <Trend d={d} />
      </section>

      <section aria-labelledby="pay-h">
        <SectionHeading id="pay-h" kicker="Pay">
          Pay by role
        </SectionHeading>
        <PayByRole rows={d.salary_by_role} />
      </section>

      <p className="m-0 text-ink-2 border-t border-rule pt-4">
        Follow new and closed roles with the{" "}
        <a href={d.feed_url} className="link font-semibold">
          Atom feed for {company.name}
        </a>
        .
      </p>
    </>
  );
}

function Roles({ slug, name, openCount }: { slug: string; name: string; openCount: number }) {
  const [showClosed, setShowClosed] = useState(false);
  const list = usePaged<PostingSummary>(
    `/v1/companies/${slug}/postings?status=${showClosed ? "closed" : "open"}`,
  );
  return (
    <section aria-labelledby="roles-h">
      <SectionHeading
        id="roles-h"
        aside={
          <label className="inline-flex items-center gap-3 min-h-touch cursor-pointer text-sm font-medium">
            <input
              type="checkbox"
              checked={showClosed}
              onChange={(e) => setShowClosed(e.target.checked)}
              className="w-5 h-5 accent-accent"
            />
            <span>Show closed roles</span>
          </label>
        }
      >
        {showClosed ? "Closed roles" : `Open roles (${fmtInt(openCount)})`}
      </SectionHeading>
      {list.state.status === "error" ? (
        <ErrorState failure={list.state.failure} retry={list.state.retry} />
      ) : list.state.status !== "ok" ? (
        <Loading className="h-[calc(var(--tl-space-8)*12)]" label="Loading roles" />
      ) : list.items.length === 0 ? (
        <Empty>
          {showClosed
            ? `No closed roles yet at ${name}.`
            : `${name} has no open roles on its board right now.`}
        </Empty>
      ) : (
        <div className="flex flex-col gap-4">
          <PostingsTable
            items={list.items}
            closed={showClosed}
            caption={`${showClosed ? "Closed" : "Open"} roles at ${name}`}
          />
          <div className="flex items-center gap-4 flex-wrap" aria-live="polite">
            <span className="text-sm text-graphite">
              Showing {plural(list.items.length, "role")}.
            </span>
            {list.hasMore && (
              <button
                type="button"
                className="btn-outline"
                disabled={list.loadingMore}
                onClick={list.loadMore}
              >
                {list.loadingMore ? "Loading…" : "Load more"}
              </button>
            )}
            {list.moreFailure && (
              <span role="alert" className="text-sm text-ink-2">
                {list.moreFailure.message}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Trend({ d }: { d: CompanyDetail }) {
  const s = d.series;
  if (s.length < 2) {
    return (
      <Empty>
        {s[0]
          ? `Tracking began ${fmtDate(s[0].day)}. A trend needs at least two daily summaries.`
          : "No daily summary yet. It runs just after midnight UTC."}
      </Empty>
    );
  }
  const days = s.map((r) => r.day);
  const range = `${fmtDate(days[0])} to ${fmtDate(days[days.length - 1])}`;
  return (
    <div className="flex flex-col gap-4">
      <ChartFigure title="Open roles" note={`Roles open at the end of each day, ${range}.`}>
        <LineChart
          days={days}
          values={s.map((r) => r.open_count)}
          summary={`Open roles per day, ${range}. From ${s[0]!.open_count} to ${s[s.length - 1]!.open_count}.`}
        />
        <DataTable
          caption={`Open roles per day at ${d.company.name}`}
          columns={["Day", "Open", "Opened", "Closed", "Reposted"]}
          rows={s.map((r) => [fmtDate(r.day), r.open_count, r.opened, r.closed, r.reposted])}
        />
      </ChartFigure>
      <ChartFigure title="Opened and closed" note="Roles opened (up) and closed (down) each day.">
        <BarChart
          days={days}
          up={s.map((r) => r.opened)}
          down={s.map((r) => r.closed)}
          summary={`Roles opened and closed per day, ${range}.`}
        />
        <DataTable
          caption={`Roles opened and closed per day at ${d.company.name}`}
          columns={["Day", "Opened", "Closed"]}
          rows={s.map((r) => [fmtDate(r.day), r.opened, r.closed])}
        />
      </ChartFigure>
    </div>
  );
}

function PayByRole({ rows }: { rows: CompanyDetail["salary_by_role"] }) {
  if (rows.length === 0)
    return (
      <Empty title="No pay table yet">
        No role has 3 or more postings with a pay range listed yet.
      </Empty>
    );
  return (
    <div
      role="region"
      aria-label="Listed pay per year, by role (scrolls sideways)"
      tabIndex={0}
      className="overflow-x-auto"
    >
      <table className="w-full text-left tabular-nums">
        <caption className="sr-only">Listed pay per year, by role</caption>
        <thead>
          <tr className="border-b border-ink font-mono text-xs uppercase tracking-kicker text-graphite">
            <th scope="col" className="px-4 py-3 font-medium">
              Role
            </th>
            <th scope="col" className="px-4 py-3 font-medium text-right">
              Postings
            </th>
            <th scope="col" className="px-4 py-3 font-medium text-right">
              Low
            </th>
            <th scope="col" className="px-4 py-3 font-medium text-right">
              Median
            </th>
            <th scope="col" className="px-4 py-3 font-medium text-right">
              High
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.role} className="border-b border-rule last:border-0">
              <th scope="row" className="px-4 py-3 font-normal">
                {roleLabel(r.role)}
              </th>
              <td className="px-4 py-3 text-right">{fmtInt(r.n)}</td>
              <td className="px-4 py-3 text-right">{fmtMoney(r.low)}</td>
              <td className="px-4 py-3 text-right font-semibold">{fmtMoney(r.median)}</td>
              <td className="px-4 py-3 text-right">{fmtMoney(r.high)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
