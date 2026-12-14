import type { LeaderboardKey, LeaderboardList } from "@tlda/shared";
import { leaderFigure, leaderMax, leaderWords, LB_EMPTY } from "../leaderboards";
import { Bar, Empty } from "./ui";

/** A ranked list of companies: rank, name, the value in words, a bar and the figure. */
export function Ranked({
  id,
  listKey,
  list,
  limit,
}: {
  id: string;
  listKey: LeaderboardKey;
  list: LeaderboardList;
  limit?: number;
}) {
  if (list.items.length === 0)
    return <Empty title="Nothing to rank yet">{LB_EMPTY[listKey]}</Empty>;
  const max = leaderMax(listKey, list);
  const items = limit ? list.items.slice(0, limit) : list.items;
  return (
    <ol aria-labelledby={id} className="m-0 p-0 list-none">
      {items.map((c, i) => (
        <li
          key={c.slug}
          className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 border-b border-rule"
        >
          <span aria-hidden="true" className="font-display text-xl text-graphite">
            {i + 1}
          </span>
          <div className="min-w-0 flex flex-col">
            <a href={`/company/${c.slug}`} className="font-semibold text-ink link w-fit py-1">
              {c.name}
            </a>
            <span className="text-sm text-ink-2">{leaderWords(listKey, c.value, c.n)}</span>
          </div>
          <span aria-hidden="true" className="num text-2xl text-right whitespace-nowrap">
            {leaderFigure(listKey, c.value)}
          </span>
          <div className="col-start-2 col-span-2">
            <Bar
              value={Math.abs(c.value)}
              max={max}
              tone={listKey === "fastest_hiring" && c.value >= 0 ? "series" : "accent"}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}
