import type { Leaderboards, Pay, Recent, RecentItem } from "@tlda/shared";
import { useApi, type ApiState } from "../api";
import { PayRange } from "./PayRange";
import { Ranked } from "./Ranked";
import { Async, Empty, Loading, SectionHeading } from "./ui";
import { fmtAgo, fmtDays, fmtStamp, plural } from "../format";

export const FEED_SHOWN = 8;

/** The newest `FEED_SHOWN` items of a feed column. */
export const shown = (items: RecentItem[]): RecentItem[] => items.slice(0, FEED_SHOWN);

function FeedColumn({
  id,
  title,
  items,
  empty,
  closed,
}: {
  id: string;
  title: string;
  items: RecentItem[];
  empty: string;
  closed?: boolean;
}) {
  return (
    <div>
      <h3 id={id} className="m-0 mb-2 kicker-accent">
        {title}
      </h3>
      {items.length === 0 ? (
        <Empty title="Nothing yet">{empty}</Empty>
      ) : (
        <ul aria-labelledby={id} className="m-0 p-0 list-none">
          {shown(items).map((r) => (
            <li key={r.id} className="py-3 border-b border-rule flex flex-col">
              <a href={`/posting/${r.id}`} className="font-semibold text-ink link w-fit py-1">
                {r.title}
              </a>
              <span className="text-sm text-ink-2">
                <a href={`/company/${r.company_slug}`} className="inline-flex py-2 underline">
                  {r.company_name}
                </a>
                <span className="text-graphite">
                  {" · "}
                  <time dateTime={r.at} title={fmtStamp(r.at)}>
                    {fmtAgo(r.at)}
                  </time>
                  {closed && r.days_open !== undefined && ` · open ${fmtDays(r.days_open)}`}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Two columns: roles first seen lately, roles that left their board lately. */
export function RecentFeed() {
  const state = useApi<Recent>("/v1/recent");
  return (
    <section aria-labelledby="recent-h">
      <SectionHeading
        id="recent-h"
        kicker="Recent"
        aside={
          state.status === "ok" && state.data.as_of ? (
            <p className="m-0 text-sm text-graphite">As of {fmtStamp(state.data.as_of)}</p>
          ) : undefined
        }
      >
        Just opened, just closed
      </SectionHeading>
      <Async
        state={state}
        loading={
          <Loading className="h-[calc(var(--tl-space-8)*12)]" label="Loading recent roles" />
        }
      >
        {(d) => (
          <div className="grid md:grid-cols-2 gap-x-12 gap-y-10">
            <FeedColumn
              id="recent-opened-h"
              title="Just opened"
              items={d.opened}
              empty="Roles appear here as new ones are seen."
            />
            <FeedColumn
              id="recent-closed-h"
              title="Just closed"
              items={d.closed}
              empty="Roles appear here after they leave a board."
              closed
            />
          </div>
        )}
      </Async>
    </section>
  );
}

/** Top 3 of two lists, with the link to all five. */
export function LeaderboardsTeaser({ state }: { state: ApiState<Leaderboards> }) {
  return (
    <section aria-labelledby="lb-teaser-h">
      <SectionHeading
        id="lb-teaser-h"
        kicker="Leaderboards"
        aside={
          <a href="/leaderboards" className="btn-outline">
            See all five lists
          </a>
        }
      >
        Companies, ranked
      </SectionHeading>
      <Async
        state={state}
        loading={
          <Loading className="h-[calc(var(--tl-space-8)*10)]" label="Loading leaderboards" />
        }
      >
        {(d) => (
          <div className="grid md:grid-cols-2 gap-x-12 gap-y-10">
            <div>
              <h3 id="lb-t-most_open" className="m-0 mb-2 kicker-accent">
                {d.most_open.label}
              </h3>
              <Ranked id="lb-t-most_open" listKey="most_open" list={d.most_open} limit={3} />
            </div>
            <div>
              <h3 id="lb-t-longest_median" className="m-0 mb-2 kicker-accent">
                {d.longest_median.label}
              </h3>
              <Ranked
                id="lb-t-longest_median"
                listKey="longest_median"
                list={d.longest_median}
                limit={3}
              />
            </div>
          </div>
        )}
      </Async>
    </section>
  );
}

/** Whole-market pay range and a link to the picker. */
export function PayTeaser() {
  const state = useApi<Pay>("/v1/pay");
  return (
    <section aria-labelledby="pay-teaser-h">
      <SectionHeading
        id="pay-teaser-h"
        kicker="Pay checker"
        aside={
          <a href="/pay" className="btn-primary">
            Check pay by role and state
          </a>
        }
      >
        What postings list for pay
      </SectionHeading>
      <Async
        state={state}
        loading={<Loading className="h-[calc(var(--tl-space-8)*8)]" label="Loading pay" />}
      >
        {(d) =>
          d.salary_p25 === null || d.salary_p50 === null || d.salary_p75 === null ? (
            <Empty title="Fewer than 5 posted ranges">
              Pay figures show once at least 5 postings list a range.
            </Empty>
          ) : (
            <PayRange
              p25={d.salary_p25}
              p50={d.salary_p50}
              p75={d.salary_p75}
              n={d.salary_n}
              note={`All roles, from ${plural(d.salary_n, "posted range")}. Per year.`}
            />
          )
        }
      </Async>
    </section>
  );
}
