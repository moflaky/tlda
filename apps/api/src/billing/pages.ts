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
    `<p><strong>You're all set.</strong> Head back to tl;da. Your Job Hunt Pass switches on in a few seconds.</p>
<small>You can close this tab.</small>`,
  );
}

export function renderCheckoutCancelled(nonce: string): string {
  return shell(
    "Checkout cancelled",
    nonce,
    `<p>No charge was made. Head back to tl;da whenever you're ready.</p>
<small>You can close this tab.</small>`,
  );
}

export { esc };
