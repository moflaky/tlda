import { CROWD, type CompanyStats } from "@tlda/shared";
import { Button } from "./Button";
import { Card } from "./Card";
import { cx } from "./cx";
import { LockIcon } from "./icons";

export type CompanyStatsState = "numbers" | "below_threshold" | "locked";

export function statsState(stats: CompanyStats): CompanyStatsState {
  if (stats.locked) return "locked";
  if (stats.belowThreshold) return "below_threshold";
  return "numbers";
}

export interface CompanyStatsCardProps {
  stats: CompanyStats;
  /** Shown in the title; falls back to stats.companyName. */
  company?: string;
  /** Locked state: opens the "How it works" explainer. */
  onHowItWorks?: () => void;
  /** Locked state: opens the Pass screen. */
  onGetPass?: () => void;
}

function Figure({ value, label, muted }: { value: number | null; label: string; muted?: boolean }) {
  return (
    <div className="flex flex-col">
      <span className={cx("font-mono text-xl font-semibold", muted ? "text-graphite" : "text-ink")}>
        {value ?? "—"}
      </span>
      <span className="font-ui text-xs text-graphite">{label}</span>
    </div>
  );
}

function Bar({ pct, fill }: { pct: number; fill: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-chip bg-rule">
      <div className={cx("h-2 rounded-chip", fill)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function CompanyStatsCard({
  stats,
  company,
  onHowItWorks,
  onGetPass,
}: CompanyStatsCardProps) {
  const name = company ?? stats.companyName;
  const state = statsState(stats);
  const rate = stats.responseRate === null ? null : Math.round(stats.responseRate * 100);
  const reports = Math.min(stats.applied, CROWD.minReports);
  return (
    <Card aria-labelledby="company-stats-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="company-stats-title" className="font-display text-md font-semibold text-ink">
          {`Will ${name} answer?`}
        </h2>
        {state === "locked" ? (
          <span role="img" aria-label="Locked" className="text-graphite">
            <LockIcon width={16} height={16} />
          </span>
        ) : null}
      </div>

      {state === "below_threshold" ? (
        <>
          <p className="font-ui text-sm text-ink-2">
            Not enough tl;da data yet ({stats.applied} report{stats.applied === 1 ? "" : "s"}).{" "}
            <b className="text-ink">Mark when you apply</b> to help the next person.
          </p>
          <Bar pct={Math.round((reports / CROWD.minReports) * 100)} fill="bg-rule-strong" />
          <p className="font-ui text-xs text-graphite">{`${reports} of ${CROWD.minReports} reports needed`}</p>
        </>
      ) : (
        <>
          <div
            className="grid grid-cols-3 gap-2 text-center"
            aria-hidden={state === "locked" || undefined}
          >
            <Figure
              value={state === "locked" ? null : stats.applied}
              label="applied"
              muted={state === "locked"}
            />
            <Figure
              value={state === "locked" ? null : stats.heardBack}
              label="heard back"
              muted={state === "locked"}
            />
            <Figure
              value={state === "locked" ? null : stats.interviews}
              label="interviews"
              muted={state === "locked"}
            />
          </div>
          {state === "numbers" ? (
            <>
              <div
                role="progressbar"
                aria-label="Response rate"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={rate ?? 0}
                aria-valuetext={rate === null ? "Unknown" : `${rate}% heard back`}
              >
                <Bar pct={rate ?? 0} fill="bg-match" />
              </div>
              <p className="font-ui text-xs text-graphite">
                {rate === null
                  ? `From ${stats.applied} tl;da users, last 6 months`
                  : `${rate}% response rate · from ${stats.applied} tl;da users, last 6 months`}
              </p>
            </>
          ) : (
            <>
              <p className="font-ui text-sm text-ink-2">
                {stats.applied > 0 ? `${stats.applied} tl;da users reported on ${name}. ` : ""}
                <b className="text-ink">Share one outcome to unlock response rates</b>, or get the
                Pass.
              </p>
              <div className="flex gap-2">
                {onHowItWorks ? (
                  <Button
                    variant="secondary"
                    size="compact"
                    className="flex-1"
                    onClick={onHowItWorks}
                  >
                    How it works
                  </Button>
                ) : null}
                {onGetPass ? (
                  <Button variant="highlight" size="compact" className="flex-1" onClick={onGetPass}>
                    Get the Pass
                  </Button>
                ) : null}
              </div>
            </>
          )}
        </>
      )}
    </Card>
  );
}
