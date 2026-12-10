import { useState, type ReactNode } from "react";
import { ArrivalTracker } from "../../lib/motion";
import type { DecodeView } from "../../state/decodeView";
import { ghostCell, isBadCombo, salaryCell, verdictDetail } from "../../state/resultView";
import { Button, Chip, ScoreRing } from "../../ui";
import { cx } from "../../ui/cx";
import { BangIcon, CheckIcon, QuestionIcon, WarnIcon } from "../../ui/icons";

const GHOST_ICON = {
  low: <CheckIcon width={12} height={12} />,
  medium: <BangIcon width={12} height={12} />,
  high: <WarnIcon width={12} height={12} />,
  unknown: <QuestionIcon width={12} height={12} />,
};

function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-2 py-3 text-center max-[359px]:px-1 border-l border-rule first:border-l-0">
      {children}
      <span className="font-mono text-xs font-medium uppercase text-graphite">{label}</span>
    </div>
  );
}

const Bar = ({ className }: { className: string }) => (
  <div
    aria-hidden="true"
    className={cx("rounded-control bg-skeleton motion-safe:animate-pulse", className)}
  />
);

export interface VerdictStripProps {
  view: DecodeView;
  /** The StatusMenu chip; absent on the example decode. */
  status: ReactNode;
  onAddResume?: () => void;
}

/**
 * The part of the result that has to be readable at a glance: fit, ghost level, salary, then one
 * line saying what to do. Every slot has its final height from the first paint.
 */
export function VerdictStrip({ view, status, onAddResume }: VerdictStripProps) {
  const ghost = ghostCell(view);
  const salary = salaryCell(view);
  const matchPending = view.hasResume && !view.match && !view.done;
  const detail = verdictDetail(view);
  const bad = isBadCombo(view);
  // Pieces that arrive while this is on screen fade in (the ring draws its arc); cache hits do not.
  const [arrivals] = useState(() => new ArrivalTracker());
  arrivals.beginPass();
  // A cache hit (analysis or match) arrives in a burst and shows as it is: no fade, no ring draw.
  const ringIn = arrivals.track("ring", view.match !== null) && view.cached?.match !== true;
  const ghostIn = arrivals.track("ghost", ghost !== null) && view.cached?.analysis !== true;
  const salaryIn = arrivals.track("salary", salary !== null) && view.cached?.analysis !== true;
  const verdictIn = arrivals.track("verdict", view.match !== null) && view.cached?.match !== true;
  const delay = (key: string, on: boolean) =>
    on ? { animationDelay: `${arrivals.delay(key)}ms` } : undefined;

  return (
    <section
      aria-label="Verdict"
      className="overflow-hidden rounded-card border border-rule-strong bg-card"
    >
      <div className="grid grid-cols-3 border-b border-rule">
        <Cell label="Fit">
          <div className={cx("flex", ringIn && "tl-ring-in")}>
            <ScoreRing
              size={64}
              score={view.match?.score ?? null}
              placeholder={view.hasResume ? "··" : "—"}
              nullLabel={view.hasResume ? "Fit score pending" : "No fit score. Add a resume"}
            />
          </div>
        </Cell>
        <Cell label="Ghost risk">
          {ghost ? (
            <span
              className={cx("inline-flex max-w-full", ghostIn && "tl-arrive")}
              style={delay("ghost", ghostIn)}
            >
              <Chip tone={ghost.tone} className="max-[359px]:px-1">
                {ghost.label === "Checking…" ? null : GHOST_ICON[view.ghost?.level ?? "unknown"]}
                {ghost.label}
              </Chip>
            </span>
          ) : (
            <Bar className="h-6 w-8" />
          )}
        </Cell>
        <Cell label={salary?.caption ?? "Salary"}>
          {salary ? (
            <span
              style={delay("salary", salaryIn)}
              className={cx(
                "break-words font-display text-md font-bold",
                salary.value === "Not listed" ? "text-graphite" : "text-ink",
                salaryIn && "tl-arrive",
              )}
            >
              {salary.value}
            </span>
          ) : (
            <Bar className="h-5 w-8" />
          )}
        </Cell>
      </div>
      <div
        className={cx(
          "flex min-h-touch items-center justify-between gap-3 px-4 py-3",
          bad && "bg-flag-soft",
        )}
      >
        {/* The text and its three-line (five on narrow panels) spacer share one grid cell, so the band is at least three
            lines tall from the first paint and does not grow when the verdict lands. */}
        <div className="grid min-w-0 flex-1">
          <p
            aria-hidden="true"
            className="invisible col-start-1 row-start-1 font-display text-md font-semibold"
          >
            &nbsp;
            <br />
            &nbsp;
            <br />
            &nbsp;
            {/* Narrow panels wrap the verdict onto up to five lines. */}
            <span className="hidden max-[359px]:block">
              &nbsp;
              <br />
              &nbsp;
            </span>
          </p>
          <div className="col-start-1 row-start-1 flex min-w-0 flex-col justify-center">
            {view.match ? (
              <p
                style={delay("verdict", verdictIn)}
                className={cx(
                  "min-w-0 font-display text-md font-semibold text-ink",
                  verdictIn && "tl-arrive",
                )}
              >
                <span className="hl-mark">{view.match.verdict}</span>
                {detail ? ` ${detail}` : null}
              </p>
            ) : matchPending ? (
              <div role="status" aria-label="Checking against your resume" className="flex-1">
                <Bar className="mb-2 h-3 w-full" />
                <Bar className="h-3 w-3/4" />
              </div>
            ) : (
              <div className="flex min-w-0 flex-col items-start gap-1">
                <p className="font-display text-md font-semibold text-ink">
                  {view.hasResume
                    ? "No fit score this time."
                    : "Add your resume to get a fit score"}
                </p>
                {!view.hasResume && onAddResume ? (
                  <Button variant="secondary" size="compact" onClick={onAddResume}>
                    Add resume
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        </div>
        {status}
      </div>
    </section>
  );
}
