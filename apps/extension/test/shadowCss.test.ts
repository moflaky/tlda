import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { forShadow } from "../src/lib/shadowCss";

const tokens = readFileSync(new URL("../../../packages/ui/tokens.css", import.meta.url), "utf8");

describe("forShadow (pill and toast stylesheet)", () => {
  const css = forShadow(tokens);

  it("scopes everything to :host and drops :root and @import", () => {
    expect(css).not.toMatch(/:root|@import/);
    expect(css).toMatch(/:host \{\s*color-scheme: light;/);
  });

  it("also handles the minified form the build emits (quotes dropped)", () => {
    const out = forShadow(
      "@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--tl-ink:#fff}}",
    );
    expect(out).toBe("@media (prefers-color-scheme:dark){:host{--tl-ink:#fff}}");
  });

  it("keeps the dark values reachable by the job site's prefers-color-scheme", () => {
    const media = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"));
    // A shadow host has no data-theme: the media block applies to plain :host, after the light values.
    expect(media).toMatch(
      /@media \(prefers-color-scheme: dark\) \{\s*:host \{\s*color-scheme: dark;/,
    );
    expect(media).toContain("--tl-ink: #F1EFE8");
    expect(css.indexOf(":host {")).toBeLessThan(css.indexOf("@media (prefers-color-scheme: dark)"));
    expect(media).not.toContain(":not(");
  });
});
