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

/** The order of the tabs on the leaderboards page; the first is the one shown by default. */
export const LB_TAB_ORDER: LeaderboardKey[] = [
  "longest_median",
  "most_open",
  "most_reposted",
  "pay_transparency",
  "fastest_hiring",
];

/** Short titles for the tabs and section labels. */
export const LB_TITLES: Record<LeaderboardKey, string> = {
  longest_median: "Longest median time open",
  most_open: "Most open postings",
  most_reposted: "Most reposted",
  pay_transparency: "Lists pay most often",
  fastest_hiring: "Growing fastest",
};

/** One line under a list title, with what it counts and who qualifies. */
export const LB_NOTES: Record<LeaderboardKey, string> = {
  longest_median:
    "Companies with 5+ open postings. Half their postings have been up at least this long.",
  most_open: "Open postings on the last daily summary.",
  most_reposted: "Postings that came back after closing, last 30 days.",
  pay_transparency:
    "Share of open postings checked for pay that list a range. Companies with 10+ checked.",
  fastest_hiring: "Opened minus closed, last 30 days.",
};

/** The shorter line used when a list is shown as a top 3. */
export const LB_SHORT: Record<LeaderboardKey, string> = {
  longest_median: "Median days open.",
  most_open: "Open postings today.",
  most_reposted: "Reposts in the last 30 days.",
  pay_transparency: "Share of postings checked that list a range.",
  fastest_hiring: "Opened minus closed, 30 days.",
};

/** `?list=most_open` picks a list. Anything else falls back to the first tab. */
export function parseListKey(search: string): LeaderboardKey {
  const k = new URLSearchParams(search).get("list");
  return LB_TAB_ORDER.find((x) => x === k) ?? LB_TAB_ORDER[0]!;
}

/** What each list says when it has nothing yet, in plain words. */
export const LB_EMPTY: Record<LeaderboardKey, string> = {
  most_open: "Companies appear here after the first daily summary.",
  longest_median: "Needs a company with at least 5 open postings and known start dates.",
  most_reposted: "No company has reposted a posting in the last 30 days.",
  pay_transparency: "Needs a company with at least 10 postings checked for pay.",
  fastest_hiring: "Companies appear here once there are 30 days of counts.",
};

/** One line saying what the number means, with its unit. Facts only. */
export function leaderWords(key: LeaderboardKey, value: number): string {
  switch (key) {
    case "most_open":
      return plural(value, "open posting");
    case "longest_median":
      return `open a median of ${plural(Math.round(value), "day")}`;
    case "most_reposted":
      return `reposted ${value === 1 ? "1 time" : `${fmtInt(value)} times`} in 30 days`;
    case "pay_transparency":
      return `${Math.round(value)}% of postings checked list pay`;
    case "fastest_hiring":
      if (value === 0) return "as many postings opened as closed in 30 days";
      return `${fmtInt(Math.abs(value))} more postings ${value > 0 ? "opened than closed" : "closed than opened"} in 30 days`;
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
