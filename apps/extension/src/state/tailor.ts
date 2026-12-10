import type { TailorResult } from "@tlda/shared";
import { errorUi, type ErrorInfo } from "./errors";

export type TailorKind = TailorResult["kind"];
export type TailorTone = "direct" | "formal" | "warm";

export const TAILOR_KINDS: readonly { kind: TailorKind; label: string }[] = [
  { kind: "bullets", label: "Bullets" },
  { kind: "cover_letter", label: "Cover letter" },
  { kind: "interview_qs", label: "Interview Qs" },
];
export const TAILOR_TONES: readonly { tone: TailorTone; label: string }[] = [
  { tone: "direct", label: "Direct" },
  { tone: "formal", label: "Formal" },
  { tone: "warm", label: "Warm" },
];

/** What went wrong for one kind + tone. The screen shows it above whatever result is already there. */
export type TailorError =
  /** 409: the same generate is already running (another tab, a double tap). Not an error to shout about. */
  | { kind: "busy" }
  /** 402: today's tailors are used up. */
  | { kind: "quota"; resetsAt?: string }
  /** 400: the resume we sent doesn't match what this decode was made with. */
  | { kind: "resume" }
  /** 413: the saved resume is over the size limit. */
  | { kind: "resume_long" }
  | { kind: "failed"; message: string };

export interface TailorEntry {
  result: TailorResult | null;
  /** First load (skeleton cards). */
  loading: boolean;
  /** A regenerate is running: the index of the bullet, or "all" for the whole result. */
  regenerating: number | "all" | null;
  error: TailorError | null;
}

export interface TailorState {
  /** The decode these entries belong to. */
  decodeId: string | null;
  kind: TailorKind;
  tone: TailorTone;
  entries: Record<string, TailorEntry>;
  /** Cover letter edits, by entry key. The textarea is editable; Copy sends this text. */
  drafts: Record<string, string>;
  /** The "Applied?" toast after a copy. */
  toast: boolean;
}

export const emptyEntry = (): TailorEntry => ({
  result: null,
  loading: false,
  regenerating: null,
  error: null,
});

export const initialTailor = (): TailorState => ({
  decodeId: null,
  kind: "bullets",
  tone: "direct",
  entries: {},
  drafts: {},
  toast: false,
});

export const tailorKey = (kind: TailorKind, tone: TailorTone) => `${kind}:${tone}`;

export const RESUME_TOO_LONG_COPY =
  "Your resume is too long to tailor. Shorten it in Settings → Resume.";
export const RESUME_OFF_COPY =
  "Something's off with your saved resume. Re-import it and try again.";
const TROUBLE = "tl;da is having trouble right now. Nothing was charged.";

/**
 * Error code → what the tailor screen shows. `null` means "not ours": the caller runs the
 * shared handler (signed out, Get the Pass screen).
 */
export function tailorError(info: ErrorInfo): TailorError | null {
  switch (info.code) {
    case "duplicate":
      return { kind: "busy" };
    case "quota_exceeded":
      return { kind: "quota", ...(info.resetsAt ? { resetsAt: info.resetsAt } : {}) };
    case "invalid_request":
      return info.status === 413 ? { kind: "resume_long" } : { kind: "resume" };
    case "model_error":
    case "service_paused":
      return { kind: "failed", message: TROUBLE };
    case "not_found":
      return {
        kind: "failed",
        message: "We couldn't find that decode. Open it from your tracker.",
      };
  }
  const ui = errorUi(info.code);
  return ui.kind === "banner" ? { kind: "failed", message: ui.message } : null;
}

/**
 * Per-card Regenerate: the server regenerates the whole set, so take the new rewrite for the
 * card that was asked for (matched by its original line, else by position) and leave the rest.
 * `null` when the new set has nothing for that card.
 */
export function replaceBullet(
  current: Extract<TailorResult, { kind: "bullets" }>,
  next: Extract<TailorResult, { kind: "bullets" }>,
  index: number,
): Extract<TailorResult, { kind: "bullets" }> | null {
  const old = current.bullets[index];
  if (!old) return null;
  const fresh = next.bullets.find((b) => b.original === old.original) ?? next.bullets[index];
  if (!fresh) return null;
  return { kind: "bullets", bullets: current.bullets.map((b, i) => (i === index ? fresh : b)) };
}

/** What "Copy" puts on the clipboard for one item. */
export function bulletText(b: { rewritten: string }): string {
  return b.rewritten;
}

export function copyAllText(result: TailorResult, draft?: string): string {
  switch (result.kind) {
    case "bullets":
      return result.bullets.map((b) => `- ${b.rewritten}`).join("\n");
    case "cover_letter":
      return draft ?? result.letter;
    case "interview_qs":
      return result.questions.map((q) => `${q.question}\n${q.why}`).join("\n\n");
  }
}
