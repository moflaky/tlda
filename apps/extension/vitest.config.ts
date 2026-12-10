import { defineConfig } from "vitest/config";

export default defineConfig({
  define: { __TLDA_DEV__: "true" },
  // mammoth's Node entry wants a Buffer; the extension bundles the browser build, so test that one.
  resolve: { alias: { mammoth: "mammoth/mammoth.browser.js" } },
  // UI tests opt in to jsdom with a `@vitest-environment jsdom` docblock.
  test: {
    environment: "node",
    include: ["test/**/*.test.{ts,tsx}"],
    setupFiles: ["test/ui/setup.ts"],
  },
});
