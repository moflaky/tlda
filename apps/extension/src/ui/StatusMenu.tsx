import type { ApplicationStatus } from "@tlda/shared";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cx, FOCUS } from "./cx";
import { ChevronDownIcon } from "./icons";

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

export interface StatusMenuProps {
  status: ApplicationStatus;
  /** ISO date of the applied status, for the "Applied · Dec 4" label. */
  updatedAt?: string;
  onChange: (status: ApplicationStatus) => void;
  disabled?: boolean;
}

export function StatusMenu({ status, updatedAt, onChange, disabled }: StatusMenuProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  useEffect(() => {
    if (open) items.current[active]?.focus();
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => {
      const target = e.composedPath()[0] as Node | undefined;
      if (target && !root.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function openAt(i: number) {
    setActive(i);
    setOpen(true);
  }
  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  }
  function choose(s: ApplicationStatus) {
    close(true);
    if (s !== status) onChange(s);
  }

  function onTriggerKey(e: KeyboardEvent) {
    const cur = STATUS_ORDER.indexOf(status);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      openAt(Math.max(cur, 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      openAt(STATUS_ORDER.length - 1);
    }
  }

  function onMenuKey(e: KeyboardEvent) {
    const n = STATUS_ORDER.length;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((active + 1) % n);
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((active - 1 + n) % n);
        break;
      case "Home":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        e.preventDefault();
        setActive(n - 1);
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        close(true);
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  }

  return (
    <div ref={root} className="relative inline-block">
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Status: ${statusText(status, updatedAt)}. Change status`}
        onClick={() => (open ? close(false) : openAt(Math.max(STATUS_ORDER.indexOf(status), 0)))}
        onKeyDown={onTriggerKey}
        className={cx(
          "inline-flex min-h-touch items-center gap-1 rounded-chip border px-3 font-ui text-xs font-semibold disabled:opacity-60",
          STATUS_TONE[status],
          FOCUS,
        )}
      >
        {statusText(status, updatedAt)}
        <ChevronDownIcon width={14} height={14} />
      </button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Application status"
          onKeyDown={onMenuKey}
          className="absolute left-0 z-10 mt-1 w-max min-w-full rounded-card border border-rule bg-card p-1"
        >
          {STATUS_ORDER.map((s, i) => (
            <button
              key={s}
              ref={(el) => {
                items.current[i] = el;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={s === status}
              tabIndex={i === active ? 0 : -1}
              onClick={() => choose(s)}
              className={cx(
                "flex min-h-touch w-full items-center justify-between gap-3 rounded-control px-3 text-left font-ui text-sm text-ink hover:bg-paper",
                s === status && "font-semibold",
                FOCUS,
              )}
            >
              {STATUS_LABEL[s]}
              {s === status ? <span aria-hidden="true">{"✓"}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
