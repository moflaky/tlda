import { useEffect, useRef } from "react";
import { Button, Card } from "../../ui";
import { useActions, useApp } from "../useApp";

/**
 * "How it works" behind a locked company-stats card (SPEC 5.3, give-to-get): share one outcome in
 * the last 30 days and response rates unlock on the free plan. Escape closes.
 */
export function UnlockStatsSheet({ onClose }: { onClose: () => void }) {
  const app = useActions();
  const sharingOn = useApp((s) => s.me?.user.shareOutcomes ?? true);
  const saving = useApp((s) => s.sharing.saving);
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <Card
      role="dialog"
      aria-modal="false"
      aria-labelledby="unlock-stats-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <h2
        id="unlock-stats-title"
        ref={ref}
        tabIndex={-1}
        className="font-display text-md font-semibold text-ink focus-visible:outline-none focus-visible:shadow-focus"
      >
        How response rates unlock
      </h2>
      <p className="mt-2 font-ui text-sm text-ink-2">
        Response rates come from tl;da users who share how their applications went. Share one
        outcome, such as marking a job as applied, and you see them for the next 30 days. The Pass
        shows them always.
      </p>
      <p className="mt-2 font-ui text-sm text-ink-2">
        Only company-level counts are shared, never your name or resume.
      </p>
      {sharingOn ? null : (
        <p className="mt-2 font-ui text-sm font-semibold text-ink">
          Sharing is off, so marking a job as applied won&rsquo;t unlock anything.
        </p>
      )}
      <div className="mt-3 flex gap-2">
        {sharingOn ? null : (
          <Button
            variant="highlight"
            size="compact"
            loading={saving}
            onClick={() => void app.setShareOutcomes(true)}
          >
            Turn on sharing
          </Button>
        )}
        <Button variant="secondary" size="compact" onClick={onClose}>
          Got it
        </Button>
      </div>
    </Card>
  );
}
