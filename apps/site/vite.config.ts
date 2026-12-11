import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Static marketing site. Served by the API Worker via [assets] (apps/api/wrangler.toml).
export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist", assetsInlineLimit: 0 },
});
