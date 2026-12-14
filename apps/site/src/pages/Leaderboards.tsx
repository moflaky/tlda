import type { Leaderboards as LeaderboardsData } from "@tlda/shared";
import { useApi } from "../api";
import { Ranked } from "../components/Ranked";
import { Async, Empty, Eyebrow, Loading, PAGE, SectionHeading } from "../components/ui";
import { fmtDate } from "../format";
import { LB_KEYS } from "../leaderboards";
import { useTitle } from "../nav";

const LB_NOTES: Record<(typeof LB_KEYS)[number], string> = {
  most_open: "Open roles on the last daily summary.",
  longest_median: "Median days open, for companies with 5 or more open roles.",
  most_reposted: "Roles that came back after closing, last 30 days.",
  pay_transparency: "Share of open roles that list a pay range, for companies with 10 or more.",
  fastest_hiring: "Roles opened minus roles closed, last 30 days.",
};

export default function Leaderboards() {
  useTitle("Leaderboards · tl;da");
  const data = useApi<LeaderboardsData>("/v1/leaderboards");
  return (
    <div className={`${PAGE} pt-8 md:pt-12 flex flex-col gap-10 md:gap-14`}>
      <header className="flex flex-col gap-4 max-w-4xl">
        <Eyebrow accent>
          Leaderboards
          {data.status === "ok" && data.data.as_of && (
            <span className="text-graphite"> · Data as of {fmtDate(data.data.as_of)}</span>
          )}
        </Eyebrow>
        <h1 className="m-0 display text-hero leading-[1.04]">
          Who has the most, the longest, the newest.
        </h1>
        <p className="m-0 text-lg md:text-xl text-ink-2 max-w-prose">
          Five ranked lists of the companies we track. Each shows a count or a date range, nothing
          more.
        </p>
      </header>
      <Async
        state={data}
        loading={<Loading className="h-[calc(var(--tl-space-8)*24)]" label="Loading the lists" />}
      >
        {(d) =>
          LB_KEYS.every((k) => d[k].items.length === 0) && !d.as_of ? (
            <Empty>The first daily summary has not run. Lists appear after it does.</Empty>
          ) : (
            <div className="grid lg:grid-cols-2 gap-x-12 gap-y-14">
              {LB_KEYS.map((k) => (
                <section key={k} aria-labelledby={`lb-${k}`}>
                  <SectionHeading id={`lb-${k}`} kicker={LB_NOTES[k]}>
                    {d[k].label}
                  </SectionHeading>
                  <Ranked id={`lb-${k}`} listKey={k} list={d[k]} />
                </section>
              ))}
            </div>
          )
        }
      </Async>
    </div>
  );
}
