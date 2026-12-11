import { defineConfig } from "@playwright/test";

/** `pnpm --filter site e2e`: the built site under `vite preview` (same files the Worker serves). */
export default defineConfig({
  testDir: ".",
  outputDir: "artifacts",
  retries: 0,
  forbidOnly: true,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4173" },
  webServer: {
    command: "pnpm build && pnpm preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
