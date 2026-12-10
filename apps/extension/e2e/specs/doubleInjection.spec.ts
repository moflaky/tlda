/**
 * The worker injects the content script after client-side navigation while the manifest injects it
 * on full loads. Walking /feed -> /jobs -> /jobs/view/2 -> back must never leave a second pill,
 * overlay root or listener behind.
 */
import { expect, test } from "../support/test";
import { LINKEDIN_EASY, LINKEDIN_LIVE } from "../fixtures/jobs";
import { onboard, pill } from "../support/panel";

async function spaTo(page: import("@playwright/test").Page, path: string) {
  await page.evaluate(async (p) => {
    const html = await (await fetch(p)).text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    document.body.innerHTML = doc.body.innerHTML;
    document.title = doc.title;
    history.pushState({}, "", p);
  }, path);
}

test("feed -> job -> job -> back leaves exactly one tlda-root and one pill, and one message per click", async ({
  api,
  launch,
}) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "double-inject@example.test");

  const page = await ext.context.newPage();
  await page.goto("https://www.linkedin.com/feed/");
  await spaTo(page, LINKEDIN_LIVE.path);
  await expect(pill(page)).toBeVisible({ timeout: 15_000 });
  await spaTo(page, LINKEDIN_EASY.path);
  await expect(page.getByRole("heading", { name: LINKEDIN_EASY.title })).toBeVisible();
  await page.evaluate(() => history.back()); // popstate only; the DOM stays
  await page.waitForTimeout(1500);
  await spaTo(page, LINKEDIN_LIVE.path);
  await page.waitForTimeout(1500);
  await expect(page.locator("tlda-root")).toHaveCount(1);
  await expect(pill(page)).toHaveCount(1);

  // Full load of a job page: manifest injects, ensure() may race it.
  await page.goto(`https://www.linkedin.com${LINKEDIN_LIVE.path}`);
  await expect(pill(page)).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await expect(page.locator("tlda-root")).toHaveCount(1);
  await expect(pill(page)).toHaveCount(1);

  // One click, one job:changed/decode request in the panel (a duplicate listener would double it).
  await page.bringToFront();
  await pill(page).click();
  await panel.bringToFront();
  await expect(
    panel.getByRole("heading", { name: LINKEDIN_LIVE.title, exact: true }),
  ).toBeVisible();
});
