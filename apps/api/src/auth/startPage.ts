import { TOKENS_ROOT_CSS } from "./tokens.generated";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export interface StartPageInput {
  siteKey: string;
  state: string;
  nonce: string; // CSP nonce for the style and script tags
  error?: string;
}

export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";

/** Strict CSP: the Turnstile script and frame are the only third-party loads. */
export const startPageCsp = (nonce: string) =>
  [
    "default-src 'none'",
    `script-src 'nonce-${nonce}' https://challenges.cloudflare.com`,
    `style-src 'nonce-${nonce}'`,
    "frame-src https://challenges.cloudflare.com",
    "connect-src https://challenges.cloudflare.com",
    "form-action 'self' https://accounts.google.com",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");

const PAGE_CSS = `
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--tl-frame);color:var(--tl-ink);font-family:var(--tl-font-ui);font-size:var(--tl-text-md)}
main{width:min(100% - 32px,var(--tl-panel-width));background:var(--tl-paper);border:1px solid var(--tl-rule-strong);border-radius:var(--tl-radius-card);padding:var(--tl-space-8) var(--tl-space-6);display:flex;flex-direction:column;gap:var(--tl-space-5)}
.mark{font-family:var(--tl-font-display);font-weight:700;font-size:var(--tl-text-2xl);margin:0}
.mark span{background:linear-gradient(transparent 58%,var(--tl-highlight) 58%)}
p{margin:0;color:var(--tl-ink-2)}
.err{color:var(--tl-flag-ink);background:var(--tl-flag-soft);border-radius:var(--tl-radius-control);padding:var(--tl-space-3)}
form{display:flex;flex-direction:column;gap:var(--tl-space-4)}
button,.btn{min-height:var(--tl-touch);border-radius:var(--tl-radius-control);border:0;background:var(--tl-ink);color:var(--tl-card);font:600 var(--tl-text-md) var(--tl-font-ui);cursor:pointer;display:flex;align-items:center;justify-content:center;gap:var(--tl-space-2);text-decoration:none}
button:disabled{opacity:.45;cursor:not-allowed}
button:focus-visible,.btn:focus-visible{outline:none;box-shadow:var(--tl-focus)}
.g{font-family:var(--tl-font-mono);background:var(--tl-highlight);color:var(--tl-ink);width:22px;height:22px;border-radius:var(--tl-radius-chip);display:grid;place-items:center;font-size:var(--tl-text-sm)}
small{color:var(--tl-graphite);font-size:var(--tl-text-xs)}
`;

export function shell(title: string, nonce: string, body: string, extraHead = ""): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${esc(title)}</title>
<style nonce="${nonce}">${TOKENS_ROOT_CSS}${PAGE_CSS}</style>${extraHead}</head>
<body><main><h1 class="mark" aria-label="tl;da">tl;<span>da</span></h1>${body}</main></body></html>`;
}

export function renderStartPage(i: StartPageInput): string {
  const err = i.error ? `<p class="err" role="alert">${esc(i.error)}</p>` : "";
  return shell(
    "Sign in to tl;da",
    i.nonce,
    `<p>Sign in to keep your decodes and tracker. Free plan: 5 decodes a day, no card needed.</p>
${err}
<form method="post" action="/v1/auth/start">
<input type="hidden" name="state" value="${esc(i.state)}">
<div class="cf-turnstile" data-sitekey="${esc(i.siteKey)}" data-callback="tldaVerified" data-expired-callback="tldaExpired"></div>
<button id="go" type="submit" disabled><span class="g" aria-hidden="true">G</span>Continue with Google</button>
</form>
<small>We only read your email address. We never post or read anything else from your account.</small>
<script nonce="${i.nonce}">function tldaVerified(){document.getElementById("go").disabled=false}function tldaExpired(){document.getElementById("go").disabled=true}</script>`,
    `<script nonce="${i.nonce}" src="${TURNSTILE_SCRIPT}" async defer></script>`,
  );
}

/** Dead-end page (bad or expired link, sign-in not configured). Loads nothing third-party. */
export function renderMessagePage(message: string, nonce: string): string {
  return shell(
    "tl;da sign-in",
    nonce,
    `<p class="err" role="alert">${esc(message)}</p><p>Close this window and try again from tl;da.</p>`,
  );
}
