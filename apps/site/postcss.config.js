import autoprefixer from "autoprefixer";
import tailwindcss from "tailwindcss";

/** tokens.css has no remote imports; fonts are self-hosted from src/fonts. */
export default { plugins: [tailwindcss, autoprefixer] };
