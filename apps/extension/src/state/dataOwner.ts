import type { Kv } from "../lib/kv";
import { createDecodedStore } from "../background/decoded";
import { RESUME_KEY } from "../resume/store";
import { SNOOZE_KEY } from "./followups";

/**
 * Whose local data this browser profile holds. The resume, the parsed profile, the skip flag, the
 * snoozed follow-ups and the decoded-jobs cache are per user but live in chrome.storage.local,
 * which a shared browser keeps across sign-ins. The owner id is written when a sign-in completes;
 * a sign-in by anyone else clears the previous user's data first (PRIVACY).
 *
 * Deliberately kept: appearance and behavior toggles (device preferences, no personal data) and
 * the pending-delete book (already keyed by user id; each user only ever retries their own).
 */
export const DATA_OWNER_KEY = "tlda.dataOwner";
export const RESUME_SKIPPED_KEY = "tlda.resumeSkipped";

/** Every per-user key in local storage. */
export async function clearUserData(local: Kv): Promise<void> {
  await Promise.all([
    local.remove(RESUME_KEY),
    local.remove(RESUME_SKIPPED_KEY),
    local.remove(SNOOZE_KEY),
    createDecodedStore(local, () => 0).clear(),
  ]);
}

/**
 * Records `userId` as the owner. Returns true when a different user owned the data and it was
 * cleared. No owner yet (first sign-in, or data from before owners were recorded): the signing-in
 * user adopts what is there.
 */
export async function claimLocalData(local: Kv, userId: string): Promise<boolean> {
  const owner = await local.get<string>(DATA_OWNER_KEY);
  if (owner === userId) return false;
  const foreign = owner !== undefined;
  if (foreign) await clearUserData(local);
  await local.set(DATA_OWNER_KEY, userId);
  return foreign;
}
