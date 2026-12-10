/**
 * P3-03 accessibility.
 *  1. axe-core (WCAG 2.x A/AA + best practices) on the side panel in every key dev state, light and
 *     dark, including open menus and expanded rows: no serious or critical findings.
 *  2. axe on a fixture job page with the pill and the toast; labelled, Tab-reachable, Escape
 *     dismisses the toast, and nothing takes focus from the page.
 *  3. Keyboard: menus follow the menu-button pattern (arrows, Home/End, Escape returns focus, Tab
 *     does not trap or drop focus), the screen heading takes focus on a screen change, the one
 *     polite region says "Decode ready, fit score N".
 *  4. The accessibility tree names every control (A11Y_DUMP=1 writes docs/design/a11y-tree/*.yml).
 *
 *   A11Y_DUMP=1 pnpm e2e -- a11y.spec.ts
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "../support/test";
import { numberedJob } from "../fixtures/jobs";
import { decodeToResults, onboard, pill, sendJobToPanel } from "../support/panel";
import { REPO_ROOT } from "../support/paths";

const DUMP = process.env.A11Y_DUMP === "1";
const TREE_DIR = path.join(REPO_ROOT, "docs", "design", "a11y-tree");
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const THEMES = ["light", "dark"] as const;

const row = (p: Page, label: string) => p.getByRole("button", { name: new RegExp(`^${label}`) });

interface Case {
  name: string;
  state: string;
  run?: (p: Page) => Promise<void>;
}
const openAllRows = async (p: Page) => {
  for (const label of ["Requirements", "Flags", "Salary", "Company", "Ghost"]) {
    const r = row(p, label);
    if ((await r.count()) && (await r.getAttribute("aria-expanded")) !== "true") await r.click();
  }
};
const CASES: Case[] = [
  { name: "welcome", state: "welcome" },
  { name: "session-ended", state: "welcome-session-expired" },
  { name: "resume", state: "resume" },
  { name: "resume-paste", state: "resume-paste" },
  { name: "confirm", state: "confirm" },
  { name: "job", state: "job" },
  { name: "job-none", state: "job-none" },
  { name: "job-none-long", state: "job-none-long" },
  { name: "offline", state: "job-offline" },
  { name: "decoding", state: "decoding-partial" },
  { name: "results", state: "results" },
  { name: "results-expanded", state: "results", run: openAllRows },
  { name: "results-no-resume", state: "results-no-resume" },
  {
    name: "results-how-we-check",
    state: "results",
    run: async (p) => {
      await row(p, "Ghost").click();
      await p.getByRole("button", { name: "How we check" }).click();
    },
  },
  {
    name: "results-status-menu",
    state: "results",
    run: async (p) =>
      void (await p
        .getByRole("button", { name: /Change status/ })
        .first()
        .click()),
  },
  { name: "tracker", state: "tracker" },
  {
    name: "tracker-filter-menu",
    state: "tracker-filtered",
    run: async (p) => void (await p.getByRole("button", { name: "Filter, 1 on" }).click()),
  },
  {
    name: "tracker-row-menu",
    state: "tracker",
    run: async (p) =>
      void (await p
        .getByRole("button", { name: /^More actions for/ })
        .first()
        .click()),
  },
  {
    name: "tracker-status-menu",
    state: "tracker",
    run: async (p) =>
      void (await p
        .getByRole("button", { name: /^Status: / })
        .first()
        .click()),
  },
  { name: "tracker-undo", state: "tracker-undo" },
  { name: "tracker-empty", state: "tracker-empty" },
  { name: "tailor", state: "tailor" },
  { name: "settings", state: "settings" },
  { name: "settings-pass", state: "settings-pass" },
  {
    name: "settings-delete-confirm",
    state: "settings",
    run: async (p) =>
      void (await p.getByRole("button", { name: "Delete account and all data" }).click()),
  },
  { name: "pass", state: "pass-quota" },
  { name: "pass-waiting", state: "pass-waiting" },
  { name: "paused", state: "paused" },
];

async function show(p: Page, state: string, theme: string = "light") {
  await p.goto(p.url().split("?")[0]! + `?state=${state}&theme=${theme}`);
  await p.locator("main").first().waitFor();
  await p.emulateMedia({ reducedMotion: "reduce" });
}

const blocking = (v: { impact?: string | null }) =>
  v.impact === "serious" || v.impact === "critical";
// A control (not a landmark or heading) in an aria snapshot with no accessible name.
const CONTROL =
  /^\s*- (button|link|textbox|checkbox|switch|combobox|searchbox|radio|tab|menuitem\w*)(?!\w)(?!\s+")/;

test("axe: no serious or critical violations in every key state, light and dark; every control is named", async ({
  api,
  launch,
}) => {
  test.setTimeout(900_000);
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.goto(`chrome-extension://${ext.extensionId}/src/sidepanel/index.html?state=welcome`);
  await panel.locator("main").waitFor();
  if (DUMP) fs.mkdirSync(TREE_DIR, { recursive: true });

  const bad: string[] = [];
  const minor: string[] = [];
  const unnamed: string[] = [];
  for (const theme of THEMES) {
    for (const c of CASES) {
      await show(panel, c.state, theme);
      if (c.run) await c.run(panel);
      const result = await new AxeBuilder({ page: panel }).withTags(TAGS).analyze();
      for (const v of result.violations) {
        const line = `${c.name} [${theme}]: ${v.id} (${v.impact}) ${v.help} -> ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(" "))
          .join(" | ")}`;
        (blocking(v) ? bad : minor).push(line);
      }
      const tree = await panel.locator("body").ariaSnapshot();
      if (theme === "light") {
        for (const line of tree.split("\n"))
          if (CONTROL.test(line)) unnamed.push(`${c.name}: ${line.trim()}`);
        if (DUMP) fs.writeFileSync(path.join(TREE_DIR, `${c.name}.yml`), tree + "\n");
      }
    }
  }
  console.log(
    `AXE: ${CASES.length} states x 2 themes; serious/critical=${bad.length}; moderate/minor=${minor.length}`,
  );
  if (minor.length) console.log(minor.join("\n"));
  expect(bad).toEqual([]);
  expect(unnamed).toEqual([]);
});

test("pill and toast on a job page: axe clean, labelled, Tab-reachable, Escape dismisses, page keeps focus", async ({
  api,
  launch,
}) => {
  test.setTimeout(240_000);
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "a11y@example.test");
  const job = numberedJob(81);
  const page = await ext.openJob(job);
  await sendJobToPanel(page, panel, job.title);
  await decodeToResults(panel);

  await page.bringToFront();
  const host = page.locator("tlda-root");
  await expect(pill(page)).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BODY");
  const pillAxe = await new AxeBuilder({ page }).include("tlda-root").withTags(TAGS).analyze();
  expect(pillAxe.violations.filter(blocking)).toEqual([]);

  // The overlay is last in the document: Tab from the page's last control reaches the pill.
  await page.getByRole("link", { name: "Apply" }).focus();
  for (let i = 0; i < 12 && !(await pill(page).evaluate((el) => el.matches(":focus"))); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(pill(page)).toBeFocused();
  expect(await pill(page).evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());

  const apply = page.getByRole("link", { name: "Apply" });
  await apply.focus();
  await apply.click();
  const toast = host.getByRole("status").filter({ hasText: `Applied to ${job.company}?` });
  await expect(toast).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TLDA-ROOT");
  await expect(host.getByRole("button", { name: "Close" })).toBeVisible();
  const toastAxe = await new AxeBuilder({ page }).include("tlda-root").withTags(TAGS).analyze();
  expect(toastAxe.violations.filter(blocking)).toEqual([]);
  if (DUMP)
    fs.writeFileSync(path.join(TREE_DIR, "overlay-toast.yml"), (await host.ariaSnapshot()) + "\n");

  // Tab into the toast, then Escape: it closes and focus goes back to the page, not to the top.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const yes = host.getByRole("button", { name: "Yes, I applied" });
  await yes.focus();
  await expect(yes).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toast).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TLDA-ROOT");
});

/** Focus owner as a short string (role-ish name). */
const focused = (p: Page) =>
  p.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return "<body>";
    return `${el.tagName.toLowerCase()}:${(el.getAttribute("aria-label") || el.closest("label")?.textContent || el.textContent || "").trim().slice(0, 40)}`;
  });

test("keyboard: menus follow the menu-button pattern and Tab never loses focus", async ({
  api,
  launch,
}) => {
  test.setTimeout(240_000);
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.goto(`chrome-extension://${ext.extensionId}/src/sidepanel/index.html?state=tracker`);
  await panel.locator("main").waitFor();

  const menus: Array<{ name: string; trigger: () => ReturnType<Page["getByRole"]>; item: string }> =
    [
      {
        name: "row actions",
        trigger: () => panel.getByRole("button", { name: /^More actions for/ }).first(),
        item: "menuitem",
      },
      {
        name: "status",
        trigger: () => panel.getByRole("button", { name: /^Status: / }).first(),
        item: "menuitemradio",
      },
      {
        name: "filter",
        trigger: () => panel.getByRole("button", { name: /^Filter/ }),
        item: "menuitemcheckbox",
      },
    ];
  for (const m of menus) {
    const trigger = m.trigger();
    await trigger.focus();
    await panel.keyboard.press("ArrowDown");
    const items = panel.getByRole("menu").getByRole(m.item as "menuitem");
    const n = await items.count();
    expect(n, m.name).toBeGreaterThan(1);
    // Exactly one item is in the Tab order (roving tabindex) and it has focus.
    expect(await panel.locator('[role="menu"] [tabindex="0"]').count(), m.name).toBe(1);
    await panel.keyboard.press("Home");
    const first = await focused(panel);
    await panel.keyboard.press("End");
    const last = await focused(panel);
    expect(last, `${m.name} End`).not.toBe(first);
    await panel.keyboard.press("ArrowDown"); // wraps
    expect(await focused(panel), `${m.name} wraps`).toBe(first);
    await panel.keyboard.press("Home");
    expect(await focused(panel), `${m.name} Home`).toBe(first);
    await panel.keyboard.press("Escape");
    await expect(panel.getByRole("menu")).toHaveCount(0);
    await expect(trigger, `${m.name} Escape returns focus`).toBeFocused();

    // Tab from an open menu closes it and focus stays in the panel (it must not drop to <body>).
    await panel.keyboard.press("ArrowDown");
    await expect(panel.getByRole("menu")).toBeVisible();
    await panel.keyboard.press("Tab");
    await expect(panel.getByRole("menu")).toHaveCount(0);
    expect(await focused(panel), `${m.name} Tab keeps focus`).not.toBe("<body>");
  }
});

test("keyboard: Tab order has no trap on the main screens", async ({ api, launch }) => {
  test.setTimeout(240_000);
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.goto(`chrome-extension://${ext.extensionId}/src/sidepanel/index.html?state=welcome`);
  await panel.locator("main").waitFor();
  const order = async (state: string, names: Array<string | RegExp>) => {
    await show(panel, state);
    await panel.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      const mark = document.createElement("span");
      mark.tabIndex = -1;
      document.body.prepend(mark);
      mark.focus();
      mark.remove();
    });
    const seen: string[] = [];
    for (let i = 0; i < 90; i++) {
      await panel.keyboard.press("Tab");
      const f = await focused(panel);
      if (f === "<body>" || seen.includes(f)) break;
      seen.push(f);
    }
    let at = -1;
    for (const n of names) {
      const i = seen.findIndex(
        (x, j) => j > at && (typeof n === "string" ? x.includes(n) : n.test(x)),
      );
      expect(i, `${state}: "${n}" after ${at} in ${JSON.stringify(seen)}`).toBeGreaterThan(at);
      at = i;
    }
    expect(seen.length, `${state} ends`).toBeLessThan(90);
  };
  await order("welcome", [/Continue with Google/]);
  await order("job", ["History", "Settings", "Decode this job"]);
  await order("results", [
    "Back to job",
    "Copy summary",
    "Requirements",
    "Flags",
    "Salary",
    "Company",
    "Ghost",
  ]);
  await order("tracker", ["Back", "All", "Search jobs", "Filter", "More actions"]);
  await order("settings", ["Back", "System", "Light", "Dark", "Delete account", "Sign out"]);
});

test("heading takes focus on a screen change; sheets return focus; one polite region says 'Decode ready'", async ({
  api,
  launch,
}) => {
  test.setTimeout(240_000);
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.goto(`chrome-extension://${ext.extensionId}/src/sidepanel/index.html?state=job`);
  await panel.locator("main").waitFor();
  // Opening the panel did not move focus.
  expect(await focused(panel)).toBe("<body>");

  await panel.getByRole("button", { name: "Settings" }).focus();
  await panel.keyboard.press("Enter");
  const h1 = panel.getByRole("heading", { level: 1, name: "Settings" });
  await expect(h1).toBeFocused();
  expect(await h1.getAttribute("tabindex")).toBe("-1");

  await show(panel, "results");
  await row(panel, "Ghost").click();
  const how = panel.getByRole("button", { name: "How we check" });
  await how.focus();
  await panel.keyboard.press("Enter");
  const sheet = panel.getByRole("dialog", { name: "How we check" });
  await expect(sheet).toBeVisible();
  await panel.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(how).toBeFocused();

  // Live region on a real decode (a fresh panel, not a dev state).
  await panel.close();
  const real = await ext.openPanel();
  await onboard(real, "live-region@example.test");
  const job = numberedJob(82);
  const page = await ext.openJob(job);
  await sendJobToPanel(page, real, job.title);
  await real.evaluate(() => {
    const el = document.querySelector('[data-testid="announcer"]')!;
    const w = window as unknown as { __said: string[] };
    w.__said = [];
    new MutationObserver(() => w.__said.push(el.textContent ?? "")).observe(el, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  await decodeToResults(real);
  const region = real.getByTestId("announcer");
  await expect(region).toHaveText(/^Decode ready, fit score \d+$/);
  const said = await real.evaluate(() => (window as unknown as { __said: string[] }).__said);
  expect(said).toHaveLength(1); // not one line per SSE section
  expect(await region.getAttribute("aria-live")).toBe("polite");
});
