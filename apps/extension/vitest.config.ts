import { defineConfig } from "vitest/config";

export default defineConfig({
  // mammoth's Node entry wants a Buffer; the extension bundles the browser build, so test that one.
  resolve: { alias: { mammoth: "mammoth/mammoth.browser.js" } },
  test: { environment: "node", include: ["test/**/*.test.ts"] },
});
