/** Exit criteria: decode works end to end (screens 4 -> 5 -> 6), ghost reasons on every decode, JSON-LD via the hotkey path. */
import { expect, test } from "../support/test";
import { JSONLD_JOB, LINKEDIN_LIVE } from "../fixtures/jobs";
import {
  decodeToResults,
  ghostReasons,
  onboard,
  openRow,
  sendJobToPanel,
  signIn,
  uploadResume,
  waitForResults,
} from "../support/panel";

test("dev sign-in, PDF resume, decode shows screens 4 -> 5 -> 6 with the ghost card", async ({
  api,
  launch,
}) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();

  // Screen 1 -> 2 -> 3 -> 4
  await expect(panel.getByRole("heading", { name: /Too long\?/ })).toBeVisible();
  await signIn(panel, "flow@example.test");
  await uploadResume(panel);

  // The on-page pill hands the job to the panel: screen 4.
  const job = await ext.openJob(LINKEDIN_LIVE);
  await sendJobToPanel(job, panel, LINKEDIN_LIVE.title);
  await expect(panel.getByText("DETECTED ON LINKEDIN")).toBeVisible();
  await expect(panel.getByText("Brightwell Freight · Austin, TX")).toBeVisible();
  await expect(panel.getByText("jordan-example.pdf")).toBeVisible();

  // Screen 5 merged into 6: the result layout is up with one progress line while the (mock) model answers.
  await panel.getByRole("button", { name: "Decode this job" }).click();
  await expect(panel.getByText(/ · \d of \d$/)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Cancel decode" })).toBeVisible();

  // Screen 6: the verdict strip (fit, ghost level, salary, verdict), then a gist row per section.
  await waitForResults(panel);
  const strip = panel.getByRole("region", { name: "Verdict" });
  await expect(strip.getByText(/Worth applying/)).toBeVisible();
  await expect(strip).toContainText(/You meet \d+ of \d+ musts/);
  await expect(strip.getByText("Low", { exact: true })).toBeVisible();
  await expect(panel.getByText("Is this job real?")).toHaveCount(0);
  await openRow(panel, "Requirements");
  await expect(panel.getByText("Strong SQL skills")).toBeVisible();
  const reasons = await ghostReasons(panel);
  expect(reasons.length).toBeGreaterThan(0);
  expect(reasons.join("\n")).toContain("Marked as reposted on this site");
});

test("a JSON-LD page on another site decodes through the hotkey path", async ({ api, launch }) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "jsonld@example.test");

  const page = await ext.openJob(JSONLD_JOB);
  // Alt+Shift+D runs chrome.scripting.executeScript(inject.js) in the active tab; a synthetic key
  // press cannot trigger chrome.commands, so do the same injection from the service worker.
  await ext.inWorker(async (pattern: string) => {
    const [tab] = await chrome.tabs.query({ url: pattern });
    await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, files: ["inject.js"] });
  }, "https://www.indeed.com/*");
  await page.bringToFront();
  await panel.bringToFront();
  await expect(panel.getByRole("heading", { name: JSONLD_JOB.title, exact: true })).toBeVisible();
  await expect(panel.getByText("DETECTED ON THIS PAGE")).toBeVisible();

  await decodeToResults(panel);
  expect((await ghostReasons(panel)).length).toBeGreaterThan(0);
});
