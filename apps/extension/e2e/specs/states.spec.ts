/**
 * P3-02 states audit. Opens every `?state=` of the dev build at 320 / 400 / 700 px, in light and in
 * dark (`&theme=dark`), and checks that
 * nothing sticks out of the panel (no horizontal scroll, no element past the right edge, nothing
 * wider than a 44px touch target missing). With STATES_SHOTS=1 it also saves the screenshots that
 * docs/design/states-checklist.md links to (docs/design/states/*.png).
 *
 *   STATES_SHOTS=1 pnpm e2e -- states.spec.ts
 */
import type { Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type ApiLike } from "../support/test";
import type { Launched } from "../support/browser";
import { REPO_ROOT } from "../support/paths";

type Launch = (api: ApiLike) => Promise<Launched>;
const SHOTS = process.env.STATES_SHOTS === "1";
const OUT = path.join(REPO_ROOT, "docs", "design", "states");
const WIDTHS = [320, 400, 700] as const;
type Theme = "light" | "dark";

/** States whose layout depends on the width: these get 320 and 700 screenshots too. */
const WIDE_SHOTS = new Set([
  "job-long",
  "job-none-long",
  "job-offline",
  "welcome-session-expired",
  "decoding",
  "decoding-gists",
  "results",
  "results-long-name",
  "results-long-unbroken-name",
  "results-15-requirements",
  "results-everything-long",
  "results-salary-long",
  "results-long-flags",
  "results-no-flags",
  "results-ghost-unknown",
  "results-ghost-pending",
  "results-ghost-high",
  "tracker-long",
  "tracker-undo",
]);

/** Extra, click-driven variants of a state: name -> steps. Saved as `<state>--<variant>`. */
interface Variant {
  state: string;
  name: string;
  run: (p: Page) => Promise<void>;
}
const row = (p: Page, label: string) => p.getByRole("button", { name: new RegExp(`^${label}`) });
const VARIANTS: Variant[] = [
  {
    state: "results-15-requirements",
    name: "requirements-open-all",
    run: async (p) => {
      await row(p, "Requirements").click();
      await p.getByRole("button", { name: /^Show all 15/ }).click();
    },
  },
  {
    state: "results-15-requirements-no-resume",
    name: "requirements-open-all",
    run: async (p) => {
      await row(p, "Requirements").click();
      await p.getByRole("button", { name: /^Show all 15/ }).click();
    },
  },
  {
    state: "results-everything-long",
    name: "requirements-open-all",
    run: async (p) => {
      await row(p, "Requirements").click();
      await p.getByRole("button", { name: /^Show all 15/ }).click();
    },
  },
  {
    state: "results-long-flags",
    name: "flags-open",
    run: async (p) => void (await row(p, "Flags").click()),
  },
  {
    state: "results",
    name: "flags-open",
    run: async (p) => void (await row(p, "Flags").click()),
  },
  {
    state: "results",
    name: "salary-open",
    run: async (p) => void (await row(p, "Salary").click()),
  },
  {
    state: "results-salary-long",
    name: "salary-open",
    run: async (p) => void (await row(p, "Salary").click()),
  },
  {
    state: "results",
    name: "company-open",
    run: async (p) => void (await row(p, "Company").click()),
  },
  {
    state: "results-stats-locked",
    name: "company-open",
    run: async (p) => void (await row(p, "Company").click()),
  },
  {
    state: "results-stats-below",
    name: "company-open",
    run: async (p) => void (await row(p, "Company").click()),
  },
  {
    state: "results",
    name: "ghost-open",
    run: async (p) => void (await row(p, "Ghost").click()),
  },
  {
    state: "results-ghost-high",
    name: "ghost-open",
    run: async (p) => void (await row(p, "Ghost").click()),
  },
  {
    state: "results-ghost-pending",
    name: "ghost-open",
    run: async (p) => void (await row(p, "Ghost").click()),
  },
  {
    state: "results",
    name: "status-menu",
    run: async (p) =>
      void (await p
        .getByRole("button", { name: /Change status/ })
        .first()
        .click()),
  },
  {
    state: "results",
    name: "how-we-check",
    run: async (p) => {
      await row(p, "Ghost").click();
      await p.getByRole("button", { name: "How we check" }).click();
    },
  },
  {
    state: "results-stats-locked",
    name: "how-it-works",
    run: async (p) => {
      await row(p, "Company").click();
      await p.getByRole("button", { name: "How it works" }).first().click();
    },
  },
  {
    state: "tracker",
    name: "row-menu",
    run: async (p) =>
      void (await p.getByRole("button", { name: /^More actions for Senior/ }).click()),
  },
  {
    state: "tracker",
    name: "status-menu",
    run: async (p) =>
      void (await p
        .getByRole("button", { name: /^Status: Applied/ })
        .first()
        .click()),
  },
  {
    state: "tracker-filtered",
    name: "filter-menu",
    run: async (p) => void (await p.getByRole("button", { name: "Filter, 1 on" }).click()),
  },
  {
    state: "tracker-long",
    name: "row-menu",
    run: async (p) =>
      void (await p
        .getByRole("button", { name: /^More actions for/ })
        .first()
        .click()),
  },
  {
    state: "settings",
    name: "delete-confirm",
    run: async (p) =>
      void (await p.getByRole("button", { name: "Delete account and all data" }).click()),
  },
];

async function overflow(p: Page): Promise<string[]> {
  return p.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad: string[] = [];
    if (document.documentElement.scrollWidth > vw) {
      bad.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${vw}`);
    }
    for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
      if (el.closest(".sr-only")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Content that spills out of its own box (an unbreakable word in a narrow column).
      // Not counted: the open status menu (a popover) and a close button pulled into its card’s padding.
      if (el.querySelector('[aria-label="Application status"], [class*="-mr-"]')) continue;
      const ox = getComputedStyle(el).overflowX;
      // A tap area drawn as a button's ::before (before:-inset) is not content spilling out.
      const tapArea = (b: Element) => getComputedStyle(b, "::before").position === "absolute";
      const hasTapArea =
        el.tagName === "BUTTON" ? tapArea(el) : [...el.querySelectorAll("button")].some(tapArea);
      if (
        ox === "visible" &&
        el.scrollWidth > el.clientWidth + 1 &&
        el.clientWidth > 0 &&
        !(el instanceof SVGElement) &&
        !hasTapArea
      ) {
        bad.push(
          `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}" spills: ${el.scrollWidth} > ${el.clientWidth}`,
        );
      }
      if (r.right > vw + 0.5 || r.left < -0.5) {
        bad.push(
          `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}" ${Math.round(r.left)}..${Math.round(r.right)} of ${vw}`,
        );
      }
    }
    return bad.slice(0, 5);
  });
}

async function show(p: Page, state: string, width: number, theme: Theme = "light") {
  await p.setViewportSize({ width, height: 800 });
  await p.goto(p.url().split("?")[0]! + `?state=${state}&theme=${theme}`);
  await expect(p.locator("body")).not.toBeEmpty();
  await p.locator("header, main").first().waitFor();
  // Let skeleton pulses and slide-ins settle so screenshots are steady.
  await p.emulateMedia({ reducedMotion: "reduce" });
}

async function shot(p: Page, file: string) {
  fs.mkdirSync(OUT, { recursive: true });
  await p.screenshot({
    path: path.join(OUT, `${file}.png`),
    fullPage: true,
    animations: "disabled",
  });
}

async function auditAll(api: ApiLike, launch: Launch, theme: Theme) {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.goto(`chrome-extension://${ext.extensionId}/src/sidepanel/index.html?state=welcome`);
  await panel.locator("main").waitFor();
  const names = await panel.evaluate(
    () => (globalThis as unknown as { __TLDA_STATES__?: string[] }).__TLDA_STATES__ ?? [],
  );
  expect(names.length).toBeGreaterThan(60);

  const problems: string[] = [];
  for (const name of names) {
    for (const width of WIDTHS) {
      await show(panel, name, width, theme);
      const bad = await overflow(panel);
      if (bad.length) problems.push(`${name} [${theme}] @${width}: ${bad.join(" | ")}`);
      if (SHOTS && theme === "light" && (width === 400 || WIDE_SHOTS.has(name))) {
        await shot(panel, `${name}-${width}`);
      }
    }
  }
  for (const v of VARIANTS) {
    for (const width of WIDTHS) {
      await show(panel, v.state, width, theme);
      await v.run(panel);
      const bad = await overflow(panel);
      if (bad.length)
        problems.push(`${v.state}--${v.name} [${theme}] @${width}: ${bad.join(" | ")}`);
      if (SHOTS && theme === "light" && (width === 400 || WIDE_SHOTS.has(v.state))) {
        await shot(panel, `${v.state}--${v.name}-${width}`);
      }
    }
  }
  expect(problems).toEqual([]);
}

test("every dev state fits the panel at 320, 400 and 700 px", async ({ api, launch }) => {
  test.setTimeout(900_000);
  await auditAll(api, launch, "light");
});

test("every dev state fits the panel at 320, 400 and 700 px in dark", async ({ api, launch }) => {
  test.setTimeout(900_000);
  await auditAll(api, launch, "dark");
});

test("result header: slots are equal 44px, the title gets 224px+ at 400px, and it does not change when decoding ends", async ({
  api,
  launch,
}) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await panel.goto(`chrome-extension://${ext.extensionId}/src/sidepanel/index.html?state=decoding`);
  const measure = () =>
    panel.evaluate(() => {
      const w = (el: Element | null) =>
        Math.round((el?.getBoundingClientRect().width ?? 0) * 10) / 10;
      const header = document.querySelector("header")!;
      const [left, , right] = [...header.children];
      return { title: w(header.querySelector("h1")), left: w(left!), right: w(right!) };
    });
  await show(panel, "decoding", 400);
  const decoding = await measure();
  await expect(panel.getByRole("button", { name: "Cancel decode" })).toBeVisible();
  const box = await panel.getByRole("button", { name: "Cancel decode" }).boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await show(panel, "results", 400);
  const results = await measure();
  expect(decoding.left).toBe(decoding.right);
  expect(results.left).toBe(results.right);
  expect(decoding).toEqual(results);
  expect(results.title).toBeGreaterThanOrEqual(224);
  console.log(`HEADER ${JSON.stringify(results)}`);
});
