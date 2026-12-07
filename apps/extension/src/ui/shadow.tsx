import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import uiCss from "./shadow.css?inline";

/**
 * Stylesheet for components rendered inside a Shadow root: Tailwind utilities + token variables,
 * with `:root` rewritten to `:host` (custom properties on :root do not reach into a shadow tree).
 * No @font-face here: fonts are declared at document level (src/content/fonts.ts).
 */
export const SHADOW_CSS = uiCss.replace(/@import[^;]*;/g, "").replace(/:root/g, ":host");

/** Adds the UI stylesheet to a shadow root (idempotent). */
export function adoptUiStyles(root: ShadowRoot): void {
  if (root.querySelector("style[data-tlda-ui]")) return;
  const style = root.ownerDocument.createElement("style");
  style.setAttribute("data-tlda-ui", "");
  style.textContent = SHADOW_CSS;
  root.prepend(style);
}

/** React component: renders children into a fresh open shadow root with the UI styles adopted. */
export function ShadowMount({ children, className }: { children: ReactNode; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState<ShadowRoot | null>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const r = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    adoptUiStyles(r);
    setRoot(r);
  }, []);
  return (
    <div ref={host} className={className}>
      {root ? createPortal(children, root) : null}
    </div>
  );
}

/**
 * For the imperative content script: mount any UI element into an existing shadow root.
 * `const m = mountInShadow(shadowRoot, <ApplyToast .../>); m.render(next); m.unmount();`
 */
export function mountInShadow(
  shadow: ShadowRoot,
  node: ReactNode,
): { render(n: ReactNode): void; unmount(): void } {
  adoptUiStyles(shadow);
  const container = shadow.ownerDocument.createElement("div");
  shadow.append(container);
  const root: Root = createRoot(container);
  root.render(node);
  return {
    render: (n) => root.render(n),
    unmount: () => {
      root.unmount();
      container.remove();
    },
  };
}
