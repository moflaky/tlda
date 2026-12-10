import { defineManifest } from "@crxjs/vite-plugin";
import manifest from "./manifest.json" with { type: "json" };

// manifest.json is a contract file (permissions are reviewed by the Web Store).
// It is passed through unchanged; do not add or edit fields here.
export default defineManifest(manifest as Parameters<typeof defineManifest>[0]);
