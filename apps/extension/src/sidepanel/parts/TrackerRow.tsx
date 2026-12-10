import type { DecodeSummary } from "@tlda/shared";
import { PopMenu, StatusMenu } from "../../ui";
import { cx, FOCUS } from "../../ui/cx";
import { MoreIcon } from "../../ui/icons";
import { rowDate, rowSignal, type RowSignal } from "../../state/tracker";
import { useActions } from "../useApp";

/** Fit score tile: blue from 60, grey below, dashed "—" when there is no resume to score against. */
function ScoreTile({ score }: { score: number | null }) {
  const tone =
    score === null
      ? "border border-dashed border-rule-strong text-graphite"
      : score >= 60
        ? "bg-match-soft text-match-ink"
        : "bg-skeleton text-ink-2";
  return (
    <span
      role="img"
      aria-label={score === null ? "No fit score" : `Fit score ${score}`}
      className={cx(
        "inline-flex size-[40px] flex-none items-center justify-center rounded-control font-display text-md font-bold",
        tone,
      )}
    >
      {score ?? "—"}
    </span>
  );
}

/** The one signal on the meta line. Never truncated: under 360px the ghost signal is just its dot. */
function Signal({ signal }: { signal: RowSignal }) {
  if (signal.kind === "nudge") {
    // Tapping the nudge opens this row's status menu (it clicks the row's own status trigger).
    return (
      <button
        type="button"
        onClick={(e) =>
          e.currentTarget
            .closest("li")
            ?.querySelector<HTMLButtonElement>(
              'button[aria-haspopup="menu"][aria-label^="Status:"]',
            )
            ?.click()
        }
        className={cx(
          "relative z-10 flex-none whitespace-nowrap rounded-chip border border-highlight bg-highlight-soft px-2 font-ui text-xs font-semibold leading-4 text-ink max-[359px]:px-1",
          "before:absolute before:inset-x-0 before:-inset-y-3",
          FOCUS,
        )}
      >
        {signal.text}
      </button>
    );
  }
  const high = signal.level === "high";
  return (
    <span
      role="img"
      aria-label={signal.label}
      title={signal.label}
      className={cx(
        "flex flex-none items-center gap-1 font-semibold",
        high ? "text-flag-ink" : "text-warn",
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          "size-[6px] flex-none rounded-chip max-[359px]:size-2",
          high ? "bg-flag" : "bg-warn",
        )}
      />
      {/* Under 360px just the coloured dot: nothing in the meta line is ever cut off. */}
      <span className="max-[359px]:hidden">{signal.text}</span>
    </span>
  );
}

const Sep = () => (
  <span aria-hidden="true" className="flex-none text-rule-strong max-[359px]:hidden">
    ·
  </span>
);

/**
 * One tracker row. Always exactly three single-line lines, so every row has the same height:
 * title, company, then status · date · at most one signal. Nothing wraps; long text truncates
 * with the full text in `title`. The whole row opens the decode (a stretched link); the status
 * and the menu sit above it.
 */
export function TrackerRow({
  item,
  due,
  now,
}: {
  item: DecodeSummary;
  /** A follow-up is due: shows the "Heard back?" nudge. */
  due: boolean;
  now: Date;
}) {
  const app = useActions();
  const company = item.company ?? "Unknown company";
  // Line 2: "Company · Location", the company alone when the summary has no location.
  const where = item.location?.trim() ? `${company} · ${item.location.trim()}` : company;
  const signal = rowSignal(item, due);
  return (
    <li className="relative flex items-center gap-3 border-b border-rule py-3 pl-3 pr-0 last:-mb-px hover:bg-paper max-[359px]:gap-2">
      <ScoreTile score={item.score} />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          title={item.title}
          onClick={() => void app.openDecode(item.id)}
          className={cx(
            "block w-full truncate text-left font-ui text-sm font-semibold leading-[18px] text-ink",
            "focus-visible:shadow-none focus-visible:outline-none",
            // The link covers the whole row; the focus ring is drawn around the row.
            "after:absolute after:inset-0",
            "focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-match",
          )}
        >
          {item.title}
        </button>
        <p title={where} className="h-4 truncate font-ui text-xs leading-4 text-graphite">
          {where}
        </p>
        <div className="mt-1 flex h-5 items-center gap-1 whitespace-nowrap max-[359px]:gap-2 font-ui text-xs leading-5 text-ink-2">
          <StatusMenu
            variant="inline"
            status={item.status}
            updatedAt={item.statusUpdatedAt}
            onChange={(st) => void app.setItemStatus(item.id, st)}
          />
          <Sep />
          <span className="flex-none">{rowDate(item.statusUpdatedAt, now)}</span>
          {signal ? (
            <>
              <Sep />
              <Signal signal={signal} />
            </>
          ) : null}
        </div>
      </div>
      <PopMenu
        // 44px wide for the tap target; the negative margin keeps its extra width out of the row's layout.
        className="z-10 -ml-2 flex-none"
        label={`Actions for ${item.title}`}
        items={[
          { key: "open", label: "Open job post ↗", onSelect: () => void app.openJobPost(item.id) },
          { key: "view", label: "View decode", onSelect: () => void app.openDecode(item.id) },
          {
            key: "delete",
            label: "Delete",
            ariaLabel: `Delete ${item.title}`,
            danger: true,
            divider: true,
            onSelect: () => void app.deleteItem(item.id),
          },
        ]}
        trigger={(p) => (
          <button
            {...p}
            type="button"
            aria-label={`More actions for ${item.title}`}
            className={cx(
              "inline-flex min-h-touch min-w-touch items-center justify-center rounded-control text-graphite hover:bg-skeleton",
              FOCUS,
            )}
          >
            <MoreIcon width={18} height={18} />
          </button>
        )}
      />
    </li>
  );
}
