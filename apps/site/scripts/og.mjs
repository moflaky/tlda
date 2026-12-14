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
${font("Geist", 400, "geist-sans-latin-400-normal.woff2")}
${font("Geist", 500, "geist-sans-latin-500-normal.woff2")}
${font("Geist", 600, "geist-sans-latin-600-normal.woff2")}
${font("Geist Mono", 500, "geist-mono-latin-500-normal.woff2")}
html,body{margin:0;width:1200px;height:630px}
body{background:var(--tl-paper);color:var(--tl-ink);font-family:var(--tl-font-sans);display:flex;flex-direction:column;justify-content:space-between;padding:72px 80px;box-sizing:border-box}
.brand{font:600 40px var(--tl-font-sans);letter-spacing:-0.02em}
.brand span{color:var(--tl-ink-2);font-weight:400}
h1{margin:0;font:500 76px/1.08 var(--tl-font-sans);letter-spacing:-0.03em;max-width:980px}
h1 em{font-style:normal;color:var(--tl-ink-2)}
.search{display:flex;align-items:center;height:76px;padding:0 28px;border:2px solid var(--tl-line);border-radius:16px;background:var(--tl-card);font:400 28px var(--tl-font-sans);color:var(--tl-ink-3);max-width:760px}
.foot{display:flex;gap:14px;align-items:center;font:500 24px var(--tl-font-mono);color:var(--tl-ink-2)}
.age{display:inline-flex;align-items:center;gap:8px;padding:4px 14px;border-radius:999px;color:var(--tl-long);background:var(--tl-long-bg)}
.age::before{content:"";width:10px;height:10px;border-radius:50%;background:currentColor}
</style></head><body>
<div class="brand">tl;da <span>job market index</span></div>
<div><h1>Look up a company before you apply. <em>See how long its jobs stay posted.</em></h1></div>
<div style="display:flex;flex-direction:column;gap:28px"><div class="search">Company name, like Stripe</div>
<div class="foot"><span class="age">412 days</span><span>open · tlda.app</span></div></div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: here("../public/og.png") });
await browser.close();
console.log("wrote public/og.png");
