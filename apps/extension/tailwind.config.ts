import preset from "@tlda/ui/tailwind-preset";

export default {
  presets: [preset],
  content: ["./src/**/*.{ts,tsx,html}", "./*.html"],
  theme: {
    extend: {
      // Skeleton pulse per the motion spec: 1.4 s ease-in-out (the duration lives in src/motion.css).
      animation: {
        pulse: "pulse var(--tl-dur-pulse, 1400ms) var(--tl-ease-pulse, ease-in-out) infinite",
      },
    },
  },
};
