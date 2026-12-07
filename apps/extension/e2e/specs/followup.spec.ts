/**
 * Exit criterion: Apply click on a decoded job -> "Applied?" toast -> Yes -> tracker shows Applied;
 * with the Worker's clock moved +7 days the follow-up card appears, and "Interview" updates the
 * tracker. The clock is faked on the running Worker (CLOCK_OFFSET_DAYS, apps/api/src/lib/devClock.ts)
 * by restarting the same instance, on the same data, with the var set.
 */
import { expect, test } from "../support/test";
import { apiGet, devLogin } from "../support/api";
import { numberedJob } from "../fixtures/jobs";
import { decodeToResults, onboard, sendJobToPanel } from "../support/panel";

test("Apply -> toast -> Applied in the tracker -> +7 days -> follow-up card -> Interview", async ({
  startApi,
  launch,
}) => {
  const api = await startApi("clock");
  const email = "followup@example.test";
  const job = numberedJob(70);

  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, email);
  const page = await ext.openJob(job);
  await sendJobToPanel(page, panel, job.title);
  await decodeToResults(panel);

  // Apply click on the job page: the toast asks, Yes saves.
  await page.bringToFront();
  await page.getByRole("link", { name: "Apply" }).click();
  const toast = page.locator("tlda-root");
  await expect(toast.getByText(`Applied to ${job.company}?`)).toBeVisible();
  await toast.getByRole("button", { name: "Yes, I applied" }).click();
  await expect(toast.getByText("Saved to your tracker ✓")).toBeVisible();

  // Tracker shows Applied.
  await panel.bringToFront();
  await panel.getByRole("button", { name: "Back to job" }).click();
  await panel.getByRole("button", { name: "History" }).click();
  await expect(panel.getByRole("button", { name: /^Status: Applied/ })).toBeVisible();
  const session = await devLogin(api, email);
  expect(await apiGet<unknown[]>(api, session.accessToken, "/followups")).toHaveLength(0);

  // +7 days on the Worker's clock.
  await api.restart({ CLOCK_OFFSET_DAYS: "7" });
  await panel.reload();
  await expect(panel.getByText("1 follow-up", { exact: true })).toBeVisible();
  await expect(panel.getByText(`Heard back from ${job.company}?`)).toBeVisible();

  await panel.getByRole("button", { name: "Interview" }).click();
  await expect(panel.getByText("Thanks, that helps the next person")).toBeVisible();
  await expect(panel.getByText("1 follow-up", { exact: true })).toHaveCount(0);

  await panel.getByRole("button", { name: "History" }).click();
  await expect(panel.getByRole("button", { name: /^Status: Interviewing/ })).toBeVisible();
});
