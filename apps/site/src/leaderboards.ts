import type { LeaderboardKey, LeaderboardList } from "@tlda/shared";
import { fmtInt, fmtNet, plural } from "./format";

/**
 * The five lists in page order. Typed from shared; the runtime list is repeated here so the zod
 * module stays out of the bundle. `leaderboards.test.ts` checks it against the contract.
 */
export const LB_KEYS: LeaderboardKey[] = [
  "most_open",
  "longest_median",
  "most_reposted",
  "pay_transparency",
  "fastest_hiring",
];

/** What each list says when it has nothing yet, in plain words. */
export const LB_EMPTY: Record<LeaderboardKey, string> = {
  most_open: "Companies appear here after the first daily summary.",
  longest_median: "Needs a company with at least 5 open roles and known start dates.",
  most_reposted: "No company has reposted a role in the last 30 days.",
  pay_transparency: "Needs a company with at least 10 open roles.",
  fastest_hiring: "Companies appear here once there are 30 days of counts.",
};

/** One line saying what the number means, with its unit. Facts only. */
export function leaderWords(key: LeaderboardKey, value: number, n: number): string {
  switch (key) {
    case "most_open":
      return plural(value, "open role");
    case "longest_median":
      return `open a median of ${plural(Math.round(value), "day")}`;
    case "most_reposted":
      return `reposted ${value === 1 ? "1 time" : `${fmtInt(value)} times`} in 30 days`;
    case "pay_transparency":
      return `${Math.round(value)}% of ${plural(n, "open role")} list pay`;
    case "fastest_hiring":
      if (value === 0) return "as many roles opened as closed in 30 days";
      return `${fmtInt(Math.abs(value))} more roles ${value > 0 ? "opened than closed" : "closed than opened"} in 30 days`;
  }
}

/** The big figure shown beside the words. */
export function leaderFigure(key: LeaderboardKey, value: number): string {
  if (key === "pay_transparency") return `${Math.round(value)}%`;
  if (key === "fastest_hiring") return fmtNet(value);
  return fmtInt(Math.round(value));
}

/** The longest bar's reference value. */
export function leaderMax(key: LeaderboardKey, list: LeaderboardList): number {
  if (key === "pay_transparency") return 100;
  return Math.max(1, ...list.items.map((i) => Math.abs(i.value)));
}
