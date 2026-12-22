import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { fixtureText, mockApi } from "./mock";

const ORIGIN = "http://localhost:4173";

/** Every page and state. `wait` is text that only shows once its data has rendered. */
const PAGES: {
  path: string;
  wait: string | RegExp;
  before?: (page: Page) => Promise<void>;
}[] = [
  { path: "/", wait: "say what they pay" },
  { path: "/company/acme-robotics", wait: "What it posts for pay" },
  { path: "/company/fresh-co", wait: "Not enough data yet" },
  { path: "/posting/1001", wait: "History" },
  { path: "/posting/1002", wait: "Already open when tracking began" },
  { path: "/fit", wait: "No skills yet" },
  { path: "/fit?skills=csharp,azure&min=2", wait: "2 open postings" },
  { path: "/explore", wait: "Median time open" },
  { path: "/explore?state=WY", wait: "Fewer than 5 postings with pay listed" },
  { path: "/leaderboards", wait: "Other lists" },
  {
    path: "/leaderboards",
    wait: "Nothing to rank yet",
    before: async (page) => {
      await page.route("**/v1/leaderboards", (r) =>
        r.fulfill({ contentType: "application/json", body: fixtureText("leaderboards-sparse") }),
      );
    },
  },
  { path: "/pay", wait: "From 1,280 posted ranges" },
  { path: "/pay?role=software&state=TX", wait: "From 37 posted ranges" },
  { path: "/pay?role=design&state=WY", wait: "Only 2 posted ranges" },
  { path: "/about", wait: "How we count" },
  { path: "/privacy", wait: "Privacy policy" },
  { path: "/terms", wait: "Terms of use" },
  { path: "/company/nope", wait: "We don't track that company" },
  { path: "/posting/999", wait: "We can't find that posting" },
  { path: "/nowhere", wait: "We can't find that page" },
];

async function ready(page: Page, wait: string | RegExp) {
  await expect(page.getByText(wait).first()).toBeVisible();
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  // Charts far down the page are built when scrolled near: scroll through so axe sees them too.
  for (const y of [0.25, 0.5, 0.75, 1]) {
    await page.evaluate((f) => window.scrollTo(0, document.body.scrollHeight * f), y);
    await page.waitForTimeout(60);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  // Open every chart table so axe sees them too.
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
}

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [360, 390, 1280]) {
    test.describe(`${colorScheme} ${width}px`, () => {
      test.use({ colorScheme, viewport: { width, height: 800 } });

      for (const { path, wait, before } of PAGES) {
        test(`${path}${before ? " (empty)" : ""}: no axe violations, one h1, no horizontal scroll, no other origin`, async ({
          page,
        }) => {
          await mockApi(page);
          await before?.(page);
          const external: string[] = [];
          page.on("request", (r) => {
            if (!r.url().startsWith(ORIGIN)) external.push(r.url());
          });
          await page.goto(path);
          await ready(page, wait);

          const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
            .analyze();
          expect(
            violations
              .filter((v) => v.impact === "serious" || v.impact === "critical")
              .map((v) => `${v.id}: ${v.nodes[0]?.target}`),
          ).toEqual([]);
          expect(violations.map((v) => `${v.id} (${v.impact}): ${v.nodes[0]?.target}`)).toEqual([]);

          await expect(page.locator("h1")).toHaveCount(1);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(width);
          expect(external).toEqual([]);
        });
      }
    });
  }
}

test.describe("home", () => {
  test("shows the hero, the receipt and the sections", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    await expect(page).toHaveTitle(/Job Market Index/);
    await expect(page.locator("h1")).toHaveText("Know the job before you apply.");
    const receipt = page.getByRole("region", { name: "Market summary" });
    await expect(receipt).toContainText("4,210");
    await expect(receipt).toContainText("120 boards");
    await expect(receipt).toContainText("Dec 12, 2026");
    await expect(receipt).toContainText("List pay, of checked");
    await expect(page.getByRole("heading", { name: "Shop by role" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Adding roles" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Fresh today" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Got an offer? Check the price." }),
    ).toBeVisible();
  });

  test("a role tile loads its numbers once it is near the screen, and links to the pay check", async ({
    page,
  }) => {
    const log = await mockApi(page);
    await page.goto("/");
    const tile = page.getByRole("link", { name: /Software engineering/ }).first();
    await tile.scrollIntoViewIfNeeded();
    await expect(tile.locator(".ptag")).toHaveText("$160K");
    await expect(tile).toContainText("middle posted pay");
    // The bar is not the only way to read the range.
    await expect(tile.locator(".half")).toHaveText(/^Middle half \$\d+K–\$\d+K$/);
    await expect(tile.locator(".jobs")).toHaveText(/^[\d,]+ open jobs$/);
    await expect(tile).toContainText("Check pay");
    await expect(tile).toHaveAttribute("href", "/pay?role=software");
    expect(log).toContain("/v1/pay?role=software");
  });

  for (const width of [390, 820, 1280])
    test(`role tiles keep their size while loading, with no posted pay, and when the request fails, at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockApi(page);
      let release = () => {};
      const held = new Promise<void>((r) => (release = r));
      await page.route("**/v1/pay?role=*", async (r) => {
        await held;
        if (r.request().url().includes("role=sales")) return r.fulfill({ status: 500, body: "{}" });
        if (!r.request().url().includes("role=software")) return r.fallback();
        const res = JSON.parse(fixtureText("pay-all")) as object;
        return r.fulfill({
          json: { ...res, salary_p25: null, salary_p50: null, salary_p75: null },
        });
      });
      await page.goto("/");
      const tile = (name: string) => page.locator(".cat", { hasText: name });
      await tile("Software engineering").scrollIntoViewIfNeeded();
      const height = async (n: string) => (await tile(n).boundingBox())!.height;
      const names = ["Software engineering", "Sales", "Product"];
      const before = await Promise.all(names.map(height));
      release();
      await expect(tile("Software engineering")).toContainText("Too few postings list pay");
      await expect(tile("Software engineering").locator(".ptag, .span i")).toHaveCount(0);
      await expect(tile("Sales")).toContainText("The numbers did not load");
      await expect(tile("Product").locator(".ptag")).toBeVisible();
      const after = await Promise.all(names.map(height));
      after.forEach((h, k) => expect(h).toBeCloseTo(before[k]!, 0));
    });

  test("opening a page moves focus to its content without drawing a ring around it", async ({
    page,
  }) => {
    await mockApi(page);
    await page.goto("/");
    const main = page.locator("#main");
    const link = page.getByRole("link", { name: /Look up your role and state/ });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/pay$/);
    await expect(main).toBeFocused();
    await expect(main).toHaveCSS("box-shadow", "none");
    // Controls still show the ring.
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).not.toHaveCSS("box-shadow", "none");
  });

  test("search is debounced, finds companies and opens one", async ({ page }) => {
    const log = await mockApi(page);
    await page.goto("/");
    const box = page.getByRole("combobox", { name: "Search companies" });
    await box.pressSequentially("acm", { delay: 40 });
    const results = page.getByRole("option");
    await expect(results).toHaveCount(2);
    await expect(box).toHaveAttribute("aria-expanded", "true");
    await expect(
      page.locator("[role=status]").filter({ hasText: "2 companies found" }),
    ).toHaveCount(1);
    // Typed in quick succession: one request, not three.
    expect(log.filter((l) => l.startsWith("/v1/companies?q="))).toEqual(["/v1/companies?q=acm"]);
    await results.first().click();
    await expect(page).toHaveURL(`${ORIGIN}/company/acme-robotics`);
    await expect(page.locator("h1")).toHaveText("Acme Robotics");
  });

  test("search works from the keyboard: arrows, Enter, Escape", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    const box = page.getByRole("combobox", { name: "Search companies" });
    await box.fill("acm");
    await expect(page.getByRole("option")).toHaveCount(2);
    await box.press("ArrowDown");
    await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    const active = await box.getAttribute("aria-activedescendant");
    expect(active).toBe(await page.getByRole("option").first().getAttribute("id"));
    await box.press("ArrowDown");
    await expect(page.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
    await box.press("ArrowUp");
    await expect(page.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    await box.press("Escape");
    await expect(page.getByRole("option")).toHaveCount(0);
    await expect(box).toHaveAttribute("aria-expanded", "false");
    await box.press("ArrowDown");
    await expect(page.getByRole("option")).toHaveCount(2);
    await box.press("Enter");
    await expect(page).toHaveURL(`${ORIGIN}/company/acme-robotics`);
    await expect(page.locator("h1")).toHaveText("Acme Robotics");
  });

  test("the header search finds a company from another page", async ({ page }) => {
    await mockApi(page);
    await page.goto("/explore");
    const box = page.getByRole("combobox", { name: "Search companies" });
    await box.fill("acm");
    await page.getByRole("listbox").getByRole("option").first().click();
    await expect(page).toHaveURL(`${ORIGIN}/company/acme-robotics`);
  });

  test("search with no match says so", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    await page.getByRole("combobox").fill("zzzz");
    await expect(page.locator("p", { hasText: "No companies match “zzzz”." })).toBeVisible();
  });

  test("empty state before the first daily summary", async ({ page }) => {
    await mockApi(page);
    await page.route("**/v1/pulse", (r) =>
      r.fulfill({ contentType: "application/json", body: fixtureText("pulse-empty") }),
    );
    await page.goto("/");
    await expect(page.getByText(/The first daily summary has not run/)).toBeVisible();
  });

  test("error shows a retry button that recovers", async ({ page }) => {
    await mockApi(page);
    let calls = 0;
    await page.route("**/v1/pulse", (r) => {
      calls++;
      return calls === 1 ? r.fulfill({ status: 503, body: "{}" }) : r.fallback();
    });
    await page.goto("/");
    await expect(page.getByRole("alert")).toContainText("Something went wrong.");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("region", { name: "Market summary" })).toContainText("4,210");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("offline says so", async ({ page, context }) => {
    await mockApi(page);
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Market summary" })).toContainText("Open jobs");
    await context.setOffline(true);
    await page.route("**/v1/companies?*", (r) => r.abort("internetdisconnected"));
    await page.getByRole("combobox").fill("acm");
    await expect(
      page.locator("p", { hasText: "You look offline. Check your connection and try again." }),
    ).toBeVisible();
  });
});

test.describe("company", () => {
  test("header, roles, load more, show closed, chart table, pay, feed", async ({ page }) => {
    const log = await mockApi(page);
    await page.goto("/company/acme-robotics");
    await expect(page).toHaveTitle("Acme Robotics open roles · tl;da");
    await expect(page.locator("h1")).toHaveText("Acme Robotics");
    await expect(page.getByRole("link", { name: /acme\.example/ })).toHaveAttribute(
      "href",
      "https://acme.example",
    );
    await expect(page.getByText(/Board on Greenhouse/)).toBeVisible();
    await expect(page.getByText(/Last checked Dec 13, 2026/)).toBeVisible();
    await expect(page.getByText(/Tracked since Sep 14, 2026/)).toBeVisible();

    // The header's pay share and the rows agree: one posting is still unchecked, and it says so.
    await expect(
      page.getByText(/of the roles checked list pay\. Some roles are not checked yet\./),
    ).toBeVisible();

    // 50 cards, then Show more brings the other 12.
    const rows = page
      .getByRole("list", { name: "Open roles at Acme Robotics" })
      .getByRole("listitem");
    await expect(rows).toHaveCount(50);
    await expect(rows.filter({ hasText: "not checked yet" })).toHaveCount(1);
    await expect(page.getByText("Showing 50 postings.")).toBeVisible();

    // The team filter covers the roles loaded so far, and prints how many each team has.
    const team = page.getByLabel("Team");
    await expect(team.locator("option:checked")).toHaveText("All teams (50)");
    await team.selectOption({ label: "Design (5)" });
    await expect(rows).toHaveCount(5);
    await team.selectOption("all");
    await expect(rows).toHaveCount(50);

    await page.getByRole("button", { name: "Show more" }).click();
    await expect(rows).toHaveCount(62);
    await expect(page.getByText("Showing 62 postings.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Show more" })).toHaveCount(0);
    expect(log.some((l) => l.includes("/postings?status=open&age=under_year&cursor=o.page2"))).toBe(
      true,
    );

    // All recent roles are loaded, so the age bar shows, the folded ones included, with a color per segment.
    const ages = page.getByRole("region", { name: "How fresh are its roles" });
    await expect(ages).toContainText("Over 1 year · 2");
    const colors = await ages
      .locator(".stack i")
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
    expect(new Set(colors).size).toBe(colors.length);
    expect(colors).not.toContain("rgba(0, 0, 0, 0)");

    // Postings a year or more old are folded away and fetched only when opened.
    expect(log.some((l) => l.includes("age=over_year"))).toBe(false);
    await page.getByRole("button", { name: "2 roles posted a year or more ago" }).click();
    const old = page.getByRole("list", {
      name: "Roles posted a year or more ago at Acme Robotics",
    });
    await expect(old.getByRole("listitem")).toHaveCount(2);
    await expect(old).toContainText("1,200 days");
    await expect(rows).toHaveCount(62);

    // Show closed swaps the list.
    await page.getByLabel("Postings", { exact: true }).selectOption("closed");
    const closed = page.getByRole("list", { name: "Closed roles at Acme Robotics" });
    await expect(closed.getByRole("listitem")).toHaveCount(3);
    await expect(closed).toContainText("Dec 5, 2026");
    await page.getByLabel("Postings", { exact: true }).selectOption("open");
    await expect(rows).toHaveCount(62);

    // Chart with table fallback.
    // Charts are built when scrolled near.
    await page.getByRole("heading", { name: "Open postings" }).scrollIntoViewIfNeeded();
    const fig = page.getByRole("figure").first();
    await expect(fig).toContainText("Open postings");
    await expect(fig.getByRole("img")).toBeVisible();
    await expect(fig.getByRole("table")).toBeHidden();
    await fig.getByText("Show data").click();
    await expect(fig.getByRole("table")).toBeVisible();
    await expect(fig.getByRole("table").locator("tbody tr")).toHaveCount(90);

    // Pay by role.
    await page.getByRole("heading", { name: "What it posts for pay" }).scrollIntoViewIfNeeded();
    await page.getByText("Show data").last().click();
    const pay = page.getByRole("table", { name: "Listed pay per year, by role" });
    await expect(pay).toContainText("Software engineering");
    await expect(pay).toContainText("$155K");

    // Feed.
    await expect(page.getByRole("link", { name: /Follow by feed/ })).toHaveAttribute(
      "href",
      "/v1/feeds/companies/acme-robotics.atom",
    );
    await expect(
      page.locator('link[rel="alternate"][type="application/atom+xml"]'),
    ).toHaveAttribute("href", "/v1/feeds/companies/acme-robotics.atom");
  });

  test("a board that lists no pay says so, once every posting has been checked", async ({
    page,
  }) => {
    await mockApi(page);
    const detail = JSON.parse(fixtureText("company-acme"));
    for (const r of detail.series) r.pct_with_salary = 0;
    await page.route("**/v1/companies/acme-robotics", (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify(detail) }),
    );
    await page.route(
      (u) => u.pathname === "/v1/companies/acme-robotics/postings" && !u.search.includes("closed"),
      (r) => {
        const cursor = new URL(r.request().url()).searchParams.get("cursor");
        const b = JSON.parse(fixtureText(cursor ? "postings-open-2" : "postings-open-1"));
        for (const p of b.items) {
          p.salary = null;
          p.pay_checked = true;
        }
        return r.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      },
    );
    await page.goto("/company/acme-robotics");
    await expect(page.getByText("Acme Robotics's board doesn't list pay.")).toBeVisible();
    await expect(page.getByText("0% list pay")).toHaveCount(0);
    await expect(page.getByText("not checked yet")).toHaveCount(0);
  });

  test("a posting row links to its page", async ({ page }) => {
    await mockApi(page);
    await page.goto("/company/acme-robotics");
    await page.getByRole("link", { name: "Senior Software Engineer" }).first().click();
    await expect(page).toHaveURL(`${ORIGIN}/posting/1001`);
    await expect(page.locator("h1")).toHaveText("Senior Software Engineer");
  });

  test("a company with no data yet shows empty states", async ({ page }) => {
    await mockApi(page);
    await page.goto("/company/fresh-co");
    await expect(page.locator("h1")).toHaveText("Fresh Co");
    await expect(
      page.getByText("This board is too large to track on the free tier."),
    ).toBeVisible();
    await expect(page.getByText("No postings recorded for Fresh Co yet.")).toBeVisible();
    await expect(page.getByText("No daily summary yet.")).toBeVisible();
    await expect(
      page.getByText("No role has 3 or more postings with a pay range listed yet."),
    ).toBeVisible();
  });

  test("a company not checked yet says so instead of showing zero", async ({ page }) => {
    await mockApi(page);
    await page.goto("/company/queued-co");
    await expect(page.locator("h1")).toHaveText("Queued Co");
    await expect(page.getByText("This board is queued for its first check.")).toBeVisible();
    await expect(page.getByText("No postings recorded for Queued Co yet.")).toBeVisible();
    await expect(page.getByText("has no open roles")).toHaveCount(0);
  });

  test("unknown company is the 404 page with a way home", async ({ page }) => {
    await mockApi(page);
    await page.goto("/company/nope");
    await expect(page.locator("h1")).toContainText("We don't track that company");
    await page.getByRole("link", { name: "Home", exact: true }).click();
    await expect(page).toHaveURL(`${ORIGIN}/`);
  });

  test("error with retry", async ({ page }) => {
    await mockApi(page);
    let calls = 0;
    await page.route("**/v1/companies/acme-robotics", (r) => {
      calls++;
      return calls === 1 ? r.fulfill({ status: 500, body: "{}" }) : r.fallback();
    });
    await page.goto("/company/acme-robotics");
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator("h1")).toHaveText("Acme Robotics");
  });

  test("a failed Load more keeps the rows and can be tried again", async ({ page }) => {
    await mockApi(page);
    let fail = true;
    await page.route("**/v1/companies/acme-robotics/postings?*cursor=*", (r) => {
      if (fail) return r.fulfill({ status: 503, body: "{}" });
      return r.fallback();
    });
    await page.goto("/company/acme-robotics");
    const rows = page
      .getByRole("list", { name: "Open roles at Acme Robotics" })
      .getByRole("listitem");
    await expect(rows).toHaveCount(50);
    await expect(rows.filter({ hasText: "not checked yet" })).toHaveCount(1);
    await page.getByRole("button", { name: "Show more" }).click();
    await expect(page.getByRole("alert")).toContainText("We could not load this");
    await expect(rows).toHaveCount(50);
    await expect(rows.filter({ hasText: "not checked yet" })).toHaveCount(1);
    fail = false;
    await page.getByRole("button", { name: "Show more" }).click();
    await expect(rows).toHaveCount(62);
  });
});

test.describe("posting", () => {
  test("repost with edits, timeline, chain and link out", async ({ page }) => {
    await mockApi(page);
    await page.goto("/posting/1001");
    await expect(page).toHaveTitle("Senior Software Engineer · tl;da");
    await expect(page.getByRole("link", { name: "Acme Robotics" }).first()).toHaveAttribute(
      "href",
      "/company/acme-robotics",
    );
    const out = page.getByRole("link", { name: /View on Acme Robotics.s job board/ });
    await expect(out).toHaveAttribute("href", "https://boards.example.com/acme/jobs/1001");
    await expect(out).toHaveAttribute("rel", /noopener/);
    const timeline = page.getByRole("region", { name: "History" });
    await expect(timeline.getByRole("listitem")).toHaveCount(2);
    await expect(timeline).toContainText("Nov 2, 2026");
    await expect(timeline).toContainText("Changed: title, pay.");
    await expect(timeline.getByRole("link", { name: "posting 900" })).toHaveAttribute(
      "href",
      "/posting/900",
    );
    const chain = page.getByRole("region", { name: "Same role, posted again" });
    await expect(chain).toContainText("This posting");
    await chain.getByRole("link", { name: "Posting 900" }).click();
    await expect(page).toHaveURL(`${ORIGIN}/posting/900`);
    await expect(page.getByText("No longer on the board.")).toBeVisible();
    await expect(page.getByText("Pay listed per hour, read from the posting text.")).toBeVisible();
  });

  test("a baseline posting does not claim a first-seen date", async ({ page }) => {
    await mockApi(page);
    await page.goto("/posting/1002");
    await expect(page.getByText("Already open when tracking began")).toBeVisible();
    await expect(page.getByText("Listed by the company on Feb 3, 2026.")).toBeVisible();
    await expect(page.getByText("First seen")).toHaveCount(0);
    await expect(page.getByText("313 days").first()).toBeVisible();
  });

  test("unknown posting is the 404 page", async ({ page }) => {
    await mockApi(page);
    await page.goto("/posting/999");
    await expect(page.locator("h1")).toContainText("We can't find that posting");
  });
});

test.describe("explore", () => {
  test("default view, then one filter at a time, kept in the address", async ({ page }) => {
    const log = await mockApi(page);
    await page.goto("/explore");
    await expect(page.locator("h1")).toHaveText("Market");
    await expect(page.getByRole("heading", { name: "All roles" })).toBeVisible();
    await expect(page.getByText("$160K").first()).toBeVisible();
    await expect(
      page.getByText("Middle 50% of 1,280 postings with a pay range listed."),
    ).toBeVisible();
    await expect(page.getByRole("figure")).toHaveCount(3);

    const role = page.getByLabel("Role", { exact: true });
    const where = page.getByLabel("Where", { exact: true });
    await role.selectOption({ label: "Software engineering" });
    await expect(page).toHaveURL(`${ORIGIN}/explore?role=software`);
    await expect(page.getByRole("heading", { name: "Software engineering" })).toBeVisible();
    expect(log).toContain("/v1/explore?role=software");

    // One filter at a time: picking a state clears the role.
    await where.selectOption({ label: "Wyoming" });
    await expect(page).toHaveURL(`${ORIGIN}/explore?state=WY`);
    await expect(role).toHaveValue("");
    await expect(page.getByRole("heading", { name: "Roles in Wyoming" })).toBeVisible();
    await expect(
      page.getByText("Fewer than 5 postings with pay listed, so no range is shown."),
    ).toBeVisible();

    await where.selectOption({ label: "Remote" });
    await expect(page).toHaveURL(`${ORIGIN}/explore?remote=true`);
    await expect(page.getByRole("heading", { name: "Remote roles" })).toBeVisible();
    await where.selectOption({ label: "Anywhere" });
    await expect(page).toHaveURL(`${ORIGIN}/explore`);
  });

  test("opens straight from a shared address and the back button works", async ({ page }) => {
    await mockApi(page);
    await page.goto("/explore?role=software");
    await expect(page.getByLabel("Role", { exact: true })).toHaveValue("software");
    await page.getByLabel("Where", { exact: true }).selectOption("WY");
    await expect(page).toHaveURL(`${ORIGIN}/explore?state=WY`);
    await page.goBack();
    await expect(page.getByLabel("Role", { exact: true })).toHaveValue("software");
  });

  test("every chart has a data table", async ({ page }) => {
    await mockApi(page);
    await page.goto("/explore");
    const figs = page.getByRole("figure");
    await expect(figs).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await figs.nth(i).getByText("Show data").click();
      await expect(figs.nth(i).getByRole("table")).toBeVisible();
    }
  });

  test("error with retry", async ({ page }) => {
    await mockApi(page);
    let calls = 0;
    await page.route("**/v1/explore", (r) => {
      calls++;
      return calls === 1 ? r.fulfill({ status: 500, body: "{}" }) : r.fallback();
    });
    await page.goto("/explore");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("median time open").first()).toBeVisible();
  });
});

test.describe("static pages and chrome", () => {
  test("about explains the method and links the company list", async ({ page }) => {
    await page.goto("/about");
    await expect(page.locator("h1")).toHaveText("How this works");
    await expect(page.getByText("Missing from two checks in a row")).toBeVisible();
    await expect(page.getByRole("link", { name: "data/companies.json" })).toHaveAttribute(
      "href",
      /github\.com\/.*companies\.json/,
    );
    await expect(page).toHaveTitle(/Method/);
  });

  test("privacy and terms are final text", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByText("Last updated 2026-12-21")).toBeVisible();
    await expect(
      page.getByText("no accounts, no payments, no cookies, no tracking and no ads"),
    ).toBeVisible();
    await page.goto("/terms");
    await expect(page.getByText("State of New York")).toBeVisible();
    await expect(page.getByText("Last updated 2026-12-15")).toBeVisible();
    await expect(page.getByText(/Draft|\[date/)).toHaveCount(0);
  });

  test("main nav marks the current page and works", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Market" })
      .click();
    await expect(page).toHaveURL(`${ORIGIN}/explore`);
    await expect(
      page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Market" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page).toHaveTitle(/Market/);
  });

  test("skip link and focus ring are keyboard-visible", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    const ring = await skip.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(ring).not.toBe("none");
  });

  test("controls are at least 44px", async ({ page }) => {
    await mockApi(page);
    for (const path of [
      "/company/acme-robotics",
      "/explore",
      "/leaderboards",
      "/",
      "/fit?skills=csharp",
      "/pay",
      "/nowhere",
    ]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const small = await page
        .locator(
          "header a, footer a, button, select, summary, input:not([type=checkbox]), label:has(input[type=checkbox])",
        )
        .evaluateAll((els) =>
          els
            .map((el) => ({ el, r: el.getBoundingClientRect() }))
            .filter(({ r }) => r.width > 0 && r.height > 0 && r.height < 43.5)
            .map(
              ({ el, r }) =>
                `${el.tagName} ${el.textContent?.slice(0, 20)} ${Math.round(r.height)}px`,
            ),
        );
      expect(small, path).toEqual([]);
    }
  });

  test("reduced motion turns the chart animation off", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockApi(page);
    await page.goto("/company/acme-robotics");
    await expect(page.getByText("Open postings").first()).toBeVisible();
    const name = await page
      .locator(".chart-draw")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(name).toBe("none");
  });
});
