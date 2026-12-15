import preset from "@tlda/ui/tailwind-preset";

/** Everything here derives from tokens.css; the preset carries the type scale and widths. */
export default {
  presets: [preset],
  content: ["./src/**/*.{ts,tsx}", "./index.html"],
  // Built as `bg-${key}` in AgeStack, so the content scan cannot see them.
  safelist: ["bg-a1", "bg-a2", "bg-a3", "bg-a4"],
  theme: {
    extend: {
      spacing: {
        7: "calc(var(--tl-space-1) * 7)",
        10: "calc(var(--tl-space-1) * 10)",
        12: "calc(var(--tl-space-6) * 2)",
        14: "calc(var(--tl-space-1) * 14)",
        16: "calc(var(--tl-space-8) * 2)",
        20: "calc(var(--tl-space-1) * 20)",
        24: "calc(var(--tl-space-8) * 3)",
      },
      letterSpacing: { kicker: "0.12em" },
    },
  },
};
