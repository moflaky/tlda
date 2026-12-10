import type { Kv } from "../lib/kv";
import { extractProfile, type ResumeProfile } from "./skills";
import type { ParsedResume } from "./parse";

// PRIVACY: the stored text is read only to build a decode/tailor request (ResumeInput). It is never
// logged and never sent anywhere else.

export const RESUME_KEY = "tlda.resume";

export interface StoredResume extends ResumeProfile {
  text: string;
  hash: string;
  /** Original file name, or null for pasted text. */
  fileName: string | null;
  /** ISO timestamp from the injected clock. */
  updatedAt: string;
}

export async function saveResume(
  kv: Kv,
  parsed: Pick<ParsedResume, "text" | "hash">,
  opts: { fileName: string | null; now: () => Date },
): Promise<StoredResume> {
  const now = opts.now();
  const stored: StoredResume = {
    text: parsed.text,
    hash: parsed.hash,
    fileName: opts.fileName,
    updatedAt: now.toISOString(),
    ...extractProfile(parsed.text, now),
  };
  await kv.set(RESUME_KEY, stored);
  return stored;
}

export async function getResume(kv: Kv): Promise<StoredResume | null> {
  return (await kv.get<StoredResume>(RESUME_KEY)) ?? null;
}

export async function clearResume(kv: Kv): Promise<void> {
  await kv.remove(RESUME_KEY);
}
