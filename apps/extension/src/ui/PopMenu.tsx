import type { KeyboardEvent, ReactNode, Ref } from "react";
import { createPortal } from "react-dom";
import { cx, FOCUS } from "./cx";
import { menuRoot, useMenuPopover } from "./menuPopover";

export interface PopMenuItem {
  key: string;
  label: ReactNode;
  /** Overrides the accessible name (e.g. "Delete {title}" for the visible "Delete"). */
  ariaLabel?: string;
  onSelect: () => void;
  /** Present: a checkbox item that stays open when toggled. Absent: an action that closes the menu. */
  checked?: boolean;
  danger?: boolean;
  /** Draws a hairline above this item. */
  divider?: boolean;
}

/** What a trigger button must spread on itself. */
export interface PopMenuTriggerProps {
  ref: Ref<HTMLButtonElement>;
  "aria-haspopup": "menu";
  "aria-expanded": boolean;
  "aria-controls": string | undefined;
  onClick: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
}

/**
 * A floating menu of actions, portalled above everything (never clipped by a card). The caller
 * draws the trigger: `trigger={(p) => <button {...p}>...</button>}`.
 */
export function PopMenu({
  trigger,
  items,
  label,
  heading,
  className,
}: {
  trigger: (props: PopMenuTriggerProps) => ReactNode;
  items: PopMenuItem[];
  label: string;
  /** Small caption at the top of the menu (decorative; `label` is the accessible name). */
  heading?: string;
  className?: string;
}) {
  const pop = useMenuPopover(items.length);
  const { open, active, menuProps } = pop;

  function choose(item: PopMenuItem) {
    if (item.checked === undefined) pop.close(true);
    item.onSelect();
  }

  return (
    <div ref={pop.root} className={cx("relative", className)}>
      {trigger({
        ref: pop.trigger,
        "aria-haspopup": "menu",
        "aria-expanded": open,
        "aria-controls": open ? pop.menuId : undefined,
        onClick: () => (open ? pop.close(false) : pop.openAt(0)),
        onKeyDown: (e) => pop.onTriggerKey(e, 0),
      })}
      {open
        ? createPortal(
            <div
              {...menuProps}
              role="menu"
              aria-label={label}
              style={{ ...menuProps.style, minWidth: "calc(var(--tl-space-8) * 6)" }}
              className="w-max rounded-card border border-rule-strong bg-card p-1 shadow-menu"
            >
              {heading ? (
                <p
                  aria-hidden="true"
                  className="px-3 pb-1 pt-2 font-mono text-xs font-semibold uppercase text-graphite"
                >
                  {heading}
                </p>
              ) : null}
              {items.map((item, i) => (
                <div key={item.key}>
                  {item.divider ? <hr className="my-1 border-0 border-t border-rule" /> : null}
                  <button
                    ref={(el) => {
                      pop.items.current[i] = el;
                    }}
                    type="button"
                    role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
                    aria-checked={item.checked}
                    aria-label={item.ariaLabel}
                    tabIndex={i === active ? 0 : -1}
                    onClick={() => choose(item)}
                    className={cx(
                      "flex min-h-touch w-full items-center gap-3 rounded-control px-3 text-left font-ui text-sm hover:bg-paper",
                      item.danger ? "text-flag-ink" : "text-ink",
                      FOCUS,
                    )}
                  >
                    <span className="flex-1">{item.label}</span>
                    {item.checked ? (
                      <span aria-hidden="true" className="text-match-ink">
                        {"✓"}
                      </span>
                    ) : null}
                  </button>
                </div>
              ))}
            </div>,
            menuRoot(pop.root.current),
          )
        : null}
    </div>
  );
}
