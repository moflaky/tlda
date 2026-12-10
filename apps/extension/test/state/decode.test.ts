import { describe, expect, it } from "vitest";
import { ErrorCodeSchema } from "@tlda/shared";
import { stepsFor, emptyView, applyDecodeEvent } from "../../src/state/decodeView";
import { DUPLICATE_BANNER, errorUi } from "../../src/state/errors";
import {
  FLAGS,
  GHOST_LOW,
  GHOST_PENDING,
  MATCH,
  REQUIREMENTS,
  SALARY_INFERRED,
  STATS_NUMBERS,
} from "../../src/ui/gallery/fixtures";
import { JOB, meta, setup } from "./helpers";

const section = (key: string, data: unknown) =>
  ({ event: "section", data: { key, data } }) as never;
const USAGE = { used: 2, limit: 5, period: "2026-12-07", resetsAt: "2026-12-08T00:00:00Z" };
const RESUME = { text: "resume text", hash: "a".repeat(64) };

async function ready(withResume = true, handlers = {}) {
  const t = setup(handlers);
  await t.app.init();
  if (withResume)
    await t.local.set("tlda.resume", {
      ...RESUME,
      fileName: "r.pdf",
      updatedAt: "",
      title: null,
      yearsExperience: null,
      skills: [],
    });
  await t.app.init();
  await t.leavePending();
  await t.app.consumePending();
  return t;
}

describe("pending decode", () => {
  it("is consumed exactly once and lands on screen 4", async () => {
    const t = setup();
    await t.app.init();
    await t.leavePending(JOB, 9);
    await t.app.consumePending();
    expect(t.state().job).toEqual(JOB);
    expect(t.state().tabId).toBe(9);
    expect(t.state().screen).toBe("job");
    expect(await t.session.get("tlda.pendingDecode")).toBeUndefined();
    t.app.store.setState({ job: null });
    await t.app.consumePending(); // nothing left: no second consumption
    expect(t.state().job).toBeNull();
  });

  it("a null job means 'no job on this page'", async () => {
    const t = setup();
    await t.app.init();
    await t.leavePending(null);
    await t.app.consumePending();
    expect(t.state()).toMatchObject({ job: null, jobChecked: true, screen: "job" });
  });

  it("auto-decode starts the decode when enabled", async () => {
    const t = setup();
    await t.app.init();
    await t.app.setSetting({ autoDecode: true });
    await t.leavePending();
    await t.app.consumePending();
    expect(t.started).toHaveBeenCalledOnce();
    expect(t.state().screen).toBe("decoding");
  });

  it("does not auto-decode a job that was already decoded", async () => {
    const t = setup();
    await t.app.init();
    await t.app.setSetting({ autoDecode: true });
    const { createDecodedStore } = await import("../../src/background/decoded");
    await createDecodedStore(t.local, () => new Date("2026-12-07T11:00:00Z").getTime()).record(
      JOB.url,
      {
        decodeId: "old",
        title: "T",
        company: null,
      },
    );
    await t.leavePending();
    await t.app.consumePending();
    expect(t.started).not.toHaveBeenCalled();
    expect(t.state().alreadyDecodedId).toBe("old");
  });
});

describe("SSE → screen mapping", () => {
  it("walks 4 → 5 → 6 and sends the resume hash with the job", async () => {
    const t = await ready();
    await t.app.startDecode();
    expect(t.state().screen).toBe("decoding");
    expect(t.started).toHaveBeenCalledWith(
      { job: JOB, resume: { text: "resume text", hash: RESUME.hash } },
      7,
    );
    t.event(meta());
    t.event(section("requirements", REQUIREMENTS));
    expect(t.state().screen).toBe("decoding");
    expect(t.state().decode!.requirements).toEqual(REQUIREMENTS);
    t.event(section("match", MATCH));
    t.event({ event: "done", data: { usage: USAGE } });
    expect(t.state().screen).toBe("results");
    expect(t.state().decoding).toBe(false);
    expect(t.state().me!.usage).toEqual(USAGE);
    expect(t.state().alreadyDecodedId).toBe("d1");
  });

  it("the second ghost event replaces the first", async () => {
    const t = await ready();
    await t.app.startDecode();
    t.event(meta());
    t.event(section("ghost", GHOST_PENDING));
    expect(t.state().decode!.ghost!.careers.status).toBe("pending");
    t.event(section("ghost", GHOST_LOW));
    expect(t.state().decode!.ghost).toEqual(GHOST_LOW);
  });

  it("a cache hit goes straight to results", async () => {
    const t = await ready();
    await t.app.startDecode();
    t.event(meta(true));
    expect(t.state().screen).toBe("results");
    expect(t.state().decoding).toBe(true); // still filling in
    t.event({ event: "done", data: { usage: USAGE } });
    expect(t.state().screen).toBe("results");
  });

  it("an error event mid-stream returns to screen 4 with the mapped banner", async () => {
    const t = await ready();
    await t.app.startDecode();
    t.event(meta());
    t.event(section("requirements", REQUIREMENTS));
    t.event({ event: "error", data: { code: "model_error", message: "x" } });
    expect(t.state()).toMatchObject({ screen: "job", decoding: false, decode: null });
    expect(t.state().banner!.message).toBe(
      "tl;da is having trouble right now. Nothing was charged.",
    );
    expect(t.cancel).toHaveBeenCalled();
  });

  it("port errors use the same map (quota → screen 8, free_paused → screen 11 with resetsAt)", async () => {
    let t = await ready();
    await t.app.startDecode();
    t.push({
      type: "error",
      error: { code: "quota_exceeded", message: "m", resetsAt: "2026-12-08T00:00:00Z" },
    });
    expect(t.state()).toMatchObject({
      screen: "pass",
      gate: { code: "quota_exceeded", headline: "quota", resetsAt: "2026-12-08T00:00:00Z" },
    });
    t = await ready();
    await t.app.startDecode();
    t.push({
      type: "error",
      error: { code: "free_paused", message: "m", resetsAt: "2026-12-08T03:00:00Z" },
    });
    expect(t.state()).toMatchObject({
      screen: "paused",
      gate: { headline: "paused", resetsAt: "2026-12-08T03:00:00Z" },
    });
  });

  it("duplicate with our own decode streaming is ignored and keeps its screen", async () => {
    const t = await ready();
    await t.app.startDecode();
    t.event(meta());
    t.event(section("requirements", REQUIREMENTS));
    t.push({ type: "error", error: { code: "duplicate", message: "m" } });
    expect(t.state()).toMatchObject({ screen: "decoding", decoding: true });
    expect(t.state().decode!.requirements).toEqual(REQUIREMENTS);
    expect(t.state().banner).toBeNull();
    expect(t.cancel).not.toHaveBeenCalled();
  });

  it("duplicate with nothing of ours streaming returns to screen 4 with a banner", async () => {
    const t = await ready();
    await t.app.startDecode();
    t.push({ type: "error", error: { code: "duplicate", message: "m" } });
    expect(t.state()).toMatchObject({ screen: "job", decoding: false, decode: null });
    expect(t.state().banner).toEqual({ code: "duplicate", message: DUPLICATE_BANNER });
  });

  it("unauthorized signs out", async () => {
    const t = await ready();
    await t.app.startDecode();
    t.push({ type: "error", error: { code: "unauthorized", message: "m" } });
    expect(t.state()).toMatchObject({ screen: "welcome", auth: { signedIn: false } });
  });

  it("without a resume there is no match section and no resume step", async () => {
    const t = await ready(false);
    await t.app.startDecode();
    expect(t.started.mock.calls[0]![0]).not.toHaveProperty("resume");
    t.event(meta());
    t.event(section("requirements", REQUIREMENTS));
    t.event(section("flags", FLAGS));
    t.event(section("salary", SALARY_INFERRED));
    t.event(section("ghost", GHOST_LOW));
    t.event(section("company", STATS_NUMBERS));
    const view = t.state().decode!;
    expect(view.hasResume).toBe(false);
    expect(stepsFor(view).map((s) => s.label)).not.toContain("Checking against your resume");
    t.event({ event: "done", data: { usage: USAGE } });
    expect(t.state().screen).toBe("results");
    expect(t.state().decode!.match).toBeNull();
  });

  it("Cancel closes the stream and returns to screen 4; late events are ignored", async () => {
    const t = await ready();
    await t.app.startDecode();
    t.app.cancelDecode();
    expect(t.cancel).toHaveBeenCalled();
    expect(t.state()).toMatchObject({ screen: "job", decoding: false, decode: null });
    t.event(meta());
    expect(t.state().decode).toBeNull();
  });

  it("an already-decoded job opens the saved decode; Re-decode streams again", async () => {
    const t = await ready();
    t.app.store.setState({ alreadyDecodedId: "d9" });
    const result = {
      id: "d9",
      match: null,
      analysis: { job: { title: "T", company: "C" } },
      cached: { analysis: true, match: false },
      status: "applied",
      ghost: GHOST_LOW,
      companyStats: null,
      jobUrl: JOB.url,
    } as never;
    const t2 = setup({ "decodes:get": () => result });
    await t2.app.init();
    t2.app.store.setState({ job: JOB, alreadyDecodedId: "d9" });
    await t2.app.startDecode();
    expect(t2.started).not.toHaveBeenCalled();
    expect(t2.state().screen).toBe("results");
    await t2.app.startDecode({ redecode: true });
    expect(t2.started).toHaveBeenCalledOnce();
  });
});

describe("step list", () => {
  it("advances as sections arrive", () => {
    let v = emptyView(JOB, true);
    const states = () => stepsFor(v).map((s) => s.state);
    expect(states()[0]).toBe("active");
    v = applyDecodeEvent(v, meta());
    expect(states()).toEqual(["done", "active", "pending", "pending", "pending"]);
    v = applyDecodeEvent(v, section("requirements", REQUIREMENTS));
    v = applyDecodeEvent(v, section("ghost", GHOST_PENDING));
    expect(states()).toEqual(["done", "active", "done", "pending", "pending"]);
    v = applyDecodeEvent(v, section("ghost", GHOST_LOW));
    expect(states()).toEqual(["done", "done", "done", "active", "pending"]);
  });
});

describe("error code → UI map", () => {
  const expected: Record<string, string> = {
    unauthorized: "signed_out",
    account_flagged: "banner",
    not_a_job: "banner",
    job_too_long: "banner",
    duplicate: "ignore",
    rate_limited: "banner",
    quota_exceeded: "pass",
    plan_required: "pass",
    free_paused: "paused",
    service_paused: "banner",
    model_error: "banner",
    invalid_request: "banner",
    not_found: "banner",
  };
  it.each(ErrorCodeSchema.options)("%s", (code) => {
    expect(errorUi(code).kind).toBe(expected[code]);
  });
  it("uses the DESIGN.md copy", () => {
    const msg = (c: string) => (errorUi(c) as { message: string }).message;
    expect(msg("account_flagged")).toBe("Your account is paused. Contact support.");
    expect(msg("not_a_job")).toBe("This doesn't look like a job post.");
    expect(msg("rate_limited")).toBe("Slow down a little. Try again in a minute.");
    expect(msg("service_paused")).toBe(msg("model_error"));
    expect(errorUi("plan_required")).toEqual({ kind: "pass", headline: "tailor" });
  });
  it("covers network and unknown failures", () => {
    expect(errorUi("network").kind).toBe("banner");
    expect(errorUi("weird").kind).toBe("banner");
  });
});
