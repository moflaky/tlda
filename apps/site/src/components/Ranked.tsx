import type { LeaderboardKey, LeaderboardList } from "@tlda/shared";
import { ageBucket } from "../age";
import { fmtInt, fmtNet } from "../format";
import { leaderFigure, leaderMax, leaderWords, LB_EMPTY } from "../leaderboards";
import { Bar, Empty, Monogram } from "./ui";

/** The value shown at the right of a row: an age pill, a tag or a colored figure, by list. */
function Figure({ listKey, value }: { listKey: LeaderboardKey; value: number }) {
  switch (listKey) {
    case "longest_median": {
      const days = Math.round(value);
      return (
        <span
          className={`age ${ageBucket(days)}`}
        >{`${fmtInt(days)} ${days === 1 ? "day" : "days"}`}</span>
      );
    }
    case "most_reposted":
      return <span className="tag re">{leaderFigure(listKey, value)}</span>;
    case "pay_transparency":
      return <span className="pay-text">{leaderFigure(listKey, value)}</span>;
    case "fastest_hiring":
      return <span className={value > 0 ? "up" : value < 0 ? "down" : ""}>{fmtNet(value)}</span>;
    default:
      return <>{leaderFigure(listKey, value)}</>;
  }
}

function barTone(listKey: LeaderboardKey, value: number) {
  if (listKey === "longest_median") return ageBucket(value);
  if (listKey === "pay_transparency") return "pay" as const;
  if (listKey === "fastest_hiring") return value >= 0 ? ("up" as const) : ("down" as const);
  return undefined;
}

/**
 * A ranked list of companies as a table: rank, name, a bar (full variant only) and the figure.
 * The words for each value ("open a median of 143 days") are read out by screen readers; the
 * figure is the short form for the eye.
 */
export function Ranked({
  id,
  listKey,
  list,
  limit,
  caption,
  compact = false,
}: {
  id: string;
  listKey: LeaderboardKey;
  list: LeaderboardList;
  limit?: number;
  caption?: string;
  /** Top-3 style: no rank column and no bar. */
  compact?: boolean;
}) {
  if (list.items.length === 0)
    return <Empty title="Nothing to rank yet">{LB_EMPTY[listKey]}</Empty>;
  const max = leaderMax(listKey, list);
  const items = limit ? list.items.slice(0, limit) : list.items;
  return (
    <table className="tbl" aria-labelledby={id}>
      {caption && <caption className="sr-only">{caption}</caption>}
      <tbody>
        {items.map((c, i) => (
          <tr key={c.slug}>
            {!compact && (
              <td className="rank" aria-hidden="true">
                {i + 1}
              </td>
            )}
            <td>
              <div className="who">
                <Monogram name={c.name} slug={c.slug} size="sm" />
                <a href={`/company/${c.slug}`}>{c.name}</a>
              </div>
            </td>
            {!compact && (
              <td className="hide-sm" style={{ width: "42%" }}>
                <Bar value={Math.abs(c.value)} max={max} tone={barTone(listKey, c.value)} />
              </td>
            )}
            <td className="r">
              <span className="sr-only">{leaderWords(listKey, c.value)}</span>
              <span aria-hidden="true">
                <Figure listKey={listKey} value={c.value} />
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
