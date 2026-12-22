/**
 * Renders docs/images/linkedin-stack-fit.png (1200×627 at 2x), the launch image for the stack fit page: the
 * home page button blown up, skill tags around it and hand-drawn arrows pointing in. Not served by the site.
 * `pnpm --filter site linkedin`. Colours come from tokens.css and type from the bundled fonts.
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

/** Skill tags: label, left, top, tilt in degrees. */
const TAGS = [
  ["C#", 60, 226, -8],
  ["React", 34, 346, 5],
  ["Python", 60, 474, -6],
  ["Azure", 1020, 222, 7],
  ["Node.js", 1024, 350, -5],
  ["SQL", 1048, 474, 8],
];
/** Arrows from each tag to the button: a curve, then the two strokes of the head. */
const ARROWS = [
  "M156 244 C182 236 200 248 211 280 M188 262 L212 281 L219 252",
  "M168 372 C180 384 194 384 210 370 M184 364 L211 369 L204 396",
  "M212 502 C250 508 280 500 296 476 M270 480 L297 474 L300 502",
  "M1006 244 C984 238 970 248 962 276 M954 250 L961 277 L986 263",
  "M1012 384 C998 396 982 396 966 382 M992 374 L965 381 L974 407",
  "M1034 504 C990 512 944 500 918 470 M916 498 L917 469 L945 475",
];

const html = `<!doctype html><html data-theme="light"><head><style>
${tokens}
@font-face{font-family:"Archivo";font-weight:400 900;font-stretch:100% 125%;src:url(data:font/woff2;base64,${b64("archivo-latin-wdth.woff2")})}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:627px;overflow:hidden;position:relative;background:var(--tl-coral);color:var(--tl-on-coral);font-family:var(--tl-font-sans)}
body>*{position:absolute}
.rays{inset:0;background:repeating-conic-gradient(from 3deg at 50% 57%,color-mix(in oklab,var(--tl-slip) 13%,transparent) 0 7.5deg,transparent 7.5deg 15deg)}
.d{font-weight:var(--tl-display-weight);font-stretch:var(--tl-display-stretch);letter-spacing:-0.035em}
h1{left:0;right:28px;top:92px;text-align:center;font-size:74px;line-height:1;white-space:nowrap}
.logo{left:48px;top:30px;background:var(--tl-on-coral);color:var(--tl-coral);border-radius:12px;padding:7px 16px;font-size:28px;line-height:1.1}
.btn{left:226px;top:246px;width:716px;height:196px;transform:rotate(-2deg);border-radius:36px;background:var(--tl-band);color:var(--tl-slip);
  display:flex;align-items:center;justify-content:space-between;padding:0 36px 0 44px;box-shadow:0 14px 0 color-mix(in oklab,var(--tl-on-coral) 55%,var(--tl-coral)),0 34px 50px -12px color-mix(in oklab,var(--tl-on-coral) 55%,transparent)}
.btn b{font-size:66px;line-height:.98}
.go{width:124px;height:124px;border-radius:50%;background:var(--tl-coral);display:grid;place-items:center}
.go svg{width:70px}
.tag{background:var(--tl-slip);color:var(--tl-slip-ink);border-radius:999px;padding:10px 22px;font-weight:750;font-size:28px;line-height:1.15;box-shadow:0 5px 0 color-mix(in oklab,var(--tl-on-coral) 45%,var(--tl-coral))}
.ink{inset:0;width:1200px;height:627px;fill:none;stroke:var(--tl-on-coral);stroke-width:6;stroke-linecap:round;stroke-linejoin:round}
.cursor{left:868px;top:352px;width:92px;transform:rotate(-6deg);filter:drop-shadow(0 6px 5px rgb(0 0 0 / .35))}
.new{right:28px;top:22px;width:126px;height:126px;transform:rotate(11deg)}
.new span{position:absolute;inset:0;display:grid;place-items:center;font-size:33px;color:var(--tl-slip)}
.foot{left:0;right:0;bottom:36px;text-align:center;font-size:29px;font-weight:650}
.foot b{font-weight:850}
</style></head><body>
<div class="rays"></div>
<div class="logo d">tl;da</div>
<h1 class="d">Got skills? Press this.</h1>
<div class="new d"><svg viewBox="-50 -50 100 100"><path fill="var(--tl-band)" d="${star(14, 49, 40)}"/></svg><span>NEW</span></div>
<div class="btn"><b class="d">Find jobs for<br>your stack</b><span class="go"><svg viewBox="0 0 24 24" fill="none" stroke="var(--tl-on-coral)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h17M13 5l7 7-7 7"/></svg></span></div>
${TAGS.map(([t, x, y, r]) => `<div class="tag" style="left:${x}px;top:${y}px;transform:rotate(${r}deg)">${t}</div>`).join("")}
<svg class="ink" viewBox="0 0 1200 627">${ARROWS.map((d) => `<path d="${d}"/>`).join("")}
<path d="M898 166 C914 200 880 210 870 192 C864 174 892 170 890 220 M872 204 L890 222 L906 201"/></svg>
<svg class="cursor" viewBox="0 0 24 24"><path d="M5 2l14 12.2-6.2.6 3.6 7-3 1.5-3.5-7.1L5 20.5z" fill="var(--tl-slip)" stroke="var(--tl-on-coral)" stroke-width="1.6" stroke-linejoin="round"/></svg>
<p class="foot"><b>tlda.app</b> · free, no sign-up · tech jobs from company job boards</p>
</body></html>`;

/** An n-pointed star outline around 0,0. */
function star(n, outer, inner) {
  return (
    Array.from({ length: n * 2 }, (_, i) => {
      const a = (Math.PI * i) / n;
      const r = i % 2 ? inner : outer;
      return `${i ? "L" : "M"}${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
    }).join("") + "Z"
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1200, height: 627 },
  deviceScaleFactor: 2,
});
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: here("../../../docs/images/linkedin-stack-fit.png") });
await browser.close();
console.log("wrote docs/images/linkedin-stack-fit.png");
