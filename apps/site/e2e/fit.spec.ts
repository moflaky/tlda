import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mockApi } from "./mock";

const ORIGIN = "http://localhost:4173";

async function noSeriousAxe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
    .analyze();
  expect(
    violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes[0]?.target}`),
  ).toEqual([]);
}

const count = (page: Page) => page.locator("p.fit-count");

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-21T12:00:00Z"));
});

test("with no skills it says so and downloads no index", async ({ page }) => {
  const log = await mockApi(page);
  await page.goto("/fit");
  await expect(page.locator("h1")).toHaveText("Find postings for your stack");
  await expect(page.getByText("No skills yet")).toBeVisible();
  expect(log.filter((l) => l.includes("/v1/fit"))).toEqual([]);
  await noSeriousAxe(page);
});

test("a search keeps its state in the address, survives a reload and announces the count", async ({
  page,
}) => {
  const log = await mockApi(page);
  await page.goto("/fit");
  await page.getByLabel("Your skills").fill("c#");
  await page
    .getByRole("group", { name: "Matching skills" })
    .getByRole("button", { name: "C#", exact: true })
    .click();
  await page.getByLabel("Your skills").fill("azure");
  await page.getByRole("button", { name: "Azure", exact: true }).click();
  await page.getByLabel("Minimum skills in common").selectOption("2");
  await expect(page).toHaveURL(`${ORIGIN}/fit?skills=csharp,azure&min=2`);
  await expect(count(page)).toHaveText("2 open postings with at least 2 of your skills.");
  await expect(count(page)).toHaveAttribute("role", "status");
  expect(log).toContain("/v1/fit/index");
  expect(log).toContain("/v1/fit/index/remote-1");
  expect(log).toContain("/v1/fit/index/onsite-1");

  const items = page.getByRole("list", { name: "Matching postings" }).getByRole("listitem");
  // Equal misses: the newer one comes first.
  await expect(items.first()).toContainText("Platform Engineer");
  const first = items.filter({ hasText: "Senior .NET Engineer" });
  await expect(first).toContainText("Senior .NET Engineer");
  await expect(first).toContainText("Acme Robotics");
  await expect(first).toContainText("years asked: 5+");
  await expect(first).toContainText("C#, Azure");
  await expect(first).toContainText("SQL or PostgreSQL");
  await expect(first).toContainText("Last checked Dec 20, 2026");
  await expect(first.getByRole("link", { name: "Senior .NET Engineer" })).toHaveAttribute(
    "href",
    "/posting/5001",
  );
  await expect(first.getByRole("link", { name: /Acme Robotics on tl;da/ })).toHaveAttribute(
    "href",
    "/company/acme-robotics",
  );
  await expect(page.getByText(/perfect match|\d%/i)).toHaveCount(0);
  await noSeriousAxe(page);

  await page.reload();
  await expect(page).toHaveURL(`${ORIGIN}/fit?skills=csharp,azure&min=2`);
  await expect(page.getByRole("button", { name: "Remove C#" })).toBeVisible();
  await expect(page.getByLabel("Minimum skills in common")).toHaveValue("2");
  await expect(count(page)).toHaveText("2 open postings with at least 2 of your skills.");
});

test("remote only shows the country control and applies it; remote off ignores it", async ({
  page,
}) => {
  await mockApi(page);
  await page.goto("/fit?skills=csharp,azure&min=2&remote=1");
  await expect(page.getByRole("group", { name: "Country" })).toBeVisible();
  await expect(count(page)).toHaveText("2 open postings with at least 2 of your skills.");
  await page.getByRole("button", { name: "United States" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/fit?skills=csharp,azure&min=2&remote=1&country=us`);
  await expect(count(page)).toHaveText("1 open posting with at least 2 of your skills.");
  await page.getByRole("button", { name: "Any location" }).click();
  await expect(page.getByRole("group", { name: "Country" })).toHaveCount(0);
  await expect(page).toHaveURL(`${ORIGIN}/fit?skills=csharp,azure&min=2`);
});

test("names unknown skills in the address and ignores them", async ({ page }) => {
  await mockApi(page);
  await page.goto("/fit?skills=csharp,cobol99&min=1");
  await expect(page.getByText("We ignored 1 skill we do not recognise: cobol99.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove C#" })).toBeVisible();
});

test("an empty result says what to loosen", async ({ page }) => {
  await mockApi(page);
  await page.goto("/fit?skills=rust,haskell,elixir&remote=1&country=us");
  await expect(count(page)).toHaveText("No open postings match.");
  await expect(page.getByText(/Lower the minimum\./)).toBeVisible();
  await expect(page.getByText(/Set the country to Any\./)).toBeVisible();
  await expect(page.getByText(/Turn off remote only\./)).toBeVisible();
  await noSeriousAxe(page);
});

test("a failed index shows the error with a retry", async ({ page }) => {
  await mockApi(page);
  let fail = true;
  await page.route("**/v1/fit/index", (r) =>
    fail ? r.fulfill({ status: 500, body: "{}" }) : r.fallback(),
  );
  await page.goto("/fit?skills=csharp");
  await expect(page.getByRole("alert")).toContainText("Something went wrong");
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(count(page)).toBeVisible();
});
