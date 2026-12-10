import { readFileSync } from "node:fs";
import { join } from "node:path";

export const NOW = new Date("2026-12-07T12:00:00Z");

/** Vitest runs with cwd = apps/extension. */
export function loadPage(name: string): Document {
  const html = readFileSync(join(process.cwd(), "test", "pages", name), "utf8");
  return new DOMParser().parseFromString(html, "text/html");
}
