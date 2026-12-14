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
  ["ink", "paper", 4.5, "body text on the app ground"],
  ["ink", "card", 4.5, "text on cards"],
  ["ink-2", "paper", 4.5, "secondary text"],
  ["ink-2", "card", 4.5, "secondary text on cards"],
  ["graphite", "paper", 4.5, "labels, meta"],
  ["graphite", "card", 4.5, "labels, meta on cards"],
  ["graphite", "skeleton", 4.5, "meta on a tile"],
  ["ink-2", "skeleton", 4.5, "score tile under 60"],
  ["card", "ink", 4.5, "text on ink (pill, toast, primary button)"],
  ["paper", "ink", 4.5, "text on ink"],
  ["on-highlight", "highlight", 4.5, "text on a solid highlight (button, chip, tile)"],
  ["ink", "marker/card", 4.5, "key phrase over the marker"],
  ["ink", "marker/paper", 4.5, "key phrase over the marker, on paper"],
  ["ink", "highlight-soft", 4.5, "pipeline selected, nudge"],
  ["ink-2", "highlight-soft", 4.5, "tip cards"],
  ["match-ink", "match-soft", 4.5, "score tile 60+, chips"],
  ["match-ink", "card", 4.5, "positive gist"],
  ["flag-ink", "flag-soft", 4.5, "flag chip, banner"],
  ["flag-ink", "card", 4.5, "attention text, high-attention state"],
  ["flag-ink", "paper", 4.5, "attention text on paper"],
  ["warn", "card", 4.5, "medium-attention state"],
  ["warn", "paper", 4.5, "medium-attention state on paper"],
  ["match", "card", 3, "UI: focus ring, ring value, status dot"],
  ["flag", "card", 3, "UI: status dot, alert rule"],
  ["good", "card", 3, "UI: Offer status dot"],
  ["graphite", "card", 3, "UI: Withdrawn dot, icons"],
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
    const colour = Object.keys(light).filter(
      (k) => /^#|^rgba?\(/.test(light[k]!) && !k.includes("highlight") && k !== "--tl-on-highlight",
    );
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
      "Every text and UI colour pair the panel draws, computed from `packages/ui/tokens.css` by",
      "`packages/ui/test/contrast.test.ts` (which fails the build if one drops below its minimum).",
      "Regenerate with `WRITE_CONTRAST=1 pnpm --filter @tlda/ui test`. Text needs 4.5:1; UI parts and large",
      "text need 3:1. `marker/card` means the translucent marker composited over the card.",
      "",
      "| Pair | Used for | Needs | Light | Dark |",
      "|---|---|---|---|---|",
      ...rows,
      "",
      "The yellow Interviewing dot is decorative (the word beside it carries the status): 1.3:1 on a white",
      "card in light, well above 3:1 in dark. Hairlines (`--tl-rule`, `--tl-rule-strong`) are not text and",
      "carry no information on their own; every state they separate is also stated in words or an icon.",
      "",
    ].join("\n");
    const out = new URL("../../../docs/design/contrast.md", import.meta.url);
    mkdirSync(new URL("./", out), { recursive: true });
    writeFileSync(out, md);
  });
});
