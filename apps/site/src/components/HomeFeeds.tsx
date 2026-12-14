import type { Recent, RecentItem } from "@tlda/shared";
import { useApi } from "../api";
import { Async, Empty, Loading, Section } from "./ui";
import { fmtAgo, fmtAgoShort, fmtDays, fmtInt, fmtStamp } from "../format";

export const FEED_SHOWN = 5;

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
      <h3 id={id}>{title}</h3>
      {items.length === 0 ? (
        <Empty title="Nothing yet">{empty}</Empty>
      ) : (
        <ul aria-labelledby={id} className="feed">
          {shown(items).map((r) => (
            <li key={r.id}>
              <span>
                <i className={`dot ${closed ? "c" : "o"}`} aria-hidden="true" />
                <a href={`/posting/${r.id}`}>{r.title}</a>
                <small>
                  <a href={`/company/${r.company_slug}`}>{r.company_name}</a>
                  {closed && r.days_open !== undefined && ` · was open ${fmtDays(r.days_open)}`}
                </small>
              </span>
              <time dateTime={r.at} title={`${fmtAgo(r.at)} · ${fmtStamp(r.at)}`}>
                {fmtAgoShort(r.at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Two columns: postings first seen lately, postings that left their board lately. */
export function RecentFeed({ week }: { week?: { opened: number; closed: number; days: number } }) {
  const state = useApi<Recent>("/v1/recent");
  return (
    <Section
      id="recent-h"
      title="Latest changes"
      note={
        state.status === "ok" && state.data.as_of
          ? `New postings and ones that came down. As of ${fmtStamp(state.data.as_of)}.`
          : "New postings and ones that came down."
      }
    >
      <Async
        state={state}
        loading={
          <Loading className="h-[calc(var(--tl-space-8)*8)]" label="Loading recent postings" />
        }
      >
        {(d) => (
          <>
            <div className="two">
              <FeedColumn
                id="recent-opened-h"
                title="Opened"
                items={d.opened}
                empty="Postings appear here as new ones are seen."
              />
              <FeedColumn
                id="recent-closed-h"
                title="Closed"
                items={d.closed}
                empty="Postings appear here after they leave a board."
                closed
              />
            </div>
            {week && (
              <p className="mt-5 text-base text-ink-2">
                Last {week.days} days: <span className="mono up">▲ {fmtInt(week.opened)}</span>{" "}
                opened, <span className="mono down">▼ {fmtInt(week.closed)}</span> closed.
              </p>
            )}
          </>
        )}
      </Async>
    </Section>
  );
}
