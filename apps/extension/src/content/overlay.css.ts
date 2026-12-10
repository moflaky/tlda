import tokens from "@tlda/ui/tokens.css?inline";
import motion from "../motion.css?inline";
import { forShadow } from "../lib/shadowCss";

/**
 * Everything the pill and toast need lives in the shadow root. Tokens come from the shared
 * tokens.css with :root rewritten to :host and the Google Fonts @import dropped (fonts are
 * bundled and declared at document level, see fonts.ts).
 */
const tokenCss = forShadow(tokens);
/** Durations, easing and keyframes (src/motion.css). Its own reduced-motion query comes with it. */
const motionCss = motion.replace(/:root/g, ":host");

export const OVERLAY_CSS = `
${tokenCss}
${motionCss}
:host {
  all: initial;
  position: fixed;
  right: var(--tl-space-6);
  bottom: var(--tl-space-6);
  z-index: 2147483647;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--tl-space-3);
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
/* The pill sits on any page colour: a card-coloured halo between the pill and the blue ring keeps the ring at 3:1 or more everywhere. */
.pill:focus-visible { box-shadow: var(--tl-shadow-pill), 0 0 0 2px var(--tl-card); }
/* The toast is an ink card: the blue ring is under 3:1 against ink in dark, so its buttons ring in the card colour. */
:host > div:not(.stack) button:focus-visible { box-shadow: 0 0 0 3px var(--tl-card); }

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
.pill[hidden] { display: none; }
.tile {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  background: var(--tl-highlight);
  color: var(--tl-on-highlight);
  font-family: var(--tl-font-mono);
  font-weight: 500;
  font-size: var(--tl-text-sm);
  line-height: 1;
}

/* The toast container (mounted by mountInShadow) sits above the pill. */
:host > div:not(.stack) { order: -1; pointer-events: auto; }
/* Enter: the pill and the toast container fade and rise 8px; leave (class added by overlay.ts) is the reverse. */
@media (prefers-reduced-motion: no-preference) {
  .pill:not([hidden]):not(.tl-pop-out), :host > div:not(.stack):not(.tl-pop-out) {
    animation: tl-pop-in var(--tl-dur-pill-in) var(--tl-ease-out) backwards;
  }
}
`;
