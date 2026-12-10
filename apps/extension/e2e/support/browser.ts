/**
 * Bundled Chromium with the built extension, as a persistent context (extensions need one).
 *
 * Hostnames and ports
 *  - Job pages: the adapters match on hostname (www.linkedin.com, boards.greenhouse.io, ...) and
 *    the manifest's content scripts only match https hosts. Instead of serving fake TLS, the
 *    context intercepts those https URLs and answers them from the mock server (route.fetch ->
 *    fulfill). The tab's URL stays the real-looking one, so the content script, adapters and the
 *    apply watcher run unchanged. Any other http(s) request outside loopback is aborted, so a
 *    run can never touch the internet.
 *  - API: the extension is built as shipped (API base http://localhost:8787/v1, which the
 *    manifest's host_permissions already allow; the Worker sends no CORS headers, so a different
 *    origin would be blocked). --host-resolver-rules maps `localhost` to the e2e Worker's
 *    127.0.0.1:<port>, so the URL the extension sees is the permitted one while the bytes go to
 *    the isolated instance. A different instance means a different launch (see launchExtension).
 */
import { chromium, type BrowserContext, type Page, type Worker } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DIST_DIR } from "../support/paths";
import { PAGE_HOSTS } from "../fixtures/pages";
import type { FixtureJob } from "../fixtures/jobs";

export interface Launched {
  context: BrowserContext;
  extensionId: string;
  serviceWorker: Worker;
  /** Open the side panel UI as a normal tab (headless Chromium has no real side panel). */
  openPanel(): Promise<Page>;
  /**
   * Run `fn` in the extension's service worker (e.g. inject.js into a tab, which is what
   * Alt+Shift+D does; a synthetic key press can't trigger chrome.commands). Wakes the worker if
   * it went to sleep.
   */
  inWorker(fn: (arg: string) => Promise<void>, arg: string): Promise<void>;
  /** Open a saved job page at its real-looking https URL. */
  openJob(job: FixtureJob): Promise<Page>;
  close(): Promise<void>;
}

const isLoopback = (h: string) => h === "127.0.0.1" || h === "localhost";

/** Stripe's hosted Checkout and what it loads (the real-checkout spec only). */
const STRIPE_HOST = /(^|\.)(stripe\.com|stripe\.network|hcaptcha\.com)$/;

export async function launchExtension(opts: {
  apiPort: number;
  mockPort: number;
  /** Let Stripe's hosted pages through the offline guard. Off by default: no spec but the purchase one needs it. */
  allowStripe?: boolean;
}): Promise<Launched> {
  if (!fs.existsSync(path.join(DIST_DIR, "manifest.json"))) {
    throw new Error(`Extension not built: ${DIST_DIR}/manifest.json is missing (run pnpm e2e).`);
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "tlda-e2e-profile-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    // channel "chromium" = new headless mode, the one that supports extensions
    channel: "chromium",
    headless: true,
    viewport: { width: 420, height: 900 },
    args: [
      `--disable-extensions-except=${DIST_DIR}`,
      `--load-extension=${DIST_DIR}`,
      `--host-resolver-rules=MAP localhost 127.0.0.1:${opts.apiPort}`,
    ],
  });

  // Offline guard first, fixture pages second (later routes win).
  await context.route(
    (url) =>
      /^https?:$/.test(url.protocol) &&
      !isLoopback(url.hostname) &&
      !(opts.allowStripe && STRIPE_HOST.test(url.hostname)) &&
      !(PAGE_HOSTS as readonly string[]).includes(url.hostname),
    (route) => route.abort("blockedbyclient"),
  );
  await context.route(
    (url) => (PAGE_HOSTS as readonly string[]).includes(url.hostname),
    async (route) => {
      const u = new URL(route.request().url());
      const response = await route.fetch({
        url: `http://127.0.0.1:${opts.mockPort}/pages/${u.hostname}${u.pathname}${u.search}`,
      });
      await route.fulfill({ response });
    },
  );

  let [serviceWorker] = context.serviceWorkers();
  serviceWorker ??= await context.waitForEvent("serviceworker", { timeout: 30_000 });
  const extensionId = new URL(serviceWorker.url()).host;

  return {
    context,
    extensionId,
    serviceWorker,
    async inWorker(fn, arg) {
      let sw = context.serviceWorkers()[0];
      if (!sw) {
        const wake = await context.newPage();
        await wake.goto(`chrome-extension://${extensionId}/src/sidepanel/index.html`);
        sw = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
        await wake.close();
      }
      await sw.evaluate(fn, arg);
    },
    async openPanel() {
      const page = await context.newPage();
      await page.setViewportSize({ width: 400, height: 900 });
      await page.goto(`chrome-extension://${extensionId}/src/sidepanel/index.html`);
      return page;
    },
    async openJob(job) {
      const page = await context.newPage();
      await page.goto(`https://${job.host}${job.path}`);
      return page;
    },
    async close() {
      await context.close().catch(() => undefined);
      fs.rmSync(userDataDir, { recursive: true, force: true });
    },
  };
}
