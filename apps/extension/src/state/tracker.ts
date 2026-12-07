import type { DecodeSummary } from "@tlda/shared";
import type { DecodeListQuery } from "../lib/messages";

export const TRACKER_FILTERS = [
  "all",
  "applied",
  "interviewing",
  "waiting",
  "saved",
  "ghost",
  "fit",
] as const;
export type TrackerFilter = (typeof TRACKER_FILTERS)[number];

export const FILTER_LABEL: Record<TrackerFilter, string> = {
  all: "All",
  applied: "Applied",
  interviewing: "Interviewing",
  waiting: "Waiting",
  saved: "Saved",
  ghost: "High ghost risk",
  fit: "70+ fit",
};

export const WAITING_DAYS = 7;
export const FIT_MIN_SCORE = 70;
const DAY_MS = 86_400_000;

/** Server-side part of a filter. "Waiting" is `applied` plus a client-side age check. */
export function filterQuery(filter: TrackerFilter): DecodeListQuery {
  switch (filter) {
    case "applied":
    case "waiting":
      return { status: "applied" };
    case "interviewing":
      return { status: "interviewing" };
    case "saved":
      return { status: "saved" };
    case "ghost":
      return { ghost: "high" };
    case "fit":
      return { minScore: FIT_MIN_SCORE };
    case "all":
      return {};
  }
}

/** Client-side part: Waiting = applied and no status change for a week. */
export function matchesFilter(filter: TrackerFilter, item: DecodeSummary, now: Date): boolean {
  if (filter !== "waiting") return true;
  return (
    item.status === "applied" &&
    now.getTime() - new Date(item.statusUpdatedAt).getTime() >= WAITING_DAYS * DAY_MS
  );
}

export interface TrackerGroup {
  heading: string;
  items: DecodeSummary[];
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

function dayHeading(iso: string, now: Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  if (sameDay(d, now)) return "Today";
  if (sameDay(d, new Date(now.getTime() - DAY_MS))) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "Needs an update" (follow-ups due) first, then one group per day of the last status change. */
export function groupRows(
  items: DecodeSummary[],
  dueIds: ReadonlySet<string>,
  now: Date,
): TrackerGroup[] {
  const groups: TrackerGroup[] = [];
  const due = items.filter((i) => dueIds.has(i.id));
  if (due.length) groups.push({ heading: "Needs an update", items: due });
  for (const item of items) {
    if (dueIds.has(item.id)) continue;
    const heading = dayHeading(item.statusUpdatedAt, now);
    const last = groups[groups.length - 1];
    if (last && last.heading === heading) last.items.push(item);
    else groups.push({ heading, items: [item] });
  }
  return groups;
}
