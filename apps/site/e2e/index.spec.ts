import { expect, test } from "@playwright/test";
import { fixtureText, mockApi } from "./mock";

const ORIGIN = "http://localhost:4173";

test.describe("recent feed and teasers on home", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-13T15:30:00Z"));
    await mockApi(page);
  });

  test("two columns with relative times, days open on closed roles, and an as-of time", async ({
    page,
  }) => {
    await page.goto("/");
    const feed = page.getByRole("region", { name: "Just opened, just closed" });
    await expect(feed).toContainText("As of Dec 13, 3:05 PM UTC");
    const opened = feed.getByRole("list", { name: "Just opened" });
    const closed = feed.getByRole("list", { name: "Just closed" });
    // Ten were sent; eight are shown.
    await expect(opened.getByRole("listitem")).toHaveCount(8);
    await expect(closed.getByRole("listitem")).toHaveCount(3);
    await expect(opened.getByRole("listitem").first()).toContainText("20 minutes ago");
    await expect(opened.getByRole("link", { name: "Senior Software Engineer" })).toHaveAttribute(
      "href",
      "/posting/3000",
    );
    await expect(closed.getByRole("listitem").first()).toContainText("open 143 days");
    await expect(closed.getByRole("listitem").first()).toContainText("1 hour ago");
    await expect(closed.getByRole("link", { name: "Backend Engineer" })).toHaveAttribute(
      "href",
      "/posting/900",
    );
  });

  test("an empty feed shows designed empty states", async ({ page }) => {
    await page.route("**/v1/recent", (r) =>
      r.fulfill({ contentType: "application/json", body: fixtureText("recent-empty") }),
    );
    await page.goto("/");
    await expect(page.getByText("Roles appear here as new ones are seen.")).toBeVisible();
    await expect(page.getByText("Roles appear here after they leave a board.")).toBeVisible();
  });

  test("teasers link to the new pages", async ({ page }) => {
    await page.goto("/");
    const lb = page.getByRole("region", { name: "Companies, ranked" });
    await expect(lb.getByRole("listitem")).toHaveCount(6);
    await expect(lb).toContainText("open a median of 143 days");
    await lb.getByRole("link", { name: "See all five lists" }).click();
    await expect(page).toHaveURL(`${ORIGIN}/leaderboards`);
    await page.goBack();
    const pay = page.getByRole("region", { name: "What postings list for pay" });
    await expect(pay).toContainText("$125K");
    await expect(pay).toContainText("$205K");
    await expect(pay).toContainText("from 1,280 posted ranges");
    await pay.getByRole("link", { name: "Check pay by role and state" }).click();
    await expect(page).toHaveURL(`${ORIGIN}/pay`);
  });

  test("the Try chips come from the most-open list", async ({ page }) => {
    await page.goto("/");
    // Initech is only in the leaderboards fixture, not in the pulse names.
    await expect(
      page
        .getByRole("list")
        .filter({ hasText: "Initech" })
        .first()
        .getByRole("link", { name: "Initech" }),
    ).toHaveAttribute("href", "/company/initech");
  });

  test("the chips fall back to the pulse names when the lists are empty", async ({ page }) => {
    await page.route("**/v1/leaderboards", (r) =>
      r.fulfill({ contentType: "application/json", body: fixtureText("leaderboards-empty") }),
    );
    await page.goto("/");
    const chips = page.locator("a.chip");
    await expect(chips.filter({ hasText: "Acme Robotics" })).toHaveCount(1);
    // Initech is only in the leaderboards fixture (it also appears in the recent feed, so scope to the chips).
    await expect(chips.filter({ hasText: "Initech" })).toHaveCount(0);
  });
});

test.describe("leaderboards page", () => {
  test("five ranked lists with words, links and bars", async ({ page }) => {
    await mockApi(page);
    await page.goto("/leaderboards");
    await expect(page).toHaveTitle("Leaderboards · tl;da");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByText("Data as of Dec 12, 2026")).toBeVisible();
    const longest = page.getByRole("region", { name: "Longest median days open" });
    await expect(longest.getByRole("listitem")).toHaveCount(3);
    await expect(longest.getByRole("listitem").first()).toContainText("Globex");
    await expect(longest.getByRole("listitem").first()).toContainText("open a median of 143 days");
    await expect(longest.getByRole("link", { name: "Globex" })).toHaveAttribute(
      "href",
      "/company/globex",
    );
    await expect(
      page.getByRole("region", { name: "Most reposted roles, last 30 days" }),
    ).toContainText("reposted 4 times in 30 days");
    await expect(
      page.getByRole("region", { name: "Share of open roles listing pay" }),
    ).toContainText("91% of 287 open roles list pay");
    await expect(page.getByRole("region", { name: "Net new roles, last 30 days" })).toContainText(
      "8 more roles closed than opened in 30 days",
    );
    await expect(page.getByRole("region", { name: "Most open roles" })).toContainText(
      "412 open roles",
    );
  });

  test("every list can be empty", async ({ page }) => {
    await mockApi(page);
    await page.route("**/v1/leaderboards", (r) =>
      r.fulfill({ contentType: "application/json", body: fixtureText("leaderboards-sparse") }),
    );
    await page.goto("/leaderboards");
    await expect(page.getByText("Nothing to rank yet")).toHaveCount(5);
  });

  test("before the first daily summary the page says so", async ({ page }) => {
    await mockApi(page);
    await page.route("**/v1/leaderboards", (r) =>
      r.fulfill({ contentType: "application/json", body: fixtureText("leaderboards-empty") }),
    );
    await page.goto("/leaderboards");
    await expect(page.getByText(/The first daily summary has not run/)).toBeVisible();
  });

  test("nav has Explore, Leaderboards, Pay and How it works in header and footer", async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto("/");
    const main = page.getByRole("navigation", { name: "Main" });
    const footer = page.getByRole("navigation", { name: "Footer" });
    for (const name of ["Explore", "Leaderboards", "Pay", "How it works"]) {
      await expect(main.getByRole("link", { name })).toBeVisible();
      await expect(footer.getByRole("link", { name })).toBeVisible();
    }
    await main.getByRole("link", { name: "Leaderboards" }).click();
    await expect(page.locator("h1")).toContainText("Who has the most");
    await expect(main.getByRole("link", { name: "Leaderboards" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

test.describe("pay page", () => {
  test("whole market first, then role and state together, kept in the address", async ({
    page,
  }) => {
    const log = await mockApi(page);
    await page.goto("/pay");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "All roles" })).toBeVisible();
    await expect(page.getByText("From 1,280 posted ranges")).toBeVisible();
    await expect(page.getByText("48%")).toBeVisible();
    await expect(page.getByText("of 4,210 open roles list a pay range")).toBeVisible();
    await expect(page.getByText("25th percentile").locator("xpath=..")).toContainText("$125K");

    // Pickers are built from the options the API sent.
    const role = page.getByLabel("Role", { exact: true });
    const state = page.getByLabel("State", { exact: true });
    await expect(role.locator("option")).toHaveText([
      "All roles",
      "Data",
      "Design",
      "Software engineering",
    ]);
    await expect(state.locator("option")).toHaveText([
      "All states",
      "California",
      "Texas",
      "Wyoming",
    ]);

    await role.selectOption("software");
    await expect(page).toHaveURL(`${ORIGIN}/pay?role=software`);
    await state.selectOption("TX");
    await expect(page).toHaveURL(`${ORIGIN}/pay?role=software&state=TX`);
    await expect(
      page.getByRole("heading", { name: "Software engineering roles in Texas" }),
    ).toBeVisible();
    await expect(page.getByText("From 37 posted ranges")).toBeVisible();
    await expect(page.getByText("$175K").first()).toBeVisible();
    expect(log).toContain("/v1/pay?role=software&state=TX");

    // The address is the state: a reload keeps it, back goes to the earlier choice.
    await page.reload();
    await expect(page.getByLabel("Role", { exact: true })).toHaveValue("software");
    await expect(page.getByLabel("State", { exact: true })).toHaveValue("TX");
    await page.goBack();
    await expect(page).toHaveURL(`${ORIGIN}/pay?role=software`);
  });

  test("fewer than five posted ranges says so and shows no range", async ({ page }) => {
    await mockApi(page);
    await page.goto("/pay?role=design&state=WY");
    await expect(page.getByText("Fewer than 5 posted ranges", { exact: true })).toBeVisible();
    await expect(page.getByText(/Only 2 posted ranges for this choice/)).toBeVisible();
    await expect(page.getByText("25th percentile")).toHaveCount(0);
    await expect(page.getByText(/of 8 open roles list a pay range/)).toBeVisible();
  });

  test("an error offers a retry", async ({ page }) => {
    await mockApi(page);
    let calls = 0;
    await page.route("**/v1/pay", (r) => {
      calls++;
      return calls === 1 ? r.fulfill({ status: 500, body: "{}" }) : r.fallback();
    });
    await page.goto("/pay");
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("From 1,280 posted ranges")).toBeVisible();
  });
});
