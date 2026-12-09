import type { GhostRisk, ResumeMatch } from "@tlda/shared";
import { useState } from "react";
import type { CompanyStats } from "@tlda/shared";
import type { DecodeView } from "../../state/decodeView";
import {
  Button,
  FlagChip,
  formatSalary,
  orderSignals,
  RequirementRow,
  statsState,
} from "../../ui";
import { cx, FOCUS } from "../../ui/cx";

/** What the opened pane of each gist row shows. They keep the old card content, minus the card chrome. */

const TOP_REQUIREMENTS = 5;
const MET_RANK: Record<ResumeMatch["requirements"][number]["met"], number> = {
  no: 0,
  partial: 1,
  yes: 2,
};

/** Musts first, then gaps before partial before met. Without a resume the post's own order stays. */
export function sortRequirements(
  reqs: NonNullable<DecodeView["requirements"]>,
  matches: ResumeMatch["requirements"] | undefined,
): NonNullable<DecodeView["requirements"]> {
  const rank = (id: string) => {
    const met = matches?.find((m) => m.id === id)?.met;
    return met ? MET_RANK[met] : 3;
  };
  return reqs
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        Number(b.r.kind === "must") - Number(a.r.kind === "must") ||
        rank(a.r.id) - rank(b.r.id) ||
        a.i - b.i,
    )
    .map((x) => x.r);
}

export function RequirementsPane({ view }: { view: DecodeView }) {
  const [all, setAll] = useState(false);
  const sorted = sortRequirements(view.requirements ?? [], view.match?.requirements);
  const shown = all ? sorted : sorted.slice(0, TOP_REQUIREMENTS);
  return (
    <>
      <ul className="flex flex-col">
        {shown.map((r) => (
          <RequirementRow
            key={r.id}
            requirement={r}
            met={view.match?.requirements.find((m) => m.id === r.id)?.met}
          />
        ))}
      </ul>
      {!all && sorted.length > TOP_REQUIREMENTS ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className={cx(
            "inline-flex min-h-touch items-center rounded-control font-ui text-sm font-semibold text-match",
            FOCUS,
          )}
        >
          {`Show all ${sorted.length}`}
        </button>
      ) : null}
    </>
  );
}

export function FlagsPane({ flags }: { flags: NonNullable<DecodeView["flags"]> }) {
  return (
    <ul className="flex flex-col">
      {flags.map((f) => (
        <FlagChip key={f.phrase} flag={f} />
      ))}
    </ul>
  );
}

export function SalaryPane({ salary }: { salary: NonNullable<DecodeView["salary"]> }) {
  const hasRange = salary.low !== null || salary.high !== null;
  return (
    <div className="flex flex-col gap-1">
      {hasRange ? (
        <p className="font-mono text-xl font-semibold text-ink">{formatSalary(salary)}</p>
      ) : null}
      {salary.note ? <p className="font-ui text-sm text-ink-2">{salary.note}</p> : null}
    </div>
  );
}

function Figure({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="flex flex-col">
      <span className="font-mono text-xl font-semibold text-ink">{value ?? "—"}</span>
      <span className="font-ui text-xs text-graphite">{label}</span>
    </div>
  );
}

export function CompanyPane({
  stats,
  name,
  onHowItWorks,
  onGetPass,
}: {
  stats: CompanyStats;
  name: string;
  onHowItWorks: () => void;
  onGetPass: () => void;
}) {
  const state = statsState(stats);
  if (state === "below_threshold") {
    // Counts below CROWD.minReports are withheld by the API, so none are shown here.
    return (
      <p className="font-ui text-sm text-ink-2">
        Not enough tl;da data yet. <b className="text-ink">Mark when you apply</b> to help the next
        person.
      </p>
    );
  }
  if (state === "locked") {
    return (
      <div className="flex flex-col gap-3">
        <p className="font-ui text-sm text-ink-2">
          {stats.applied > 0 ? `${stats.applied} tl;da users reported on ${name}. ` : ""}
          <b className="text-ink">Share one outcome to unlock response rates</b>, or get the Pass.
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" size="compact" className="flex-1" onClick={onHowItWorks}>
            How it works
          </Button>
          <Button variant="highlight" size="compact" className="flex-1" onClick={onGetPass}>
            Get the Pass
          </Button>
        </div>
      </div>
    );
  }
  const rate = stats.responseRate === null ? null : Math.round(stats.responseRate * 100);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <Figure value={stats.applied} label="applied" />
        <Figure value={stats.heardBack} label="heard back" />
        <Figure value={stats.interviews} label="interviews" />
      </div>
      <div
        role="progressbar"
        aria-label="Response rate"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rate ?? 0}
        aria-valuetext={rate === null ? "Unknown" : `${rate}% heard back`}
        className="h-2 overflow-hidden rounded-chip bg-rule"
      >
        <div className="h-2 rounded-chip bg-match" style={{ width: `${rate ?? 0}%` }} />
      </div>
      <p className="font-ui text-xs text-graphite">
        {rate === null
          ? `From ${stats.applied} tl;da users, last 6 months`
          : `${rate}% response rate · from ${stats.applied} tl;da users, last 6 months`}
      </p>
    </div>
  );
}

export function GhostPane({
  ghost,
  company,
  onHowWeCheck,
}: {
  ghost: GhostRisk;
  company: string | null;
  onHowWeCheck: () => void;
}) {
  const pending = ghost.careers.status === "pending";
  const rows = orderSignals(ghost.signals);
  return (
    <div className="flex flex-col gap-2">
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
            <span>{`Checking ${company ?? "the company"}’s careers page…`}</span>
          </li>
        ) : null}
      </ul>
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
    </div>
  );
}
