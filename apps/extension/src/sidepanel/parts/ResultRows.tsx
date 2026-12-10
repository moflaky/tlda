import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrivalTracker } from "../../lib/motion";
import type { DecodeView } from "../../state/decodeView";
import { gistFor, rowOrder, ROW_LABEL, type Gist, type RowKey } from "../../state/resultView";
import { cx } from "../../ui/cx";
import { CompanyPane, FlagsPane, GhostPane, RequirementsPane, SalaryPane } from "./ResultPanes";

/** The rows sit inside an overflow-hidden card, so the focus ring is drawn inside the row. */
const ROW_FOCUS =
  "focus-visible:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-match";

const ROW = "relative flex h-touch w-full items-center gap-2 px-4 py-2 text-left";

/** The gist text, with the attention part drawn in flag-ink (or match-ink when it is good news). */
function GistText({ gist, arrive }: { gist: Gist; arrive?: number | null }) {
  const text = gist.text ?? "";
  const hit = gist.accent ? text.indexOf(gist.accent) : -1;
  const plain = cx(
    "min-w-0 flex-1 truncate font-ui text-sm text-ink-2",
    arrive != null && "tl-arrive",
  );
  const style: CSSProperties | undefined = arrive ? { animationDelay: `${arrive}ms` } : undefined;
  // `title` keeps the full gist reachable when the row is too narrow to show it.
  if (hit === -1) {
    return (
      <span
        title={text}
        style={style}
        className={cx(plain, gist.positive && "font-semibold text-match-ink")}
      >
        {text}
      </span>
    );
  }
  return (
    <span title={text} style={style} className={plain}>
      {text.slice(0, hit)}
      <em className="font-semibold not-italic text-flag-ink">{gist.accent}</em>
      {text.slice(hit + gist.accent!.length)}
    </span>
  );
}

function AlertRule() {
  return <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-flag" />;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "tl-chevron size-2 flex-none border-b-2 border-r-2 border-graphite",
        open ? "rotate-45" : "-rotate-45",
      )}
    />
  );
}

function Label({ children }: { children: ReactNode }) {
  return <span className="flex-none font-ui text-sm font-semibold text-ink">{children}</span>;
}

export interface ResultRowsProps {
  view: DecodeView;
  /** Streaming: arrived gists show but nothing opens until the decode is done. */
  streaming: boolean;
  open: RowKey | null;
  onOpen: (key: RowKey | null) => void;
  onHowWeCheck: () => void;
  onHowUnlockWorks: () => void;
  onGetPass: () => void;
}

/** One gist line per section; a single-open accordion. Rows with nothing to open are plain rows. */
export function ResultRows(p: ResultRowsProps) {
  const uid = useId();
  const { view } = p;
  const company = view.job?.company ?? view.company;
  // Only a gist that arrives while this screen is up fades in; a cache hit or a reopened result does not.
  const [arrivals] = useState(() => new ArrivalTracker());
  // Rows that already showed their (animated) gist as a plain row: they become buttons when the
  // decode ends, and that remount must not play the fade again.
  const shownPlain = useRef(new Set<string>()).current;
  arrivals.beginPass();
  // A cached analysis streams back in a burst: it renders as it is, with no fade.
  const quiet = view.cached?.analysis === true;

  const pane = (key: RowKey): ReactNode => {
    switch (key) {
      case "requirements":
        return <RequirementsPane view={view} />;
      case "flags":
        return view.flags ? <FlagsPane flags={view.flags} /> : null;
      case "salary":
        return view.salary ? <SalaryPane salary={view.salary} /> : null;
      case "company":
        return view.company_stats ? (
          <CompanyPane
            stats={view.company_stats}
            name={company ?? view.company_stats.companyName}
            onHowItWorks={p.onHowUnlockWorks}
            onGetPass={p.onGetPass}
          />
        ) : null;
      case "ghost":
        return view.ghost ? (
          <GhostPane ghost={view.ghost} company={company} onHowWeCheck={p.onHowWeCheck} />
        ) : null;
    }
  };

  return (
    <div
      className="overflow-hidden rounded-card border border-rule bg-card"
      aria-busy={p.streaming}
    >
      {rowOrder(view).map((key, i) => {
        const gist = gistFor(key, view);
        const border = i === 0 ? "" : "border-t border-rule";
        const arrived = gist.text !== null;
        const fade =
          arrivals.track(key, arrived) && !quiet && (p.streaming || !shownPlain.has(key));
        const delay = fade ? arrivals.delay(key) : null;
        // Not arrived yet: fixed-height row with a skeleton where the gist goes (no layout shift).
        if (gist.text === null) {
          return (
            <div key={key} className={cx(ROW, border)}>
              <Label>{ROW_LABEL[key]}</Label>
              <span
                role="status"
                aria-label={`Loading ${ROW_LABEL[key].toLowerCase()}`}
                className="h-3 flex-1 rounded-control bg-skeleton motion-safe:animate-pulse"
              />
            </div>
          );
        }
        if (!gist.expandable || p.streaming) {
          shownPlain.add(key);
          return (
            <div key={key} className={cx(ROW, border)}>
              {gist.alert ? <AlertRule /> : null}
              <Label>{ROW_LABEL[key]}</Label>
              <GistText gist={gist} arrive={delay} />
            </div>
          );
        }
        const isOpen = p.open === key;
        const btnId = `${uid}-${key}-btn`;
        const paneId = `${uid}-${key}-pane`;
        return (
          <div key={key}>
            <button
              type="button"
              id={btnId}
              aria-expanded={isOpen}
              aria-controls={paneId}
              onClick={() => p.onOpen(isOpen ? null : key)}
              className={cx(ROW, border, "hover:bg-paper", ROW_FOCUS)}
            >
              {gist.alert ? <AlertRule /> : null}
              <Label>{ROW_LABEL[key]}</Label>
              <GistText gist={gist} arrive={delay} />
              <Chevron open={isOpen} />
            </button>
            {isOpen ? (
              <div
                id={paneId}
                role="region"
                aria-labelledby={btnId}
                className="tl-pane-in border-t border-rule bg-paper px-4 pb-4 pt-2"
              >
                {pane(key)}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
