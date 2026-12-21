import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FIT_PARTS, mockApi } from "./mock";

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
  await expect(page.locator("h1")).toHaveText("Find jobs for your stack");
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
  await expect(first).toContainText("Yours");
  await expect(first).toContainText("Also asks for");
  await expect(first).toContainText("Last checked Dec 20, 2026");
  await expect(first.getByRole("link", { name: "Senior .NET Engineer" })).toHaveAttribute(
    "href",
    "/posting/5001",
  );
  await expect(first.getByRole("link", { name: /Acme Robotics on tl;da/ })).toHaveAttribute(
    "href",
    "/company/acme-robotics",
  );
  await expect(page.getByText(/perfect match|\d%|required/i)).toHaveCount(0);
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

const LAST_VISIT_KEY = "tlda.fit.lastVisit";
const NEW_BADGE = ".tag.new";

/** Sets a return visit: the browser last visited on `iso`. Clears this tab's memory of an earlier load. */
async function returnVisitOn(page: Page, iso: string) {
  await page.goto("/fit");
  const ms = String(Date.parse(iso));
  await page.evaluate(
    ({ key, value }) => {
      sessionStorage.clear();
      localStorage.setItem(key, value);
    },
    { key: LAST_VISIT_KEY, value: ms },
  );
}

test("a first visit marks nothing new", async ({ page }) => {
  await mockApi(page);
  await page.goto("/fit?skills=csharp,azure&min=2");
  await expect(count(page)).toHaveText("2 open postings with at least 2 of your skills.");
  await expect(page.locator(NEW_BADGE)).toHaveCount(0);
  await expect(page.getByText(/since your last visit/)).toHaveCount(0);
});

test("a return visit marks the postings first seen after it as new", async ({ page }) => {
  await mockApi(page);
  await returnVisitOn(page, "2026-11-25T00:00:00.000Z");
  await page.goto("/fit?skills=csharp,azure&min=2");
  await expect(page.getByText("2 new postings since your last visit.")).toBeVisible();
  const items = page.getByRole("list", { name: "Matching postings" }).getByRole("listitem");
  await expect(items.filter({ hasText: "Senior .NET Engineer" }).locator(NEW_BADGE)).toHaveCount(1);
  await expect(items.filter({ hasText: "Platform Engineer" }).locator(NEW_BADGE)).toHaveCount(1);
  await noSeriousAxe(page);
});

test("nothing is new when the last visit is after every first-seen time", async ({ page }) => {
  await mockApi(page);
  await returnVisitOn(page, "2026-12-15T00:00:00.000Z");
  await page.goto("/fit?skills=csharp,azure&min=2");
  await expect(page.getByText("Nothing new since your last visit.")).toBeVisible();
  await expect(page.locator(NEW_BADGE)).toHaveCount(0);
});

test("a posting from a board's first crawl is never marked new", async ({ page }) => {
  await mockApi(page);
  const base = FIT_PARTS["remote-1"];
  if (!base) throw new Error("fixture part missing");
  const part = {
    ...base,
    entries: base.entries.map((e) => (e.i === 5003 ? { ...e, fc: true } : e)),
  };
  // Registered after mockApi, so this answer wins for this one part.
  await page.route("**/v1/fit/index/remote-1", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(part) }),
  );
  await returnVisitOn(page, "2026-11-25T00:00:00.000Z");
  await page.goto("/fit?skills=csharp,azure&min=2");
  await expect(page.getByText("1 new posting since your last visit.")).toBeVisible();
  const items = page.getByRole("list", { name: "Matching postings" }).getByRole("listitem");
  await expect(items.filter({ hasText: "Platform Engineer" }).locator(NEW_BADGE)).toHaveCount(0);
  await expect(items.filter({ hasText: "Senior .NET Engineer" }).locator(NEW_BADGE)).toHaveCount(1);
});

test("with storage blocked, nothing is marked and the page still works", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mockApi(page);
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"]) {
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("Blocked", "SecurityError");
        },
      });
    }
  });
  await page.goto("/fit?skills=csharp,azure&min=2");
  await expect(count(page)).toHaveText("2 open postings with at least 2 of your skills.");
  await expect(page.locator(NEW_BADGE)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the home page links to stack fit, which offers an example search", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Find jobs for your stack" }).click();
  await expect(page).toHaveURL(`${ORIGIN}/fit`);
  await page.getByRole("link", { name: "Try an example search" }).click();
  await expect(page).toHaveURL(
    `${ORIGIN}/fit?skills=typescript,react,nodejs,postgresql&remote=1&country=us`,
  );
  await expect(page.locator("h1")).toHaveText("Find jobs for your stack");
  await noSeriousAxe(page);
});

test("results line up with the search form", async ({ page }) => {
  await mockApi(page);
  await page.goto("/fit?skills=typescript,react&min=1");
  const results = await page.getByRole("heading", { name: "Results" }).boundingBox();
  const form = await page.getByRole("form", { name: "Search", exact: true }).boundingBox();
  expect(results!.x).toBeCloseTo(form!.x, 0);
  expect(results!.y).toBeGreaterThan(form!.y + form!.height + 16);
});

test("sorting reorders the results and survives a reload", async ({ page }) => {
  await mockApi(page);
  await page.goto("/fit?skills=csharp,azure,sql&min=1&remote=1");
  const first = page.getByRole("list", { name: "Matching postings" }).getByRole("listitem").first();
  await page.getByLabel("Sort by").selectOption("newest");
  await expect(first).toContainText("Backend Engineer");
  await page.getByLabel("Sort by").selectOption("pay");
  await expect(page).toHaveURL(`${ORIGIN}/fit?skills=csharp,azure,sql&min=1&remote=1&sort=pay`);
  await expect(first).toContainText("Senior .NET Engineer");
  await expect(page.getByText("US dollars come first")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Sort by")).toHaveValue("pay");
  await expect(first).toContainText("Senior .NET Engineer");
  await noSeriousAxe(page);
});
