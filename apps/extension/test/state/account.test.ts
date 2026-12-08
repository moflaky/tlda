import { describe, expect, it } from "vitest";
import { readSettings } from "../../src/lib/settings";
import { RESUME_ERROR_COPY } from "../../src/state/store";
import { setup } from "./helpers";

describe("sign-in (screen 1)", () => {
  it("signs in via the worker, then goes to the resume step", async () => {
    const t = setup({ "auth:status": () => ({ signedIn: false }), "auth:dev": () => ({}) });
    await t.app.init();
    expect(t.state().screen).toBe("welcome");
    await t.app.signIn("a@example.com", true);
    expect(t.calls.find((c) => c.type === "auth:dev")).toEqual({
      type: "auth:dev",
      email: "a@example.com",
      pass: true,
    });
    expect(t.state()).toMatchObject({
      screen: "resume",
      auth: { signedIn: true, signingIn: false },
    });
  });

  it("shows the error inline and stays on screen 1", async () => {
    const t = setup({
      "auth:status": () => ({ signedIn: false }),
      "auth:dev": () => {
        throw Object.assign(new Error("Dev sign-in is off"), { code: "not_found" });
      },
    });
    await t.app.init();
    await t.app.signIn("a@example.com", false);
    expect(t.state().screen).toBe("welcome");
    expect(t.state().auth).toMatchObject({ signingIn: false, error: "Dev sign-in is off" });
  });

  it("refuses to sign in when dev auth is off", async () => {
    const t = setup({ "auth:status": () => ({ signedIn: false }) }, { devAuth: false });
    await t.app.init();
    await t.app.signIn("a@example.com", false);
    expect(t.calls.some((c) => c.type === "auth:dev")).toBe(false);
  });

  it("Continue with Google signs in through the worker and goes to the resume step", async () => {
    const t = setup(
      { "auth:status": () => ({ signedIn: false }), "auth:google": () => ({}) },
      { devAuth: false },
    );
    await t.app.init();
    await t.app.signInWithGoogle();
    expect(t.calls.some((c) => c.type === "auth:google")).toBe(true);
    expect(t.state()).toMatchObject({
      screen: "resume",
      auth: { signedIn: true, signingIn: false },
    });
  });

  it("a cancelled Google sign-in leaves screen 1 with the message", async () => {
    const t = setup({
      "auth:status": () => ({ signedIn: false }),
      "auth:google": () => {
        throw Object.assign(new Error("Sign-in was cancelled."), { code: "cancelled" });
      },
    });
    await t.app.init();
    await t.app.signInWithGoogle();
    expect(t.state().screen).toBe("welcome");
    expect(t.state().auth).toMatchObject({ signedIn: false, error: "Sign-in was cancelled." });
  });

  it("the example decode opens screen 6 read-only", async () => {
    const result = {
      id: "demo",
      jobUrl: "https://x.test/",
      analysis: { job: { title: "T", company: "C" } },
      match: null,
      ghost: { careers: { status: "no_board" } },
      companyStats: null,
      status: "saved",
      cached: { analysis: true, match: false },
    };
    const t = setup({ "auth:status": () => ({ signedIn: false }), "demo:get": () => result });
    await t.app.init();
    await t.app.showExample();
    expect(t.state()).toMatchObject({ screen: "results", decode: { example: true } });
    await t.app.setStatus("applied");
    expect(t.calls.some((c) => c.type === "status:set")).toBe(false);
  });

  it("a missing /demo is an inline message, not a crash", async () => {
    const t = setup({
      "auth:status": () => ({ signedIn: false }),
      "demo:get": () => {
        throw new Error("nope");
      },
    });
    await t.app.init();
    await t.app.showExample();
    expect(t.state().screen).toBe("welcome");
    expect(t.state().auth.error).toMatch(/example/);
  });
});

describe("resume (screens 2 and 3)", () => {
  const body =
    "Jordan Example\nSoftware Engineer\nExperience: built TypeScript and React services. ".repeat(
      6,
    );

  it("paste → saved locally → confirm screen; edits persist", async () => {
    const t = setup();
    await t.app.init();
    t.app.openResume();
    expect(t.state().screen).toBe("resume");
    expect(await t.app.importResume({ text: body })).toBe(true);
    expect(t.state().screen).toBe("confirm");
    const stored = await t.local.get<{ hash: string; skills: string[] }>("tlda.resume");
    expect(stored!.hash).toMatch(/^[a-f0-9]{64}$/);
    await t.app.editResume({ skills: ["Rust"] });
    expect((await t.local.get<{ skills: string[] }>("tlda.resume"))!.skills).toEqual(["Rust"]);
    t.app.confirmResume();
    expect(t.state().screen).toBe("job");
  });

  it("unreadable input shows the DESIGN.md error and stays put", async () => {
    const t = setup();
    await t.app.init();
    t.app.openResume();
    expect(await t.app.importResume({ file: new File(["x"], "notes.txt") })).toBe(false);
    expect(t.state().resumeUi.error).toBe(RESUME_ERROR_COPY);
    expect(t.state().screen).toBe("resume");
    expect(t.state().resumeUi.parsing).toBe(false);
  });

  it("Skip goes to screen 4 and is remembered", async () => {
    const t = setup();
    await t.app.init();
    t.app.openResume();
    t.app.skipResume();
    expect(t.state()).toMatchObject({ screen: "job", resumeSkipped: true });
    expect(await t.local.get("tlda.resumeSkipped")).toBe(true);
  });
});

describe("settings", () => {
  it("persists the three toggles the content script reads", async () => {
    const t = setup();
    await t.app.init();
    await t.app.setSetting({ askApplied: false, showPill: false, autoDecode: true });
    expect(await readSettings(t.local)).toEqual({
      askApplied: false,
      showPill: false,
      autoDecode: true,
    });
    expect(t.state().settings.autoDecode).toBe(true);
  });
});
