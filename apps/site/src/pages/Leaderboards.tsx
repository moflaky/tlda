import type { Leaderboards as LeaderboardsData, Pulse } from "@tlda/shared";
import { useApi } from "../api";
import { Ranked } from "../components/Ranked";
import {
  Async,
  Empty,
  FilterBar,
  FilterSelect,
  Loading,
  PageHead,
  Section,
} from "../components/ui";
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
  useTitle("Companies · tl;da");
  const { search } = useLocation();
  const current = parseListKey(search);
  const data = useApi<LeaderboardsData>("/v1/leaderboards");
  const pulse = useApi<Pulse>("/v1/pulse");
  const marketMedian = pulse.status === "ok" ? (pulse.data.market?.median_days_open ?? null) : null;
  const asOf = data.status === "ok" ? data.data.as_of : null;
  return (
    <>
      <PageHead
        title="Companies"
        sub={
          asOf
            ? `Ranked five ways. Updated daily · ${fmtDate(asOf)}.`
            : "Ranked five ways. Updated daily."
        }
      />
      <div className="w pb-8">
        <FilterBar label="Lists">
          <FilterSelect
            label="Choose a list"
            wide
            value={current}
            onChange={(k) =>
              navigate(k === LB_TAB_ORDER[0] ? "/leaderboards" : `/leaderboards?list=${k}`)
            }
            items={LB_TAB_ORDER.map((k) => ({ value: k, label: LB_TITLES[k] }))}
          />
        </FilterBar>
      </div>
      <Async
        state={data}
        loading={
          <div className="w pt-6">
            <Loading className="h-[calc(var(--tl-space-8)*24)]" label="Loading the lists" />
          </div>
        }
      >
        {(d) =>
          LB_KEYS.every((k) => d[k].items.length === 0) && !d.as_of ? (
            <div className="w pt-6">
              <Empty>The first daily summary has not run. Lists appear after it does.</Empty>
            </div>
          ) : (
            <>
              <Section
                id={`lb-${current}`}
                title={LB_TITLES[current]}
                note={LB_NOTES[current]}
                tight
              >
                <div className="card">
                  <Ranked
                    id={`lb-${current}`}
                    listKey={current}
                    list={d[current]}
                    caption={d[current].label}
                  />
                </div>
                {current === "longest_median" && marketMedian !== null && (
                  <p className="mt-3 text-sm text-ink-2">Market median: {fmtDays(marketMedian)}.</p>
                )}
              </Section>
              <Section id="lb-others" title="Other lists" note="Top 3 from each." tight>
                <div className="grid gap-4 md:grid-cols-2">
                  {LB_TAB_ORDER.filter((k) => k !== current).map((k) => (
                    <div key={k} className="card">
                      <h3 id={`lb-${k}`} className="text-lg mb-1">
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
