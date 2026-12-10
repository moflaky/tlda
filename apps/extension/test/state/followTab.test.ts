import type { JobInput } from "@tlda/shared";
import { describe, expect, it, vi } from "vitest";
import { followActiveTab, type TabFollowDeps } from "../../src/state/followTab";
import { JOB, setup } from "./helpers";

const JOB2: JobInput = { ...JOB, url: "https://boards.greenhouse.io/acme/jobs/2", title: "SRE" };

/** Scripted chrome seam: per-tab jobs (missing = no content script). */
function seam(jobs: Record<number, JobInput | null>, active = 1) {
  let tab = active;
  let onTab: () => void = () => undefined;
  let onJob: (j: JobInput | null, t: number | undefined) => void = () => undefined;
  const deps: TabFollowDeps = {
    activeTabId: async () => tab,
    getJob: async (id) => {
      if (!(id in jobs)) throw new Error("no receiver");
      return jobs[id]!;
    },
    onTabChange: (cb) => ((onTab = cb), () => undefined),
    onJobChanged: (cb) => ((onJob = cb), () => undefined),
  };
  return {
    deps,
    switchTo(id: number) {
      tab = id;
      onTab();
    },
    push: (j: JobInput | null, t: number | undefined) => onJob(j, t),
  };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

async function boot(jobs: Record<number, JobInput | null>, active = 1) {
  const t = setup();
  await t.app.init();
  const s = seam(jobs, active);
  const stop = followActiveTab(s.deps, (j, id) => t.app.setDetectedJob(j, id));
  await flush();
  return { t, s, stop };
}

describe("panel follows the active tab", () => {
  it("gets the job on open without a pill click", async () => {
    const { t } = await boot({ 1: JOB });
    expect(t.state()).toMatchObject({ job: JOB, tabId: 1, jobChecked: true, screen: "job" });
  });

  it("an active tab switch updates the job", async () => {
    const { t, s } = await boot({ 1: JOB, 2: JOB2 });
    s.switchTo(2);
    await flush();
    expect(t.state()).toMatchObject({ job: JOB2, tabId: 2 });
  });

  it("a tab without a content script clears the detected job", async () => {
    const { t, s } = await boot({ 1: JOB });
    s.switchTo(9);
    await flush();
    expect(t.state().job).toBeNull();
  });

  it("job:changed from the active tab applies, from a background tab is ignored", async () => {
    const { t, s } = await boot({ 1: JOB });
    s.push(JOB2, 5);
    await flush();
    expect(t.state().job).toEqual(JOB);
    s.push(JOB2, undefined);
    await flush();
    expect(t.state().job).toEqual(JOB);
    s.push(JOB2, 1);
    await flush();
    expect(t.state().job).toEqual(JOB2);
  });

  it("a null job shows the empty state on screen 4", async () => {
    const { t, s } = await boot({ 1: JOB });
    s.push(null, 1);
    await flush();
    expect(t.state()).toMatchObject({ job: null, jobChecked: true, screen: "job" });
  });

  it("does not yank the user out of onboarding", async () => {
    const t = setup();
    await t.app.init();
    t.app.store.setState({ screen: "resume" });
    await t.app.setDetectedJob(JOB, 1);
    expect(t.state()).toMatchObject({ screen: "resume", job: JOB });
  });

  it("does not interrupt a running decode or replace a result", async () => {
    const t = setup();
    await t.app.init();
    t.app.store.setState({ job: JOB, decoding: true, screen: "decoding" });
    await t.app.setDetectedJob(JOB2, 1);
    expect(t.state().screen).toBe("decoding");
    expect(t.started).not.toHaveBeenCalled();
    t.app.store.setState({ decoding: false, screen: "results" });
    await t.app.setDetectedJob(JOB, 1);
    expect(t.state().screen).toBe("results");
    expect(t.started).not.toHaveBeenCalled();
  });

  it("honours autoDecode, and does not re-decode the same job", async () => {
    const t = setup();
    await t.app.init();
    await t.app.setSetting({ autoDecode: true });
    await t.app.setDetectedJob(JOB, 1);
    expect(t.started).toHaveBeenCalledTimes(1);
    t.app.store.setState({ decoding: false, screen: "job" });
    await t.app.setDetectedJob(JOB, 1);
    expect(t.started).toHaveBeenCalledTimes(1);
  });

  it("does not auto-decode when the setting is off", async () => {
    const t = setup();
    await t.app.init();
    await t.app.setSetting({ autoDecode: false });
    await t.app.setDetectedJob(JOB, 1);
    expect(t.started).not.toHaveBeenCalled();
    expect(t.state().job).toEqual(JOB);
  });

  it("stops listening after cleanup", async () => {
    const apply = vi.fn();
    const s = seam({ 1: JOB });
    const stop = followActiveTab(s.deps, apply);
    await flush();
    stop();
    s.switchTo(1);
    await flush();
    expect(apply).toHaveBeenCalledTimes(1);
  });
});
