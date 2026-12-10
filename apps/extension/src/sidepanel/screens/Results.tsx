import { useMemo, useRef, useState } from "react";
import { createFocusReturn } from "../../lib/focus";
import { Button, HowWeCheckSheet, IconButton, StatusMenu, UpsellCard } from "../../ui";
import { CopyIcon } from "../../ui/icons";
import { copyText, progressOf, showUpsell } from "../../state/resultView";
import type { RowKey } from "../../state/resultView";
import { Banner } from "../parts/Shell";
import { ResultHeader } from "../parts/ResultHeader";
import { ResultRows } from "../parts/ResultRows";
import { UnlockStatsSheet } from "../parts/UnlockStatsSheet";
import { useTruncated } from "../parts/useTruncated";
import { VerdictStrip } from "../parts/VerdictStrip";
import { useActions, useApp } from "../useApp";

/** Footer progress: five segments and one line, e.g. "Reading the post · 1 of 5". */
function ProgressLine({ text, index, total }: { text: string; index: number; total: number }) {
  return (
    <div className="flex min-h-touch flex-col justify-center gap-1">
      <div role="status" className="flex items-center gap-2 font-ui text-sm font-semibold text-ink">
        <span aria-hidden="true" className="flex gap-1 max-[359px]:hidden">
          {Array.from({ length: total }, (_, i) => (
            <i
              key={i}
              className={`h-1 w-4 rounded-chip ${i < index ? "bg-ink" : "bg-rule"}`}
            />
          ))}
        </span>
        <span className="min-w-0 truncate">{text}</span>
      </div>
      <p className="font-ui text-xs text-graphite">About 5–8 seconds. Keep browsing.</p>
    </div>
  );
}

/**
 * Screens 5 and 6 in one layout: the verdict strip, then one gist line per section. While the
 * decode streams every slot is already at its final height and fills in as sections arrive, so
 * nothing moves. Rows open one at a time once the decode is done.
 */
export function Results() {
  const app = useActions();
  const v = useApp((s) => s.decode);
  const me = useApp((s) => s.me);
  const decoding = useApp((s) => s.decoding);
  const statusError = useApp((s) => s.statusError);
  const [sheet, setSheet] = useState(false);
  const [unlockSheet, setUnlockSheet] = useState(false);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState<RowKey | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // The sheets take focus when they open; closing one gives it back to the link that opened it.
  const sheetFocus = useMemo(() => createFocusReturn(), []);
  const company = v?.job?.company ?? v?.company ?? null;
  const title = v?.job?.title ?? v?.title ?? "";
  const headerText = `${title}${company ? ` · ${company}` : ""}`;
  const truncated = useTruncated(titleRef, headerText);
  if (!v) return null;

  const pass = me?.user.plan === "pass";
  const example = v.example;
  const streaming = decoding && !v.done;
  const firstGap = v.match?.gaps[0];
  const location = v.job?.location;

  // While streaming, an invisible chip of the same size holds the slot so the verdict text wraps
  // the same way before and after the decode finishes.
  const statusChip = example ? null : streaming ? (
    <div aria-hidden="true" className="invisible">
      <StatusMenu status="saved" onChange={() => undefined} disabled />
    </div>
  ) : (
    <StatusMenu
      status={v.status}
      updatedAt={v.statusUpdatedAt ?? undefined}
      onChange={(st) => void app.setStatus(st)}
    />
  );

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <ResultHeader
        title={headerText}
        titleRef={titleRef}
        mode={streaming ? "cancel" : "back"}
        onLeft={() => (streaming ? app.cancelDecode() : app.back())}
        action={
          streaming ? undefined : (
            <IconButton
              aria-label={copied ? "Summary copied" : "Copy summary"}
              onClick={() => {
                void navigator.clipboard?.writeText(copyText(v)).then(() => setCopied(true));
              }}
            >
              <CopyIcon width={20} height={20} />
            </IconButton>
          )
        }
      />
      <main className="flex flex-1 flex-col gap-3 py-4" aria-busy={streaming}>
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
        {truncated ? (
          <div>
            <p className="break-words font-ui text-sm font-semibold text-ink">
              {company ?? title}
            </p>
            <p className="font-ui text-xs text-graphite">
              {[company ? title : null, location].filter(Boolean).join(" · ")}
            </p>
          </div>
        ) : null}

        <VerdictStrip
          view={v}
          status={statusChip}
          onAddResume={example ? undefined : () => app.openResume(true)}
        />

        {sheet ? (
          <HowWeCheckSheet
            onClose={() => {
              setSheet(false);
              sheetFocus.restore();
            }}
          />
        ) : null}
        {unlockSheet && v.company_stats?.locked ? (
          <UnlockStatsSheet
            onClose={() => {
              setUnlockSheet(false);
              sheetFocus.restore();
            }}
          />
        ) : null}
        <ResultRows
          view={v}
          streaming={streaming}
          open={open}
          onOpen={setOpen}
          onHowWeCheck={() => {
            sheetFocus.remember();
            setSheet(true);
          }}
          onHowUnlockWorks={() => {
            sheetFocus.remember();
            setUnlockSheet(true);
          }}
          onGetPass={() => app.getPass("stats")}
        />

        {/* Free: the Pass upsell (screen 8). Pass: the same card opens Tailor (screen 7). Not for a long shot. */}
        {showUpsell(v) ? (
          <UpsellCard
            gap={firstGap}
            onAction={() => (pass ? void app.openTailor() : app.getPass("upsell"))}
          />
        ) : null}
      </main>
      {example ? null : (
        <footer className="sticky bottom-0 border-t border-rule bg-card py-3">
          {streaming ? (
            <ProgressLine {...progressOf(v)} />
          ) : (
            <div className="flex min-h-touch items-center gap-3">
              {v.status === "saved" ? (
                <Button className="flex-1" onClick={() => void app.setStatus("applied")}>
                  I applied
                </Button>
              ) : (
                statusChip
              )}
            </div>
          )}
        </footer>
      )}
    </div>
  );
}
