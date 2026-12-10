import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/**
 * Dev-only UI gallery: `pnpm --filter extension gallery`. Deliberately has no CRXJS, so gallery.html
 * is never part of the extension build (the production build only emits manifest entry points).
 */
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, strictPort: true, open: "/gallery.html" },
});
