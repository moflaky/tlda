import { test as base, type Page, type TestInfo } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ApiInstance, type ApiVars } from "./api";
import { launchExtension, type Launched } from "./browser";
import { ARTIFACTS_DIR } from "./paths";

/** What `launch` needs from an API: a port to point the extension at, and a log for failures. */
export type ApiLike = Pick<ApiInstance, "port" | "dir" | "output">;

interface WorkerFixtures {
  mockPort: number;
  /** Shared Worker instance (default vars, fresh seeded DB). Use a dedicated user per spec. */
  api: ApiInstance;
  /** Extra isolated instances (own DB, vars); stopped when the worker ends. */
  startApi: (name: string, vars?: ApiVars) => Promise<ApiInstance>;
}

interface TestFixtures {
  /** Launch Chromium with the extension, wired to `api`. Closed (with artifacts on failure) after the test. */
  launch: (api: ApiLike, opts?: { allowStripe?: boolean }) => Promise<Launched>;
}

const slug = (s: string) =>
  s
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

async function saveFailureArtifacts(
  testInfo: TestInfo,
  launched: Launched[],
  apis: ApiLike[],
): Promise<void> {
  const base = `${slug(testInfo.titlePath.join(" "))}`;
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  let i = 0;
  for (const l of launched) {
    const pages: Page[] = l.context.pages();
    for (const p of pages) {
      await p
        .screenshot({ path: path.join(ARTIFACTS_DIR, `${base}-${i++}.png`), timeout: 5000 })
        .catch(() => undefined);
    }
    await l.context.tracing
      .stop({ path: path.join(ARTIFACTS_DIR, `${base}-trace-${launched.indexOf(l)}.zip`) })
      .catch(() => undefined);
  }
  for (const a of apis) {
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, `${base}-api-${path.basename(a.dir)}.log`),
      a.output(),
    );
  }
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  mockPort: [
    // Playwright requires the destructuring form for fixture arguments, even when empty.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const port = Number(process.env.E2E_MOCK_PORT);
      if (!port)
        throw new Error("E2E_MOCK_PORT is not set; run through `pnpm e2e` (global setup).");
      await use(port);
    },
    { scope: "worker" },
  ],

  api: [
    async ({ mockPort }, use) => {
      const api = new ApiInstance({ name: "main", mockPort });
      try {
        await api.start();
        await use(api);
      } finally {
        api.stop();
      }
    },
    { scope: "worker", timeout: 120_000 },
  ],

  startApi: [
    async ({ mockPort }, use) => {
      const started: ApiInstance[] = [];
      await use(async (name, vars) => {
        const api = new ApiInstance({ name, mockPort, ...(vars ? { vars } : {}) });
        started.push(api);
        await api.start();
        return api;
      });
      for (const a of started) a.stop();
    },
    { scope: "worker", timeout: 120_000 },
  ],

  launch: async ({ mockPort }, use, testInfo) => {
    const launched: Launched[] = [];
    const apis: ApiLike[] = [];
    await use(async (api, opts) => {
      const l = await launchExtension({ apiPort: api.port, mockPort, ...opts });
      await l.context.tracing.start({ screenshots: true, snapshots: true, sources: false });
      launched.push(l);
      apis.push(api);
      return l;
    });
    if (testInfo.status !== testInfo.expectedStatus) {
      await saveFailureArtifacts(testInfo, launched, apis);
    }
    for (const l of launched) {
      await l.context.tracing.stop().catch(() => undefined);
      await l.close();
    }
  },
});

export { expect } from "@playwright/test";
