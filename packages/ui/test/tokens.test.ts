import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("ui scaffold", () => {
  it("ships tokens.css", () => {
    const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");
    expect(css.length).toBeGreaterThan(0);
  });
});
