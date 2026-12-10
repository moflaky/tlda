import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STATUS_DOT } from "../src/ui/StatusMenu";

/**
 * P3-03: non-text UI that packages/ui/test/contrast.test.ts does not cover (WCAG 1.4.11, 3:1).
 * Numbers are listed in docs/design/contrast-ui-parts.md.
 */
const css = readFileSync(new URL("../../../packages/ui/tokens.css", import.meta.url), "utf8");

function block(selector: string): string {
  const open = css.indexOf("{", css.indexOf(selector));
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error("unbalanced");
}
const vars = (b: string) =>
  Object.fromEntries(
    [...b.matchAll(/--tl-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]),
  );
const light = vars(block(":root {"));
const dark = { ...light, ...vars(block('[data-theme="dark"]')) };

const rgb = (v: string): [number, number, number] => {
  const n = parseInt(/^#(\w{6})$/.exec(v)![1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = (c: [number, number, number]) => {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
export const ratio = (a: string, b: string, t: Record<string, string>) => {
  const [hi, lo] = [lum(rgb(t[a]!)), lum(rgb(t[b]!))].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

/** [part, against, what it is]. All need 3:1 in both themes. */
const PARTS: Array<[string, string, string]> = [
  ["match", "card", "focus ring on cards and buttons"],
  ["match", "paper", "focus ring on the app ground"],
  ["match", "highlight-soft", "focus ring inside the selected pipeline stage"],
  ["match", "skeleton", "focus ring on a tile"],
  ["card", "ink", "focus ring on the ink toast and Undo bar"],
  ["graphite", "card", "text field border, Interviewing dot edge, icons"],
  ["graphite", "paper", "text field border on the app ground, icons"],
  ["flag", "card", "Rejected dot"],
  ["good", "card", "Offer dot"],
  ["match", "card", "Applied dot"],
];

describe("non-text UI parts reach 3:1 in light and dark", () => {
  for (const [name, t] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    for (const [part, against, what] of PARTS) {
      it(`${name}: ${part} on ${against} (${what})`, () => {
        expect(ratio(part, against, t)).toBeGreaterThanOrEqual(3);
      });
    }
  }

  it("the yellow Interviewing dot alone fails on white, so it carries a graphite edge", () => {
    expect(ratio("highlight", "card", light)).toBeLessThan(3);
    expect(STATUS_DOT.interviewing).toContain("ring-graphite");
  });
});
