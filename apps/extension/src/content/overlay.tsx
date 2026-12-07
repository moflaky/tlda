import { injectFonts } from "./fonts";
import { OVERLAY_CSS } from "./overlay.css";

export const HOST_TAG = "tlda-root";
export const TOAST_AUTO_DISMISS_MS = 8000;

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

/** Pill and toast inside one closed-off Shadow root. Swap for src/ui components in P1-17/18. */
export function createOverlay(doc: Document): Overlay {
  let host: HTMLElement | null = null;
  let stack: HTMLElement;
  let pill: HTMLButtonElement | null = null;
  let toast: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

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
    clearTimeout(timer);
    toast?.remove();
    toast = null;
  }

  function armDismiss(onDismiss?: () => void) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      hideToast();
      onDismiss?.();
    }, TOAST_AUTO_DISMISS_MS);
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
      const t = el("div", "toast");
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      const title = el("p", "title", `Applied to ${company ?? "this job"}?`);
      const row = el("div", "row");
      const yes = el("button", "btn primary", "Yes");
      yes.type = "button";
      const no = el("button", "btn ghost", "Not yet");
      no.type = "button";
      row.append(yes, no);
      t.append(title, row);

      const dismiss = () => {
        hideToast();
        onDismiss?.();
      };
      no.onclick = dismiss;
      yes.onclick = () => {
        yes.disabled = no.disabled = true;
        clearTimeout(timer);
        onYes().then(
          () => {
            title.textContent = "Saved to your tracker ✓";
            row.replaceWith(el("p", "detail", "We'll check in next week."));
            if (firstTime) {
              t.appendChild(
                el(
                  "p",
                  "note",
                  "Your outcome is shared anonymously to show response rates. Change in Settings.",
                ),
              );
            }
            armDismiss(onDismiss);
          },
          () => {
            title.textContent = "Couldn't save that";
            row.replaceWith(el("p", "detail", "Open tl;da and set the status there."));
            armDismiss(onDismiss);
          },
        );
      };
      // Don't dismiss while the user is reading or about to press a button.
      t.addEventListener("pointerenter", () => clearTimeout(timer));
      t.addEventListener("pointerleave", () => armDismiss(onDismiss));
      toast = t;
      stack.insertBefore(t, stack.firstChild);
      armDismiss(onDismiss);
    },
    hideToast,
    isToastOpen: () => toast !== null,
    destroy() {
      hideToast();
      host?.remove();
      host = null;
      pill = null;
    },
  };
}
