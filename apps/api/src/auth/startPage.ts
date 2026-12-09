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
:root{color-scheme:light dark;--brand-google-red:#ea4335;--brand-google-blue:#4285f4;--brand-google-yellow:#fbbc05;--brand-google-green:#34a853;--gbtn-fill:#fff;--gbtn-line:#747775;--gbtn-ink:#1f1f1f;--gbtn-hover:#f3f3f3;--on-highlight:#14161A}
@media (prefers-color-scheme:dark){:root{--tl-paper:#14161A;--tl-card:#1B1E23;--tl-frame:#0E1013;--tl-ink:#F4F2EA;--tl-ink-2:#CFCFCA;--tl-graphite:#A3A7AE;--tl-rule:#2B2F36;--tl-rule-strong:#3A3F47;--tl-match:#7EA2FF;--tl-match-ink:#A9C0FF;--tl-flag-ink:#FFB496;--tl-flag-soft:#3A1E12;--tl-focus:0 0 0 3px var(--tl-match);--gbtn-fill:#131314;--gbtn-line:#8E918F;--gbtn-ink:#E3E3E3;--gbtn-hover:#1d1d1f}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;min-height:100dvh;display:flex;background:var(--tl-frame);color:var(--tl-ink);font-family:var(--tl-font-ui);font-size:var(--tl-text-md);line-height:1.5}
main{margin:auto;width:min(100% - 24px,420px);padding:var(--tl-space-3) 0;}
.card{background:var(--tl-card);border:1px solid var(--tl-rule-strong);border-radius:var(--tl-radius-card);overflow:hidden}
.bar{display:flex;align-items:center;min-height:var(--tl-touch);padding:var(--tl-space-1) var(--tl-space-5);border-bottom:1px solid var(--tl-rule);background:var(--tl-card)}
.mark{font-family:var(--tl-font-display);font-weight:700;font-size:var(--tl-text-lg);letter-spacing:-.01em;color:var(--tl-ink)}
.mark span{background:linear-gradient(transparent 58%,var(--tl-highlight) 58%)}
.body{display:flex;flex-direction:column;gap:var(--tl-space-5);padding:var(--tl-space-6) var(--tl-space-5)}
h1{margin:0;font-family:var(--tl-font-display);font-weight:700;font-size:var(--tl-text-2xl);line-height:1.2;letter-spacing:-.01em}
h1 .hl{background:linear-gradient(transparent 58%,var(--tl-highlight) 58%)}
p{margin:0;color:var(--tl-ink-2)}
ol{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:var(--tl-space-3);font-size:var(--tl-text-sm);color:var(--tl-ink)}
li{display:flex;gap:var(--tl-space-3)}
li i{font-style:normal;font-family:var(--tl-font-mono);font-weight:500;color:var(--tl-match)}
.err{color:var(--tl-flag-ink);background:var(--tl-flag-soft);border-radius:var(--tl-radius-control);padding:var(--tl-space-3);font-size:var(--tl-text-sm)}
form{display:flex;flex-direction:column;gap:var(--tl-space-3)}
.ts{min-height:65px;width:100%}
.status{font-size:var(--tl-text-xs);color:var(--tl-graphite);min-height:1.5em}
button{font:inherit}
.gbtn{min-height:var(--tl-touch);width:100%;display:flex;align-items:center;justify-content:center;gap:10px;padding:0 var(--tl-space-3);border:1px solid var(--gbtn-line);border-radius:var(--tl-radius-control);background:var(--gbtn-fill);color:var(--gbtn-ink);font-family:"TldaRoboto",system-ui,sans-serif;font-weight:500;font-size:14px;line-height:20px;cursor:pointer}
.gbtn:hover:not(:disabled){background:var(--gbtn-hover)}
.gbtn:disabled{cursor:not-allowed;opacity:.6}
.gbtn[aria-busy=true]{cursor:progress}
.gbtn svg{flex:none}
.link{min-height:var(--tl-touch);border:1px solid var(--tl-rule-strong);border-radius:var(--tl-radius-control);background:transparent;color:var(--tl-ink);font-weight:600;font-size:var(--tl-text-sm);cursor:pointer}
button:focus-visible,a:focus-visible{outline:none;box-shadow:var(--tl-focus);border-radius:var(--tl-radius-control)}
.foot{display:flex;flex-wrap:wrap;gap:var(--tl-space-1) var(--tl-space-3);justify-content:space-between;font-size:var(--tl-text-xs);color:var(--tl-graphite);border-top:1px solid var(--tl-rule);padding-top:var(--tl-space-4)}
.foot a{color:var(--tl-graphite);text-decoration:underline;padding:var(--tl-space-1) 0}
.chip{align-self:flex-start;font-family:var(--tl-font-mono);font-size:var(--tl-text-xs);font-weight:500;background:var(--tl-highlight);color:var(--on-highlight);border-radius:var(--tl-radius-chip);padding:2px var(--tl-space-3)}
@media (prefers-color-scheme:dark){.mark span,h1 .hl{background:var(--tl-highlight);color:var(--on-highlight);border-radius:3px;padding:0 3px}}
@media (max-width:360px){.body{padding:var(--tl-space-5) var(--tl-space-4)}.bar{padding:var(--tl-space-1) var(--tl-space-4)}}
@media (max-height:640px){.body{gap:var(--tl-space-4);padding-top:var(--tl-space-5);padding-bottom:var(--tl-space-5)}}
@font-face{font-family:"TldaRoboto";font-weight:500;src:local("Roboto Medium"),local("Roboto-Medium")}
`;

/** Google's multicolour "G" (same path data as the extension's GoogleButton). */
const GOOGLE_G =
  '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true" focusable="false">' +
  '<path fill="var(--brand-google-red)" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>' +
  '<path fill="var(--brand-google-blue)" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>' +
  '<path fill="var(--brand-google-yellow)" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>' +
  '<path fill="var(--brand-google-green)" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

/** Shared visual shell: header bar with the wordmark, then the page body. Used by sign-in and billing pages. */
export function shell(title: string, nonce: string, body: string, extraHead = ""): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="color-scheme" content="light dark"><title>${esc(title)}</title>
<style nonce="${nonce}">${TOKENS_ROOT_CSS}${PAGE_CSS}</style>${extraHead}</head>
<body><main><div class="card"><div class="bar"><span class="mark" role="img" aria-label="tl;da">tl;<span aria-hidden="true">da</span></span></div>
<div class="body">${body}</div></div></main></body></html>`;
}

const VALUE_LINES = [
  ["01", "Fit score", " with the evidence"],
  ["02", "Must-haves", " vs nice-to-haves"],
  ["03", "Red flags", " and salary, in plain English"],
] as const;

const SCRIPT = String.raw`
var go=document.getElementById("go"),st=document.getElementById("st"),lab=document.getElementById("lab"),retry=document.getElementById("retry"),form=document.getElementById("f");
function say(t){st.textContent=t}
function tldaVerified(){go.disabled=false;retry.hidden=true;say("Verified. You can continue.")}
function tldaExpired(){go.disabled=true;say("Verification expired. Checking again…");if(window.turnstile)turnstile.reset()}
function tldaError(){go.disabled=true;say("We couldn't run the human check.");retry.hidden=false}
function tldaLoadFailed(){if(window.turnstile)return;go.disabled=true;say("Couldn't load the security check. Check your connection or turn off blockers for this page.");retry.hidden=false}
function tldaRetry(){if(!window.turnstile){location.reload();return}retry.hidden=true;say("Checking your browser…");turnstile.reset()}
var tsjs=document.getElementById("tsjs");if(tsjs)tsjs.addEventListener("error",tldaLoadFailed);
setTimeout(tldaLoadFailed,10000);
retry.addEventListener("click",tldaRetry);
form.addEventListener("submit",function(){go.setAttribute("aria-busy","true");lab.textContent="Opening Google…";say("Taking you to Google…");setTimeout(function(){go.disabled=true},0)});
window.addEventListener("pageshow",function(e){if(e.persisted){go.removeAttribute("aria-busy");lab.textContent="Continue with Google";go.disabled=true;say("Checking your browser…");if(window.turnstile)turnstile.reset()}});
`;

export function renderStartPage(i: StartPageInput): string {
  const err = i.error ? `<p class="err" role="alert">${esc(i.error)}</p>` : "";
  const lines = VALUE_LINES.map(
    ([n, b, rest]) => `<li><i>${n}</i><span><b>${b}</b>${rest}</span></li>`,
  ).join("");
  return shell(
    "Sign in to tl;da",
    i.nonce,
    `<h1>Sign in to <span class="hl">tl;da</span></h1>
<ol aria-label="What you get">${lines}</ol>
${err}
<form id="f" method="post" action="/v1/auth/start">
<input type="hidden" name="state" value="${esc(i.state)}">
<div class="ts"><div class="cf-turnstile" data-sitekey="${esc(i.siteKey)}" data-theme="auto" data-size="flexible" data-callback="tldaVerified" data-expired-callback="tldaExpired" data-error-callback="tldaError"></div></div>
<p class="status" id="st" role="status" aria-live="polite">Checking your browser…</p>
<button id="retry" class="link" type="button" hidden>Try again</button>
<button id="go" class="gbtn" type="submit" disabled>${GOOGLE_G}<span id="lab">Continue with Google</span></button>
</form>
<noscript><p class="err">Sign-in needs JavaScript for the human check. Turn it on and reload.</p></noscript>
<div class="foot"><span>We only read your email address.</span><span><a href="https://tlda.app/privacy" target="_blank" rel="noopener noreferrer">Privacy</a> · <a href="https://tlda.app/terms" target="_blank" rel="noopener noreferrer">Terms</a></span></div>
<script nonce="${i.nonce}">${SCRIPT}</script>`,
    `<script id="tsjs" nonce="${i.nonce}" src="${TURNSTILE_SCRIPT}" async defer></script>`,
  );
}

/** Dead-end page (bad or expired link, sign-in not configured). Loads nothing third-party. */
export function renderMessagePage(message: string, nonce: string): string {
  return shell(
    "tl;da sign-in",
    nonce,
    `<h1>Can't sign in</h1><p class="err" role="alert">${esc(message)}</p><p>You can close this window and try again from tl;da.</p>`,
  );
}
