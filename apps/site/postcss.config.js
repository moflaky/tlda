import autoprefixer from "autoprefixer";
import tailwindcss from "tailwindcss";

/**
 * tokens.css (a contract file) @imports Google Fonts. The extension bundles the fonts
 * itself (src/fonts), so drop that runtime-CDN import at build time.
 */
const stripFontCdn = {
  postcssPlugin: "tlda-strip-font-cdn",
  AtRule: {
    import(rule) {
      if (rule.params.includes("fonts.googleapis.com")) rule.remove();
    },
  },
};

export default { plugins: [stripFontCdn, tailwindcss, autoprefixer] };
