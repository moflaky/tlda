/**
 * Renders public/og.png (1200×630, the Open Graph image) from tokens.css and the bundled fonts.
 * `pnpm --filter site og`. Re-run after a brand change and commit the PNG.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const tokens = readFileSync(here("../../../packages/ui/tokens.css"), "utf8").replace(
  /@import[^;]*;/g,
  "",
);
const font = (family, weight, file) =>
  `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(here(`../src/fonts/${file}`)).toString("base64")})}`;

const html = `<!doctype html><html data-theme="light"><head><style>
${tokens}
${font("Inter", 500, "inter-latin-500-normal.woff2")}
${font("Space Grotesk", 700, "space-grotesk-latin-700-normal.woff2")}
${font("JetBrains Mono", 500, "jetbrains-mono-latin-500-normal.woff2")}
html,body{margin:0;width:1200px;height:630px}
body{background:var(--tl-paper);color:var(--tl-ink);font-family:var(--tl-font-ui);display:flex;flex-direction:column;justify-content:space-between;padding:72px 80px;box-sizing:border-box}
.brand{display:flex;align-items:center;gap:18px;font:700 44px var(--tl-font-display)}
h1{margin:0;font:700 84px/1.02 var(--tl-font-display);letter-spacing:-0.035em;max-width:980px}
.mark{background:linear-gradient(transparent 60%,var(--tl-highlight) 60%)}
.spark{display:block;margin:0 0 -8px}
.foot{display:flex;justify-content:space-between;align-items:center;font:500 26px var(--tl-font-mono);color:var(--tl-ink-2)}
.chip{white-space:nowrap;background:var(--tl-ink);color:var(--tl-paper);font:500 26px var(--tl-font-ui);padding:14px 26px;border-radius:var(--tl-radius-control)}
</style></head><body>
<div class="brand"><svg width="64" height="64" viewBox="0 0 56 56"><rect width="56" height="56" rx="12" fill="var(--tl-ink)"/><rect x="10" y="30" width="36" height="12" rx="2" fill="var(--tl-highlight)"/><text x="28" y="38" text-anchor="middle" font-family="Space Grotesk" font-weight="700" font-size="34" fill="var(--tl-card)">;</text></svg>tl;da</div>
<h1>How long do tech jobs stay <span class="mark">open</span>?</h1>
<svg class="spark" width="1056" height="120" viewBox="-8 0 1056 120" aria-hidden="true"><path d="M0 96 L90 88 L180 92 L270 70 L360 74 L450 52 L540 58 L630 40 L720 46 L810 24 L900 30 L1040 12" fill="none" stroke="var(--tl-ink)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><circle cx="1040" cy="12" r="11" fill="var(--tl-highlight)" stroke="var(--tl-ink)" stroke-width="5"/></svg>
<div class="foot"><span>Public job-board data · tlda.app</span><span class="chip">Job Market Index</span></div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: here("../public/og.png") });
await browser.close();
console.log("wrote public/og.png");
