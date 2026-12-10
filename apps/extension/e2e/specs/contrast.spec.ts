/**
 * Rendered contrast audit: every dev state, light and dark, plus the floating menus. For each piece
 * of visible text it composites the real colours (text over the nearest opaque background, with
 * the translucent marker behind key phrases) and requires WCAG AA: 4.5:1, or 3:1 for large text.
 * Decorative text (aria-hidden), disabled controls and placeholders are skipped. The token-level
 * table is docs/design/contrast.md (packages/ui/test/contrast.test.ts).
 *
 *   CONTRAST_REPORT=1 prints the lowest ratio of every state.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";

const THEMES = ["light", "dark"] as const;

interface Finding {
  text: string;
  ratio: number;
  need: number;
  fg: string;
  bg: string;
}

async function audit(p: Page): Promise<{ failing: Finding[]; lowest: number; checked: number }> {
  return p.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    type RGBA = [number, number, number, number];
    const cache = new Map<string, RGBA>();
    const rgba = (css: string): RGBA => {
      const hit = cache.get(css);
      if (hit) return hit;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      // getImageData is premultiplied-free; alpha is 0-255.
      const out: RGBA = [d[0]!, d[1]!, d[2]!, d[3]! / 255];
      cache.set(css, out);
      return out;
    };
    const over = (top: RGBA, under: RGBA): RGBA => [
      top[0] * top[3] + under[0] * (1 - top[3]),
      top[1] * top[3] + under[1] * (1 - top[3]),
      top[2] * top[3] + under[2] * (1 - top[3]),
      1,
    ];
    const lum = (c: RGBA) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const ratio = (a: RGBA, b: RGBA) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
      return (hi + 0.05) / (lo + 0.05);
    };
    /** The opaque colour behind `el`, and the marker colour when a gradient highlights it. */
    const behind = (el: Element): { bg: RGBA; marker: RGBA | null } => {
      const layers: RGBA[] = [];
      let marker: RGBA | null = null;
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        const c = rgba(cs.backgroundColor);
        if (c[3] > 0) layers.push(c);
        const g = /rgba?\([^)]*\)|color\([^)]*\)/.exec(cs.backgroundImage);
        if (!marker && cs.backgroundImage.includes("gradient") && g) marker = rgba(g[0]);
        if (c[3] === 1) break;
      }
      let bg: RGBA = rgba(getComputedStyle(document.body).backgroundColor);
      if (bg[3] < 1) bg = [255, 255, 255, 1];
      for (const l of layers.reverse()) bg = over(l, bg);
      return { bg, marker };
    };
    const failing: Finding[] = [];
    let lowest = 99;
    let checked = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || seen.has(el) || !(n.textContent ?? "").trim()) continue;
      seen.add(el);
      if (el.closest('[aria-hidden="true"], .sr-only, [disabled], script, style')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      const { bg, marker } = behind(el);
      const fg = rgba(cs.color);
      const size = parseFloat(cs.fontSize);
      const bold = Number(cs.fontWeight) >= 700;
      const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
      const fgOn = (b: RGBA) => over(fg, b);
      const against = [ratio(fgOn(bg), bg)];
      if (marker) against.push(ratio(fgOn(over(marker, bg)), over(marker, bg)));
      const worst = Math.min(...against);
      checked++;
      lowest = Math.min(lowest, worst);
      if (worst < need) {
        failing.push({
          text: (n.textContent ?? "").trim().slice(0, 40),
          ratio: Math.round(worst * 100) / 100,
          need,
          fg: cs.color,
          bg: `rgb(${bg.slice(0, 3).map(Math.round).join(", ")})`,
        });
      }
    }
    return { failing: failing.slice(0, 6), lowest: Math.round(lowest * 100) / 100, checked };
  });
}

async function show(p: Page, id: string, state: string, theme: string) {
  await p.setViewportSize({ width: 400, height: 900 });
  await p.goto(`chrome-extension://${id}/src/sidepanel/index.html?state=${state}&theme=${theme}`);
  await p.locator("header, main").first().waitFor();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.waitForTimeout(60);
}

test("every state meets WCAG AA text contrast in light and dark", async ({ api, launch }) => {
  test.setTimeout(900_000);
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.goto(`chrome-extension://${ext.extensionId}/src/sidepanel/index.html?state=welcome`);
  await panel.locator("main").waitFor();
  const names = await panel.evaluate(
    () => (globalThis as unknown as { __TLDA_STATES__?: string[] }).__TLDA_STATES__ ?? [],
  );
  const problems: string[] = [];
  const report: string[] = [];
  const check = async (label: string, theme: string) => {
    const r = await audit(panel);
    if (process.env.CONTRAST_REPORT === "1")
      report.push(`${label} ${theme}: ${r.lowest} (${r.checked})`);
    for (const f of r.failing) {
      problems.push(`${label} [${theme}] "${f.text}" ${f.ratio} < ${f.need} (${f.fg} on ${f.bg})`);
    }
  };
  for (const theme of THEMES) {
    for (const name of names) {
      await show(panel, ext.extensionId, name, theme);
      await check(name, theme);
    }
    // Floating menus and open panes.
    const opens: Array<[string, string, string, string]> = [
      ["tracker", "button", "More actions for Senior", "tracker row menu"],
      ["tracker", "button", "Status: Applied", "tracker status menu"],
      ["tracker-filtered", "button", "Filter, 1 on", "tracker filter menu"],
      ["results", "button", "Change status", "result status menu"],
    ];
    for (const [state, role, name, label] of opens) {
      await show(panel, ext.extensionId, state, theme);
      await panel
        .getByRole(role as "button", { name: new RegExp(name) })
        .first()
        .click();
      await check(label, theme);
    }
  }
  if (process.env.CONTRAST_REPORT === "1") console.log(report.join("\n"));
  expect(problems).toEqual([]);
});
