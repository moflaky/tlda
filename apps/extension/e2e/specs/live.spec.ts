/**
 * `pnpm e2e:live`: the Worker talks to the real Anthropic API and the real ATS boards, the
 * browser still gets fixture job pages (never a real job site). It costs real money (about two
 * model calls), so it only runs when E2E_LIVE=1 and E2E_ANTHROPIC_API_KEY is set. Not part of `pnpm e2e`.
 */
import { expect, test } from "../support/test";
import { GREENHOUSE_LIVE } from "../fixtures/jobs";
import { decodeToResults, ghostReasons, onboard, sendJobToPanel } from "../support/panel";

test.skip(process.env.E2E_LIVE !== "1", "set E2E_LIVE=1 (pnpm e2e:live)");

test("live: one decode against the real model returns a fit score and ghost reasons", async ({
  api,
  launch,
}) => {
  test.setTimeout(240_000);
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "live@example.test");
  const page = await ext.openJob(GREENHOUSE_LIVE);
  await sendJobToPanel(page, panel, GREENHOUSE_LIVE.title);
  await panel.getByRole("button", { name: "Decode this job" }).click();
  await decodeToResults(panel);
  expect((await ghostReasons(panel)).length).toBeGreaterThan(0);
  await expect(panel.getByText(/\/100|^\d{1,3}$/).first()).toBeVisible();
});
