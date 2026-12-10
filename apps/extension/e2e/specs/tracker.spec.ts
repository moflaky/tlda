/**
 * Tracker redesign + dark mode.
 *  - Nothing wraps in a tracker row, and every row is the same height, at 320 / 400 / 700 px, in
 *    both themes, including the worst cases (long title, 40-character company, long status word
 *    plus a signal).
 *  - The theme switch applies at once, is saved, and is already on <html> before first paint.
 *  - System follows the OS; the on-page pill follows the job site's prefers-color-scheme.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";
import { LINKEDIN_LIVE } from "../fixtures/jobs";
import { onboard, pill } from "../support/panel";

const WIDTHS = [320, 400, 700] as const;
const THEMES = ["light", "dark"] as const;
const STATES = ["tracker", "tracker-long", "tracker-pass", "tracker-filtered"] as const;

const panelUrl = (id: string, query: string) =>
  `chrome-extension://${id}/src/sidepanel/index.html?${query}`;

interface RowReport {
  height: number;
  title: number;
  company: number;
  /** Every piece of the meta line sits inside the one 20px line (none dropped to a second). */
  metaInside: boolean[];
  metaHeight: number;
  spills: string[];
  /** Meta-line pieces whose text is cut off (must stay empty: nothing there is ever ellipsised). */
  metaCut: string[];
}

/** Geometry of every tracker row: line heights, whether the meta pieces share one line, spills. */
async function rows(p: Page): Promise<RowReport[]> {
  return p.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main ul > li")]
      .filter((li) => li.querySelector('button[aria-label^="More actions"]'))
      .map((li) => {
        const h = (el: Element | null) => el?.getBoundingClientRect().height ?? -1;
        const title = li.querySelector<HTMLElement>("button[title]")!;
        const company = li.querySelector<HTMLElement>("p[title]")!;
        const meta = li.querySelector<HTMLElement>("div.h-5")!;
        const spills: string[] = [];
        for (const el of [title, company, ...meta.querySelectorAll<HTMLElement>("span")]) {
          // A truncated piece has overflow hidden; anything else must not exceed its own box.
          const ox = getComputedStyle(el).overflowX;
          if (ox === "visible" && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
            spills.push(`${el.tagName} "${(el.textContent ?? "").slice(0, 20)}"`);
          }
        }
        return {
          height: Math.round(h(li) * 10) / 10,
          title: h(title),
          company: h(company),
          metaInside: [...meta.children].map((c) => {
            const m = meta.getBoundingClientRect();
            const r = c.getBoundingClientRect();
            // Under 360px the · separators are display:none (no box): nothing to place.
            if (r.width === 0 && r.height === 0) return true;
            return r.top >= m.top - 0.5 && r.bottom <= m.bottom + 0.5;
          }),
          metaHeight: h(meta),
          spills,
          metaCut: [...meta.children]
            .filter(
              (c) =>
                c.getClientRects().length > 0 &&
                (c.scrollWidth > c.clientWidth + 1 ||
                  (c as HTMLElement).offsetWidth < c.scrollWidth),
            )
            .map((c) => `${c.tagName} "${(c.textContent ?? "").slice(0, 20)}"`),
        };
      }),
  );
}

test("tracker rows never wrap and all have the same height (320 / 400 / 700, light and dark)", async ({
  api,
  launch,
}) => {
  test.setTimeout(300_000);
  const ext = await launch(api);
  const panel = await ext.openPanel();
  const problems: string[] = [];
  for (const state of STATES) {
    for (const theme of THEMES) {
      for (const width of WIDTHS) {
        await panel.setViewportSize({ width, height: 900 });
        await panel.goto(panelUrl(ext.extensionId, `state=${state}&theme=${theme}`));
        await panel.locator("main ul > li").first().waitFor();
        const rs = await rows(panel);
        const at = `${state}/${theme}@${width}`;
        expect(rs.length, at).toBeGreaterThan(1);
        // Exactly three single lines: title, company, meta.
        for (const r of rs) {
          if (r.title > 19) problems.push(`${at}: title wraps (${r.title}px)`);
          if (r.company > 17) problems.push(`${at}: company wraps (${r.company}px)`);
          if (r.metaHeight > 21 || r.metaInside.includes(false)) {
            problems.push(`${at}: meta wraps (${r.metaInside.join(",")} h${r.metaHeight})`);
          }
          if (r.metaCut.length) problems.push(`${at}: meta text cut off: ${r.metaCut.join(", ")}`);
          if (r.spills.length) problems.push(`${at}: spills ${r.spills.join(", ")}`);
        }
        const heights = new Set(rs.map((r) => r.height));
        if (heights.size !== 1)
          problems.push(`${at}: row heights differ ${[...heights].join(", ")}`);
      }
    }
  }
  expect(problems).toEqual([]);
});

test("every control in a tracker row is at least 44px tall", async ({ api, launch }) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.setViewportSize({ width: 400, height: 900 });
  await panel.goto(panelUrl(ext.extensionId, "state=tracker&theme=light"));
  await panel.locator("main ul > li").first().waitFor();
  // The visible control may be small; its tap area (a pseudo-element) is what counts, so probe it.
  const hit = await panel.evaluate(() => {
    const li = document.querySelectorAll<HTMLElement>("main ul > li")[1]!;
    const status = li.querySelector<HTMLElement>('button[aria-label^="Status:"]')!;
    const more = li.querySelector<HTMLElement>('button[aria-label^="More actions"]')!;
    const tall = (b: HTMLElement) => {
      const r = b.getBoundingClientRect();
      const probe = (y: number) =>
        document.elementFromPoint(r.left + r.width / 2, y) === b ||
        b.contains(document.elementFromPoint(r.left + r.width / 2, y));
      // Walk outwards from the centre until a point no longer belongs to the button.
      const cy = r.top + r.height / 2;
      let up = 0;
      while (probe(cy - up - 1) && up < 40) up++;
      let down = 0;
      while (probe(cy + down + 1) && down < 40) down++;
      return up + down + 1;
    };
    return { status: tall(status), more: tall(more) };
  });
  expect(hit.status).toBeGreaterThanOrEqual(44);
  expect(hit.more).toBeGreaterThanOrEqual(44);
  const more = await panel.getByRole("button", { name: /^More actions for Senior/ }).boundingBox();
  expect(more!.width).toBeGreaterThanOrEqual(44);
});

test("theme: switch applies at once, is saved, and is on <html> before first paint", async ({
  api,
  launch,
}) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  const url = panelUrl(ext.extensionId, "state=settings");
  await panel.goto(url);
  const bg = () => panel.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const attr = () => panel.evaluate(() => document.documentElement.getAttribute("data-theme"));

  await panel.emulateMedia({ colorScheme: "light" });
  await expect(panel.getByRole("button", { name: "System" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await attr()).toBeNull();
  expect(await bg()).toBe("rgb(247, 245, 239)");

  // Dark pinned while the OS is light.
  await panel.getByRole("button", { name: "Dark" }).click();
  await expect(panel.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
  expect(await attr()).toBe("dark");
  expect(await bg()).toBe("rgb(20, 21, 24)");
  const saved = await panel.evaluate(
    async () => (await chrome.storage.local.get("tlda.theme"))["tlda.theme"],
  );
  expect(saved).toBe("dark");

  // Reload: the attribute must be set while the document is still loading, before the first paint.
  await panel.addInitScript(() => {
    const w = window as unknown as {
      __theme?: { at: number; state: string; value: string | null };
    };
    // Observe the document itself: <html> does not exist yet when an init script runs.
    new MutationObserver(() => {
      const value = document.documentElement.getAttribute("data-theme");
      if (value && !w.__theme)
        w.__theme = { at: performance.now(), state: document.readyState, value };
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-theme"] });
  });
  await panel.reload();
  await panel.locator("main").waitFor();
  const boot = await panel.evaluate(() => {
    const w = window as unknown as {
      __theme?: { at: number; state: string; value: string | null };
    };
    const paint = performance.getEntriesByType("paint").find((e) => e.name === "first-paint");
    return { theme: w.__theme, paint: paint?.startTime ?? null };
  });
  expect(boot.theme?.value).toBe("dark");
  expect(boot.theme?.state).toBe("loading"); // set by the blocking script in <head>
  if (boot.paint !== null) expect(boot.theme!.at).toBeLessThan(boot.paint);
  expect(await bg()).toBe("rgb(20, 21, 24)");

  // Light pinned while the OS is dark; System follows the OS again.
  await panel.emulateMedia({ colorScheme: "dark" });
  await panel.getByRole("button", { name: "Light" }).click();
  expect(await bg()).toBe("rgb(247, 245, 239)");
  await panel.getByRole("button", { name: "System" }).click();
  expect(await attr()).toBeNull();
  expect(await bg()).toBe("rgb(20, 21, 24)");
  await panel.emulateMedia({ colorScheme: "light" });
  expect(await bg()).toBe("rgb(247, 245, 239)");
});

test("Google's dark button variant shows in dark mode", async ({ api, launch }) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.goto(panelUrl(ext.extensionId, "state=welcome&theme=dark"));
  const btn = panel.getByRole("button", { name: "Continue with Google" });
  await expect(btn).toBeVisible();
  const css = await btn.evaluate((el) => {
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, border: s.borderTopColor, color: s.color };
  });
  expect(css).toEqual({
    bg: "rgb(19, 19, 20)", // #131314
    border: "rgb(142, 145, 143)", // #8E918F
    color: "rgb(227, 227, 227)", // #E3E3E3
  });
  await panel.goto(panelUrl(ext.extensionId, "state=welcome&theme=light"));
  expect(await btn.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    "rgb(255, 255, 255)",
  );
});

test("the on-page pill follows the job site's prefers-color-scheme", async ({ api, launch }) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "pill-scheme@example.test");
  const read = (page: Page) =>
    page.evaluate(() => {
      const el = document
        .querySelector("tlda-root")!
        .shadowRoot!.querySelector<HTMLElement>(".pill")!;
      const s = getComputedStyle(el);
      return { bg: s.backgroundColor, color: s.color };
    });

  const light = await ext.context.newPage();
  await light.emulateMedia({ colorScheme: "light" });
  await light.goto(`https://www.linkedin.com${LINKEDIN_LIVE.path}`);
  await expect(pill(light)).toBeVisible({ timeout: 15_000 });
  expect(await read(light)).toEqual({ bg: "rgb(20, 22, 26)", color: "rgb(255, 255, 255)" });

  const dark = await ext.context.newPage();
  await dark.emulateMedia({ colorScheme: "dark" });
  await dark.goto(`https://www.linkedin.com${LINKEDIN_LIVE.path}`);
  await expect(pill(dark)).toBeVisible({ timeout: 15_000 });
  // Inverted: a light pill with dark text on a dark site; the ";" tile keeps its dark glyph on yellow.
  expect(await read(dark)).toEqual({ bg: "rgb(241, 239, 232)", color: "rgb(28, 30, 34)" });
  const tile = await dark.evaluate(() => {
    const el = document
      .querySelector("tlda-root")!
      .shadowRoot!.querySelector<HTMLElement>(".tile")!;
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, color: s.color };
  });
  expect(tile).toEqual({ bg: "rgb(255, 228, 92)", color: "rgb(20, 22, 26)" });
});
