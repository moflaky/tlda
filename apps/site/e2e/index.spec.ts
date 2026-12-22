import { expect, test } from "@playwright/test";
import { fixtureText, mockApi } from "./mock";

const ORIGIN = "http://localhost:4173";

test.describe("live claims on home", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-13T15:30:00Z"));
    await mockApi(page);
  });

  test("each claim has its support line and leads to the page behind it", async ({ page }) => {
    await page.goto("/");
    const old = page.getByRole("region", {
      name: "1 in 3 open jobs we track has been up for three months",
    });
    await expect(old).toContainText("That's 1,400 jobs.");
    await expect(old).toContainText("posted 640 days ago on average");
    await expect(old.getByRole("link")).toHaveAttribute("href", "/leaderboards");
    const week = page.getByRole("region", {
      name: "612 jobs opened and 498 came down in the last 7 days.",
    });
    await expect(week).toContainText(
      "Newest: Senior Software Engineer at Acme Robotics, 20 minutes ago.",
    );
    await expect(week.getByRole("link", { name: "Senior Software Engineer" })).toHaveAttribute(
      "href",
      "/posting/3000",
    );
    const pay = page.getByRole("region", {
      name: "52% of the jobs we checked don't say what they pay.",
    });
    await expect(pay).toContainText("the typical midpoint is $185K");
    await pay.getByRole("link", { name: /Look up your role and state/ }).click();
    await expect(page).toHaveURL(`${ORIGIN}/pay`);
  });

  test("a summary without ages keeps the plain headline and the other claims", async ({ page }) => {
    const body = JSON.parse(fixtureText("pulse"));
    body.ages = null;
    body.week.since = "2026-12-11";
    await page.route("**/v1/pulse", (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(body) }),
    );
    await page.goto("/");
    await expect(page.locator("h1")).toHaveText("Know the job before you apply.");
    await expect(page.getByText("came down since Dec 11.")).toBeVisible();
    await expect(page.getByText("three months or longer")).toHaveCount(0);
  });

  test("a response stored before a deploy shows no broken numbers", async ({ page }) => {
    const body = JSON.parse(fixtureText("pulse"));
    delete body.ages;
    delete body.software_salary_p50;
    delete body.week.since;
    await page.route("**/v1/pulse", (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(body) }),
    );
    await page.goto("/");
    await expect(page.getByText("don't say what they pay")).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/NaN|undefined|typical midpoint/);
  });
});

test.describe("leaderboards page", () => {
  test("five ranked lists with words, links and bars, one tab at a time", async ({ page }) => {
    await mockApi(page);
    await page.goto("/leaderboards");
    await expect(page).toHaveTitle("Companies · tl;da");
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
    const pick = page.getByLabel("Choose a list");
    await expect(pick).toHaveValue("longest_median");
    await expect(pick.locator("option")).toHaveCount(5);

    const expectTab = async (name: string, text: string, list: string) => {
      await pick.selectOption({ label: name });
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
    await expect(page.getByLabel("Choose a list")).toHaveValue("most_open");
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

  test("nav has Find jobs, Pay check, Market, Companies and Method in the header; the footer links the rest", async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto("/");
    const main = page.getByRole("navigation", { name: "Main" });
    const footer = page.getByRole("navigation", { name: "Footer" });
    for (const name of ["Find jobs", "Pay check", "Market", "Companies", "Method"]) {
      await expect(main.getByRole("link", { name })).toBeVisible();
    }
    for (const name of ["Method", "Privacy", "Terms", "GitHub"]) {
      await expect(footer.getByRole("link", { name })).toBeVisible();
    }
    await main.getByRole("link", { name: "Companies" }).click();
    await expect(page.locator("h1")).toHaveText("Companies");
    await expect(main.getByRole("link", { name: "Companies" })).toHaveAttribute(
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
    await expect(page.getByRole("heading", { name: "All roles", exact: true })).toBeVisible();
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

    await role.selectOption({ label: "Software engineering" });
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
    await expect(role).toHaveValue("software");
    await expect(page.getByLabel("State", { exact: true })).toHaveValue("TX");
    await page.goBack();
    await expect(page).toHaveURL(`${ORIGIN}/pay?role=software`);
    await page.getByRole("link", { name: "Clear the role and state" }).click();
    await expect(page).toHaveURL(`${ORIGIN}/pay`);
    await expect(role).toHaveValue("");
  });

  test("the offer check places an offer on the range and says nothing until it is set", async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto("/pay");
    const verdict = page.locator("output.verdict");
    await expect(verdict).toHaveText("");
    await page.getByRole("textbox", { name: "Your offer, per year" }).fill("100");
    await expect(verdict).toContainText("Below the middle half of posted ranges.");
    await page.getByRole("textbox", { name: "Your offer, per year" }).fill("250k");
    await expect(verdict).toContainText("Above the middle half of posted ranges.");
    await page.getByRole("textbox", { name: "Your offer, per year" }).fill("160,000");
    await expect(verdict).toContainText("Inside the middle half");
    await expect(verdict).toContainText("That is at the middle.");
    // The slider moves the same offer and works from the keyboard.
    const slider = page.getByRole("slider", { name: "Your offer, per year" });
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("textbox", { name: "Your offer, per year" })).toHaveValue(
      "161,000",
    );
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
