import { useEffect, useRef, useState } from "react";
import { Button, IconButton } from "./Button";
import { CloseIcon } from "./icons";

export const TOAST_AUTO_DISMISS_MS = 8000;

export interface ApplyToastProps {
  company: string;
  /** First toast ever: adds the "shared anonymously" line. */
  firstTime?: boolean;
  /** "Yes, I applied": the host records status `applied`. The toast then shows its confirmation. */
  onYes: () => void;
  /** "Not yet", or the auto-dismiss timer fired in either phase. */
  onDismiss: () => void;
  /** Start in the confirmation phase (gallery, tests). */
  initialPhase?: "ask" | "saved";
  /** Defaults to 8 s. Pauses while the pointer or keyboard focus is inside the toast. */
  autoDismissMs?: number;
}

/**
 * 320px ink card for the bottom-right, above the pill. Never takes focus on its own and never
 * blocks the page: it is a polite live region, not a dialog. Only utility classes with token
 * values, so it renders the same inside a Shadow root once `adoptUiStyles` has run.
 */
export function ApplyToast({
  company,
  firstTime = false,
  onYes,
  onDismiss,
  initialPhase = "ask",
  autoDismissMs = TOAST_AUTO_DISMISS_MS,
}: ApplyToastProps) {
  const [phase, setPhase] = useState<"ask" | "saved">(initialPhase);
  const [paused, setPaused] = useState(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => dismiss.current(), autoDismissMs);
    return () => clearTimeout(t);
  }, [phase, paused, autoDismissMs]);

  const shared = firstTime ? (
    <p className="font-ui text-xs text-rule-strong">
      First time only: your outcome is shared anonymously to show response rates. Change in
      Settings.
    </p>
  ) : null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-phase={phase}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      style={{ width: "320px", maxWidth: "calc(100vw - 2 * var(--tl-space-6))" }}
      className="box-border flex flex-col gap-3 rounded-card bg-ink p-4 font-ui text-card shadow-pill"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-5 flex-none items-center justify-center rounded-control bg-highlight font-display text-md font-bold text-ink"
        >
          ;
        </span>
        <p className="m-0 flex-1 font-display text-md font-semibold">
          {phase === "ask" ? `Applied to ${company}?` : "Saved to your tracker ✓"}
        </p>
        <IconButton
          aria-label="Close"
          className="-my-3 -mr-3 flex-none text-rule-strong hover:bg-ink-2 hover:text-card"
          onClick={onDismiss}
        >
          <CloseIcon width={16} height={16} />
        </IconButton>
      </div>
      {phase === "ask" ? (
        <>
          <p className="m-0 font-ui text-sm text-rule-strong">
            We&rsquo;ll add it to your tracker and check in next week.
          </p>
          <div className="flex gap-2">
            <Button
              variant="highlight"
              size="compact"
              className="flex-1"
              onClick={() => {
                onYes();
                // The focused button unmounts without a blur event, so unpause here or the
                // "Saved" card would never auto-dismiss.
                setPaused(false);
                setPhase("saved");
              }}
            >
              Yes, I applied
            </Button>
            <Button variant="inverse" size="compact" onClick={onDismiss}>
              Not yet
            </Button>
          </div>
        </>
      ) : (
        <p className="m-0 font-ui text-sm text-rule-strong">We&rsquo;ll check in next week.</p>
      )}
      {shared}
    </div>
  );
}
