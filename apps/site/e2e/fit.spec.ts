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
    .getByRole("button", { name: "Add C#", exact: true })
    .click();
  await page.getByLabel("Your skills").fill("azure");
  // One skill leaves nothing to choose; two offer one or both.
  await expect(page.getByLabel("Skills in common")).toHaveCount(0);
  await page.getByRole("button", { name: "Add Azure", exact: true }).click();
  await expect(page.getByLabel("Skills in common").locator("option")).toHaveText([
    "At least 1",
    "All 2",
  ]);
  await page.getByLabel("Skills in common").selectOption("1");
  await page.getByLabel("Skills in common").selectOption("2");
  await expect(page).toHaveURL(`${ORIGIN}/fit?skills=csharp,azure&min=2`);
  await expect(count(page)).toHaveText("2 open postings with at least 2 of your skills.");
  await expect(count(page)).toHaveAttribute("role", "status");
  expect(log).toContain("/v1/fit/index");
  expect(log).toContain("/v1/fit/index/remote-1");
  expect(log).toContain("/v1/fit/index/onsite-1");

  const items = page.getByRole("list", { name: "Matching postings" }).locator("> li");
  // Equal misses: the newer one comes first.
  await expect(items.first()).toContainText("Platform Engineer");
  const first = items.filter({ hasText: "Senior .NET Engineer" });
  await expect(first).toContainText("Senior .NET Engineer");
  await expect(first).toContainText("Acme Robotics");
  // The row opens in place.
  await expect(first.locator("dt")).toHaveCount(0);
  await first.getByRole("button", { name: /Senior \.NET Engineer/ }).click();
  await expect(first.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  await expect(first).toContainText("5+ years asked");
  // Each list is headed by its name and holds exactly its own skills, one item each.
  await expect(first.locator("dt")).toHaveText([
    "Yours",
    "Also asks for",
    "Nice to have",
    "Good to know",
  ]);
  const skills = (name: string) => first.getByRole("list", { name }).getByRole("listitem");
  await expect(skills("Yours")).toHaveText(["C#", "Azure"]);
  await expect(skills("Also asks for")).toHaveText(["SQL or PostgreSQL"]);
  await expect(first).toContainText("Last checked Dec 20, 2026");
  await expect(first.getByRole("link", { name: "Posting history" })).toHaveAttribute(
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
  await expect(page.getByLabel("Skills in common")).toHaveValue("2");
  await expect(count(page)).toHaveText("2 open postings with at least 2 of your skills.");
});

test("the where filter covers remote and country, and reads both from the address", async ({
  page,
}) => {
  await mockApi(page);
  await page.goto("/fit?skills=csharp,azure&min=2&remote=1");
  const where = page.getByLabel("Where");
  await expect(where).toHaveValue("remote");
  await expect(count(page)).toHaveText("2 open postings with at least 2 of your skills.");
  await where.selectOption({ label: "Remote, US" });
  await expect(page).toHaveURL(`${ORIGIN}/fit?skills=csharp,azure&min=2&remote=1&country=us`);
  await expect(count(page)).toHaveText("1 open posting with at least 2 of your skills.");
  await page.reload();
  await expect(where).toHaveValue("remote-us");
  await where.selectOption({ label: "Anywhere" });
  await expect(page).toHaveURL(`${ORIGIN}/fit?skills=csharp,azure&min=2`);
  await expect(count(page)).toHaveText("2 open postings with at least 2 of your skills.");
  // A country without remote is not a search we run: it is ignored, as before.
  await page.goto("/fit?skills=csharp,azure&min=2&country=us");
  await expect(where).toHaveValue("any");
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
  await expect(page.getByText(/Look for remote jobs in any country\./)).toBeVisible();
  await expect(page.getByText(/Look anywhere, not only remote\./)).toBeVisible();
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
  const items = page.getByRole("list", { name: "Matching postings" }).locator("> li");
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
  const items = page.getByRole("list", { name: "Matching postings" }).locator("> li");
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

test("the skill search shows one focus ring, drawn around the whole box", async ({ page }) => {
  await mockApi(page);
  await page.goto("/fit?skills=csharp");
  const input = page.getByLabel("Your skills");
  await input.focus();
  await expect(input).toHaveCSS("box-shadow", "none");
  await expect(page.locator(".sbox")).not.toHaveCSS("box-shadow", "none");
  await expect(count(page)).toContainText("with at least 1 of your skills.");
});

test("a picked skill leaves the matches, so it is on screen once", async ({ page }) => {
  await mockApi(page);
  await page.goto("/fit");
  const input = page.getByLabel("Your skills");
  const matches = page.getByRole("group", { name: "Matching skills" }).getByRole("button");
  await input.fill("a");
  await expect(matches).toHaveCount(12);
  await page.getByRole("button", { name: "Add Angular", exact: true }).click();
  await expect(page.getByRole("button", { name: /Angular/ })).toHaveText(["Angular×"]);
  // The search stays, and the next match moves up.
  await expect(input).toHaveValue("a");
  await expect(matches).toHaveCount(12);
  // By keyboard, focus returns to the search instead of getting lost.
  await matches.first().press("Enter");
  await expect(input).toBeFocused();
  await noSeriousAxe(page);
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(matches).toHaveCount(0);
  // Picking the only match clears the search too.
  await input.fill("postgresql");
  await page.getByRole("button", { name: "Add PostgreSQL", exact: true }).click();
  await expect(input).toHaveValue("");
  await input.fill("postgresql");
  await expect(page.getByText("You already picked every match.")).toBeVisible();
});

test("the filter box has no empty gap on a phone, with one skill or several", async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [skills, cells] of [
    ["csharp", 2],
    ["csharp,azure", 3],
  ] as const) {
    await page.goto(`/fit?skills=${skills}`);
    await expect(page.locator(".fcell")).toHaveCount(cells);
    // Every row of cells reaches the right edge of the box.
    const gaps = await page.locator(".fbar").evaluate((bar) => {
      const right = bar.getBoundingClientRect().right;
      const rows = new Map<number, number>();
      for (const c of bar.querySelectorAll(".fcell")) {
        const r = c.getBoundingClientRect();
        rows.set(Math.round(r.top), Math.max(rows.get(Math.round(r.top)) ?? 0, r.right));
      }
      return [...rows.values()].map((x) => right - x);
    });
    for (const g of gaps) expect(g).toBeLessThan(4);
  }
});

test("results line up with the search form", async ({ page }) => {
  await mockApi(page);
  await page.goto("/fit?skills=typescript,react&min=1");
  const results = await page.getByRole("heading", { name: "Results" }).boundingBox();
  const form = await page.getByRole("form", { name: "Search", exact: true }).boundingBox();
  expect(results!.x).toBeCloseTo(form!.x, 0);
  expect(results!.y).toBeGreaterThan(form!.y + form!.height + 16);
  const filters = await page.getByRole("form", { name: "Filters" }).boundingBox();
  expect(filters!.x).toBeCloseTo(form!.x, 0);
  expect(filters!.y).toBeGreaterThan(form!.y + form!.height + 16);
  expect(results!.y).toBeGreaterThan(filters!.y + filters!.height + 16);
});

test("sorting reorders the results and survives a reload", async ({ page }) => {
  await mockApi(page);
  await page.goto("/fit?skills=csharp,azure,sql&min=1&remote=1");
  const first = page.getByRole("list", { name: "Matching postings" }).locator("> li").first();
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
