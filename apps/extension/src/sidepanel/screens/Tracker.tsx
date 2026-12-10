import { useEffect, useMemo, useState } from "react";
import { Button, Header, IconButton, PopMenu, Skeleton } from "../../ui";
import { cx, FOCUS } from "../../ui/cx";
import { DownloadIcon, FilterIcon, LockIcon, SearchIcon, SpinnerIcon } from "../../ui/icons";
import {
  EXTRA_FILTERS,
  EXTRA_LABEL,
  groupRows,
  hasFilters,
  STAGE_LABEL,
  STAGES,
  toggleExtra,
  withStage,
  type TrackerFilters,
} from "../../state/tracker";
import { TrackerRow } from "../parts/TrackerRow";
import { useActions, useApp } from "../useApp";

/** Pipeline summary: counts per stage, and the stage filter. */
function Pipeline({
  filters,
  counts,
  onPick,
}: {
  filters: TrackerFilters;
  counts: Record<(typeof STAGES)[number], number> | null;
  onPick: (stage: (typeof STAGES)[number]) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Filter by stage"
      className="grid grid-cols-4 overflow-hidden rounded-card border border-rule bg-card"
    >
      {STAGES.map((stage) => {
        const on = filters.stage === stage;
        const n = counts ? String(counts[stage]) : "–";
        return (
          <button
            key={stage}
            type="button"
            aria-pressed={on}
            aria-label={`${STAGE_LABEL[stage]}: ${n}`}
            onClick={() => onPick(stage)}
            className={cx(
              // Label first in the DOM (the visible text then matches the accessible name "Saved: 1"); the number is shown above it.
              "relative flex min-h-[56px] min-w-0 flex-col-reverse items-start justify-center gap-1 border-r border-rule px-2 py-2 text-left last:border-r-0",
              "focus-visible:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-match",
              on
                ? "bg-highlight-soft after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t-[3px] after:bg-highlight"
                : "hover:bg-paper",
            )}
          >
            <span
              aria-hidden="true"
              className={cx(
                "whitespace-nowrap font-ui text-xs",
                // The selected stage is also bolder and darker (not only the pale yellow fill).
                on ? "font-bold text-ink" : "font-semibold text-graphite",
              )}
            >
              {STAGE_LABEL[stage]}
            </span>
            {/* A space between the two, so the visible text reads "Saved 1" like the name "Saved: 1". */}
            {" "}
            <span
              aria-hidden="true"
              className="font-display text-xl font-bold leading-none text-ink"
            >
              {n}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Screen 9: the tracker. Pipeline summary, search + filters, grouped rows. */
export function Tracker() {
  const app = useActions();
  const t = useApp((s) => s.tracker);
  const followUps = useApp((s) => s.followUps);
  const plan = useApp((s) => s.me?.user.plan);
  const { exporting, exportError } = useApp((s) => s.account);
  const [q, setQ] = useState(t.q);
  // One clock per render: every row's "Today" and the group headings agree.
  const now = useMemo(() => new Date(), [t.items]);

  // Debounced search.
  useEffect(() => {
    if (q === t.q) return;
    const id = setTimeout(() => void app.loadTracker({ q }), 300);
    return () => clearTimeout(id);
  }, [q, t.q, app]);

  const dueIds = useMemo(() => new Set(followUps.map((f) => f.decodeId)), [followUps]);
  const groups = useMemo(() => groupRows(t.items, dueIds, now), [t.items, dueIds, now]);
  const filters: TrackerFilters = { stage: t.stage, extras: t.extras, q: t.q };
  const filtered = hasFilters(filters);
  const total = t.counts?.all ?? (t.loaded && !filtered ? t.items.length : null);
  const showTools = t.loaded && (filtered || (total ?? t.items.length) > 0 || q !== "");
  const apply = (next: TrackerFilters) =>
    void app.loadTracker({ stage: next.stage, extras: [...next.extras] });

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Header
        variant="back"
        title={
          <>
            Tracker
            {total !== null ? (
              <span className="ml-2 font-mono text-xs font-medium text-graphite">{total}</span>
            ) : null}
          </>
        }
        backLabel="Back"
        onBack={() => app.back()}
        action={
          // CSV export is a Pass feature. Free sees the lock and the offer.
          plan === "pass" ? (
            <IconButton
              aria-label="Export CSV"
              title="Export CSV"
              disabled={exporting}
              aria-busy={exporting || undefined}
              onClick={() => void app.exportCsv()}
            >
              {exporting ? <SpinnerIcon /> : <DownloadIcon width={20} height={20} />}
            </IconButton>
          ) : (
            <IconButton
              aria-label="Export, a Pass feature"
              title="Export is a Pass feature"
              onClick={() => app.getPass("export")}
            >
              <LockIcon width={20} height={20} />
            </IconButton>
          )
        }
      />
      <main className="flex flex-1 flex-col gap-3 p-5 max-[359px]:px-4">
        {exportError ? (
          <p role="alert" className="font-ui text-sm text-flag-ink">
            {exportError}
          </p>
        ) : null}

        {showTools ? (
          <>
            <Pipeline
              filters={filters}
              counts={t.counts}
              onPick={(stage) => apply(withStage(filters, stage))}
            />
            <div className="flex items-center gap-2">
              <label className="relative min-w-0 flex-1">
                <SearchIcon
                  width={16}
                  height={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-graphite"
                />
                <input
                  type="search"
                  aria-label="Search jobs"
                  placeholder="Search jobs"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="min-h-touch w-full rounded-control border border-graphite bg-card pl-8 pr-3 font-ui text-sm text-ink placeholder:text-graphite focus-visible:outline-none focus-visible:shadow-focus"
                />
              </label>
              <PopMenu
                className="flex-none"
                label="Filters"
                heading="Show only"
                items={EXTRA_FILTERS.map((f) => ({
                  key: f,
                  label: EXTRA_LABEL[f],
                  checked: t.extras.includes(f),
                  onSelect: () => apply(toggleExtra(filters, f)),
                }))}
                trigger={(p) => (
                  <button
                    {...p}
                    type="button"
                    aria-label={t.extras.length ? `Filter, ${t.extras.length} on` : "Filter"}
                    className={cx(
                      "inline-flex min-h-touch items-center gap-2 rounded-control border border-rule bg-card px-3 font-ui text-sm font-semibold text-ink",
                      FOCUS,
                    )}
                  >
                    <FilterIcon />
                    Filter
                    {t.extras.length ? " " : null}
                    {t.extras.length ? (
                      <span
                        aria-hidden="true"
                        className="min-w-[18px] rounded-chip bg-ink px-1 text-center text-xs font-bold leading-[18px] text-card"
                      >
                        {t.extras.length}
                      </span>
                    ) : null}
                  </button>
                )}
              />
            </div>
            {t.extras.length ? (
              <ul aria-label="Active filters" className="m-0 flex list-none flex-wrap gap-2 p-0">
                {t.extras.map((f) => (
                  <li
                    key={f}
                    className="inline-flex h-[26px] items-center gap-1 rounded-chip border border-rule-strong bg-card pl-3 font-ui text-xs font-semibold text-ink-2"
                  >
                    {EXTRA_LABEL[f]}
                    <button
                      type="button"
                      aria-label={`Remove filter ${EXTRA_LABEL[f]}`}
                      onClick={() => apply(toggleExtra(filters, f))}
                      className={cx(
                        "relative mr-1 inline-flex size-5 items-center justify-center rounded-chip text-graphite",
                        "before:absolute before:-inset-3",
                        FOCUS,
                      )}
                    >
                      <span aria-hidden="true">{"×"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}

        {t.error ? (
          <p role="alert" className="font-ui text-sm text-flag-ink">
            {t.error}
          </p>
        ) : null}

        {t.loading || !t.loaded ? (
          <Skeleton lines={5} />
        ) : t.items.length === 0 ? (
          filtered ? (
            <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
              <p className="m-0 font-ui text-sm text-ink-2">
                {t.q.trim() ? `Nothing matches “${t.q.trim()}”.` : "Nothing matches these filters."}
              </p>
              <Button
                variant="secondary"
                onClick={() => {
                  setQ("");
                  void app.loadTracker({ stage: "all", extras: [], q: "" });
                }}
              >
                Clear filters
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <p className="m-0 font-display text-xl font-bold text-ink">
                Your job hunt, in one list
              </p>
              <p className="m-0 font-ui text-sm text-ink-2">
                Decode a job post and it lands here. Mark it applied and we’ll ask if you heard
                back.
              </p>
              <Button className="mt-2" onClick={() => app.back()}>
                Open a job post
              </Button>
            </div>
          )
        ) : (
          groups.map((g) => (
            <section key={g.heading} aria-label={g.heading} className="flex flex-col gap-2">
              <h2 className="m-0 flex items-center gap-2 whitespace-nowrap pt-2 font-mono text-xs font-semibold uppercase text-graphite">
                <span className={g.heading === "Needs an update" ? "text-ink" : undefined}>
                  {g.heading}
                </span>
                {g.heading === "Needs an update" ? (
                  <span className="rounded-[3px] bg-highlight px-1 text-on-highlight">
                    {g.items.length}
                  </span>
                ) : null}
              </h2>
              <ul className="m-0 list-none overflow-hidden rounded-card border border-rule bg-card p-0">
                {g.items.map((i) => (
                  <TrackerRow key={i.id} item={i} due={dueIds.has(i.id)} now={now} />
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
