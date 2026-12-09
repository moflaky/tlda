/**
 * Settings > Privacy > Clear history against the real DELETE /v1/decodes route. A thin proxy sits
 * between the extension and the Worker so the failure path (500, 429) can be forced; otherwise it
 * forwards untouched. The model is the mock, so this costs nothing.
 */
import http from "node:http";
import { apiGet, apiDecode, devLogin } from "../support/api";
import { numberedJob, jobText } from "../fixtures/jobs";
import { expect, test } from "../support/test";
import { decodeToResults, onboard, RESUME_TEXT, sendJobToPanel } from "../support/panel";
import { resumeHash } from "@tlda/shared";

interface Listing {
  items: unknown[];
}

function startProxy(target: number) {
  let forced: number | null = null;
  const server = http.createServer((req, res) => {
    if (forced && req.method === "DELETE" && req.url?.startsWith("/v1/decodes")) {
      res.writeHead(forced, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { code: forced === 429 ? "rate_limited" : "internal" } }));
      return;
    }
    const up = http.request(
      { host: "127.0.0.1", port: target, path: req.url, method: req.method, headers: req.headers },
      (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      },
    );
    up.on("error", () => res.writeHead(502).end());
    req.pipe(up);
  });
  return new Promise<{
    port: number;
    force(code: number | null): void;
    close(): void;
  }>((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve({
        port: (server.address() as { port: number }).port,
        force: (c) => (forced = c),
        close: () => server.close(),
      }),
    ),
  );
}

test("Clear history: confirm names the count, Cancel is focused, failures keep data, success empties everything", async ({
  api,
  launch,
}) => {
  const email = "clear-history@example.test";
  const proxy = await startProxy(api.port);
  try {
    const ext = await launch({ port: proxy.port, dir: api.dir, output: () => api.output() });
    const panel = await ext.openPanel();
    await onboard(panel, email);

    // One decode through the UI (fills the local "decoded" cache), two more through the API.
    const job = numberedJob(81);
    const page = await ext.openJob(job);
    await sendJobToPanel(page, panel, job.title);
    await decodeToResults(panel);
    const session = await devLogin(api, email);
    for (const n of [82, 83]) {
      const j = numberedJob(n);
      const r = await apiDecode(api, session.accessToken, {
        job: {
          url: `https://boards.greenhouse.io${j.path}`,
          source: "greenhouse",
          title: j.title,
          company: j.company,
          text: jobText(j),
          meta: {},
        },
        resume: { text: RESUME_TEXT, hash: await resumeHash(RESUME_TEXT) },
      });
      expect(r.status).toBe(200);
    }
    const listed = () => apiGet<Listing>(api, session.accessToken, "/decodes?limit=50");
    expect((await listed()).items).toHaveLength(3);
    const cached = () =>
      ext.serviceWorker.evaluate(async () => {
        const all = await chrome.storage.local.get("tlda.decoded");
        return Object.keys((all["tlda.decoded"] as object | undefined) ?? {}).length;
      });
    expect(await cached()).toBeGreaterThan(0);

    await panel.getByRole("button", { name: "Back to job" }).click();
    await panel.getByRole("button", { name: "Settings" }).click();
    const trigger = panel.getByRole("button", { name: "Clear history" });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    await expect(panel.getByText(/Delete all 3 decodes and their tracker history/)).toBeVisible();
    await expect(panel.getByRole("button", { name: "Cancel" }).first()).toBeFocused();

    // Cancel: nothing changes, focus returns to the trigger.
    await panel.getByRole("button", { name: "Cancel" }).first().click();
    await expect(trigger).toBeFocused();
    expect((await listed()).items).toHaveLength(3);

    // Failures: 500 and 429 keep every copy and say so.
    for (const code of [500, 429]) {
      proxy.force(code);
      await trigger.click();
      await expect(panel.getByText(/all 3 decodes/)).toBeVisible();
      await panel.getByRole("button", { name: "Delete all" }).click();
      await expect(panel.getByRole("alert").filter({ hasText: /Couldn't clear/ })).toBeVisible();
      expect(await cached()).toBeGreaterThan(0);
      expect((await listed()).items).toHaveLength(3);
      await panel.getByRole("button", { name: "Cancel" }).first().click();
    }

    // Success.
    proxy.force(null);
    await trigger.click();
    await panel.getByRole("button", { name: "Delete all" }).click();
    await expect(panel.getByText("History cleared.")).toBeVisible();
    expect((await listed()).items).toHaveLength(0);
    expect(await cached()).toBe(0);
    const badge = await ext.serviceWorker.evaluate(() => chrome.action.getBadgeText({}));
    expect(badge).toBe("");

    await panel.getByRole("button", { name: "History" }).click();
    await expect(panel.getByRole("button", { name: /Change status/ })).toHaveCount(0);
  } finally {
    proxy.close();
  }
});
