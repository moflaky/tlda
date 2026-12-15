import type { Leaderboards, Pulse } from "@tlda/shared";
import { useApi, type ApiState } from "../api";
import { CompanySearch } from "../components/CompanySearch";
import { RecentFeed } from "../components/HomeFeeds";
import { PayRange } from "../components/PayRange";
import { AgePill, Async, Empty, Fold, Loading, Section } from "../components/ui";
import { fmtDate, fmtDays, fmtInt, fmtPct, plural } from "../format";
import { LB_EMPTY } from "../leaderboards";
import { useTitle } from "../nav";

export function Home() {
  useTitle("tl;da — Job Market Index");
  const pulse = useApi<Pulse>("/v1/pulse");
  const lb = useApi<Leaderboards>("/v1/leaderboards");
  const p = pulse.status === "ok" ? pulse.data : null;
  return (
    <>
      <div className="hero">
        <h1>
          Look up a company before you apply. <em>See how long its jobs stay posted.</em>
        </h1>
        <CompanySearch variant="hero" />
        <p className="meta">
          {p?.market ? (
            <>
              <i className="live" aria-hidden="true" />
              <span>
                <b>{fmtInt(p.market.open_count)}</b> open postings
              </span>
              <span aria-hidden="true">·</span>
              <span>
                median <b>{fmtDays(p.market.median_days_open)}</b> open
              </span>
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
        loading={<Loading className="h-[calc(var(--tl-space-8)*20)]" label="Loading the numbers" />}
      >
        {(d) => <PulseView pulse={d} lb={lb} />}
      </Async>
    </>
  );
}

function PulseView({ pulse, lb }: { pulse: Pulse; lb: ApiState<Leaderboards> }) {
  if (!pulse.as_of || !pulse.market) {
    return (
      <Empty>
        The first daily summary has not run. Search for a company above to see its open postings.
      </Empty>
    );
  }
  const m = pulse.market;
  const hasPay = m.salary_p25 !== null && m.salary_p50 !== null && m.salary_p75 !== null;
  return (
    <>
      <Section id="longest-h" title="Open the longest" note="Still posted, oldest first.">
        {pulse.longest_open.length === 0 ? (
          <Empty>No open posting has a known start date yet.</Empty>
        ) : (
          <Fold label={`${pulse.longest_open.length} longest-open postings`}>
            <table className="tbl">
              <caption className="sr-only">Longest-open postings, by days open</caption>
              <tbody>
                {pulse.longest_open.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <a href={`/posting/${r.id}`}>{r.title}</a>
                      {r.repost_count > 0 && (
                        <>
                          {" "}
                          <span className="tag re">reposted {r.repost_count}×</span>
                        </>
                      )}
                    </td>
                    <td className="co">
                      <a href={`/company/${r.company_slug}`}>{r.company_name}</a>
                    </td>
                    <td className="r">
                      <AgePill days={r.days_open} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <a className="more" href="/leaderboards">
              All leaderboards →
            </a>
          </Fold>
        )}
      </Section>

      <Section
        id="reposted-h"
        title="Reposted lately"
        note="Taken down, then put back up with the same title."
      >
        <Async
          state={lb}
          loading={<Loading className="h-[calc(var(--tl-space-8)*4)]" label="Loading reposts" />}
        >
          {(d) =>
            d.most_reposted.items.length === 0 ? (
              <Empty title="Nothing to show yet">{LB_EMPTY.most_reposted}</Empty>
            ) : (
              <table className="tbl">
                <caption className="sr-only">Companies with the most reposts, last 30 days</caption>
                <tbody>
                  {d.most_reposted.items.slice(0, 3).map((c) => (
                    <tr key={c.slug}>
                      <td>
                        <a href={`/company/${c.slug}`}>{c.name}</a>
                      </td>
                      <td className="co">in the last 30 days</td>
                      <td className="r">
                        <span className="tag re">{plural(c.value, "repost")}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          }
        </Async>
      </Section>

      <RecentFeed week={pulse.week} />

      <Section id="pay-teaser-h" title="Posted pay" note="Middle 50% of listed ranges, per year.">
        {hasPay ? (
          <PayRange p25={m.salary_p25!} p50={m.salary_p50!} p75={m.salary_p75!} />
        ) : (
          <Empty title="Fewer than 5 posted ranges">
            Pay figures show once at least 5 postings list a range.
          </Empty>
        )}
        <p className="mt-3 text-base text-ink-2">
          {m.pct_with_salary === null
            ? "Not enough data to say how many postings list a range."
            : `${fmtPct(m.pct_with_salary)} of postings checked for pay list a range.`}
          {m.salary_n > 0 &&
            ` From ${plural(m.salary_n, "posted range")}. As of ${fmtDate(pulse.as_of)}.`}
        </p>
        <a className="more" href="/pay">
          Check pay for a role and state →
        </a>
      </Section>
    </>
  );
}
