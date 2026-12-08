/**
 * P2-12, part 2: with a Pass, tailor bullets -> copy -> the "Applied?" toast -> Yes -> the tracker
 * says Applied -> company response rates show. The Pass comes from /auth/dev (the purchase itself
 * is purchase.spec.ts: Stripe can only call the developer's own Worker, which may hold a real
 * model key, so nothing is tailored there). The model is the e2e mock: free and deterministic.
 */
import { expect, test } from "../support/test";
import { modelCalls } from "../support/mock";
import { STATS_NUMBERS_JOB } from "../fixtures/jobs";
import { decodeToResults, onboard, sendJobToPanel } from "../support/panel";

test("Pass: tailor bullets -> copy -> toast -> applied -> stats", async ({
  startApi,
  launch,
  mockPort,
}) => {
  const api = await startApi("tailor");
  const ext = await launch(api);
  // Reading the clipboard back is denied to extension pages (no grantable origin), so record what
  // the panel writes; the real writeText still runs.
  await ext.context.addInitScript(() => {
    const w = window as unknown as { __copied: string[] };
    w.__copied = [];
    const real = navigator.clipboard?.writeText?.bind(navigator.clipboard);
    if (real) navigator.clipboard.writeText = (t: string) => (w.__copied.push(t), real(t));
  });
  const panel = await ext.openPanel();
  await onboard(panel, "tailor-pass@example.test", true);

  const job = await ext.openJob(STATS_NUMBERS_JOB);
  await sendJobToPanel(job, panel, STATS_NUMBERS_JOB.title);
  await decodeToResults(panel);

  // Tailor my resume (Pass): the bullets come from the mock model, anchored to the real resume.
  await panel.getByRole("button", { name: /Tailor|Close the/ }).click();
  await expect(panel.getByText("Writing this for you")).toHaveCount(0, { timeout: 30_000 });
  const first = panel.getByRole("region", { name: "Bullet 1" });
  await expect(first).toBeVisible({ timeout: 30_000 });
  await expect(first.getByText("Led a team of five engineers.")).toBeVisible();
  await expect(first.getByText(/ran the services other teams depend on/)).toBeVisible();
  expect(
    (await modelCalls(mockPort, api.modelKey)).filter((c) => c.kind === "tailor"),
  ).toHaveLength(1);

  // Copy -> clipboard has the rewritten bullet -> the toast asks.
  await panel.getByRole("button", { name: "Copy bullet 1" }).click();
  await expect(panel.getByRole("button", { name: /Copy bullet 1 \(copied\)/ })).toBeVisible();
  expect(
    await panel.evaluate(() => (window as unknown as { __copied: string[] }).__copied),
  ).toEqual(["Led a team of five engineers who ran the services other teams depend on."]);
  await expect(panel.getByText(`Applied to ${STATS_NUMBERS_JOB.company}?`)).toBeVisible();

  // Yes -> saved -> the tracker shows Applied.
  await panel.getByRole("button", { name: "Yes, I applied" }).click();
  await expect(panel.getByText("Saved to your tracker ✓")).toBeVisible();
  await panel.getByRole("button", { name: "Back to results" }).click();

  // Company response rates (5 shared outcomes at Acme in the dev seed) show on the results.
  await expect(panel.getByRole("heading", { name: "Will Acme, Inc. answer?" })).toBeVisible();
  await expect(panel.getByRole("progressbar", { name: "Response rate" })).toBeVisible();

  await panel.getByRole("button", { name: "Back to job" }).click();
  await panel.getByRole("button", { name: "History" }).click();
  await expect(panel.getByRole("button", { name: /^Status: Applied/ })).toBeVisible();
});
