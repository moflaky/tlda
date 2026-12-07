import tokens from "@tlda/ui/tokens.css?inline";

/**
 * Everything the pill and toast need lives in the shadow root. Tokens come from the shared
 * tokens.css with :root rewritten to :host and the Google Fonts @import dropped (fonts are
 * bundled and declared at document level, see fonts.ts).
 */
const tokenCss = tokens.replace(/@import[^;]*;/g, "").replace(/:root/g, ":host");

export const OVERLAY_CSS = `
${tokenCss}
:host {
  all: initial;
  position: fixed;
  right: var(--tl-space-6);
  bottom: var(--tl-space-6);
  z-index: 2147483647;
  display: block;
  pointer-events: none;
  font-family: var(--tl-font-ui);
  font-size: var(--tl-text-sm);
  color: var(--tl-ink);
  line-height: 1.4;
}
*, *::before, *::after { box-sizing: border-box; }
.stack { display: flex; flex-direction: column; align-items: flex-end; gap: var(--tl-space-3); }
.stack > * { pointer-events: auto; }
button { font: inherit; cursor: pointer; margin: 0; }
button:focus-visible { outline: 3px solid var(--tl-match); outline-offset: 2px; }

.pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: var(--tl-space-2);
  height: 40px;
  padding: 0 var(--tl-space-4) 0 var(--tl-space-3);
  border: 0;
  border-radius: var(--tl-radius-chip);
  background: var(--tl-ink);
  color: var(--tl-card);
  font-weight: 600;
  box-shadow: var(--tl-shadow-pill);
}
/* Visual height is 40px; this keeps the hit area at the 44px touch target. */
.pill::after { content: ""; position: absolute; inset: -2px 0; }
.pill[hidden], .toast[hidden] { display: none; }
.tile {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  background: var(--tl-highlight);
  color: var(--tl-ink);
  font-family: var(--tl-font-mono);
  font-weight: 500;
  font-size: var(--tl-text-sm);
  line-height: 1;
}

.toast {
  width: 320px;
  max-width: calc(100vw - 2 * var(--tl-space-6));
  padding: var(--tl-space-4);
  border: 1px solid var(--tl-rule);
  border-radius: var(--tl-radius-card);
  background: var(--tl-card);
  color: var(--tl-ink);
}
.toast p { margin: 0; }
.toast .title { font-family: var(--tl-font-display); font-weight: 600; font-size: var(--tl-text-md); }
.toast .note { margin-top: var(--tl-space-2); color: var(--tl-graphite); font-size: var(--tl-text-xs); }
.toast .detail { margin-top: var(--tl-space-1); color: var(--tl-ink-2); }
.row { display: flex; gap: var(--tl-space-2); margin-top: var(--tl-space-3); }
.btn {
  min-height: var(--tl-touch);
  padding: 0 var(--tl-space-4);
  border-radius: var(--tl-radius-control);
  font-weight: 600;
}
.btn.primary { border: 1px solid var(--tl-ink); background: var(--tl-ink); color: var(--tl-card); }
.btn.ghost { border: 1px solid var(--tl-rule-strong); background: transparent; color: var(--tl-ink); }
.btn[disabled] { cursor: default; opacity: 0.6; }
@media (prefers-reduced-motion: no-preference) {
  .btn, .pill { transition: opacity 120ms; }
}
`;
