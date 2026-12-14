import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * WCAG contrast for every token pair the UI actually draws, in both themes. Text needs 4.5:1
 * (large text and UI parts 3:1). `WRITE_CONTRAST=1 pnpm --filter @tlda/ui test` regenerates
 * docs/design/contrast.md from these same numbers.
 */
const css = readFileSync(new URL("../tokens.css", import.meta.url), "utf8");

type Tokens = Record<string, string>;

/** Custom properties declared in the first block whose selector matches `selector`. */
function block(selector: string): string {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`no ${selector} block`);
  const open = css.indexOf("{", at);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error("unbalanced");
}

function vars(body: string): Tokens {
  const out: Tokens = {};
  for (const m of body.matchAll(/(--tl-[\w-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

const light = vars(block(":root {"));
const dark = vars(block('[data-theme="dark"]'));
const darkMedia = vars(block("@media (prefers-color-scheme: dark)"));

type RGBA = [number, number, number, number];
function parse(v: string): RGBA {
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(v);
  if (!m) throw new Error(`cannot parse ${v}`);
  const [r, g, b, a = "1"] = m[1]!.split(",").map((x) => x.trim());
  return [Number(r), Number(g), Number(b), Number(a)];
}
const over = (top: RGBA, under: RGBA): RGBA => [
  top[0] * top[3] + under[0] * (1 - top[3]),
  top[1] * top[3] + under[1] * (1 - top[3]),
  top[2] * top[3] + under[2] * (1 - top[3]),
  1,
];
const lum = (c: RGBA) => {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
export function ratio(a: RGBA, b: RGBA): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** [foreground, background, minimum, where it is used]. A background written "a/b" is a over b. */
const PAIRS: Array<[string, string, number, string]> = [
  ["ink", "paper", 4.5, "body text and headlines on the page"],
  ["ink", "card", 4.5, "text in inputs and menus"],
  ["ink", "frame", 4.5, "text on a feature band"],
  ["ink-2", "paper", 4.5, "secondary text, dek"],
  ["ink-2", "card", 4.5, "secondary text in menus"],
  ["ink-2", "frame", 4.5, "secondary text on a band"],
  ["graphite", "paper", 4.5, "kickers, captions, axis text"],
  ["graphite", "card", 4.5, "captions in menus and inputs"],
  ["graphite", "frame", 4.5, "captions on a band"],
  ["graphite", "skeleton", 4.5, "meta on a tile"],
  ["paper", "ink", 4.5, "text on ink (focus label, dark chip)"],
  ["on-accent", "accent", 4.5, "text on a solid accent button"],
  ["accent", "paper", 4.5, "the key number and accent links on the page"],
  ["accent", "card", 4.5, "accent text in menus"],
  ["accent-ink", "paper", 4.5, "small accent text, link hover"],
  ["accent-ink", "accent-soft", 4.5, "text on a quiet accent wash"],
  ["ink", "accent-soft", 4.5, "body text on a quiet accent wash"],
  ["ink", "marker/paper", 4.5, "key number over the marker"],
  ["series", "paper", 4.5, "chart series labels on the page"],
  ["series-ink", "series-soft", 4.5, "label on a series wash"],
  ["ink", "series-soft", 4.5, "text on a series wash"],
  ["warn", "paper", 4.5, "notice text"],
  ["good", "card", 3, "UI: positive dot (the word beside it carries the meaning)"],
  ["accent", "paper", 3, "UI: bars, rules and chart dots in the accent"],
  ["series", "paper", 3, "UI: chart line, bars"],
  ["graphite", "paper", 3, "UI: icons, closed-series bars"],
  ["rule-strong", "paper", 3, "UI: input outline on paper"],
  ["rule-strong", "card", 3, "UI: input outline on a card"],
  ["ink", "paper", 3, "UI: focus ring"],
];

function resolve(t: Tokens, spec: string): RGBA {
  const [top, under] = spec.split("/");
  const c = parse(t[`--tl-${top}`]!);
  return under ? over(c, resolve(t, under)) : c;
}

const themes: Array<[string, Tokens]> = [
  ["light", light],
  ["dark", dark],
];

describe("dark theme tokens", () => {
  it("the explicit and the system blocks carry identical values", () => {
    expect(darkMedia).toEqual(dark);
  });

  it("dark overrides every colour token (nothing falls back to a light value)", () => {
    const colour = Object.keys(light).filter((k) => /^#|^rgba?\(/.test(light[k]!));
    for (const k of colour) expect(dark[k], k).toBeDefined();
  });

  for (const [name, t] of themes) {
    it(`${name}: every drawn text/UI pair meets WCAG AA`, () => {
      const failing = PAIRS.filter(
        ([fg, bg, min]) => ratio(resolve(t, fg), resolve(t, bg)) < min,
      ).map(([fg, bg, min]) => `${fg} on ${bg} < ${min}`);
      expect(failing).toEqual([]);
    });
  }

  it.skipIf(process.env.WRITE_CONTRAST !== "1")("writes docs/design/contrast.md", () => {
    const rows = PAIRS.map(([fg, bg, min, use]) => {
      const l = ratio(resolve(light, fg), resolve(light, bg));
      const d = ratio(resolve(dark, fg), resolve(dark, bg));
      return `| \`${fg}\` on \`${bg}\` | ${use} | ${min}:1 | ${l.toFixed(2)} | ${d.toFixed(2)} |`;
    });
    const md = [
      "# Contrast (WCAG 2.1 AA)",
      "",
      "Every text and UI colour pair the site draws, computed from `packages/ui/tokens.css` by",
      "`packages/ui/test/contrast.test.ts` (which fails the build if one drops below its minimum).",
      "Regenerate with `WRITE_CONTRAST=1 pnpm --filter @tlda/ui test`. Text needs 4.5:1; UI parts and large",
      "text need 3:1. `marker/paper` means the translucent marker composited over the paper.",
      "",
      "| Pair | Used for | Needs | Light | Dark |",
      "|---|---|---|---|---|",
      ...rows,
      "",
      "Hairlines (`--tl-rule`) are gridlines and separators, not text. They carry no information on their own:",
      "every value is also printed as text or sits in a table. `--tl-rule-strong` outlines inputs (3:1).",
      "",
    ].join("\n");
    const out = new URL("../../../docs/design/contrast.md", import.meta.url);
    mkdirSync(new URL("./", out), { recursive: true });
    writeFileSync(out, md);
  });
});
