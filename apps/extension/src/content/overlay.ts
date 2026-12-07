import type { MountedToast } from "./toast";
import { injectFonts } from "./fonts";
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
    doc.documentElement.appendChild(host);
    return host;
  }

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  function hideToast() {
    toastGen++;
    loading = false;
    clearTimeout(timer);
    toast?.unmount();
    toast = null;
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
      pill.hidden = false;
      pill.onclick = onClick;
    },
    hidePill() {
      if (pill) pill.hidden = true;
    },
    showToast({ company, firstTime, onYes, onDismiss }) {
      ensure();
      hideToast();
      const gen = toastGen;
      loading = true;
      const dismiss = () => {
        hideToast();
        onDismiss?.();
      };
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
    hideToast,
    isToastOpen: () => toast !== null || loading,
    destroy() {
      hideToast();
      host?.remove();
      host = null;
      pill = null;
    },
  };
}
