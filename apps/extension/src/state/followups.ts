import type { FollowUp } from "@tlda/shared";
import type { FollowUpAnswer } from "../ui";
import type { Kv } from "../lib/kv";
import type { SetStatusRequest } from "@tlda/shared";

export const SNOOZE_DAYS = 3;
export const SNOOZE_KEY = "tlda.snoozedFollowUps";
const DAY_MS = 86_400_000;

/** What a follow-up answer sends to POST /decodes/:id/status. "Nothing yet" keeps `applied`; the server schedules day 21 or closes it. */
export function answerToRequest(answer: FollowUpAnswer): SetStatusRequest {
  return {
    status:
      answer === "interviewing" ? "interviewing" : answer === "rejected" ? "rejected" : "applied",
    via: "followup_card",
  };
}

type Snoozed = Record<string, number>;

/** Snoozes are local (no API route): decodeId → epoch ms until which the card stays hidden. */
export async function snoozeFollowUp(kv: Kv, decodeId: string, now: Date): Promise<void> {
  const all = (await kv.get<Snoozed>(SNOOZE_KEY)) ?? {};
  const t = now.getTime();
  const live = Object.fromEntries(Object.entries(all).filter(([, until]) => until > t));
  live[decodeId] = t + SNOOZE_DAYS * DAY_MS;
  await kv.set(SNOOZE_KEY, live);
}

export async function withoutSnoozed(
  kv: Kv,
  followUps: FollowUp[],
  now: Date,
): Promise<FollowUp[]> {
  const all = (await kv.get<Snoozed>(SNOOZE_KEY)) ?? {};
  const t = now.getTime();
  return followUps.filter((f) => (all[f.decodeId] ?? 0) <= t);
}
