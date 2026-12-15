import type { Leaderboards as LeaderboardsData, Pulse } from "@tlda/shared";
import { useApi } from "../api";
import { Ranked } from "../components/Ranked";
import { Async, Empty, Loading, PageHead, Section } from "../components/ui";
import { fmtDate, fmtDays } from "../format";
import {
  LB_KEYS,
  LB_NOTES,
  LB_SHORT,
  LB_TAB_ORDER,
  LB_TITLES,
  parseListKey,
} from "../leaderboards";
import { navigate, useLocation, useTitle } from "../nav";

export default function Leaderboards() {
  useTitle("Leaderboards · tl;da");
  const { search } = useLocation();
  const current = parseListKey(search);
  const data = useApi<LeaderboardsData>("/v1/leaderboards");
  const pulse = useApi<Pulse>("/v1/pulse");
  const marketMedian = pulse.status === "ok" ? (pulse.data.market?.median_days_open ?? null) : null;
  const asOf = data.status === "ok" ? data.data.as_of : null;
  return (
    <>
      <PageHead
        title="Leaderboards"
        sub={
          asOf
            ? `Companies, ranked five ways. Updated daily · ${fmtDate(asOf)}.`
            : "Companies, ranked five ways. Updated daily."
        }
      />
      <div className="pb-7">
        <div className="seg" role="group" aria-label="Choose a list">
          {LB_TAB_ORDER.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === current}
              onClick={() => navigate(`/leaderboards${k === LB_TAB_ORDER[0] ? "" : `?list=${k}`}`)}
            >
              {LB_TITLES[k]}
            </button>
          ))}
        </div>
      </div>
      <Async
        state={data}
        loading={<Loading className="h-[calc(var(--tl-space-8)*24)]" label="Loading the lists" />}
      >
        {(d) =>
          LB_KEYS.every((k) => d[k].items.length === 0) && !d.as_of ? (
            <Empty>The first daily summary has not run. Lists appear after it does.</Empty>
          ) : (
            <>
              <Section id={`lb-${current}`} title={LB_TITLES[current]} note={LB_NOTES[current]}>
                <Ranked
                  id={`lb-${current}`}
                  listKey={current}
                  list={d[current]}
                  caption={d[current].label}
                />
                {current === "longest_median" && marketMedian !== null && (
                  <p className="mt-4 text-sm text-ink-2">Market median: {fmtDays(marketMedian)}.</p>
                )}
              </Section>
              <Section id="lb-others" title="Other lists" note="Top 3 from each.">
                <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
                  {LB_TAB_ORDER.filter((k) => k !== current).map((k) => (
                    <div key={k}>
                      <h3 id={`lb-${k}`} className="text-base font-medium mb-1">
                        {LB_TITLES[k]}
                      </h3>
                      <p className="text-sm text-ink-2 mb-2">{LB_SHORT[k]}</p>
                      <Ranked
                        id={`lb-${k}`}
                        listKey={k}
                        list={d[k]}
                        limit={3}
                        compact
                        caption={d[k].label}
                      />
                    </div>
                  ))}
                </div>
              </Section>
            </>
          )
        }
      </Async>
    </>
  );
}
