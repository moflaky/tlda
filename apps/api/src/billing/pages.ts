import { esc, shell } from "../auth/startPage";

/** Strict CSP: no scripts, no third-party loads. */
export const billingPageCsp = (nonce: string) =>
  [
    "default-src 'none'",
    `style-src 'nonce-${nonce}'`,
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");

export function renderCheckoutDone(nonce: string): string {
  return shell(
    "You're all set",
    nonce,
    `<span class="chip">Job Hunt Pass</span>
<h1>You're all <span class="hl">set</span></h1>
<p>Head back to tl;da. Your Job Hunt Pass switches on in a few seconds.</p>
<div class="foot"><span>You can close this tab.</span></div>`,
  );
}

export function renderCheckoutCancelled(nonce: string): string {
  return shell(
    "Checkout cancelled",
    nonce,
    `<h1>Checkout cancelled</h1>
<p>No charge was made. Head back to tl;da whenever you're ready.</p>
<div class="foot"><span>You can close this tab.</span></div>`,
  );
}

export { esc };
