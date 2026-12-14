import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const ROUTES = ["/", "/privacy", "/terms"];

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [360, 1280]) {
    test.describe(`${colorScheme} ${width}px`, () => {
      test.use({ colorScheme, viewport: { width, height: 800 } });

      for (const route of ROUTES) {
        test(`${route}: no axe violations, no horizontal scroll, no other origin`, async ({
          page,
        }) => {
          const external: string[] = [];
          page.on("request", (r) => {
            if (!r.url().startsWith("http://localhost:4173")) external.push(r.url());
          });
          await page.goto(route);
          await page.evaluate(() => document.fonts.ready);

          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
            .analyze();
          expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(width);
          expect(external).toEqual([]);
        });
      }
    });
  }
}

test("home shows the placeholder", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("tl;da — Job Market Index");
  await expect(page).toHaveTitle(/Job Market Index/);
  await expect(page.getByText("Coming soon.")).toBeVisible();
});

test("each route has its own title and h1", async ({ page }) => {
  for (const [route, h1] of [
    ["/privacy", "Privacy policy"],
    ["/terms", "Terms of use"],
  ]) {
    await page.goto(route!);
    await expect(page.locator("h1")).toHaveText(h1!);
    await expect(page).toHaveTitle(new RegExp(h1!));
  }
});
