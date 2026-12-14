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
      card: v("card"),
      frame: v("frame"),
      ink: v("ink"),
      "ink-2": v("ink-2"),
      graphite: v("graphite"),
      rule: v("rule"),
      "rule-strong": v("rule-strong"),
      skeleton: v("skeleton"),
      accent: v("accent"),
      "accent-ink": v("accent-ink"),
      "accent-soft": v("accent-soft"),
      "on-accent": v("on-accent"),
      marker: v("marker"),
      series: v("series"),
      "series-ink": v("series-ink"),
      "series-soft": v("series-soft"),
      warn: v("warn"),
      good: v("good"),
    },
    fontFamily: {
      display: v("font-display"),
      ui: v("font-ui"),
      mono: v("font-mono"),
    },
    fontSize: {
      xs: v("text-xs"),
      sm: v("text-sm"),
      md: v("text-md"),
      lg: v("text-lg"),
      xl: v("text-xl"),
      "2xl": v("text-2xl"),
      "3xl": v("text-3xl"),
      section: v("text-section"),
      hero: v("text-hero"),
      stat: v("text-stat"),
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
      control: v("radius-control"),
      card: v("radius-card"),
      chip: v("radius-chip"),
    },
    boxShadow: {
      none: "none",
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
