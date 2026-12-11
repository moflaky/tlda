import preset from "@tlda/ui/tailwind-preset";

/**
 * Marketing sizes are larger than the side panel's scale, so they are derived from the tokens
 * (multiples of --tl-text-3xl and --tl-space-8) rather than hardcoded.
 */
export default {
  presets: [preset],
  content: ["./src/**/*.{ts,tsx}", "./index.html"],
  theme: {
    extend: {
      fontSize: {
        hero: "clamp(var(--tl-text-3xl), 6vw, calc(var(--tl-text-3xl) * 2.25))",
        section: "clamp(var(--tl-text-2xl), 4vw, calc(var(--tl-text-3xl) * 1.4))",
        price: "calc(var(--tl-text-3xl) * 1.3)",
      },
      spacing: {
        12: "calc(var(--tl-space-6) * 2)",
        16: "calc(var(--tl-space-8) * 2)",
        24: "calc(var(--tl-space-8) * 3)",
      },
      maxWidth: {
        page: "calc(var(--tl-space-8) * 37.5)",
        prose: "calc(var(--tl-space-8) * 22)",
      },
    },
  },
};
