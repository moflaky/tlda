/**
 * Renders docs/images/portfolio-stack-fit.jpg (1280x720 at 2x), the tl;da picture for the 16:9 project card on the
 * portfolio site: big type that survives a small card, and the /fit list tilted over sun rays. Not served by the site.
 * `pnpm --filter site portfolio`. Colours come from tokens.css and type from the bundled fonts.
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

/** Example rows: title, skills matched, skills missing, line under the meter, pay. No company names. */
const ROWS = [
  ["Full Stack Engineer", 4, 0, "4 match, none missing", "$150K–$200K"],
  ["Software Engineer", 3, 0, "3 match, none missing", "$160K–$240K"],
  ["Product Engineer", 4, 1, "Missing GraphQL", "$174K–$245K"],
];
const TAGS = [
  ["React", 632, 74, -7],
  ["TypeScript", 806, 46, 4],
  ["Node.js", 1046, 72, -4],
];

const html = `<!doctype html><html data-theme="light"><head><style>
${tokens}
@font-face{font-family:"Archivo";font-weight:400 900;font-stretch:100% 125%;src:url(data:font/woff2;base64,${b64("archivo-latin-wdth.woff2")})}
*{box-sizing:border-box;margin:0}
body{width:1280px;height:720px;overflow:hidden;position:relative;background:var(--tl-coral);color:var(--tl-on-coral);font-family:var(--tl-font-sans)}
body>*{position:absolute}
.rays{inset:0;background:repeating-conic-gradient(from 3deg at 70% 58%,color-mix(in oklab,var(--tl-slip) 13%,transparent) 0 7.5deg,transparent 7.5deg 15deg)}
.d{font-weight:var(--tl-display-weight);font-stretch:var(--tl-display-stretch);letter-spacing:-0.035em}
.logo{left:56px;top:52px;background:var(--tl-on-coral);color:var(--tl-coral);border-radius:14px;padding:9px 20px;font-size:40px;line-height:1.1}
h1{left:56px;top:204px;font-size:98px;line-height:.95}
.foot{left:58px;bottom:56px;font-size:32px;font-weight:650}
.foot b{font-weight:850}
.tag{background:var(--tl-slip);color:var(--tl-slip-ink);border-radius:999px;padding:10px 24px;font-weight:750;font-size:32px;line-height:1.15;box-shadow:0 6px 0 color-mix(in oklab,var(--tl-on-coral) 45%,var(--tl-coral))}
.list{left:604px;top:168px;width:628px;transform:rotate(-2.5deg);border-radius:32px;background:var(--tl-band);color:var(--tl-slip);
  box-shadow:0 14px 0 color-mix(in oklab,var(--tl-on-coral) 55%,var(--tl-coral)),0 34px 50px -12px color-mix(in oklab,var(--tl-on-coral) 55%,transparent)}
.row{padding:22px 32px 24px}
.row+.row{border-top:2px solid color-mix(in oklab,var(--tl-slip) 16%,transparent)}
.top{display:flex;justify-content:space-between;align-items:baseline;white-space:nowrap}
.top b{font-size:32px;font-weight:800;letter-spacing:-.02em}
.top span{font-size:26px;font-weight:750}
.bot{display:flex;align-items:center;gap:18px;margin-top:14px;font-size:24px;font-weight:600}
.m{display:flex;gap:6px}
.m i{width:42px;height:15px;border-radius:5px;background:var(--tl-coral)}
.m i.no{background:none;border:2px solid color-mix(in oklab,var(--tl-slip) 60%,transparent)}
.cursor{left:1136px;top:478px;width:92px;transform:rotate(-6deg);filter:drop-shadow(0 6px 5px rgb(0 0 0 / .35))}
</style></head><body>
<div class="rays"></div>
<div class="logo d">tl;da</div>
<h1 class="d">Find jobs<br>for your<br>stack.</h1>
<p class="foot"><b>tlda.app</b> · free, no sign-up</p>
<div class="list">${ROWS.map(([t, yes, no, note, pay]) => `<div class="row"><div class="top"><b>${t}</b><span>${pay}</span></div><div class="bot"><span class="m">${"<i></i>".repeat(yes)}${'<i class="no"></i>'.repeat(no)}</span>${note}</div></div>`).join("")}</div>
${TAGS.map(([t, x, y, r]) => `<div class="tag" style="left:${x}px;top:${y}px;transform:rotate(${r}deg)">${t}</div>`).join("")}
<svg class="cursor" viewBox="0 0 24 24"><path d="M5 2l14 12.2-6.2.6 3.6 7-3 1.5-3.5-7.1L5 20.5z" fill="var(--tl-slip)" stroke="var(--tl-on-coral)" stroke-width="1.6" stroke-linejoin="round"/></svg>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1280, height: 720 },
  deviceScaleFactor: 2,
});
await page.setContent(html, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({
  path: here("../../../docs/images/portfolio-stack-fit.jpg"),
  type: "jpeg",
  quality: 88,
});
await browser.close();
console.log("wrote docs/images/portfolio-stack-fit.jpg");
