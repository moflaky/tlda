/**
 * Status transitions and the follow-up schedule (SPEC §5.1, §5.2). Pure: the route reads the row,
 * this decides what to write, so the schedule is testable without a database.
 *
 * Follow-up schedule
 *   -> applied (from any other status, any via)  next = now + 7 d, mark 7
 *   followup_card answering "Nothing yet" (status=applied sent while still applied):
 *       mark 7  -> stays applied, next = max(applied_at + 21 d, now), mark 21
 *       mark 21 -> no_response, schedule cleared
 *       no mark -> nothing changes
 *   any other status change -> schedule cleared (interviewing / offer / rejected / withdrawn / no_response / saved)
 * `status_updated_at` only moves when the status changes, so the 30 d auto no_response counts from
 * the real last change and "nothing yet" answers cannot postpone it.
 */
import { CROWD, type ApplicationStatus, type SetStatusRequest } from "@tlda/shared";

const DAY = 86_400_000;
const [FIRST_DAY, SECOND_DAY] = CROWD.followUpDays;

export interface StatusRow {
  status: ApplicationStatus;
  applied_at: string | null;
  followup_mark: number | null;
  shared: number;
}

export interface StatusPlan {
  status: ApplicationStatus;
  /** True when status_updated_at should move to `at`. */
  statusChanged: boolean;
  /** Write a status_events row. */
  logEvent: boolean;
  appliedAt: string | null;
  /** "keep" leaves next_followup_at / followup_mark as they are. */
  schedule: "keep" | { next: string | null; mark: 7 | 21 | null };
  shared: 0 | 1;
  /** Applied and later statuses never expire from free history (SPEC §5.2). */
  clearExpiry: boolean;
}

export function planStatusChange(
  prev: StatusRow,
  req: SetStatusRequest,
  userShareDefault: boolean,
  at: Date,
): StatusPlan {
  const t = at.getTime();
  const firstReport = prev.applied_at === null && req.status !== "saved";
  const shared: 0 | 1 =
    req.share !== undefined
      ? req.share
        ? 1
        : 0
      : firstReport
        ? userShareDefault
          ? 1
          : 0
        : prev.shared === 1
          ? 1
          : 0;
  const appliedAt = prev.applied_at ?? (req.status === "saved" ? null : at.toISOString());
  const base = { shared, appliedAt, clearExpiry: req.status !== "saved" };
  const clear = { next: null, mark: null } as const;

  // "Nothing yet" on a follow-up card.
  if (req.via === "followup_card" && req.status === "applied" && prev.status === "applied") {
    if (prev.followup_mark === FIRST_DAY) {
      const due = Math.max(Date.parse(appliedAt ?? at.toISOString()) + SECOND_DAY * DAY, t);
      return {
        ...base,
        status: "applied",
        statusChanged: false,
        logEvent: true,
        schedule: { next: new Date(due).toISOString(), mark: SECOND_DAY },
      };
    }
    if (prev.followup_mark === SECOND_DAY) {
      return {
        ...base,
        status: "no_response",
        statusChanged: true,
        logEvent: true,
        schedule: clear,
      };
    }
    return { ...base, status: "applied", statusChanged: false, logEvent: false, schedule: "keep" };
  }

  // Same status again (double toast, repeated menu pick): idempotent, schedule untouched.
  // A toast "applied" on a row that already moved past applied (interviewing, offer, ...) is
  // also a no-op: only the user's own status menu may move an application backwards.
  const fromToast = req.via === "apply_click_toast" || req.via === "copy_toast";
  const pastApplied = prev.status !== "saved" && prev.status !== "applied";
  if (req.status === prev.status || (fromToast && req.status === "applied" && pastApplied)) {
    return {
      ...base,
      status: prev.status,
      statusChanged: false,
      logEvent: false,
      schedule: "keep",
    };
  }

  if (req.status === "applied") {
    return {
      ...base,
      status: "applied",
      statusChanged: true,
      logEvent: true,
      schedule: { next: new Date(t + FIRST_DAY * DAY).toISOString(), mark: FIRST_DAY },
    };
  }
  return { ...base, status: req.status, statusChanged: true, logEvent: true, schedule: clear };
}
