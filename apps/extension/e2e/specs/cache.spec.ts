/**
 * Exit criteria: a second dev user decoding the same job gets cached.analysis = true and costs
 * only the match step; the same user + same resume again costs $0 and no quota. The panel does not
 * show cache state, so it is asserted on the stream's meta event and the mock provider's call log.
 */
import { resumeHash } from "@tlda/shared";
import { expect, test } from "../support/test";
import { jobText, numberedJob } from "../fixtures/jobs";
import { apiDecode, devLogin } from "../support/api";
import { modelCalls } from "../support/mock";
import { decodeToResults, onboard, RESUME_TEXT, sendJobToPanel } from "../support/panel";

async function bodyFor(n: number) {
  const job = numberedJob(n);
  return {
    job: {
      url: `https://boards.greenhouse.io${job.path}`,
      source: "greenhouse",
      title: job.title,
      company: job.company,
      text: jobText(job),
      meta: {},
    },
    resume: { text: RESUME_TEXT, hash: await resumeHash(RESUME_TEXT) },
  };
}

test("a second user decoding the same page in the UI adds only a match call", async ({
  api,
  mockPort,
  launch,
}) => {
  const job = numberedJob(50);
  const count = async () => {
    const calls = await modelCalls(mockPort, api.modelKey);
    return {
      analyze: calls.filter((c) => c.kind === "analyze").length,
      match: calls.filter((c) => c.kind === "match").length,
    };
  };
  const before = await count();

  // Two separate browser profiles = two users, same job page, same resume text.
  const decodeAs = async (email: string) => {
    const ext = await launch(api);
    const panel = await ext.openPanel();
    await onboard(panel, email);
    const page = await ext.openJob(job);
    await sendJobToPanel(page, panel, job.title);
    await decodeToResults(panel);
    await expect(panel.getByText("Good fit. Worth applying.")).toBeVisible(); // match arrived
  };

  await decodeAs("cache-a@example.test");
  const afterA = await count();
  expect(afterA).toEqual({ analyze: before.analyze + 1, match: before.match + 1 });

  await decodeAs("cache-b@example.test");
  const afterB = await count();
  expect(afterB.analyze, "no second analysis call").toBe(afterA.analyze);
  expect(afterB.match, "one match call for user B").toBe(afterA.match + 1);
});

test("the stream's meta event says cached.analysis = true for the second user", async ({
  api,
  mockPort,
}) => {
  const body = await bodyFor(55);
  const kinds = async () => (await modelCalls(mockPort, api.modelKey)).map((c) => c.kind);
  const before = (await kinds()).length;

  const a = await apiDecode(
    api,
    (await devLogin(api, "cache-api-a@example.test")).accessToken,
    body,
  );
  expect(a.events[0]).toMatchObject({
    event: "meta",
    data: { cached: { analysis: false, match: false } },
  });
  expect((await kinds()).slice(before)).toEqual(["analyze", "match"]);

  const b = await apiDecode(
    api,
    (await devLogin(api, "cache-api-b@example.test")).accessToken,
    body,
  );
  expect(b.events[0]).toMatchObject({
    event: "meta",
    data: { cached: { analysis: true, match: false } },
  });
  expect((await kinds()).slice(before), "user B adds only the match call").toEqual([
    "analyze",
    "match",
    "match",
  ]);
  expect(b.events.at(-1)).toMatchObject({ event: "done" });
});

test("the same user and resume again is free: no model call, no quota", async ({
  startApi,
  mockPort,
}) => {
  const api = await startApi("redecode");
  const body = await bodyFor(60);
  const { accessToken } = await devLogin(api, "redecode@example.test");

  const first = await apiDecode(api, accessToken, body);
  expect(first.status).toBe(200);
  const usedAfterFirst = (first.events.at(-1)!.data as { usage: { used: number } }).usage.used;
  expect(usedAfterFirst).toBe(1);
  const calls = (await modelCalls(mockPort, api.modelKey)).length;
  expect(calls).toBe(2); // analysis + match

  // Within 60 s the same decode is rejected as a double click, so move the Worker's clock 86 s on.
  await api.restart({ CLOCK_OFFSET_DAYS: String(86 / 86_400) });
  const { accessToken: token2 } = await devLogin(api, "redecode@example.test");
  const second = await apiDecode(api, token2, body);
  expect(second.status).toBe(200);
  expect(second.events[0]).toMatchObject({
    event: "meta",
    data: { cached: { analysis: true, match: true } },
  });
  expect((second.events.at(-1)!.data as { usage: { used: number } }).usage.used).toBe(
    usedAfterFirst,
  );
  expect((await modelCalls(mockPort, api.modelKey)).length, "no new model calls").toBe(calls);
});
