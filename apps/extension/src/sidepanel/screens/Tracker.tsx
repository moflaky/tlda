import { useEffect, useMemo, useState } from "react";
import type { DecodeSummary } from "@tlda/shared";
import { Button, Header, IconButton, Skeleton, StatusMenu } from "../../ui";
import { cx, FOCUS } from "../../ui/cx";
import { FILTER_LABEL, groupRows, TRACKER_FILTERS } from "../../state/tracker";
import { FollowUps } from "../parts/FollowUps";
import { LockIcon } from "../../ui/icons";
import { Label } from "../parts/Shell";
import { TrashIcon } from "../parts/TrashIcon";
import { useActions, useApp } from "../useApp";

function GhostDot({ level }: { level: DecodeSummary["ghostLevel"] }) {
  if (level !== "high" && level !== "medium") return null;
  return (
    <span
      role="img"
      aria-label={level === "high" ? "High ghost risk" : "Medium ghost risk"}
      className={cx("size-3 flex-none rounded-chip", level === "high" ? "bg-flag" : "bg-highlight")}
    />
  );
}

function Row({ item }: { item: DecodeSummary }) {
  const app = useActions();
  const strong = item.score !== null && item.score >= 60;
  // Under 360px the status chip drops to its own line (indented past the score tile) so the title keeps the row.
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-rule bg-card p-3">
      <span
        aria-label={item.score === null ? "No fit score" : `Fit score ${item.score}`}
        role="img"
        className={cx(
          "inline-flex size-8 flex-none items-center justify-center rounded-control font-display text-md font-bold",
          strong ? "bg-match-soft text-match-ink" : "bg-rule text-ink-2",
        )}
      >
        {item.score ?? "—"}
      </span>
      <button
        type="button"
        onClick={() => void app.openDecode(item.id)}
        className={cx(
          "flex min-h-touch min-w-0 flex-1 flex-col items-start rounded-control text-left",
          FOCUS,
        )}
      >
        <span className="w-full truncate font-ui text-sm font-semibold text-ink">{item.title}</span>
        <span className="flex w-full items-center gap-2 font-ui text-xs text-graphite">
          <span className="truncate">{item.company ?? "Unknown company"}</span>
          <GhostDot level={item.ghostLevel} />
        </span>
      </button>
      <div className="max-[359px]:order-last max-[359px]:w-full max-[359px]:pl-touch">
        <StatusMenu
          status={item.status}
          updatedAt={item.statusUpdatedAt}
          onChange={(st) => void app.setItemStatus(item.id, st)}
        />
      </div>
      <IconButton
        aria-label={`Delete ${item.title}`}
        className="-mr-2 flex-none text-graphite"
        onClick={() => void app.deleteItem(item.id)}
      >
        <TrashIcon />
      </IconButton>
    </li>
  );
}

/** Screen 9: history list with filters, search and cursor paging. */
export function Tracker() {
  const app = useActions();
  const t = useApp((s) => s.tracker);
  const followUps = useApp((s) => s.followUps);
  const plan = useApp((s) => s.me?.user.plan);
  const { exporting, exportError } = useApp((s) => s.account);
  const [q, setQ] = useState(t.q);

  // Debounced search.
  useEffect(() => {
    if (q === t.q) return;
    const id = setTimeout(() => void app.loadTracker({ q }), 300);
    return () => clearTimeout(id);
  }, [q, t.q, app]);

  const dueIds = useMemo(() => new Set(followUps.map((f) => f.decodeId)), [followUps]);
  const groups = useMemo(() => groupRows(t.items, dueIds, new Date()), [t.items, dueIds]);
  const filtered = t.filter !== "all" || t.q.trim() !== "";

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Header
        variant="back"
        title="Tracker"
        backLabel="Back"
        onBack={() => app.back()}
        action={
          // CSV export is a Pass feature. Free sees the lock and the offer.
          plan === "pass" ? (
            <Button
              variant="ghost"
              size="compact"
              aria-label="Export CSV"
              loading={exporting}
              onClick={() => void app.exportCsv()}
            >
              Export
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="compact"
              aria-label="Export, a Pass feature"
              onClick={() => app.getPass("export")}
            >
              <LockIcon width={16} height={16} />
              Export
            </Button>
          )
        }
      />
      <main className="flex flex-1 flex-col gap-4 p-5">
        {exportError ? (
          <p role="alert" className="font-ui text-sm text-flag-ink">
            {exportError}
          </p>
        ) : null}
        <FollowUps />
        <input
          type="search"
          aria-label="Search jobs"
          placeholder="Search title or company"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-h-touch rounded-control border border-rule-strong bg-card px-3 font-ui text-sm text-ink focus-visible:outline-none focus-visible:shadow-focus"
        />
        <div role="group" aria-label="Filter" className="flex flex-wrap gap-2">
          {TRACKER_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={t.filter === f}
              onClick={() => void app.loadTracker({ filter: f })}
              className={cx(
                "min-h-touch rounded-chip border px-3 font-ui text-xs font-semibold",
                t.filter === f
                  ? "border-ink bg-ink text-card"
                  : "border-rule-strong bg-card text-ink",
                FOCUS,
              )}
            >
              {FILTER_LABEL[f]}
            </button>
          ))}
        </div>

        {t.error ? (
          <p role="alert" className="font-ui text-sm text-flag-ink">
            {t.error}
          </p>
        ) : null}

        {t.loading || !t.loaded ? (
          <Skeleton lines={5} />
        ) : t.items.length === 0 ? (
          <p className="rounded-card border border-rule bg-card p-4 font-ui text-sm text-ink-2">
            {filtered
              ? "No results. Try a different filter or search."
              : "Nothing here yet. Decode a job to start your tracker."}
          </p>
        ) : (
          groups.map((g) => (
            <section key={g.heading} className="flex flex-col gap-2" aria-label={g.heading}>
              <Label>{g.heading}</Label>
              <ul className="flex flex-col gap-2">
                {g.items.map((i) => (
                  <Row key={i.id} item={i} />
                ))}
              </ul>
            </section>
          ))
        )}

        {t.nextCursor ? (
          <Button variant="secondary" loading={t.loadingMore} onClick={() => void app.loadMore()}>
            {t.loadingMore ? "Loading more…" : "Load more"}
          </Button>
        ) : null}

        {plan !== "pass" ? (
          <p className="font-ui text-xs text-graphite">
            Free plan keeps 50 jobs; anything you applied to is kept for good.
          </p>
        ) : null}
      </main>
    </div>
  );
}
