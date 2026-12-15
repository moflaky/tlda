import { expect, test } from "@playwright/test";
import { fixtureText, mockApi } from "./mock";

const ORIGIN = "http://localhost:4173";

test.describe("recent feed and sections on home", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-13T15:30:00Z"));
    await mockApi(page);
  });

  test("two columns with short times, days open on closed postings, and an as-of time", async ({
    page,
  }) => {
    await page.goto("/");
    const feed = page.getByRole("region", { name: "Latest changes" });
    await expect(feed).toContainText("As of Dec 13, 3:05 PM UTC");
    const opened = feed.getByRole("list", { name: "Opened" });
    const closed = feed.getByRole("list", { name: "Closed" });
    // Ten were sent; five are shown.
    await expect(opened.getByRole("listitem")).toHaveCount(5);
    await expect(closed.getByRole("listitem")).toHaveCount(3);
    await expect(opened.getByRole("listitem").first()).toContainText("20m");
    await expect(opened.getByRole("link", { name: "Senior Software Engineer" })).toHaveAttribute(
      "href",
      "/posting/3000",
    );
    await expect(closed.getByRole("listitem").first()).toContainText("was open 143 days");
    await expect(closed.getByRole("listitem").first()).toContainText("1h");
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
    await expect(page.getByText("Postings appear here as new ones are seen.")).toBeVisible();
    await expect(page.getByText("Postings appear here after they leave a board.")).toBeVisible();
  });

  test("reposted lately lists the most reposted companies; pay links to the checker", async ({
    page,
  }) => {
    await page.goto("/");
    const re = page.getByRole("region", { name: "Reposted lately" });
    await expect(re.locator("tbody tr")).toHaveCount(2);
    await expect(re.getByRole("link", { name: "Initech" })).toHaveAttribute(
      "href",
      "/company/initech",
    );
    const pay = page.getByRole("region", { name: "Posted pay" });
    await pay.getByRole("link", { name: /Check pay for a role and state/ }).click();
    await expect(page).toHaveURL(`${ORIGIN}/pay`);
  });

  test("an empty reposted list says so", async ({ page }) => {
    await page.route("**/v1/leaderboards", (r) =>
      r.fulfill({ contentType: "application/json", body: fixtureText("leaderboards-empty") }),
    );
    await page.goto("/");
    await expect(
      page.getByText("No company has reposted a posting in the last 30 days."),
    ).toBeVisible();
  });
});

test.describe("leaderboards page", () => {
  test("five ranked lists with words, links and bars, one tab at a time", async ({ page }) => {
    await mockApi(page);
    await page.goto("/leaderboards");
    await expect(page).toHaveTitle("Leaderboards · tl;da");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByText("Updated daily · Dec 12, 2026.")).toBeVisible();
    const longest = page.getByRole("region", { name: "Longest median time open" });
    await expect(longest.locator("tbody tr")).toHaveCount(3);
    await expect(longest.locator("tbody tr").first()).toContainText("Globex");
    await expect(longest.locator("tbody tr").first()).toContainText("open a median of 143 days");
    await expect(longest.locator("tbody tr").first()).toContainText("143 days");
    await expect(longest.getByRole("link", { name: "Globex" })).toHaveAttribute(
      "href",
      "/company/globex",
    );
    await expect(longest).toContainText("Market median: 34 days.");
    await expect(page.getByRole("button", { name: "Longest median time open" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const expectTab = async (name: string, text: string, list: string) => {
      await page.getByRole("button", { name }).click();
      await expect(page).toHaveURL(`${ORIGIN}/leaderboards?list=${list}`);
      await expect(page.getByRole("region", { name })).toContainText(text);
    };
    await expectTab("Most reposted", "reposted 4 times in 30 days", "most_reposted");
    await expectTab("Lists pay most often", "91% of postings checked list pay", "pay_transparency");
    await expectTab(
      "Growing fastest",
      "8 more postings closed than opened in 30 days",
      "fastest_hiring",
    );
    await expectTab("Most open postings", "412 open postings", "most_open");
  });

  test("a shared address opens the chosen list", async ({ page }) => {
    await mockApi(page);
    await page.goto("/leaderboards?list=most_open");
    await expect(page.getByRole("region", { name: "Most open postings" })).toBeVisible();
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

  test("nav has Leaderboards, Pay, Explore and Method in the header; the footer links the rest", async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto("/");
    const main = page.getByRole("navigation", { name: "Main" });
    const footer = page.getByRole("navigation", { name: "Footer" });
    for (const name of ["Leaderboards", "Pay", "Explore", "Method"]) {
      await expect(main.getByRole("link", { name })).toBeVisible();
    }
    for (const name of ["Method", "Privacy", "Terms", "GitHub"]) {
      await expect(footer.getByRole("link", { name })).toBeVisible();
    }
    await main.getByRole("link", { name: "Leaderboards" }).click();
    await expect(page.locator("h1")).toHaveText("Leaderboards");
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
    await expect(page.getByText("48%").first()).toBeVisible();
    await expect(page.getByText("of those checked for pay list a range")).toBeVisible();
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
    await expect(
      page.getByText(/8 open postings\. .*of those checked for pay list a range/),
    ).toBeVisible();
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
