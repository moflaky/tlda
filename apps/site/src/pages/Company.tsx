import { useEffect, useState } from "react";
import type { CompanyDetail, PostingSummary } from "@tlda/shared";
import { usePaged, useApi, type PagedState } from "../api";
import { BarChart } from "../charts/BarChart";
import { ChartFigure } from "../charts/ChartFigure";
import { DataTable } from "../charts/DataTable";
import { LineChart } from "../charts/LineChart";
import { RangeBar, spanOn } from "../components/PayRange";
import { PostingsTable } from "../components/PostingsTable";
import {
  AgeStack,
  Async,
  Empty,
  ErrorState,
  Fact,
  Facts,
  Fold,
  Loading,
  PageHead,
  Section,
} from "../components/ui";
import { ATS_NAMES, fmtDate, fmtDays, fmtInt, fmtMoney, fmtNet, fmtPct, plural } from "../format";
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
    <Async
      state={detail}
      loading={
        <>
          <PageHead title="Company" />
          <Loading className="h-[calc(var(--tl-space-8)*20)]" label="Loading company" />
        </>
      }
    >
      {(d) => <CompanyView d={d} />}
    </Async>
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
  const [showClosed, setShowClosed] = useState(false);
  const base = `/v1/companies/${company.slug}/postings?status=`;
  const open = usePaged<PostingSummary>(`${base}open&age=under_year`);
  const closed = usePaged<PostingSummary>(showClosed ? `${base}closed` : null);
  const opened = series.reduce((s, r) => s + r.opened, 0);
  const closedN = series.reduce((s, r) => s + r.closed, 0);
  const reposted = series.reduce((s, r) => s + r.reposted, 0);
  const latest = series[series.length - 1];
  const status = company.last_status && company.last_status !== "ok" ? company.last_status : null;
  // Never checked successfully: zero open postings would be a guess, not an observation.
  const pending = !company.last_ok_at;
  const ats = ATS_NAMES[company.ats] ?? company.ats;
  const net = opened - closedN;
  const overYear = open.state.status === "ok" ? (open.state.data.over_year_count ?? 0) : 0;
  const ageDays =
    open.state.status === "ok" && !open.hasMore && open.items.length + overYear > 0
      ? [...open.items.map((p) => p.days_open), ...Array<number>(overYear).fill(365)]
      : null;
  return (
    <>
      <PageHead
        crumb={
          <>
            <a href="/">Companies</a> / {company.name}
          </>
        }
        title={company.name}
        sub={
          <>
            {company.domain && (
              <>
                <a href={`https://${company.domain}`} rel="noopener noreferrer" target="_blank">
                  {company.domain}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                {" · "}
              </>
            )}
            Board on {ats} · Tracked since {fmtDate(company.tracked_since)}
            {company.last_ok_at && <> · Last checked {fmtDate(company.last_ok_at)}</>}
            {" · "}
            <a href={d.feed_url}>
              Follow (Atom)
              <span className="sr-only"> for {company.name}</span>
            </a>
          </>
        }
      >
        {status ? (
          <p className="notice mt-4 max-w-prose">
            {STATUS_TEXT[status] ?? "The last check did not finish."}
          </p>
        ) : (
          pending && (
            <p className="notice mt-4 max-w-prose">
              This board is queued for its first check. New companies are checked within a few days.
            </p>
          )
        )}
      </PageHead>

      <Section id="now-h" title="Now" note={latest ? `As of ${fmtDate(latest.day)}.` : undefined}>
        <Facts label={`${company.name} numbers`}>
          <Fact label="open postings" value={pending ? "—" : fmtInt(company.open_count)} />
          <Fact label="median time open" value={fmtDays(latest?.median_days_open ?? null)} />
          {series.length > 0 && (
            <>
              <Fact label={`net change, ${plural(series.length, "day")}`} value={fmtNet(net)} />
              <Fact label={`reposted, ${plural(series.length, "day")}`} value={fmtInt(reposted)} />
            </>
          )}
          <Fact
            label="list pay, of those checked"
            value={fmtPct(latest?.pct_with_salary ?? null)}
            tone={latest?.pct_with_salary == null ? undefined : "pay-text"}
          />
        </Facts>
      </Section>

      {ageDays && (
        <Section id="age-h" title="How long they've been up" note="Open postings by age.">
          <AgeStack days={ageDays} />
        </Section>
      )}

      <Trend d={d} />

      <Roles
        name={company.name}
        openCount={company.open_count}
        pending={pending}
        showClosed={showClosed}
        setShowClosed={setShowClosed}
        list={showClosed ? closed : open}
        overYear={overYear}
        overYearPath={`${base}open&age=over_year`}
      />

      <Section id="pay-h" title="Posted pay by role" note="Roles with 3+ listed ranges.">
        <PayByRole rows={d.salary_by_role} />
      </Section>
    </>
  );
}

function Roles({
  name,
  openCount,
  pending,
  showClosed,
  setShowClosed,
  list,
  overYear,
  overYearPath,
}: {
  name: string;
  openCount: number;
  pending: boolean;
  showClosed: boolean;
  setShowClosed: (v: boolean) => void;
  list: PagedState<PostingSummary>;
  /** Open postings a year or more old: folded away, fetched from `overYearPath` when opened. */
  overYear: number;
  overYearPath: string;
}) {
  return (
    <Section
      id="roles-h"
      title={showClosed ? "Closed roles" : "Open roles"}
      note={
        showClosed
          ? "Most recently closed first."
          : `${plural(openCount, "posting")}. Oldest first.`
      }
    >
      <div className="mb-3">
        <div className="seg" role="group" aria-label="Which postings">
          <button type="button" aria-pressed={!showClosed} onClick={() => setShowClosed(false)}>
            Open
          </button>
          <button type="button" aria-pressed={showClosed} onClick={() => setShowClosed(true)}>
            Closed
          </button>
        </div>
      </div>
      <PostingList
        list={list}
        closed={showClosed}
        caption={`${showClosed ? "Closed" : "Open"} roles at ${name}`}
        empty={
          pending
            ? `No postings recorded for ${name} yet.`
            : showClosed
              ? `No closed postings yet at ${name}.`
              : overYear > 0
                ? `Every open role at ${name} was posted a year or more ago.`
                : `${name} has no open roles on its board right now.`
        }
      />
      {!showClosed && overYear > 0 && (
        <div className="mt-4">
          <Fold label={`${plural(overYear, "role")} posted a year or more ago`}>
            <OverYear path={overYearPath} name={name} />
          </Fold>
        </div>
      )}
    </Section>
  );
}

function OverYear({ path, name }: { path: string; name: string }) {
  return (
    <PostingList
      list={usePaged<PostingSummary>(path)}
      caption={`Roles posted a year or more ago at ${name}`}
      empty="None right now."
    />
  );
}

function PostingList({
  list,
  caption,
  empty,
  closed = false,
}: {
  list: PagedState<PostingSummary>;
  caption: string;
  empty: string;
  closed?: boolean;
}) {
  if (list.state.status === "error")
    return <ErrorState failure={list.state.failure} retry={list.state.retry} />;
  if (list.state.status !== "ok")
    return <Loading className="h-[calc(var(--tl-space-8)*12)]" label="Loading postings" />;
  if (list.items.length === 0) return <Empty>{empty}</Empty>;
  return (
    <div>
      <PostingsTable items={list.items} closed={closed} caption={caption} />
      <div className="flex items-center gap-4 flex-wrap mt-3" aria-live="polite">
        <span className="text-sm text-ink-2">Showing {plural(list.items.length, "posting")}.</span>
        {list.hasMore && (
          <button
            type="button"
            className="more"
            disabled={list.loadingMore}
            onClick={list.loadMore}
          >
            {list.loadingMore ? "Loading…" : "Show more"}
          </button>
        )}
        {list.moreFailure && (
          <span role="alert" className="text-sm text-ink-2">
            {list.moreFailure.message}
          </span>
        )}
      </div>
    </div>
  );
}

function Trend({ d }: { d: CompanyDetail }) {
  const s = d.series;
  if (s.length < 2) {
    return (
      <Section id="trend-h" title="Open postings">
        <Empty>
          {s[0]
            ? `Tracking began ${fmtDate(s[0].day)}. A trend needs at least two daily summaries.`
            : "No daily summary yet. It runs just after midnight UTC."}
        </Empty>
      </Section>
    );
  }
  const days = s.map((r) => r.day);
  const range = `${fmtDate(days[0])} to ${fmtDate(days[days.length - 1])}`;
  return (
    <>
      <Section id="trend-h" title="Open postings" note={`Last ${s.length} days.`}>
        <ChartFigure title="Open postings" note={`Postings open at the end of each day, ${range}.`}>
          <LineChart
            days={days}
            values={s.map((r) => r.open_count)}
            summary={`Open postings per day, ${range}. From ${s[0]!.open_count} to ${s[s.length - 1]!.open_count}.`}
          />
          <DataTable
            caption={`Open postings per day at ${d.company.name}`}
            columns={["Day", "Open", "Opened", "Closed", "Reposted"]}
            rows={s.map((r) => [fmtDate(r.day), r.open_count, r.opened, r.closed, r.reposted])}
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
            caption={`Postings opened and closed per day at ${d.company.name}`}
            columns={["Day", "Opened", "Closed"]}
            rows={s.map((r) => [fmtDate(r.day), r.opened, r.closed])}
          />
        </ChartFigure>
      </Section>
    </>
  );
}

function PayByRole({ rows }: { rows: CompanyDetail["salary_by_role"] }) {
  if (rows.length === 0)
    return (
      <Empty title="No pay table yet">
        No role has 3 or more postings with a pay range listed yet.
      </Empty>
    );
  const min = Math.min(...rows.map((r) => r.low));
  const max = Math.max(...rows.map((r) => r.high));
  return (
    <div
      role="region"
      aria-label="Listed pay per year, by role (scrolls sideways)"
      tabIndex={0}
      className="scroll"
    >
      <table className="tbl">
        <caption className="sr-only">Listed pay per year, by role</caption>
        <thead>
          <tr>
            <th scope="col">Role</th>
            <th scope="col" className="hide-sm">
              Range
            </th>
            <th scope="col" className="r">
              Low to high
            </th>
            <th scope="col" className="r">
              Median
            </th>
            <th scope="col" className="r">
              Postings
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pos = spanOn(r.low, r.median, r.high, min, max);
            return (
              <tr key={r.role}>
                <td>{roleLabel(r.role)}</td>
                <td className="hide-sm" style={{ width: "34%" }}>
                  <RangeBar left={pos.left} right={pos.right} med={pos.med} />
                </td>
                <td className="r dim">
                  {fmtMoney(r.low)}–{fmtMoney(r.high)}
                </td>
                <td className="r">{fmtMoney(r.median)}</td>
                <td className="r dim">{fmtInt(r.n)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
