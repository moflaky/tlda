import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { buildTemplate } from "./support/api";
import { startMockServer, type MockServer } from "./support/mock";
import { ARTIFACTS_DIR, EXT_DIR, STATE_DIR } from "./support/paths";
import { freePort, killRegistered } from "./support/proc";

let mock: MockServer | null = null;

/**
 * Once per run: clear leftovers from a crashed run, build the extension, start the mock server
 * (model provider, ATS boards, saved job pages) and migrate + seed the template database.
 * API instances and browsers are started by the specs that need them (support/test.ts).
 */
export default async function globalSetup() {
  killRegistered();
  fs.rmSync(STATE_DIR, { recursive: true, force: true });
  fs.rmSync(ARTIFACTS_DIR, { recursive: true, force: true });
  fs.mkdirSync(STATE_DIR, { recursive: true });

  // Development mode: the e2e specs sign in with "Continue (dev)", which production builds omit.
  if (process.env.E2E_SKIP_BUILD !== "1") {
    const build = spawnSync("pnpm", ["exec", "vite", "build", "--mode", "development"], {
      cwd: EXT_DIR,
      stdio: "inherit",
      shell: true,
    });
    if (build.status !== 0) throw new Error("Extension build failed");
  }

  const port = await freePort();
  mock = await startMockServer(port);
  process.env.E2E_MOCK_PORT = String(port); // inherited by the workers started after this

  await buildTemplate(port);

  return async () => {
    await mock?.close();
    killRegistered();
    // Keep .state after a failed run? Failures already copy logs and traces to artifacts/.
    try {
      fs.rmSync(STATE_DIR, { recursive: true, force: true });
    } catch {
      /* a file may still be locked on Windows; the next run clears it */
    }
  };
}
