/**
 * Renders the two pictures of the site, in the look of the home page (sun rays, headline, skill tags, the
 * stack fit button and the market receipt):
 * - public/og-home.png (1200×630), the Open Graph image that link previews show;
 * - docs/images/banner.png (1280x640 at 2x), the top of the README. Not served by the site.
 * `pnpm --filter site og`. The receipt reads https://tlda.app/v1/pulse when the script runs. Re-run after a
 * brand change, commit the PNGs, and give the Open Graph image a new file name in index.html when the look
 * changes, so link previews that cached the old image fetch the new one.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const tokens = readFileSync(here("../../../packages/ui/tokens.css"), "utf8").replace(
  /@import[^;]*;/g,
  "",
);
const b64 = (file) => readFileSync(here(`../src/fonts/${file}`)).toString("base64");

const res = await fetch("https://tlda.app/v1/pulse", { headers: { "user-agent": "tlda-og/1.0" } });
if (!res.ok) throw new Error(`pulse answered ${res.status}`);
const p = await res.json();
const n = (x) => Number(x).toLocaleString("en-US");
/** Pay is in cents a year. */
const k = (cents) => `$${Math.round(cents / 100_000)}K`;
const day = new Date(`${p.as_of}T00:00:00Z`).toLocaleDateString("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const line = ([label, value]) => `<div class="l"><span>${label}</span><span>${value}</span></div>`;
const ROWS = [
  ["Open jobs", n(p.market.open_count)],
  ["Opened, 7 days", `+${n(p.week.opened)}`],
  ["Closed, 7 days", `−${n(p.week.closed)}`],
  ["Up over a year", n(p.ages.over_year)],
  ["List pay, of checked", `${Math.round(p.market.pct_with_salary)}%`],
];
/** Skill, left, top, degrees. */
const TAGS = [
  ["React", 56, 362, -4],
  ["Python", 186, 360, 3],
  ["SQL", 334, 362, -2],
];

/** The design is 1280×640; a taller page gets more rays above and below it. */
const html = (height) => `<!doctype html><html data-theme="light"><head><style>
${tokens}
@font-face{font-family:"Archivo";font-weight:400 900;font-stretch:100% 125%;src:url(data:font/woff2;base64,${b64("archivo-latin-wdth.woff2")})}
@font-face{font-family:"Geist Mono";font-weight:500;src:url(data:font/woff2;base64,${b64("geist-mono-latin-500-normal.woff2")})}
*{box-sizing:border-box;margin:0}
body{width:1280px;height:${height}px;overflow:hidden;position:relative;background:var(--tl-coral);color:var(--tl-on-coral);font-family:var(--tl-font-sans)}
body>*{position:absolute}
.stage{left:0;top:${(height - 640) / 2}px;width:1280px;height:640px}
.stage>*{position:absolute}
.rays{inset:0;background:repeating-conic-gradient(from 3deg at 42% 96%,color-mix(in oklab,var(--tl-slip) 13%,transparent) 0 7.5deg,transparent 7.5deg 15deg)}
.d{font-weight:var(--tl-display-weight);font-stretch:var(--tl-display-stretch);letter-spacing:-0.035em}
.logo{left:56px;top:40px;background:var(--tl-on-coral);color:var(--tl-coral);border-radius:14px;padding:7px 18px;font-size:34px;line-height:1.1}
h1{left:54px;top:148px;font-size:76px;line-height:1;white-space:nowrap}
.tag{background:var(--tl-slip);color:var(--tl-slip-ink);border-radius:999px;padding:9px 24px;font-weight:750;font-size:27px;line-height:1.15;box-shadow:0 6px 0 color-mix(in oklab,var(--tl-on-coral) 45%,var(--tl-coral))}
.button{left:56px;top:452px;width:668px;height:132px;padding:0 28px 0 36px;display:flex;align-items:center;justify-content:space-between;transform:rotate(-1.2deg);border-radius:30px;background:var(--tl-band);color:var(--tl-slip);
  box-shadow:0 13px 0 color-mix(in oklab,var(--tl-on-coral) 55%,var(--tl-coral)),0 30px 44px -12px color-mix(in oklab,var(--tl-on-coral) 55%,transparent)}
.button b{font-size:37px;white-space:nowrap}
.button i{flex:none;width:80px;height:80px;border-radius:50%;background:var(--tl-coral);color:var(--tl-on-coral);display:grid;place-items:center}
.button svg{width:44px}
.cursor{left:688px;top:530px;width:70px;transform:rotate(-6deg);filter:drop-shadow(0 6px 5px rgb(0 0 0 / .35))}
.receipt{left:806px;top:48px;width:420px;background:var(--tl-slip);color:var(--tl-slip-ink);font:500 22px/1.55 var(--tl-font-mono);padding:26px 30px 40px;
  border-radius:4px 4px 0 0;transform:rotate(2deg);
  -webkit-mask:radial-gradient(9px at 50% 100%,#0000 98%,#000) bottom/18px 100% repeat-x,linear-gradient(#000 0 0) top/100% calc(100% - 9px) no-repeat}
.receipt h2{text-align:center;font:500 31px var(--tl-font-mono);letter-spacing:-0.03em}
.receipt .c{text-align:center;font-size:17px;color:var(--tl-slip-2)}
.receipt hr{border:0;border-top:2px dashed var(--tl-slip-2);margin:13px 0}
.receipt .l{display:flex;justify-content:space-between;gap:12px;white-space:nowrap;font-size:20px}
.receipt .pay .l{font-size:26px}
.receipt .code{height:40px;margin-top:14px;background:repeating-linear-gradient(90deg,var(--tl-slip-ink) 0 3px,transparent 3px 6px,
  var(--tl-slip-ink) 6px 7px,transparent 7px 12px,var(--tl-slip-ink) 12px 16px,transparent 16px 18px)}
</style></head><body>
<div class="rays"></div>
<main class="stage">
<div class="logo d">tl;da</div>
<h1 class="d">Know the job<br>before you apply.</h1>
${TAGS.map(([t, x, y, r]) => `<div class="tag" style="left:${x}px;top:${y}px;transform:rotate(${r}deg)">${t}</div>`).join("")}
<div class="button"><b class="d">Find jobs for your stack</b><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg></i></div>
<svg class="cursor" viewBox="0 0 24 24"><path d="M5 2l14 12.2-6.2.6 3.6 7-3 1.5-3.5-7.1L5 20.5z" fill="var(--tl-slip)" stroke="var(--tl-on-coral)" stroke-width="1.6" stroke-linejoin="round"/></svg>
<section class="receipt"><h2>tl;da market</h2><p class="c">${day} · ${n(p.ages.companies)} boards</p><hr />
${ROWS.map(line).join("")}<hr />
<div class="pay">${line(["<b>Middle pay</b>", `<b>${k(p.market.salary_p50)}</b>`])}</div>${line(["Software", k(p.software_salary_p50)])}
<hr /><p class="c">Facts, not verdicts.</p><div class="code"></div></section>
</main>
</body></html>`;

/** [file from this folder, page height, device scale] */
const SHOTS = [
  // 1280×672 at 0.9375 is exactly 1200×630.
  ["../public/og-home.png", 672, 0.9375],
  ["../../../docs/images/banner.png", 640, 2],
];

const browser = await chromium.launch();
for (const [file, height, deviceScaleFactor] of SHOTS) {
  const page = await browser.newPage({ viewport: { width: 1280, height }, deviceScaleFactor });
  await page.setContent(html(height), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: here(file) });
  await page.close();
  console.log(`wrote ${file.replace(/^(\.\.\/)+/, "")} (numbers as of ${day})`);
}
await browser.close();
