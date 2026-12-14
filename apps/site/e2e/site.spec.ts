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
  { path: "/", wait: "Longest-open roles" },
  { path: "/company/acme-robotics", wait: "Hiring trend" },
  { path: "/company/fresh-co", wait: "Not enough data yet" },
  { path: "/posting/1001", wait: "Timeline" },
  { path: "/posting/1002", wait: "Already open when tracking began" },
  { path: "/explore", wait: "Median days open" },
  { path: "/explore?state=WY", wait: "Fewer than 5 postings with pay listed" },
  { path: "/leaderboards", wait: "open a median of 143 days" },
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
  { path: "/about", wait: "How the index is made" },
  { path: "/privacy", wait: "Privacy policy" },
  { path: "/terms", wait: "Terms of use" },
  { path: "/company/nope", wait: "Nothing here." },
  { path: "/posting/999", wait: "Nothing here." },
  { path: "/nowhere", wait: "Nothing here." },
];

async function ready(page: Page, wait: string | RegExp) {
  await expect(page.getByText(wait).first()).toBeVisible();
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  // Open every chart table so axe sees them too.
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
}

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [360, 1280]) {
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
  test("shows the pulse with its numbers and dates", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    await expect(page).toHaveTitle(/Job Market Index/);
    await expect(page.locator("h1")).toHaveText("Tech roles stay open a median of 34 days.");
    await expect(page.getByText("Data as of Dec 12, 2026")).toBeVisible();
    const open = page.getByRole("term").filter({ hasText: "Open now" });
    await expect(open.locator("xpath=..")).toContainText("4,210");
    await expect(
      page.getByRole("heading", { name: "612 roles opened. 498 closed." }),
    ).toBeVisible();
    const strip = page
      .getByRole("list", { name: "Market numbers" })
      .or(page.getByLabel("Market numbers"));
    await expect(strip.getByRole("link", { name: "Median listed pay" })).toHaveAttribute(
      "href",
      "/explore",
    );
    await expect(strip).toContainText("$160K");
    await expect(strip).toContainText("48%");
    const longest = page.getByRole("region", { name: "Longest-open roles" });
    await expect(longest.getByRole("listitem")).toHaveCount(3);
    await expect(longest.getByRole("link", { name: "Staff Backend Engineer" })).toHaveAttribute(
      "href",
      "/posting/1002",
    );
    await expect(longest).toContainText("313 days");
    await expect(longest).toContainText("Reposted 2\u00d7");
    await expect(page.getByRole("region", { name: "Hiring" })).toContainText("+22");
    await expect(page.getByRole("region", { name: "Slowing" })).toContainText("−16");
    await expect(page.getByRole("region", { name: "Pay ranges listed" })).toContainText("71%");
    await expect(page.getByRole("link", { name: "Explore roles and states" })).toBeVisible();
    await expect(page.getByRole("link", { name: "How the data is made" })).toBeVisible();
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

  test("suggested companies link to their pages", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    const chip = page.getByRole("link", { name: "Acme Robotics" }).first();
    await expect(chip).toBeVisible();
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
    await expect(page.getByText("Data as of Dec 12, 2026")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("offline says so", async ({ page, context }) => {
    await mockApi(page);
    await page.goto("/");
    await expect(page.getByText("Data as of")).toBeVisible();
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
    await expect(page.getByText("Board on Greenhouse")).toBeVisible();
    await expect(page.getByText("Last checked Dec 13, 2026")).toBeVisible();
    await expect(page.getByText("Tracked since Sep 14, 2026")).toBeVisible();

    // 50 rows, then Load more brings the other 12.
    const rows = page
      .getByRole("table", { name: "Open roles at Acme Robotics" })
      .locator("tbody tr");
    await expect(rows).toHaveCount(50);
    await expect(page.getByText("Showing 50 roles.")).toBeVisible();
    await page.getByRole("button", { name: "Load more" }).click();
    await expect(rows).toHaveCount(62);
    await expect(page.getByText("Showing 62 roles.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
    expect(log.some((l) => l.includes("/postings?status=open&cursor=o.page2"))).toBe(true);

    // Show closed swaps the list.
    await page.getByLabel("Show closed roles").check();
    const closed = page.getByRole("table", { name: "Closed roles at Acme Robotics" });
    await expect(closed.locator("tbody tr")).toHaveCount(3);
    await expect(closed).toContainText("Closed Dec 5, 2026");
    await page.getByLabel("Show closed roles").uncheck();
    await expect(rows).toHaveCount(62);

    // Chart with table fallback.
    const fig = page.getByRole("figure").first();
    await expect(fig).toContainText("Open roles");
    await expect(fig.getByRole("img")).toBeVisible();
    await expect(fig.getByRole("table")).toBeHidden();
    await fig.getByText("Show data").click();
    await expect(fig.getByRole("table")).toBeVisible();
    await expect(fig.getByRole("table").locator("tbody tr")).toHaveCount(90);

    // Pay by role.
    const pay = page.getByRole("table", { name: "Listed pay per year, by role" });
    await expect(pay).toContainText("Software engineering");
    await expect(pay).toContainText("$155K");

    // Feed.
    await expect(page.getByRole("link", { name: "Atom feed for Acme Robotics" })).toHaveAttribute(
      "href",
      "/v1/feeds/companies/acme-robotics.atom",
    );
    await expect(
      page.locator('link[rel="alternate"][type="application/atom+xml"]'),
    ).toHaveAttribute("href", "/v1/feeds/companies/acme-robotics.atom");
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
    await expect(
      page.getByText("Fresh Co has no open roles on its board right now."),
    ).toBeVisible();
    await expect(page.getByText("No daily summary yet.")).toBeVisible();
    await expect(
      page.getByText("No role has 3 or more postings with a pay range listed yet."),
    ).toBeVisible();
  });

  test("unknown company is the 404 page with a way home", async ({ page }) => {
    await mockApi(page);
    await page.goto("/company/nope");
    await expect(page.locator("h1")).toHaveText("Nothing here.");
    await page.getByRole("link", { name: "Back to tl;da" }).click();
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
      .getByRole("table", { name: "Open roles at Acme Robotics" })
      .locator("tbody tr");
    await expect(rows).toHaveCount(50);
    await page.getByRole("button", { name: "Load more" }).click();
    await expect(page.getByRole("alert")).toContainText("We could not load this");
    await expect(rows).toHaveCount(50);
    fail = false;
    await page.getByRole("button", { name: "Load more" }).click();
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
    const out = page.getByRole("link", { name: /View on the company's site/ });
    await expect(out).toHaveAttribute("href", "https://boards.example.com/acme/jobs/1001");
    await expect(out).toHaveAttribute("rel", /noopener/);
    const timeline = page.getByRole("region", { name: "Timeline" });
    await expect(timeline.getByRole("listitem")).toHaveCount(2);
    await expect(timeline).toContainText("Nov 2, 2026");
    await expect(timeline).toContainText("Edited: title, pay changed.");
    await expect(timeline.getByRole("link", { name: "posting 900" })).toHaveAttribute(
      "href",
      "/posting/900",
    );
    const chain = page.getByRole("region", { name: "Same role, posted again" });
    await expect(chain).toContainText("This posting");
    await chain.getByRole("link", { name: "Posting 900" }).click();
    await expect(page).toHaveURL(`${ORIGIN}/posting/900`);
    await expect(page.getByText("Closed: no longer on the board.")).toBeVisible();
    await expect(page.getByText("Per year, listed per hour, read from the text")).toBeVisible();
  });

  test("a baseline posting does not claim a first-seen date", async ({ page }) => {
    await mockApi(page);
    await page.goto("/posting/1002");
    await expect(
      page.getByText(
        "Already open when tracking began on Oct 1, 2026; listed by the company on Feb 3, 2026.",
      ),
    ).toBeVisible();
    await expect(page.getByText("First seen")).toHaveCount(0);
    await expect(page.getByText("313 days")).toBeVisible();
  });

  test("unknown posting is the 404 page", async ({ page }) => {
    await mockApi(page);
    await page.goto("/posting/999");
    await expect(page.locator("h1")).toHaveText("Nothing here.");
  });
});

test.describe("explore", () => {
  test("default view, then one filter at a time, kept in the address", async ({ page }) => {
    const log = await mockApi(page);
    await page.goto("/explore");
    await expect(page.locator("h1")).toHaveText("Explore the market");
    await expect(page.getByRole("heading", { name: "All roles" })).toBeVisible();
    await expect(page.getByText("$160K")).toBeVisible();
    await expect(page.getByText("From 1,280 postings with a pay range listed.")).toBeVisible();
    await expect(page.getByRole("figure")).toHaveCount(2);

    await page.getByLabel("Role", { exact: true }).selectOption("software");
    await expect(page).toHaveURL(`${ORIGIN}/explore?role=software`);
    await expect(page.getByRole("heading", { name: "Software engineering" })).toBeVisible();
    expect(log).toContain("/v1/explore?role=software");

    // Picking a state clears the role.
    await page.getByLabel("State", { exact: true }).selectOption("WY");
    await expect(page).toHaveURL(`${ORIGIN}/explore?state=WY`);
    await expect(page.getByLabel("Role", { exact: true })).toHaveValue("");
    await expect(page.getByRole("heading", { name: "Roles in Wyoming" })).toBeVisible();
    await expect(
      page.getByText("Fewer than 5 postings with pay listed, so no range is shown."),
    ).toBeVisible();

    // Remote clears the state.
    await page.getByLabel("Remote only").check();
    await expect(page).toHaveURL(`${ORIGIN}/explore?remote=true`);
    await expect(page.getByLabel("State", { exact: true })).toHaveValue("");
    await expect(page.getByRole("heading", { name: "Remote roles" })).toBeVisible();
    await page.getByLabel("Remote only").uncheck();
    await expect(page).toHaveURL(`${ORIGIN}/explore`);
  });

  test("opens straight from a shared address and the back button works", async ({ page }) => {
    await mockApi(page);
    await page.goto("/explore?role=software");
    await expect(page.getByLabel("Role", { exact: true })).toHaveValue("software");
    await page.getByLabel("State", { exact: true }).selectOption("WY");
    await page.goBack();
    await expect(page.getByLabel("Role", { exact: true })).toHaveValue("software");
  });

  test("both charts have data tables", async ({ page }) => {
    await mockApi(page);
    await page.goto("/explore");
    const figs = page.getByRole("figure");
    await expect(figs).toHaveCount(2);
    for (let i = 0; i < 2; i++) {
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
    await expect(page.getByText("Median days open").first()).toBeVisible();
  });
});

test.describe("static pages and chrome", () => {
  test("about explains the method and links the company list", async ({ page }) => {
    await page.goto("/about");
    await expect(page.locator("h1")).toHaveText("How the index is made");
    await expect(page.getByText("missing from two checks in a row")).toBeVisible();
    await expect(page.getByRole("link", { name: "data/companies.json" })).toHaveAttribute(
      "href",
      /github\.com\/.*companies\.json/,
    );
    await expect(page).toHaveTitle(/How it works/);
  });

  test("privacy and terms are final text", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByText("Last updated 2026-12-13")).toBeVisible();
    await expect(
      page.getByText("no accounts, no payments, no cookies, no tracking and no ads"),
    ).toBeVisible();
    await page.goto("/terms");
    await expect(page.getByText("State of New York")).toBeVisible();
    await expect(page.getByText("Last updated 2026-12-13")).toBeVisible();
    await expect(page.getByText(/Draft|\[date/)).toHaveCount(0);
  });

  test("main nav marks the current page and works", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Explore" })
      .click();
    await expect(page).toHaveURL(`${ORIGIN}/explore`);
    await expect(
      page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Explore" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page).toHaveTitle(/Explore/);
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
    for (const path of ["/company/acme-robotics", "/explore", "/"]) {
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
    await expect(page.getByText("Hiring trend")).toBeVisible();
    const name = await page
      .locator(".chart-draw")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(name).toBe("none");
  });
});
