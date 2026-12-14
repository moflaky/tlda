// Local D1 only: wipe the miniflare sqlite state (and the local Cache API, which is keyed by rollup day), then re-apply migrations.
import { rmSync } from "node:fs";
import { spawnSync } from "node:child_process";

for (const dir of ["d1", "cache"])
  rmSync(new URL(`../.wrangler/state/v3/${dir}`, import.meta.url), {
    recursive: true,
    force: true,
  });
const r = spawnSync("pnpm", ["run", "db:migrate"], { stdio: "inherit", shell: true });
process.exit(r.status ?? 1);
