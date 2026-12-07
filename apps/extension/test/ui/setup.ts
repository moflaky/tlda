import { afterEach } from "vitest";

// Only the jsdom (UI) test files have a document; node tests skip this.
if (typeof document !== "undefined") {
  const { cleanup } = await import("@testing-library/react");
  await import("@testing-library/jest-dom/vitest");
  afterEach(() => cleanup());
}
