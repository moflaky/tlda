import type { ApplicationStatus } from "@tlda/shared";
import { createPortal } from "react-dom";
import { cx, FOCUS } from "./cx";
import { ChevronDownIcon } from "./icons";
import { menuRoot, placeMenu, useMenuPopover } from "./menuPopover";

export const STATUS_ORDER: ApplicationStatus[] = [
  "saved",
  "applied",
  "interviewing",
  "offer",
  "rejected",
  "no_response",
  "withdrawn",
];

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  saved: "Saved",
  applied: "Applied",
  interviewing: "Interviewing",
  offer: "Offer",
  rejected: "Rejected",
  no_response: "No response",
  withdrawn: "Withdrawn",
};

const STATUS_TONE: Record<ApplicationStatus, string> = {
  saved: "border-rule-strong bg-card text-ink-2",
  applied: "border-ink bg-card text-ink",
  interviewing: "border-match-soft bg-match-soft text-match-ink",
  offer: "border-match-soft bg-match-soft text-match-ink",
  rejected: "border-frame bg-frame text-ink-2",
  no_response: "border-frame bg-frame text-ink-2",
  withdrawn: "border-frame bg-frame text-ink-2",
};

function shortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "Applied · Dec 4" when a date is known, else the plain label. */
export function statusText(status: ApplicationStatus, updatedAt?: string): string {
  const base = STATUS_LABEL[status];
  if (status === "applied" && updatedAt) {
    const d = shortDate(updatedAt);
    if (d) return `${base} · ${d}`;
  }
  return base;
}

export { placeMenu };

/** The coloured dot before a status word (also in the menu). Colours come from tokens only. */
export const STATUS_DOT: Record<ApplicationStatus, string> = {
  // Hollow, so it reads on both themes and differs from the filled Withdrawn dot.
  saved: "border border-graphite",
  applied: "bg-match",
  // The yellow alone is 1.27:1 on a white card: a graphite edge keeps the dot visible (3:1 for UI parts).
  interviewing: "bg-highlight ring-1 ring-graphite",
  offer: "bg-good",
  rejected: "bg-flag",
  no_response: "bg-graphite",
  withdrawn: "bg-graphite",
};

export function StatusDot({ status }: { status: ApplicationStatus }) {
  return (
    <span aria-hidden="true" className={cx("size-2 flex-none rounded-chip", STATUS_DOT[status])} />
  );
}

export interface StatusMenuProps {
  status: ApplicationStatus;
  /** ISO date of the applied status, for the "Applied · Dec 4" label. */
  updatedAt?: string;
  onChange: (status: ApplicationStatus) => void;
  disabled?: boolean;
  /**
   * "chip" (default): the bordered chip with date, for the result screen.
   * "inline": dot + word + chevron with no box, for a tracker row's meta line. 20px tall; its tap
   * area grows to 44px through a pseudo-element, and it sits above the row's stretched link (z-10).
   */
  variant?: "chip" | "inline";
}

export function StatusMenu({
  status,
  updatedAt,
  onChange,
  disabled,
  variant = "chip",
}: StatusMenuProps) {
  const pop = useMenuPopover(STATUS_ORDER.length);
  const { open, active, menuProps } = pop;

  function choose(s: ApplicationStatus) {
    pop.close(true);
    if (s !== status) onChange(s);
  }

  const inline = variant === "inline";
  return (
    <div ref={pop.root} className={inline ? "relative z-10 inline-flex" : "relative inline-block"}>
      <button
        ref={pop.trigger}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? pop.menuId : undefined}
        aria-label={`Status: ${statusText(status, updatedAt)}. Change status`}
        onClick={() =>
          open ? pop.close(false) : pop.openAt(Math.max(STATUS_ORDER.indexOf(status), 0))
        }
        onKeyDown={(e) => pop.onTriggerKey(e, Math.max(STATUS_ORDER.indexOf(status), 0))}
        className={
          inline
            ? cx(
                "relative inline-flex h-5 items-center gap-1 rounded-control font-ui text-xs font-semibold text-ink disabled:opacity-60",
                "before:absolute before:inset-x-0 before:-inset-y-3",
                FOCUS,
              )
            : cx(
                "inline-flex min-h-touch items-center gap-1 rounded-chip border px-3 font-ui text-xs font-semibold disabled:opacity-60",
                STATUS_TONE[status],
                FOCUS,
              )
        }
      >
        {inline ? <StatusDot status={status} /> : null}
        {inline ? STATUS_LABEL[status] : statusText(status, updatedAt)}
        <ChevronDownIcon
          width={inline ? 12 : 14}
          height={inline ? 12 : 14}
          className={inline ? "text-graphite max-[359px]:hidden" : undefined}
        />
      </button>
      {open
        ? createPortal(
            <div
              {...menuProps}
              role="menu"
              aria-label="Application status"
              className="w-max rounded-card border border-rule-strong bg-card p-1 shadow-menu"
            >
              {STATUS_ORDER.map((s, i) => (
                <button
                  key={s}
                  ref={(el) => {
                    pop.items.current[i] = el;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={s === status}
                  tabIndex={i === active ? 0 : -1}
                  onClick={() => choose(s)}
                  className={cx(
                    "flex min-h-touch w-full items-center gap-3 rounded-control px-3 text-left font-ui text-sm text-ink hover:bg-paper",
                    s === status && "font-semibold",
                    FOCUS,
                  )}
                >
                  <StatusDot status={s} />
                  <span className="flex-1">{STATUS_LABEL[s]}</span>
                  {s === status ? (
                    <span aria-hidden="true" className="text-match-ink">
                      {"✓"}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>,
            menuRoot(pop.root.current),
          )
        : null}
    </div>
  );
}
