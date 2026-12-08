import { useState } from "react";
import {
  Button,
  Card,
  CompanyStatsCard,
  FlagsCard,
  GhostRiskCard,
  Header,
  HowWeCheckSheet,
  IconButton,
  RequirementsCard,
  SalaryCard,
  ScoreCard,
  ScoreRing,
  Skeleton,
  StatusMenu,
  UpsellCard,
} from "../../ui";
import { CopyIcon } from "../../ui/icons";
import type { DecodeView } from "../../state/decodeView";
import { Banner } from "../parts/Shell";
import { UnlockStatsSheet } from "../parts/UnlockStatsSheet";
import { useActions, useApp } from "../useApp";

function summaryText(v: DecodeView): string {
  const head = `${v.title}${v.company ? ` · ${v.company}` : ""}`;
  const lines = [head];
  if (v.match) lines.push(`Fit ${v.match.score}/100: ${v.match.verdict}`);
  if (v.ghost) lines.push(`Ghost risk: ${v.ghost.level}`);
  for (const b of v.summary ?? []) lines.push(`- ${b}`);
  return lines.join("\n");
}

/** Screen 6, verdict first. Sections that haven't arrived yet render as skeletons. */
export function Results() {
  const app = useActions();
  const v = useApp((s) => s.decode);
  const me = useApp((s) => s.me);
  const statusError = useApp((s) => s.statusError);
  const [sheet, setSheet] = useState(false);
  const [unlockSheet, setUnlockSheet] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!v) return null;

  const company = v.job?.company ?? v.company;
  const title = v.job?.title ?? v.title;
  const pass = me?.user.plan === "pass";
  const example = v.example;
  const matchPending = v.hasResume && !v.match && !v.done;
  const firstGap = v.match?.gaps[0];

  const statusChip = example ? null : (
    <StatusMenu
      status={v.status}
      updatedAt={v.statusUpdatedAt ?? undefined}
      onChange={(st) => void app.setStatus(st)}
    />
  );

  return (
    <div className="mx-auto flex min-h-screen max-w-panel flex-col bg-paper">
      <Header
        variant="back"
        title={`${title}${company ? ` · ${company}` : ""}`}
        backLabel="Back to job"
        onBack={() => app.back()}
        action={
          <IconButton
            aria-label={copied ? "Summary copied" : "Copy summary"}
            onClick={() => {
              void navigator.clipboard?.writeText(summaryText(v)).then(() => setCopied(true));
            }}
          >
            <CopyIcon width={20} height={20} />
          </IconButton>
        }
      />
      <main className="flex flex-1 flex-col gap-4 p-5">
        {example ? (
          <Banner
            message="Example decode. Sign in to decode your own jobs."
            onDismiss={() => app.back("welcome")}
          />
        ) : null}
        {statusError ? (
          <p role="alert" className="font-ui text-sm text-flag-ink">
            {statusError}
          </p>
        ) : null}

        {matchPending ? (
          <Card className="flex items-center gap-4">
            <ScoreRing score={null} size={96} />
            <p className="font-ui text-sm text-ink-2">Checking against your resume…</p>
          </Card>
        ) : (
          <ScoreCard
            match={v.match}
            status={statusChip}
            onAddResume={example ? undefined : () => app.openResume(true)}
          />
        )}
        {matchPending ? statusChip : null}

        {sheet ? <HowWeCheckSheet onClose={() => setSheet(false)} /> : null}
        {v.ghost ? (
          <GhostRiskCard ghost={v.ghost} company={company} onHowWeCheck={() => setSheet(true)} />
        ) : (
          <Skeleton lines={3} />
        )}

        {unlockSheet && v.company_stats?.locked ? (
          <UnlockStatsSheet onClose={() => setUnlockSheet(false)} />
        ) : null}
        {v.company_stats ? (
          <CompanyStatsCard
            stats={v.company_stats}
            company={company ?? undefined}
            onHowItWorks={() => setUnlockSheet(true)}
            onGetPass={() => app.getPass("stats")}
          />
        ) : !v.done ? (
          <Skeleton lines={2} />
        ) : null}

        {v.summary ? (
          <Card aria-labelledby="plain-title">
            <h2 id="plain-title" className="font-display text-md font-semibold text-ink">
              In plain English
            </h2>
            <ul className="mt-2 flex list-disc flex-col gap-2 pl-4 font-ui text-sm text-ink-2">
              {v.summary.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </Card>
        ) : (
          <Skeleton lines={3} />
        )}

        {v.requirements ? (
          <RequirementsCard requirements={v.requirements} matches={v.match?.requirements} />
        ) : (
          <Skeleton lines={4} />
        )}
        {v.flags ? <FlagsCard flags={v.flags} /> : <Skeleton lines={3} />}
        {v.salary ? <SalaryCard salary={v.salary} /> : <Skeleton lines={2} />}

        {/* Free: the Pass upsell (screen 8). Pass: the same card opens Tailor (screen 7). */}
        {!example ? (
          <UpsellCard
            gap={firstGap}
            onAction={() => (pass ? void app.openTailor() : app.getPass("upsell"))}
          />
        ) : null}
      </main>
      {example ? null : (
        <footer className="sticky bottom-0 flex items-center gap-3 border-t border-rule bg-card p-4">
          {v.status === "saved" ? (
            <Button className="flex-1" onClick={() => void app.setStatus("applied")}>
              I applied
            </Button>
          ) : (
            statusChip
          )}
        </footer>
      )}
    </div>
  );
}
