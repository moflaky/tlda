// Local D1 only: wipe the miniflare sqlite state, then re-apply migrations.
import { rmSync } from "node:fs";
import { spawnSync } from "node:child_process";

rmSync(new URL("../.wrangler/state/v3/d1", import.meta.url), { recursive: true, force: true });
const r = spawnSync("pnpm", ["run", "db:migrate"], { stdio: "inherit", shell: true });
process.exit(r.status ?? 1);
