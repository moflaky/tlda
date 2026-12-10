import { describe, expect, it } from "vitest";
import { SETTINGS_KEY } from "../../src/lib/settings";
import { ME, setup, summary } from "./helpers";

const PASS_ME = {
  ...ME,
  user: { ...ME.user, plan: "pass" as const, passExpiresAt: "2027-02-05T00:00:00Z" },
};
const CONTRIBUTOR_ME = { ...ME, user: { ...ME.user, contributor: true } };

const stats = (locked: boolean) => ({
  companyKey: "acme",
  companyName: "Acme",
  applied: 12,
  heardBack: locked ? null : 4,
  interviews: locked ? null : 2,
  noResponse: locked ? null : 3,
  responseRate: locked ? null : 0.33,
  belowThreshold: false,
  locked,
  window: "180d" as const,
});
const result = (locked: boolean) => ({
  id: "d1",
  jobUrl: "https://boards.greenhouse.io/acme/jobs/1",
  source: "greenhouse",
  analysis: { job: { title: "Backend Engineer", company: "Acme" } },
  match: null,
  ghost: { level: "low", careers: { status: "no_board" } },
  companyStats: stats(locked),
  status: "saved",
  cached: { analysis: true, match: false },
});

describe("Get the Pass entry points", () => {
  it("a plain link opens screen 8 with the generic headline and where it came from", async () => {
    const t = setup();
    await t.app.init();
    t.app.getPass("export");
    expect(t.state()).toMatchObject({
      screen: "pass",
      gate: { code: "get_pass", headline: "generic", from: "export" },
    });
  });

  it("opening it again starts from a clean checkout", async () => {
    const t = setup();
    t.app.store.setState({ checkout: { status: "paid", error: null } });
    t.app.getPass("meter");
    expect(t.state().checkout.status).toBe("idle");
  });

  it("does not reset a purchase that is still in flight", async () => {
    const t = setup();
    t.app.store.setState({ checkout: { status: "waiting", error: null } });
    t.app.getPass("meter");
    expect(t.state().checkout.status).toBe("waiting");
  });

  it("402 quota_exceeded and 403 plan_required still route to screen 8 with their headline", async () => {
    const t = setup({
      "decodes:get": () => {
        throw Object.assign(new Error("limit"), { code: "quota_exceeded", resetsAt: "x" });
      },
    });
    await t.app.init();
    await t.app.openDecode("d1");
    expect(t.state()).toMatchObject({ screen: "pass", gate: { headline: "quota" } });
  });
});

describe("sharing toggle (PATCH /me)", () => {
  it("sends me:update, applies the optimistic value and then the server's /me", async () => {
    const off = { ...ME, user: { ...ME.user, shareOutcomes: false } };
    const t = setup({ "me:update": () => off });
    await t.app.init();
    const done = t.app.setShareOutcomes(false);
    expect(t.state().me?.user.shareOutcomes).toBe(false); // optimistic
    expect(t.state().sharing.saving).toBe(true);
    await done;
    expect(t.calls.find((c) => c.type === "me:update")).toEqual({
      type: "me:update",
      shareOutcomes: false,
    });
    expect(t.state().me).toEqual(off);
    expect(t.state().sharing).toEqual({ saving: false, error: null });
  });

  it("rolls back and shows an error when the PATCH fails", async () => {
    const t = setup({
      "me:update": () => {
        throw Object.assign(new Error("down"), { code: "service_paused" });
      },
    });
    await t.app.init();
    await t.app.setShareOutcomes(false);
    expect(t.state().me?.user.shareOutcomes).toBe(true);
    expect(t.state().sharing.error).toMatch(/Couldn't save/);
    expect(t.state().sharing.saving).toBe(false);
  });

  it("ignores a second tap while saving", async () => {
    const t = setup({ "me:update": () => ME });
    await t.app.init();
    const first = t.app.setShareOutcomes(false);
    await t.app.setShareOutcomes(true);
    await first;
    expect(t.calls.filter((c) => c.type === "me:update")).toHaveLength(1);
  });
});

describe("behavior toggles migrate to sync", () => {
  it("init reads sync, falling back to the old local copy once", async () => {
    const t = setup();
    await t.local.set(SETTINGS_KEY, { showPill: false, autoDecode: true });
    await t.app.init();
    expect(t.state().settings).toMatchObject({ showPill: false, autoDecode: true });
    expect(await t.sync.get(SETTINGS_KEY)).toMatchObject({ showPill: false });
    expect(await t.local.get(SETTINGS_KEY)).toBeUndefined();
  });

  it("opens the extension shortcuts page", async () => {
    const t = setup();
    await t.app.openShortcuts();
    expect(t.opened).toEqual(["chrome://extensions/shortcuts"]);
  });
});

describe("company stats lock and unlock (give-to-get)", () => {
  it("marking applied makes the user a contributor and unlocks the numbers", async () => {
    let me = ME;
    const t = setup({
      "me:get": () => me,
      "decodes:get": () => result(!me.user.contributor),
      "status:set": () => {
        me = CONTRIBUTOR_ME; // the API flips `contributor` when an outcome is shared
        return summary({ status: "applied" });
      },
    });
    await t.app.init();
    await t.app.openDecode("d1");
    expect(t.state().decode?.company_stats?.locked).toBe(true);
    await t.app.setStatus("applied");
    expect(t.state().me?.user.contributor).toBe(true);
    expect(t.state().decode?.company_stats).toMatchObject({ locked: false, heardBack: 4 });
  });

  it("a Pass holder or an existing contributor triggers no extra /me or decode fetch", async () => {
    const t = setup({
      "me:get": () => PASS_ME,
      "decodes:get": () => result(false),
      "status:set": () => summary({ status: "applied" }),
    });
    await t.app.init();
    await t.app.openDecode("d1");
    const before = t.calls.length;
    await t.app.setStatus("applied");
    const after = t.calls.slice(before).map((c) => c.type);
    expect(after).not.toContain("decodes:get");
    expect(after.filter((x) => x === "me:get")).toHaveLength(0);
  });

  it("with sharing off the stats stay locked", async () => {
    const off = { ...ME, user: { ...ME.user, shareOutcomes: false } };
    const t = setup({
      "me:get": () => off, // the API does not flip `contributor` when sharing is off
      "decodes:get": () => result(true),
      "status:set": () => summary({ status: "applied" }),
    });
    await t.app.init();
    await t.app.openDecode("d1");
    await t.app.setStatus("applied");
    expect(t.state().decode?.company_stats?.locked).toBe(true);
  });

  it("moving back to saved does not look for an unlock", async () => {
    const t = setup({
      "decodes:get": () => result(true),
      "status:set": () => summary({ status: "saved" }),
    });
    await t.app.init();
    await t.app.openDecode("d1");
    const before = t.calls.length;
    await t.app.setStatus("saved");
    expect(t.calls.slice(before).map((c) => c.type)).not.toContain("me:get");
  });

  it("answering a follow-up also refreshes the unlock", async () => {
    let me = ME;
    const t = setup({
      "me:get": () => me,
      "status:set": () => {
        me = CONTRIBUTOR_ME;
        return summary({ status: "interviewing" });
      },
    });
    await t.app.init();
    await t.app.answerFollowUp(
      {
        decodeId: "d1",
        title: "T",
        company: "Acme",
        appliedAt: "2026-11-30T00:00:00Z",
        dayMark: 7,
      },
      "interviewing",
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(t.state().me?.user.contributor).toBe(true);
  });
});
