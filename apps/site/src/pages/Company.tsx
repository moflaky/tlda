import { useEffect, useState } from "react";
import type { CompanyDetail, PostingSummary } from "@tlda/shared";
import { usePaged, useApi, type PagedState } from "../api";
import { BarChart } from "../charts/BarChart";
import { ChartFigure } from "../charts/ChartFigure";
import { DataTable } from "../charts/DataTable";
import { LineChart } from "../charts/LineChart";
import { spanOn } from "../components/PayRange";
import { PostingCards } from "../components/PostingsTable";
import {
  AgeStack,
  Async,
  Deferred,
  Empty,
  ErrorState,
  Fact,
  Facts,
  FilterBar,
  FilterSelect,
  Fold,
  Loading,
  Monogram,
  Section,
} from "../components/ui";
import { ATS_NAMES, fmtDate, fmtDays, fmtInt, fmtMoney, fmtNet, plural } from "../format";
import { useTitle } from "../nav";
import { payFact, payHeadline, payStatus } from "../pay";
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
        <div className="w">
          <h1 className="sr-only">Company</h1>
          <div className="sec">
            <Loading className="h-[calc(var(--tl-space-8)*20)]" label="Loading company" />
          </div>
        </div>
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
  const allLoaded = open.state.status === "ok" && !open.hasMore;
  const ageDays =
    allLoaded && open.items.length + overYear > 0
      ? [...open.items.map((p) => p.days_open), ...Array<number>(overYear).fill(365)]
      : null;
  // The header's share counts only the postings checked, so say how many of the ones we know are not.
  const unchecked = open.items.filter((p) => !p.pay_checked).length;
  const pay = payStatus(pending ? null : (latest?.pct_with_salary ?? null), unchecked);
  const payNum = payFact(pay);
  return (
    <div className="w">
      <div className="sec cwrap">
        <aside className="panel" aria-label={`About ${company.name}`}>
          <div className="panel-top burst">
            <Monogram name={company.name} slug={company.slug} size="lg" />
            <div>
              <h1>{company.name}</h1>
              <p className="meta">
                Board on {ats} · Tracked since {fmtDate(company.tracked_since)}
                {company.last_ok_at && <> · Last checked {fmtDate(company.last_ok_at)}</>}
              </p>
            </div>
          </div>
          <Facts label={`${company.name} numbers`} narrow>
            <Fact label="open postings" value={pending ? "—" : fmtInt(company.open_count)} />
            <Fact label="median time open" value={fmtDays(latest?.median_days_open ?? null)} />
            {series.length > 0 && (
              <>
                <Fact label={`net change, ${plural(series.length, "day")}`} value={fmtNet(net)} />
                <Fact
                  label={`reposted, ${plural(series.length, "day")}`}
                  value={fmtInt(reposted)}
                />
              </>
            )}
            <Fact
              label={payNum.label}
              value={payNum.value}
              tone={pay.kind === "some" ? "pay-text" : undefined}
            />
          </Facts>
          {!pending && <p className="paynote">{payHeadline(pay, company.name)}</p>}
          <div className="actions">
            <a className="btn" href={d.feed_url}>
              Follow by feed
              <span className="sr-only"> (RSS) for {company.name}</span>
            </a>
            {company.domain && (
              <a
                className="btn hollow"
                href={`https://${company.domain}`}
                rel="noopener noreferrer"
                target="_blank"
              >
                <span>
                  {company.domain} ↗<span className="sr-only"> (opens in a new tab)</span>
                </span>
              </a>
            )}
          </div>
          {ageDays ? (
            <section aria-labelledby="age-h">
              <h2 id="age-h" className="mb-2">
                How fresh are its roles
              </h2>
              <AgeStack days={ageDays} />
            </section>
          ) : (
            !pending &&
            open.state.status === "ok" && (
              <p className="paynote">The age mix shows once every open role is loaded.</p>
            )
          )}
        </aside>

        <div>
          {status ? (
            <p className="notice mb-4 max-w-prose">
              {STATUS_TEXT[status] ?? "The last check did not finish."}
            </p>
          ) : (
            pending && (
              <p className="notice mb-4 max-w-prose">
                This board is queued for its first check. New companies are checked within a few
                days.
              </p>
            )
          )}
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
          <Trend d={d} />
          <Section
            id="pay-h"
            title="What it posts for pay"
            note="Middle of posted ranges, by team."
            wrap={false}
          >
            <PayByRole rows={d.salary_by_role} name={company.name} />
          </Section>
        </div>
      </div>
    </div>
  );
}

type TeamKey = "all" | string;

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
  const [team, setTeam] = useState<TeamKey>("all");
  // Teams come from the postings loaded so far; the counts say so.
  const teams = new Map<string, number>();
  for (const p of list.items) teams.set(p.role ?? "other", (teams.get(p.role ?? "other") ?? 0) + 1);
  const top = [...teams.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const active = team === "all" || teams.has(team) ? team : "all";
  const shown =
    active === "all" ? list.items : list.items.filter((p) => (p.role ?? "other") === active);
  return (
    <Section
      id="roles-h"
      wrap={false}
      title={showClosed ? "Closed roles" : plural(openCount, "open role")}
      note={
        showClosed
          ? "Most recently closed first."
          : "Oldest first. Filter by team, or open the closed list."
      }
    >
      <FilterBar label="Filter the roles">
        <FilterSelect
          label="Postings"
          value={showClosed ? "closed" : "open"}
          onChange={(v) => {
            setShowClosed(v === "closed");
            setTeam("all");
          }}
          items={[
            { value: "open", label: "Open" },
            { value: "closed", label: "Closed" },
          ]}
        />
        {top.length > 1 && (
          <FilterSelect
            label="Team"
            value={active}
            onChange={setTeam}
            items={[
              { value: "all", label: `All teams (${fmtInt(list.items.length)})` },
              ...top.map(([r, n]) => ({ value: r, label: `${roleLabel(r)} (${fmtInt(n)})` })),
            ]}
          />
        )}
      </FilterBar>
      <div className="mt-6">
        <PostingList
          list={list}
          shown={shown}
          team={active === "all" ? null : roleLabel(active)}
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
      </div>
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
  const list = usePaged<PostingSummary>(path);
  return (
    <PostingList
      list={list}
      shown={list.items}
      team={null}
      caption={`Roles posted a year or more ago at ${name}`}
      empty="None right now."
    />
  );
}

function PostingList({
  list,
  shown,
  team,
  caption,
  empty,
  closed = false,
}: {
  list: PagedState<PostingSummary>;
  /** The loaded postings after the team filter. */
  shown: PostingSummary[];
  /** The team name when a team filter is on. */
  team: string | null;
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
      {shown.length > 0 ? (
        <PostingCards items={shown} closed={closed} caption={caption} />
      ) : (
        <Empty title="None loaded yet">
          No {team} postings among the {plural(list.items.length, "posting")} loaded so far. Show
          more to look further.
        </Empty>
      )}
      <div className="flex items-center gap-4 flex-wrap mt-3" aria-live="polite">
        <span className="text-sm text-ink-2">
          {team
            ? `Showing ${shown.length} of ${plural(list.items.length, "posting")} loaded, in ${team}.`
            : `Showing ${plural(list.items.length, "posting")}.`}
        </span>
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
      <Section id="trend-h" title="Open postings" wrap={false}>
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
      <Section id="trend-h" title="Open postings" note={`Last ${s.length} days.`} wrap={false}>
        <Deferred height="300px">
          <ChartFigure
            title="Open postings"
            note={`Postings open at the end of each day, ${range}.`}
          >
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
        </Deferred>
      </Section>
      <Section id="flow-h" title="Opened and closed" note="Per day." wrap={false}>
        <Deferred height="330px">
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
        </Deferred>
      </Section>
    </>
  );
}

function PayByRole({ rows, name }: { rows: CompanyDetail["salary_by_role"]; name: string }) {
  if (rows.length === 0)
    return (
      <Empty title="No pay table yet">
        No role has 3 or more postings with a pay range listed yet.
      </Empty>
    );
  const sorted = [...rows].sort((a, b) => b.median - a.median);
  const min = Math.min(...rows.map((r) => r.low));
  const max = Math.max(...rows.map((r) => r.high));
  return (
    <Deferred height="260px">
      <figure className="card">
        <figcaption className="sr-only">
          Listed pay per year at {name}, by team. The bar runs from the lowest to the highest range.
          The tick is the middle.
        </figcaption>
        <ul>
          {sorted.map((r) => {
            const pos = spanOn(r.low, r.median, r.high, min, max);
            return (
              <li key={r.role} className="hb">
                <span>
                  {roleLabel(r.role)}
                  <small>
                    {fmtMoney(r.low)}–{fmtMoney(r.high)}
                  </small>
                </span>
                <span className="t" aria-hidden="true">
                  <i style={{ left: `${pos.left}%`, right: `${pos.right}%` }} />
                  <u style={{ left: `${pos.med}%` }} />
                </span>
                <span className="v">{fmtMoney(r.median)}</span>
              </li>
            );
          })}
        </ul>
        <DataTable
          caption="Listed pay per year, by role"
          columns={["Role", "Low", "Middle", "High", "Postings"]}
          rows={sorted.map((r) => [
            roleLabel(r.role),
            fmtMoney(r.low),
            fmtMoney(r.median),
            fmtMoney(r.high),
            fmtInt(r.n),
          ])}
        />
      </figure>
    </Deferred>
  );
}
