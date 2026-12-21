import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Single-page site. Served by the API Worker via [assets] (apps/api/wrangler.toml).
// Dev: the site calls /v1 on its own origin, so proxy it to `pnpm --filter api dev` (wrangler, port 8787).
export default defineConfig(({ command }) => ({
  plugins: [react()],
  // The production build keeps zod out of the bundle: see src/zodStub.ts. Dev and tests use the real one.
  resolve:
    command === "build"
      ? { alias: { zod: fileURLToPath(new URL("./src/zodStub.ts", import.meta.url)) } }
      : {},
  build: { outDir: "dist", assetsInlineLimit: 0 },
  server: { proxy: { "/v1": "http://localhost:8787" } },
  preview: { proxy: { "/v1": "http://localhost:8787" } },
}));
