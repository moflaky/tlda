/** Exit criterion: a near-duplicate of an earlier post under a new URL raises reposted_seen. */
import { expect, test } from "../support/test";
import { REPOST_AGAIN, REPOST_ORIGINAL } from "../fixtures/jobs";
import { decodeToResults, ghostReasons, onboard, sendJobToPanel } from "../support/panel";

test("the same post re-listed under a new URL raises reposted_seen", async ({ api, launch }) => {
  const ext = await launch(api);
  const panel = await ext.openPanel();
  await onboard(panel, "repost@example.test", true);

  const first = await ext.openJob(REPOST_ORIGINAL);
  await sendJobToPanel(first, panel, REPOST_ORIGINAL.title);
  await decodeToResults(panel);
  expect((await ghostReasons(panel)).join("\n")).not.toMatch(/re-listed/);

  // One paragraph reworded, different URL and a different text hash: only the simhash links them.
  const again = await ext.openJob(REPOST_AGAIN);
  await sendJobToPanel(again, panel, REPOST_AGAIN.title);
  await decodeToResults(panel);
  expect(await ghostReasons(panel)).toContain("▲ tl;da has seen this exact post re-listed 1 time");
});
