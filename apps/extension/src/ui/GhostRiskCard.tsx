import type { GhostRisk, GhostSignal } from "@tlda/shared";
import { Card } from "./Card";
import { Chip, type ChipTone } from "./Chip";
import { cx, FOCUS } from "./cx";
import { BangIcon, CheckIcon, QuestionIcon, WarnIcon } from "./icons";

export const MAX_GHOST_ROWS = 4;

const LEVEL: Record<GhostRisk["level"], { label: string; tone: ChipTone; icon: JSX.Element }> = {
  low: { label: "Low ghost risk", tone: "match", icon: <CheckIcon width={12} height={12} /> },
  medium: {
    label: "Medium ghost risk",
    tone: "highlight",
    icon: <BangIcon width={12} height={12} />,
  },
  high: { label: "High ghost risk", tone: "flag", icon: <WarnIcon width={12} height={12} /> },
  unknown: {
    label: "Not enough info",
    tone: "outline",
    icon: <QuestionIcon width={12} height={12} />,
  },
};

/** Raising signals first (largest first), then lowering ones. */
export function orderSignals(signals: GhostSignal[]): GhostSignal[] {
  return [...signals].sort((a, b) => {
    const ra = a.points > 0 ? 0 : 1;
    const rb = b.points > 0 ? 0 : 1;
    return ra - rb || Math.abs(b.points) - Math.abs(a.points);
  });
}

export interface GhostRiskCardProps {
  ghost: GhostRisk;
  /** Used in the pending row: "Checking {company}'s careers page…". */
  company?: string | null;
  /** Opens the "How we check" explainer (see HowWeCheckSheet). */
  onHowWeCheck?: () => void;
}

export function GhostRiskCard({ ghost, company, onHowWeCheck }: GhostRiskCardProps) {
  const level = LEVEL[ghost.level];
  const pending = ghost.careers.status === "pending";
  const rows = orderSignals(ghost.signals).slice(0, pending ? MAX_GHOST_ROWS - 1 : MAX_GHOST_ROWS);
  const name = company ?? "the company";
  const empty = rows.length === 0 && !pending;
  return (
    <Card aria-labelledby="ghost-risk-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="ghost-risk-title" className="font-display text-md font-semibold text-ink">
          Is this job real?
        </h2>
        <Chip tone={level.tone}>
          {level.icon}
          {level.label}
        </Chip>
      </div>
      {rows.length > 0 || pending ? (
        <ul className="flex flex-col gap-3">
          {rows.map((s) => (
            <li key={s.key} className="flex items-start gap-2 font-ui text-sm text-ink-2">
              {s.points > 0 ? (
                <span className="font-bold text-flag-ink" role="img" aria-label="Raises risk">
                  {"▲"}
                </span>
              ) : (
                <span className="font-bold text-match-ink" role="img" aria-label="Lowers risk">
                  {"▼"}
                </span>
              )}
              <span>{s.detail}</span>
            </li>
          ))}
          {pending ? (
            <li className="flex items-center gap-2 font-ui text-sm text-graphite" role="status">
              <span
                aria-hidden="true"
                className="size-4 flex-none rounded-chip border-2 border-ink border-r-rule motion-safe:animate-spin"
              />
              <span>{`Checking ${name}’s careers page…`}</span>
            </li>
          ) : null}
        </ul>
      ) : null}
      {empty ? (
        <p className="font-ui text-sm text-ink-2">
          No post date, and this company&rsquo;s careers page isn&rsquo;t one we can check (yet).
          Nothing looks off in the wording.
        </p>
      ) : null}
      {onHowWeCheck ? (
        <button
          type="button"
          onClick={onHowWeCheck}
          className={cx(
            "inline-flex min-h-touch items-center self-start rounded-control font-ui text-xs font-semibold text-match",
            FOCUS,
          )}
        >
          How we check
        </button>
      ) : null}
    </Card>
  );
}
