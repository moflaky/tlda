/**
 * LinkedIn is a single-page app: Feed -> Jobs is a pushState, not a page load, so the manifest's
 * content script (matches /jobs/*) never runs. The worker must inject it when the tab's URL
 * becomes a supported page.
 */
import { expect, test } from "../support/test";
import { LINKEDIN_LIVE } from "../fixtures/jobs";
import { onboard, pill } from "../support/panel";

test("client-side navigation from /feed to a job injects the content script and shows the pill", async ({
  api,
  launch,
}) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "spa-nav@example.test");

  const page = await ext.context.newPage();
  await page.goto("https://www.linkedin.com/feed/");
  await expect(page.getByRole("heading", { name: "Feed" })).toBeVisible();
  await expect(pill(page)).toHaveCount(0);

  // What LinkedIn does on "Jobs": fetch the view, swap the DOM, pushState (no document load).
  await page.evaluate(async (path) => {
    const html = await (await fetch(path)).text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    document.body.innerHTML = doc.body.innerHTML;
    document.title = doc.title;
    history.pushState({}, "", path);
  }, LINKEDIN_LIVE.path);

  await expect(pill(page)).toBeVisible({ timeout: 15_000 });
  // Only one pill, even though the manifest script and the injected one can both be asked to run.
  await expect(page.locator("tlda-root")).toHaveCount(1);
});
