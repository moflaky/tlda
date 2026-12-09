import type { ApplicationStatus, DecodeSummary } from "@tlda/shared";
import type { DecodeListQuery } from "../lib/messages";

/** The pipeline summary: one stage at a time ("all" shows every stage). */
export const STAGES = ["all", "saved", "applied", "interviewing"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  all: "All",
  saved: "Saved",
  applied: "Applied",
  // Short on purpose: four cells share a 400px column.
  interviewing: "Interview",
};

/** Extra filters under the Filter button. They combine with the stage and with each other. */
export const EXTRA_FILTERS = ["waiting", "ghost", "fit"] as const;
export type ExtraFilter = (typeof EXTRA_FILTERS)[number];

export const EXTRA_LABEL: Record<ExtraFilter, string> = {
  waiting: "Waiting",
  ghost: "High ghost risk",
  fit: "70+ fit",
};

export const WAITING_DAYS = 7;
export const FIT_MIN_SCORE = 70;
const DAY_MS = 86_400_000;

export interface TrackerFilters {
  stage: Stage;
  extras: readonly ExtraFilter[];
  q: string;
}

export const hasFilters = (f: TrackerFilters) =>
  f.stage !== "all" || f.extras.length > 0 || f.q.trim() !== "";

/**
 * Turns an extra filter on or off. "Waiting" means applied with no update, so turning it on moves
 * the stage to Applied; picking another stage drops it (see `withStage`).
 */
export function toggleExtra(f: TrackerFilters, extra: ExtraFilter): TrackerFilters {
  const on = f.extras.includes(extra);
  const extras = on ? f.extras.filter((e) => e !== extra) : [...f.extras, extra];
  const stage = !on && extra === "waiting" ? "applied" : f.stage;
  return { ...f, extras, stage };
}

export function withStage(f: TrackerFilters, stage: Stage): TrackerFilters {
  const keepsWaiting = stage === "all" || stage === "applied";
  return {
    ...f,
    stage,
    extras: keepsWaiting ? f.extras : f.extras.filter((e) => e !== "waiting"),
  };
}

/** Server-side part of the filters. "Waiting" is `applied` plus a client-side age check. */
export function filterQuery(stage: Stage, extras: readonly ExtraFilter[]): DecodeListQuery {
  const query: DecodeListQuery = {};
  if (stage !== "all") query.status = stage;
  if (extras.includes("waiting")) query.status = "applied";
  if (extras.includes("ghost")) query.ghost = "high";
  if (extras.includes("fit")) query.minScore = FIT_MIN_SCORE;
  return query;
}

/** Client-side part: Waiting = applied and no status change for a week. */
export function matchesFilters(
  extras: readonly ExtraFilter[],
  item: DecodeSummary,
  now: Date,
): boolean {
  if (!extras.includes("waiting")) return true;
  return (
    item.status === "applied" &&
    now.getTime() - new Date(item.statusUpdatedAt).getTime() >= WAITING_DAYS * DAY_MS
  );
}

/** Counts shown in the pipeline summary. Always over the whole tracker, whatever is filtered. */
export type StageCounts = Record<Stage, number>;

export const emptyCounts = (): StageCounts => ({ all: 0, saved: 0, applied: 0, interviewing: 0 });

const isStage = (s: ApplicationStatus): s is Exclude<Stage, "all"> =>
  s === "saved" || s === "applied" || s === "interviewing";

export function countStages(items: readonly Pick<DecodeSummary, "status">[]): StageCounts {
  const counts = emptyCounts();
  for (const { status } of items) {
    counts.all += 1;
    if (isStage(status)) counts[status] += 1;
  }
  return counts;
}

/**
 * Updates the counts for one item without refetching. A status change is `(old, new)`; a delete
 * is `(old, null)`; an undo is `(null, status)`.
 */
export function shiftCounts(
  counts: StageCounts,
  from: ApplicationStatus | null,
  to: ApplicationStatus | null,
): StageCounts {
  const next = { ...counts };
  if (from !== null && isStage(from)) next[from] = Math.max(0, next[from] - 1);
  if (to !== null && isStage(to)) next[to] += 1;
  if (from === null && to !== null) next.all += 1;
  if (to === null && from !== null) next.all = Math.max(0, next.all - 1);
  return next;
}

export interface TrackerGroup {
  heading: string;
  items: DecodeSummary[];
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** Bucket by the last status change: This week (last 7 days), Last week, then one group per month. */
function ageHeading(iso: string, now: Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const days = Math.floor((now.getTime() - d.getTime()) / DAY_MS);
  if (days < 7) return "This week";
  if (days < 14) return "Last week";
  const month = d.toLocaleDateString("en-US", { month: "long" });
  return d.getFullYear() === now.getFullYear() ? month : `${month} ${d.getFullYear()}`;
}

/** "Needs an update" (follow-ups due) first, then a few lists by age. The row shows its own date. */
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
    const heading = ageHeading(item.statusUpdatedAt, now);
    const last = groups[groups.length - 1];
    if (last && last.heading === heading) last.items.push(item);
    else groups.push({ heading, items: [item] });
  }
  return groups;
}

/** The date on a row's meta line: "Today" or "Dec 7". */
export function rowDate(iso: string, now: Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return sameDay(d, now)
    ? "Today"
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** The one signal on a row's meta line, in priority order: a follow-up nudge, then ghost risk. */
export type RowSignal =
  | { kind: "nudge"; text: string; label: string }
  | { kind: "ghost"; level: "high" | "medium"; text: string; label: string };

export function rowSignal(item: DecodeSummary, due: boolean): RowSignal | null {
  if (due)
    return {
      kind: "nudge",
      text: "Heard back?",
      label: "Waiting to hear back. Update the status.",
    };
  if (item.ghostLevel === "high") {
    return { kind: "ghost", level: "high", text: "Ghost: high", label: "High ghost risk" };
  }
  if (item.ghostLevel === "medium") {
    return { kind: "ghost", level: "medium", text: "Ghost: med", label: "Medium ghost risk" };
  }
  return null;
}
