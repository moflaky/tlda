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

/** oklch(L% C h [/ a]) to sRGB 0-255, clipped to the gamut. */
function oklch(l: number, c: number, hDeg: number, alpha: number): RGBA {
  const a = c * Math.cos((hDeg * Math.PI) / 180);
  const b = c * Math.sin((hDeg * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const enc = lin.map((v) => {
    const x = Math.min(1, Math.max(0, v));
    return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  });
  return [enc[0]!, enc[1]!, enc[2]!, alpha];
}

function parse(v: string, t: Tokens): RGBA {
  const ref = /^var\((--tl-[\w-]+)\)$/.exec(v);
  if (ref) return parse(t[ref[1]!]!, t);
  const m = /^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/.exec(v);
  if (!m) throw new Error(`cannot parse ${v}`);
  return oklch(
    Number(m[1]) / 100,
    Number(m[2]),
    Number(m[3]),
    m[4] === undefined ? 1 : Number(m[4]),
  );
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
  ["ink", "card", 4.5, "text in inputs, menus and the segmented control"],
  ["ink", "paper-2", 4.5, "text in a hovered table row"],
  ["ink", "accent-soft", 4.5, "text in the active suggestion or selected row"],
  ["ink-2", "paper", 4.5, "secondary text, sub line, table company names"],
  ["ink-2", "card", 4.5, "secondary text in menus and the segmented control"],
  ["ink-2", "paper-2", 4.5, "secondary text in a hovered table row"],
  ["ink-2", "accent-soft", 4.5, "secondary text in the active suggestion"],
  ["ink-3", "paper", 4.5, "table headings, times, axis text, not-listed tag"],
  ["ink-3", "card", 4.5, "placeholder and hints in inputs"],
  ["ink-3", "paper-2", 4.5, "'not listed' tag, headings in a hovered row"],
  ["paper", "ink", 4.5, "text on the primary button and the active segment"],
  ["accent", "paper", 4.5, "links and the more link"],
  ["accent", "card", 4.5, "links in menus"],
  ["new", "new-bg", 4.5, "age pill under 1 month, pay tag"],
  ["mid", "mid-bg", 4.5, "age pill 1 to 3 months"],
  ["old", "old-bg", 4.5, "age pill 3 to 12 months"],
  ["long", "long-bg", 4.5, "age pill over 1 year"],
  ["repost", "repost-bg", 4.5, "reposted tag"],
  ["new", "paper", 4.5, "opened figures, pay share, median pay"],
  ["long", "paper", 4.5, "closed figures, net down"],
  ["repost", "paper", 4.5, "reposted marks on the page"],
  ["new", "paper-2", 4.5, "opened figures in a hovered row"],
  ["long", "paper-2", 4.5, "closed figures in a hovered row"],
  ["new", "accent-soft", 3, "UI: bar fill on a selected row"],
  ["accent", "paper", 3, "UI: focus ring, chart line, search focus border"],
  ["new", "paper-2", 3, "UI: bar fill, young postings"],
  ["mid", "paper-2", 3, "UI: bar fill, 1 to 3 months"],
  ["old", "paper-2", 3, "UI: bar fill, 3 to 12 months"],
  ["long", "paper-2", 3, "UI: bar fill, over 1 year; closed bars"],
  ["accent", "paper-2", 3, "UI: bar fill in the accent"],
  ["ink-3", "paper-2", 3, "UI: neutral bar fill"],
  ["new", "paper", 3, "UI: opened bars and dots, pay median marker"],
  ["line", "paper", 3, "UI: input outline on paper"],
  ["line", "card", 3, "UI: input outline on a card"],
  ["ink", "paper", 3, "UI: segmented control border and active fill"],
  ["accent", "paper-2", 4.5, "links on a quiet chip or a hovered row"],
  ["accent", "accent-soft", 4.5, "links in the active suggestion"],
  ["on-coral", "coral", 4.5, "hero headline and text, logo, buttons, price tag"],
  ["on-coral", "ray/coral", 4.5, "hero headline and text where a sunburst ray passes under it"],
  ["ink", "glass/coral", 4.5, "header links over the coral field"],
  ["ink", "glass/slip", 4.5, "header links over white stickers and the receipt"],
  ["ink", "glass/band", 4.5, "header links over a dark band or button"],
  ["ink", "glass/ink", 4.5, "header links over large text"],
  ["edge", "paper", 3, "UI: border and solid edge of the filter bar and job cards"],
  ["edge", "card", 3, "UI: border of the filter bar and job cards, seen from inside"],
  ["on-coral", "tile-1", 4.5, "company monogram, tile 1"],
  ["on-coral", "tile-2", 4.5, "company monogram, tile 2"],
  ["on-coral", "tile-3", 4.5, "company monogram, tile 3"],
  ["on-coral", "tile-4", 4.5, "company monogram, tile 4"],
  ["on-coral", "tile-5", 4.5, "company monogram, tile 5"],
  ["on-coral", "tile-6", 4.5, "company monogram, tile 6"],
  ["on-coral", "slip", 4.5, "text in the hero search box"],
  ["slip-2", "slip", 4.5, "placeholder in the hero search box, receipt small print"],
  ["slip-ink", "slip", 4.5, "receipt text"],
  ["slip", "band", 4.5, "text on the hero search button"],
  ["on-band", "band", 4.5, "text on the dark band and the footer"],
  ["on-band-2", "band", 4.5, "secondary text on the dark band and the footer"],
  ["on-band", "band", 3, "UI: focus ring on a dark band"],
  ["coral", "band", 3, "UI: price tag and buttons on the dark band"],
  ["on-coral", "coral", 3, "UI: focus ring on the coral hero and its buttons"],
  ["ink", "paper-2", 3, "UI: range-bar offer dot on its track"],
];

function resolve(t: Tokens, spec: string): RGBA {
  const [top, under] = spec.split("/");
  const c = parse(t[`--tl-${top}`]!, t);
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
    const colour = Object.keys(light).filter((k) => /^oklch\(/.test(light[k]!));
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
      "text need 3:1. `a/b` means a composited over b.",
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
