import { defineConfig } from "@playwright/test";
import path from "node:path";
import { E2E_DIR } from "./support/paths";

const LIVE = process.env.E2E_LIVE === "1";

/**
 * `pnpm e2e`      mocked model + ATS + job pages: free and deterministic.
 * `pnpm e2e:live` the real Anthropic API and real ATS boards (E2E_LIVE=1); see specs/live.spec.ts.
 *
 * One worker: each spec starts its own Worker instances and a Chromium with the extension, and
 * the specs share a few of them. Failures keep a screenshot and a trace in e2e/artifacts/.
 */
export default defineConfig({
  testDir: path.join(E2E_DIR, "specs"),
  ...(LIVE ? { testMatch: "**/live.spec.ts" } : { testIgnore: "**/live.spec.ts" }),
  outputDir: path.join(E2E_DIR, "artifacts", "test-results"),
  globalSetup: path.join(E2E_DIR, "global-setup.ts"),
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: true,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
});
