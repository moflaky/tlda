/**
 * Retakes the README screenshots in docs/images from the live site. `pnpm --filter site screenshots`.
 * Pass another origin to shoot a local build: `pnpm --filter site screenshots http://localhost:8787`.
 */
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const origin = process.argv[2] ?? "https://tlda.app";
const out = (name) => fileURLToPath(new URL(`../../../docs/images/${name}.png`, import.meta.url));

/** [file, path] */
const SHOTS = [
  ["companies", "/leaderboards"],
  ["stack-fit", "/fit?skills=react,typescript,nodejs"],
  ["company", "/company/stripe"],
  ["pay", "/pay?role=software&state=NY"],
];

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1.5,
  colorScheme: "light",
  reducedMotion: "reduce",
});
for (const [name, path] of SHOTS) {
  const page = await context.newPage();
  await page.goto(origin + path, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out(name) });
  await page.close();
  console.log(`wrote docs/images/${name}.png`);
}
await browser.close();
