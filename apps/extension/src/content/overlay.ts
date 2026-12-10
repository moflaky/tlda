import type { MountedToast } from "./toast";
import { injectFonts } from "./fonts";
import { MOTION_MS, prefersReducedMotion } from "../lib/motion";
import { OVERLAY_CSS } from "./overlay.css";

export const HOST_TAG = "tlda-root";

export interface ToastOptions {
  company: string | null;
  /** First toast ever: adds the "shared anonymously" line after confirming. */
  firstTime: boolean;
  /** Resolve on success, reject on failure. */
  onYes: () => Promise<void>;
  onDismiss?: () => void;
}

export interface Overlay {
  readonly host: HTMLElement;
  showPill(onClick: () => void): void;
  hidePill(): void;
  showToast(opts: ToastOptions): void;
  hideToast(): void;
  isToastOpen(): boolean;
  destroy(): void;
}

/**
 * Pill and toast inside one Shadow root. The pill is plain DOM (tiny, no React needed to show it);
 * the toast is the shared ApplyToast component, loaded on demand so React and the UI chunk are
 * not downloaded until a toast appears.
 */
export function createOverlay(doc: Document): Overlay {
  let host: HTMLElement | null = null;
  let stack: HTMLElement;
  let pill: HTMLButtonElement | null = null;
  let toast: MountedToast | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Bumped on every show/hide so a toast whose chunk is still loading can be abandoned. */
  let toastGen = 0;
  let loading = false;
  /** Pending leave animations, finished early (and cleared) by show/destroy. */
  let pillLeave: ReturnType<typeof setTimeout> | undefined;
  const toastLeaves = new Map<ReturnType<typeof setTimeout>, () => void>();
  /**
   * The last element of the PAGE that had focus. The toast never takes focus; when the user Tabs
   * into it and closes it, focus goes back here instead of dropping to the top of the page.
   */
  let lastPageFocus: Element | null = null;
  const trackFocus = (e: Event) => {
    if (e.target instanceof Element && e.target !== host) lastPageFocus = e.target;
  };
  const onEscape = (e: Event) => {
    if ((e as KeyboardEvent).key === "Escape" && (toast || loading)) hideToastAndNotify();
  };
  /** Checked at the moment of use, so an OS change mid-session is honoured. */
  const still = () => prefersReducedMotion(doc.defaultView ?? undefined);

  function ensure(): HTMLElement {
    if (host) return host;
    injectFonts(doc);
    host = doc.createElement(HOST_TAG);
    const root = host.attachShadow({ mode: "open" });
    const style = doc.createElement("style");
    style.textContent = OVERLAY_CSS;
    stack = doc.createElement("div");
    stack.className = "stack";
    root.append(style, stack);
    // Events from inside the shadow tree reach the root; the page never sees this Escape handled
    // unless focus is in the toast (the pill and toast are the only things in here).
    root.addEventListener("keydown", onEscape);
    doc.addEventListener("focusin", trackFocus, true);
    const a = doc.activeElement;
    if (a && a !== doc.body && a !== doc.documentElement && a !== host) lastPageFocus = a;
    doc.documentElement.appendChild(host);
    return host;
  }

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /** `animate`: let the toast fade out first (a dismissal). Replacing or destroying it skips that. */
  function hideToast(animate = false) {
    toastGen++;
    loading = false;
    clearTimeout(timer);
    const leaving = toast;
    toast = null;
    if (!leaving) return;
    giveFocusBack();
    if (!animate || still()) return leaving.unmount();
    leaving.leave();
    const t = setTimeout(() => {
      toastLeaves.delete(t);
      leaving.unmount();
    }, MOTION_MS.pillOut);
    toastLeaves.set(t, () => leaving.unmount());
  }

  /** Focus inside the toast (a keyboard user closed it) returns to where it was on the page. */
  function giveFocusBack() {
    const root = host?.shadowRoot;
    const inside = root?.activeElement;
    if (!inside || inside === pill) return;
    const back = lastPageFocus;
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    else (inside as HTMLElement).blur();
  }

  let notify: (() => void) | undefined;
  function hideToastAndNotify(extra?: () => void) {
    const cb = extra ?? notify;
    hideToast(true);
    cb?.();
  }

  function finishLeaves() {
    for (const [t, done] of toastLeaves) {
      clearTimeout(t);
      done();
    }
    toastLeaves.clear();
  }

  return {
    get host() {
      return ensure();
    },
    showPill(onClick) {
      ensure();
      if (!pill) {
        pill = el("button", "pill");
        pill.type = "button";
        pill.setAttribute("aria-label", "Decode this job with tl;da");
        const tile = el("span", "tile", ";");
        tile.setAttribute("aria-hidden", "true");
        pill.append(tile, el("span", undefined, "Decode"));
        stack.appendChild(pill);
      }
      clearTimeout(pillLeave);
      pill.classList.remove("tl-pop-out");
      pill.hidden = false;
      pill.onclick = onClick;
    },
    hidePill() {
      const p = pill;
      if (!p || p.hidden) return;
      clearTimeout(pillLeave);
      if (still()) {
        p.hidden = true;
        return;
      }
      p.classList.add("tl-pop-out");
      pillLeave = setTimeout(() => {
        p.classList.remove("tl-pop-out");
        p.hidden = true;
      }, MOTION_MS.pillOut);
    },
    showToast({ company, firstTime, onYes, onDismiss }) {
      ensure();
      finishLeaves();
      hideToast();
      const gen = toastGen;
      loading = true;
      notify = onDismiss;
      const dismiss = () => hideToastAndNotify(onDismiss);
      void import("./toast").then(({ mountToast }) => {
        if (gen !== toastGen || !host) return; // hidden or destroyed while loading
        const m: MountedToast = mountToast(host.shadowRoot!, {
          company: company ?? "this job",
          firstTime,
          onDismiss: dismiss,
          onYes,
          onSaveFailed: () => {
            if (toast !== m) return;
            clearTimeout(timer);
            timer = setTimeout(dismiss, m.autoDismissMs);
          },
        });
        toast = m;
        loading = false;
      });
    },
    hideToast: () => hideToast(true),
    isToastOpen: () => toast !== null || loading,
    destroy() {
      clearTimeout(pillLeave);
      hideToast();
      finishLeaves();
      doc.removeEventListener("focusin", trackFocus, true);
      host?.shadowRoot?.removeEventListener("keydown", onEscape);
      host?.remove();
      host = null;
      pill = null;
    },
  };
}
