import { crx } from "@crxjs/vite-plugin";
import react from "@vitejs/plugin-react";
import { build, defineConfig, type Plugin } from "vite";
import manifest from "./manifest.config";

/**
 * The Alt+Shift+D script is injected with chrome.scripting on any page, including sites outside
 * the manifest's web_accessible_resources, so it must be one self-contained file (CRXJS's loader
 * would dynamic-import a chunk the page cannot load). Built as an IIFE into dist/inject.js after
 * the main bundle, on every (watch) build.
 */
function injectScript(): Plugin {
  return {
    name: "tlda-inject-script",
    apply: "build",
    async closeBundle() {
      await build({
        configFile: false,
        logLevel: "warn",
        build: {
          target: "es2022",
          outDir: "dist",
          emptyOutDir: false,
          copyPublicDir: false,
          lib: {
            entry: "src/content/inject.ts",
            formats: ["iife"],
            name: "tldaInject",
            fileName: () => "inject.js",
          },
        },
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  define: { __TLDA_DEV__: JSON.stringify(mode === "development") },
  plugins: [react(), crx({ manifest }), injectScript()],
  build: { target: "es2022", emptyOutDir: true },
  server: { port: 5173, strictPort: true, hmr: { port: 5173 } },
}));
