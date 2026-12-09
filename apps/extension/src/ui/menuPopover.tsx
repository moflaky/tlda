import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";

/** Where the portal goes: the shadow root when the trigger lives in one, else the body. */
export function menuRoot(el: HTMLElement | null): Element | DocumentFragment {
  const rn = el?.getRootNode();
  return rn instanceof ShadowRoot ? rn : document.body;
}

const GAP = 4; // px between trigger and menu
const EDGE = 4; // px kept free at the viewport edge

export interface Placed {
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

/**
 * Shared behaviour of the floating menus (status, row actions, filters): open state, roving
 * focus, placement from the trigger (portalled and fixed, so no ancestor can clip it), and
 * dismissal on anything that would leave it detached (outside tap, scroll, resize).
 */
export function useMenuPopover(count: number) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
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

  const openAt = (i: number) => {
    setActive(i);
    setOpen(true);
  };
  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) trigger.current?.focus();
  };

  /** ArrowDown opens at `from`, ArrowUp at the last item. */
  const onTriggerKey = (e: KeyboardEvent, from = 0) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      openAt(from);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      openAt(count - 1);
    }
  };

  const onMenuKey = (e: KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((active + 1) % count);
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((active - 1 + count) % count);
        break;
      case "Home":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
        e.preventDefault();
        setActive(count - 1);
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
  };

  /** Props for the portalled menu element. */
  const menuProps = {
    ref: menu,
    id: menuId,
    onKeyDown: onMenuKey,
    style: {
      position: "fixed",
      top: placed?.top ?? 0,
      left: placed?.left ?? 0,
      minWidth: placed?.minWidth,
      zIndex: 1000,
      visibility: placed ? "visible" : "hidden",
    } satisfies CSSProperties,
  };

  return {
    open,
    active,
    root,
    trigger,
    items,
    menuId,
    menuProps,
    openAt,
    close,
    onTriggerKey,
  };
}
