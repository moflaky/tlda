/**
 * Exit criterion: company stats show "Not enough data yet" below 5 shared applications and
 * numbers at 5+ (the dev seed has 5 shared outcomes at Acme and 2 at Globex). Free users who
 * have shared nothing see the locked card instead of numbers.
 */
import { expect, test } from "../support/test";
import { STATS_BELOW_JOB, STATS_NUMBERS_JOB } from "../fixtures/jobs";
import { decodeToResults, onboard, sendJobToPanel } from "../support/panel";

test("below the threshold: not enough data; at 5+: numbers; free and unshared: locked", async ({
  api,
  launch,
}) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "stats-pass@example.test", true);

  const acme = await ext.openJob(STATS_NUMBERS_JOB);
  await sendJobToPanel(acme, panel, STATS_NUMBERS_JOB.title);
  await decodeToResults(panel);
  await expect(panel.getByRole("heading", { name: "Will Acme, Inc. answer?" })).toBeVisible();
  await expect(panel.getByText(/response rate · from 5 tl;da users, last 6 months/)).toBeVisible();
  await expect(panel.getByRole("progressbar", { name: "Response rate" })).toBeVisible();

  const globex = await ext.openJob(STATS_BELOW_JOB);
  await sendJobToPanel(globex, panel, STATS_BELOW_JOB.title);
  await decodeToResults(panel);
  await expect(panel.getByRole("heading", { name: "Will Globex Corp answer?" })).toBeVisible();
  // The API sends applied: 0 below the threshold (it hides the real count), so no "2 reports" here.
  await expect(panel.getByText(/Not enough tl;da data yet/)).toBeVisible();
  await expect(panel.getByRole("progressbar", { name: "Response rate" })).toHaveCount(0);

  // A free user who has shared no outcome of their own never sees the numbers.
  const free = await launch(api);
  const freePanel = await free.openPanel();
  await onboard(freePanel, "stats-free@example.test");
  const page = await free.openJob(STATS_NUMBERS_JOB);
  await sendJobToPanel(page, freePanel, STATS_NUMBERS_JOB.title);
  await decodeToResults(freePanel);
  await expect(freePanel.getByText(/Share one outcome to unlock response rates/)).toBeVisible();
  await expect(freePanel.getByRole("progressbar", { name: "Response rate" })).toHaveCount(0);
});
