/**
 * Exit criteria: the 6th decode of the day for a free dev user lands on screen 8, and
 * FREE_DAILY_BUDGET_MICROS=50000 trips the breaker onto screen 11 (a Pass is unaffected).
 */
import { expect, test } from "../support/test";
import { jobText, numberedJob } from "../fixtures/jobs";
import { apiDecode, devLogin } from "../support/api";
import { decodeToResults, onboard, sendJobToPanel, decodeButton } from "../support/panel";

test("a free user's 6th decode of the day shows screen 8", async ({ api, launch }) => {
  const email = "quota@example.test";
  const session = await devLogin(api, email);

  // Five decodes straight against the API (the same route the panel uses) burn the daily quota.
  for (let n = 1; n <= 5; n++) {
    const job = numberedJob(n);
    const res = await apiDecode(api, session.accessToken, {
      job: {
        url: `https://boards.greenhouse.io${job.path}`,
        source: "greenhouse",
        title: job.title,
        company: job.company,
        location: job.location,
        text: jobText(job),
        meta: {},
      },
    });
    expect(res.status, `decode ${n}`).toBe(200);
    expect(res.events.at(-1)?.event).toBe("done");
  }

  // The 6th goes through the UI.
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, email);
  const sixth = numberedJob(6);
  const page = await ext.openJob(sixth);
  await sendJobToPanel(page, panel, sixth.title);
  await expect(panel.getByText("5 of 5")).toBeVisible(); // the usage meter on screen 4
  await decodeButton(panel).click();

  await expect(panel.getByRole("heading", { name: "That's today's 5 free decodes" })).toBeVisible();
  await expect(panel.getByText(/Or wait: free decodes reset in /)).toBeVisible();
  await expect(panel.getByRole("button", { name: "Get the Pass" })).toBeVisible();
});

test("the free spend breaker (FREE_DAILY_BUDGET_MICROS=50000) shows screen 11; a Pass still decodes", async ({
  startApi,
  launch,
}) => {
  // The "e2e-heavy" key makes the mock report 120k output tokens for the analysis: 60,000 micros.
  const api = await startApi("budget", {
    FREE_DAILY_BUDGET_MICROS: "50000",
    ANTHROPIC_API_KEY: "e2e-heavy-budget",
  });
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "budget@example.test");

  const first = numberedJob(21);
  const p1 = await ext.openJob(first);
  await sendJobToPanel(p1, panel, first.title);
  await decodeToResults(panel); // the breaker only looks at spend so far: this one runs
  await p1.close();

  const second = numberedJob(22);
  const p2 = await ext.openJob(second);
  await sendJobToPanel(p2, panel, second.title);
  await decodeButton(panel).click();
  await expect(panel.getByRole("heading", { name: "Free decodes are busy today" })).toBeVisible();
  await expect(panel.getByText(/remaining free decodes? today/)).toBeVisible();

  const pass = await devLogin(api, "budget-pass@example.test", true);
  const job = numberedJob(23);
  const res = await apiDecode(api, pass.accessToken, {
    job: {
      url: `https://boards.greenhouse.io${job.path}`,
      source: "greenhouse",
      title: job.title,
      company: job.company,
      text: jobText(job),
      meta: {},
    },
  });
  expect(res.status).toBe(200);
  expect(res.events.at(-1)?.event).toBe("done");
});
