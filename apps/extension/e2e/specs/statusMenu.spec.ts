/** The status menu is never clipped: fully inside the viewport and the topmost thing at its own points. */
import type { Page } from "@playwright/test";
import { expect, test } from "../support/test";

const WIDTHS = [320, 400, 700] as const;

async function show(p: Page, state: string, width: number, height = 800) {
  await p.setViewportSize({ width, height });
  await p.goto(p.url().split("?")[0]! + `?state=${state}`);
  await p.locator("header, main").first().waitFor();
  await p.emulateMedia({ reducedMotion: "reduce" });
}

async function expectMenuVisible(p: Page) {
  const menu = p.getByRole("menu", { name: "Application status" });
  await expect(menu).toBeVisible();
  const r = await p.evaluate(() => {
    const m = document.querySelector('[role="menu"]')!;
    const b = m.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const topmost = [...m.querySelectorAll('[role="menuitemradio"]')].map((item) => {
      const ib = item.getBoundingClientRect();
      const hit = document.elementFromPoint(ib.left + ib.width / 2, ib.top + ib.height / 2);
      return !!hit && m.contains(hit);
    });
    return { top: b.top, left: b.left, right: b.right, bottom: b.bottom, vw, vh, topmost };
  });
  expect(r.top).toBeGreaterThanOrEqual(0);
  expect(r.left).toBeGreaterThanOrEqual(0);
  expect(r.right).toBeLessThanOrEqual(r.vw);
  expect(r.bottom).toBeLessThanOrEqual(r.vh);
  expect(r.topmost).toHaveLength(7);
  expect(r.topmost.every(Boolean)).toBe(true);
}

for (const [state, where] of [
  ["results", "the verdict strip"],
  ["tracker-pass", "a tracker row"],
] as const) {
  test(`status menu in ${where} is fully visible and topmost at 320, 400 and 700`, async ({
    api,
    launch,
  }) => {
    const ext = await launch(api);
    const panel = await ext.openPanel();
    await panel.goto(
      `chrome-extension://${ext.extensionId}/src/sidepanel/index.html?state=welcome`,
    );
    await panel.locator("main").waitFor();
    for (const width of WIDTHS) {
      await show(panel, state, width);
      await panel
        .getByRole("button", { name: /Change status/ })
        .first()
        .click();
      await expectMenuVisible(panel);
      await panel.keyboard.press("Escape");
      await expect(panel.getByRole("menu")).toHaveCount(0);
      await expect(panel.getByRole("button", { name: /Change status/ }).first()).toBeFocused();
    }
  });
}

test("status menu flips upward when the trigger is near the bottom of a short panel", async ({
  api,
  launch,
}) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.goto(`chrome-extension://${ext.extensionId}/src/sidepanel/index.html?state=welcome`);
  await panel.locator("main").waitFor();
  await show(panel, "tracker-pass", 400, 420);
  const trigger = panel.getByRole("button", { name: /Change status/ }).last();
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  await expectMenuVisible(panel);
});
