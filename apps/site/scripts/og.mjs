/**
 * Renders public/og-storefront.png (1200×630, the Open Graph image) in the Storefront look: the coral hero
 * field, the headline and the printed receipt of market numbers, from tokens.css and the bundled fonts.
 * `pnpm --filter site og`. The receipt reads https://tlda.app/v1/pulse when the script runs (pass --offline
 * to leave the numbers out). Re-run after a brand change, commit the PNG, and give it a new file name in
 * index.html when the look changes, so link previews that cached the old image fetch the new one.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

// `--out=<path from scripts/>` renders a sharper copy elsewhere, which the README banner uses.
const outArg = process.argv.find((a) => a.startsWith("--out="))?.slice("--out=".length);
const OUT = outArg ?? "../public/og-storefront.png";
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const tokens = readFileSync(here("../../../packages/ui/tokens.css"), "utf8").replace(
  /@import[^;]*;/g,
  "",
);
const b64 = (file) => readFileSync(here(`../src/fonts/${file}`)).toString("base64");

/** The receipt's lines from the live pulse, or none when offline or unreachable. */
async function pulseLines() {
  if (process.argv.includes("--offline")) return null;
  try {
    const res = await fetch("https://tlda.app/v1/pulse", {
      headers: { "user-agent": "tlda-og/1.0" },
    });
    if (!res.ok) return null;
    const p = await res.json();
    const n = (x) => Number(x).toLocaleString("en-US");
    const day = new Date(`${p.as_of}T00:00:00Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
    return {
      head: `${day} · ${n(p.ages.companies)} boards`,
      rows: [
        ["Open jobs", n(p.market.open_count)],
        ["Up over a year", n(p.ages.over_year)],
        ["Up 3+ months", n(p.ages.over_90)],
        ["List pay", `${Math.round(p.market.pct_with_salary)}%`],
      ],
    };
  } catch {
    return null;
  }
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const lines = await pulseLines();
const receipt = lines
  ? `<section class="receipt"><h2>tl;da market</h2><p class="c">${esc(lines.head)}</p><hr />
${lines.rows.map(([k, v]) => `<div class="l"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join("")}
<hr /><p class="c">Facts, not verdicts.</p><div class="code"></div></section>`
  : `<section class="receipt"><h2>tl;da market</h2><hr /><p class="c">Facts, not verdicts.</p><div class="code"></div></section>`;

const html = `<!doctype html><html data-theme="light"><head><style>
${tokens}
@font-face{font-family:"Archivo";font-weight:400 900;font-stretch:100% 125%;src:url(data:font/woff2;base64,${b64("archivo-latin-wdth.woff2")})}
@font-face{font-family:"Geist Mono";font-weight:500;src:url(data:font/woff2;base64,${b64("geist-mono-latin-500-normal.woff2")})}
html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{background:var(--tl-coral);color:var(--tl-on-coral);font-family:var(--tl-font-sans);box-sizing:border-box;
  padding:56px 64px;display:grid;grid-template-columns:1fr 400px;gap:48px;align-items:center}
.left{display:flex;flex-direction:column;height:100%;justify-content:space-between}
.logo{align-self:flex-start;background:var(--tl-on-coral);color:var(--tl-coral);border-radius:16px;padding:8px 20px;
  font:var(--tl-display-weight) 40px/1.1 var(--tl-font-sans);font-stretch:var(--tl-display-stretch);letter-spacing:-0.03em}
h1{margin:0;font:var(--tl-display-weight) 104px/0.94 var(--tl-font-sans);font-stretch:var(--tl-display-stretch);letter-spacing:-0.035em}
.url{font:600 30px var(--tl-font-sans)}
.receipt{background:var(--tl-slip);color:var(--tl-slip-ink);font:500 22px/1.55 var(--tl-font-mono);padding:30px 30px 42px;
  border-radius:4px 4px 0 0;box-shadow:var(--tl-shadow-receipt);transform:rotate(2deg);
  -webkit-mask:radial-gradient(9px at 50% 100%,#0000 98%,#000) bottom/18px 100% repeat-x,linear-gradient(#000 0 0) top/100% calc(100% - 9px) no-repeat}
.receipt h2{margin:0;text-align:center;font:500 32px var(--tl-font-mono);letter-spacing:-0.03em}
.receipt p{margin:0}
.receipt .c{text-align:center;font-size:17px;color:var(--tl-slip-2)}
.receipt hr{border:0;border-top:2px dashed var(--tl-slip-2);margin:14px 0}
.receipt .l{display:flex;justify-content:space-between;gap:12px}
.receipt .code{height:44px;margin-top:16px;background:repeating-linear-gradient(90deg,var(--tl-slip-ink) 0 3px,transparent 3px 6px,
  var(--tl-slip-ink) 6px 7px,transparent 7px 12px,var(--tl-slip-ink) 12px 16px,transparent 16px 18px)}
</style></head><body>
<div class="left"><div class="logo">tl;da</div><h1>Know the job before you apply.</h1><div class="url">tlda.app · free job market index</div></div>
${receipt}
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  deviceScaleFactor: outArg ? 2 : 1,
});
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: here(OUT) });
await browser.close();
console.log(
  `wrote ${OUT.replace(/^(\.\.\/)+/, "")}${lines ? ` (numbers as of ${lines.head})` : " (no numbers)"}`,
);
