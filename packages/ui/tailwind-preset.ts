/**
 * Tailwind preset for tl;da. Every value points at a CSS variable from tokens.css,
 * so the tokens stay the single source of truth. Import tokens.css once per entry.
 */
const v = (name: string) => `var(--tl-${name})`;

const preset = {
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      paper: v("paper"),
      "paper-2": v("paper-2"),
      card: v("card"),
      ink: v("ink"),
      "ink-2": v("ink-2"),
      "ink-3": v("ink-3"),
      rule: v("rule"),
      line: v("line"),
      accent: v("accent"),
      "accent-soft": v("accent-soft"),
      new: v("new"),
      "new-bg": v("new-bg"),
      mid: v("mid"),
      "mid-bg": v("mid-bg"),
      old: v("old"),
      "old-bg": v("old-bg"),
      long: v("long"),
      "long-bg": v("long-bg"),
      repost: v("repost"),
      "repost-bg": v("repost-bg"),
      pay: v("pay"),
      "pay-bg": v("pay-bg"),
      "pay-line": v("pay-line"),
      up: v("up"),
      down: v("down"),
    },
    fontFamily: {
      sans: v("font-sans"),
      mono: v("font-mono"),
    },
    fontSize: {
      xs: v("text-xs"),
      sm: v("text-sm"),
      base: v("text-base"),
      md: v("text-md"),
      lg: v("text-lg"),
      xl: v("text-xl"),
      "2xl": v("text-2xl"),
      "3xl": v("text-3xl"),
      h1: v("text-h1"),
      hero: v("text-hero"),
    },
    spacing: {
      px: "1px",
      0: "0px",
      1: v("space-1"),
      2: v("space-2"),
      3: v("space-3"),
      4: v("space-4"),
      5: v("space-5"),
      6: v("space-6"),
      8: v("space-8"),
      touch: v("touch"),
    },
    borderRadius: {
      none: "0",
      xs: v("radius-xs"),
      tag: v("radius-tag"),
      control: v("radius-control"),
      card: v("radius-card"),
      chip: v("radius-chip"),
    },
    boxShadow: {
      none: "none",
      search: v("shadow-search"),
      menu: v("shadow-menu"),
      focus: v("focus"),
    },
    extend: {
      minHeight: { touch: v("touch") },
      minWidth: { touch: v("touch") },
      maxWidth: { page: v("page-width"), prose: v("prose-width") },
    },
  },
};

export default preset;
