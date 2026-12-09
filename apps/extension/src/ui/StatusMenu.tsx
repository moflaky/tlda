import type { ApplicationStatus } from "@tlda/shared";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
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

/** Where the portal goes: the shadow root when the component lives in one, else the body. */
function menuRoot(el: HTMLElement | null): Element | DocumentFragment {
  const rn = el?.getRootNode();
  return rn instanceof ShadowRoot ? rn : document.body;
}

const GAP = 4; // px between trigger and menu
const EDGE = 4; // px kept free at the viewport edge

interface Placed {
  top: number;
  left: number;
  minWidth: number;
}

/**
 * Menu position in viewport coordinates: below the trigger, flipped above when it would run past
 * the bottom edge, and kept inside the viewport horizontally.
 */
export function placeMenu(
  trigger: { top: number; bottom: number; left: number; width: number },
  menu: { width: number; height: number },
  viewport: { width: number; height: number },
): Placed {
  const below = trigger.bottom + GAP;
  const fitsBelow = below + menu.height <= viewport.height - EDGE;
  const above = trigger.top - GAP - menu.height;
  const top = fitsBelow
    ? below
    : above >= EDGE
      ? above
      : Math.max(EDGE, viewport.height - EDGE - menu.height);
  const left = Math.min(
    Math.max(EDGE, trigger.left),
    Math.max(EDGE, viewport.width - EDGE - menu.width),
  );
  return { top, left, minWidth: trigger.width };
}

export function StatusMenu({ status, updatedAt, onChange, disabled }: StatusMenuProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const items = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  // Measure after the menu mounts, before paint, so it never flashes in the wrong place.
  useLayoutEffect(() => {
    if (!open) {
      setPlaced(null);
      return;
    }
    const t = trigger.current?.getBoundingClientRect();
    const m = menu.current?.getBoundingClientRect();
    if (!t || !m) return;
    setPlaced(placeMenu(t, m, { width: window.innerWidth, height: window.innerHeight }));
  }, [open]);

  useEffect(() => {
    if (open && placed) items.current[active]?.focus({ preventScroll: true });
  }, [open, active, placed]);

  // Dismiss on anything that would leave the menu detached from its trigger.
  const dismiss = useCallback(() => {
    const hadFocus = !!menu.current?.contains(document.activeElement);
    setOpen(false);
    if (hadFocus) trigger.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: Event) => {
      const target = e.composedPath()[0] as Node | undefined;
      if (target && !root.current?.contains(target) && !menu.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && menu.current?.contains(e.target)) return;
      dismiss();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [open, dismiss]);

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
      {open
        ? createPortal(
            <div
              ref={menu}
              id={menuId}
              role="menu"
              aria-label="Application status"
              onKeyDown={onMenuKey}
              // Fixed and portalled: no ancestor's overflow or stacking can clip it.
              style={{
                position: "fixed",
                top: placed?.top ?? 0,
                left: placed?.left ?? 0,
                minWidth: placed?.minWidth,
                zIndex: 1000,
                visibility: placed ? "visible" : "hidden",
              }}
              className="w-max rounded-card border border-rule bg-card p-1"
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
            </div>,
            menuRoot(root.current),
          )
        : null}
    </div>
  );
}
