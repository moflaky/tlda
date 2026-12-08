import { ErrorCodeSchema, type ErrorCode } from "@tlda/shared";

/** What the panel does with an API error (DESIGN.md "Error code → UI map"). */
export type ErrorUi =
  /** Do nothing (a double-clicked Decode). */
  | { kind: "ignore" }
  /** Refresh already failed: back to the welcome screen. */
  | { kind: "signed_out" }
  /** Dismissible banner on screen 4. */
  | { kind: "banner"; message: string }
  /** Screen 8 (Get the Pass); `headline` picks the copy. */
  | { kind: "pass"; headline: "quota" | "tailor" }
  /** Screen 11 (free tier paused). */
  | { kind: "paused" };

const TROUBLE = "tl;da is having trouble right now. Nothing was charged.";

/** `duplicate` when this panel has no decode of its own streaming (not in the DESIGN table). */
export const DUPLICATE_BANNER =
  "You just decoded this job. Give it a minute, then try again — or open it from your tracker.";

const MAP: Record<ErrorCode, ErrorUi> = {
  unauthorized: { kind: "signed_out" },
  account_flagged: { kind: "banner", message: "Your account is paused. Contact support." },
  not_a_job: { kind: "banner", message: "This doesn't look like a job post." },
  job_too_long: {
    kind: "banner",
    message: "This post is unusually long; we decoded the first part.",
  },
  duplicate: { kind: "ignore" },
  rate_limited: { kind: "banner", message: "Slow down a little. Try again in a minute." },
  quota_exceeded: { kind: "pass", headline: "quota" },
  plan_required: { kind: "pass", headline: "tailor" },
  free_paused: { kind: "paused" },
  service_paused: { kind: "banner", message: TROUBLE },
  model_error: { kind: "banner", message: TROUBLE },
  // Not in the DESIGN table: client or lookup problems.
  invalid_request: { kind: "banner", message: "That request didn't look right. Try again." },
  not_found: { kind: "banner", message: "We couldn't find that decode." },
};

const NETWORK: ErrorUi = {
  kind: "banner",
  message: "Couldn't reach tl;da. Check your connection and try again.",
};
const UNKNOWN: ErrorUi = { kind: "banner", message: "Something went wrong. Try again." };

export function errorUi(code: string): ErrorUi {
  const parsed = ErrorCodeSchema.safeParse(code);
  if (parsed.success) return MAP[parsed.data];
  return code === "network" ? NETWORK : UNKNOWN;
}

export interface ErrorInfo {
  code: string;
  message: string;
  resetsAt?: string;
  /** HTTP status when the error came from the API (tells the two `invalid_request` causes apart). */
  status?: number;
}

/** Normalizes ApiError, worker `send` rejections and anything else. */
export function errorInfo(e: unknown): ErrorInfo {
  if (e && typeof e === "object") {
    const o = e as { code?: unknown; message?: unknown; resetsAt?: unknown; status?: unknown };
    return {
      code: typeof o.code === "string" ? o.code : "unknown",
      message: typeof o.message === "string" ? o.message : "Unknown error",
      ...(typeof o.resetsAt === "string" ? { resetsAt: o.resetsAt } : {}),
      ...(typeof o.status === "number" ? { status: o.status } : {}),
    };
  }
  return { code: "unknown", message: String(e) };
}
