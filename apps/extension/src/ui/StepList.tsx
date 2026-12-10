import { cx } from "./cx";
import { CheckIcon, SpinnerIcon } from "./icons";

export type StepState = "done" | "active" | "pending";
export interface Step {
  label: string;
  state: StepState;
}

export const DECODE_STEP_LABELS = [
  "Pulled the job description",
  "Checking the company’s careers page",
  "Separated must-haves from nice-to-haves",
  "Checking against your resume",
  "Looking for red flags",
] as const;

const SR: Record<StepState, string> = { done: "Done", active: "In progress", pending: "Waiting" };

/** Done: blue check. Active: ink spinner ring + bold label. Pending: empty circle, graphite text. */
export function StepList({ steps }: { steps: Step[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {steps.map((s) => (
        <li
          key={s.label}
          aria-current={s.state === "active" ? "step" : undefined}
          className={cx(
            "flex items-center gap-3 font-ui text-md",
            s.state === "pending" ? "text-graphite" : "text-ink",
            s.state === "active" && "font-bold",
          )}
        >
          <span className="inline-flex size-5 items-center justify-center" aria-hidden="true">
            {s.state === "done" ? (
              <span className="text-match">
                <CheckIcon width={18} height={18} />
              </span>
            ) : s.state === "active" ? (
              <span className="text-ink">
                <SpinnerIcon width={18} height={18} />
              </span>
            ) : (
              <span className="size-5 rounded-chip border-2 border-rule-strong" />
            )}
          </span>
          <span>
            {s.label}
            <span className="sr-only"> ({SR[s.state]})</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
