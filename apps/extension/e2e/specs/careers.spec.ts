/**
 * Exit criteria: three LinkedIn and three Greenhouse posts decode with ghost reasons, and the
 * careers-page check resolves (Greenhouse-hosted, LinkedIn apply link -> Greenhouse) or says
 * "Not listed" for a post missing from its board. The boards are the mock ATS (fixtures/boards.ts).
 */
import { expect, test } from "../support/test";
import {
  GREENHOUSE_LIVE,
  GREENHOUSE_NEW,
  GREENHOUSE_THIRD,
  LINKEDIN_EASY,
  LINKEDIN_LIVE,
  LINKEDIN_MISSING,
  type FixtureJob,
} from "../fixtures/jobs";
import { decodeToResults, ghostReasons, onboard, sendJobToPanel } from "../support/panel";

const CASES: Array<[FixtureJob, RegExp | null]> = [
  [LINKEDIN_LIVE, /^▼ Live on Brightwell Freight's own careers page$/],
  [LINKEDIN_MISSING, /^▲ Not listed on Ghostly Systems's own careers page$/],
  [LINKEDIN_EASY, null], // Easy Apply + no board for this company: no careers verdict
  [GREENHOUSE_LIVE, /^▼ Live on Tidewater Labs's own careers page$/],
  [GREENHOUSE_NEW, /^▼ Live on Lumen Ledger's own careers page$/],
  [GREENHOUSE_THIRD, /^▼ Live on Cedar Hollow Software's own careers page$/],
];

test("3 LinkedIn + 3 Greenhouse posts decode with reasons and a careers-page verdict", async ({
  api,
  launch,
}) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "careers@example.test", true); // a Pass: 40 decodes a day

  for (const [job, careers] of CASES) {
    await test.step(`${job.host}${job.path}`, async () => {
      const page = await ext.openJob(job);
      await sendJobToPanel(page, panel, job.title);
      await decodeToResults(panel);

      const reasons = await ghostReasons(panel);
      expect(reasons.length, "ghost risk always shows reasons").toBeGreaterThan(0);
      if (careers) {
        expect(
          reasons.some((r) => careers.test(r)),
          `${careers} in ${JSON.stringify(reasons)}`,
        ).toBe(true);
      } else {
        expect(reasons.join("\n")).not.toMatch(/careers page/);
      }
      await page.close();
    });
  }
});
