// `pnpm --filter extension build:prod`: production bundle pointed at https://api.tlda.app/v1,
// then verify it. Cross-platform (sets the env var from Node, not the shell).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkProdBuild, PROD_API_BASE } from "./checkProdBuild.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const r = spawnSync("pnpm", ["exec", "vite", "build", "--mode", "production"], {
  cwd: root,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, VITE_API_BASE_URL: PROD_API_BASE, VITE_DEV_AUTH: "false" },
});
if (r.status !== 0) process.exit(r.status ?? 1);
const problems = checkProdBuild(fileURLToPath(new URL("../dist", import.meta.url)));
if (problems.length) {
  for (const p of problems) console.error(`FAIL ${p}`);
  process.exit(1);
}
console.log(`build:prod ok (${PROD_API_BASE})`);
