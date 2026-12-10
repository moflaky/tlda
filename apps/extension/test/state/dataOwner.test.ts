import { describe, expect, it } from "vitest";
import { createDecodedStore } from "../../src/background/decoded";
import { memoryKv } from "../../src/lib/kv";
import { saveResume, getResume } from "../../src/resume/store";
import { claimLocalData, DATA_OWNER_KEY, RESUME_SKIPPED_KEY } from "../../src/state/dataOwner";
import { SNOOZE_KEY } from "../../src/state/followups";
import { PENDING_DELETE_KEY, trackPendingDelete } from "../../src/state/pendingDeletes";
import { ME, setup, summary } from "./helpers";

const U2 = { ...ME, user: { ...ME.user, id: "u2", email: "b@example.com" } };

async function seed(t: ReturnType<typeof setup>) {
  await saveResume(
    t.local,
    { text: "Jordan Example, backend engineer", hash: "h" },
    {
      fileName: "a.pdf",
      now: () => new Date("2026-12-07T12:00:00Z"),
    },
  );
  await t.local.set(RESUME_SKIPPED_KEY, true);
  await t.local.set(SNOOZE_KEY, { d1: 9_999_999_999_999 });
  await createDecodedStore(t.local, () => 1).record("https://x.example/jobs/1", {
    decodeId: "d1",
    title: "T",
    company: null,
  });
}

describe("claimLocalData", () => {
  it("the first sign-in adopts what is there and records the owner", async () => {
    const kv = memoryKv();
    await saveResume(kv, { text: "x", hash: "h" }, { fileName: null, now: () => new Date() });
    expect(await claimLocalData(kv, "u1")).toBe(false);
    expect(await kv.get(DATA_OWNER_KEY)).toBe("u1");
    expect(await getResume(kv)).not.toBeNull();
  });

  it("the same user keeps everything; another user clears every per-user key but not pending deletes", async () => {
    const t = setup();
    await seed(t);
    await trackPendingDelete(t.local, "u1", "d9", true);
    await claimLocalData(t.local, "u1");
    expect(await claimLocalData(t.local, "u1")).toBe(false);
    expect(await getResume(t.local)).not.toBeNull();
    expect(await claimLocalData(t.local, "u2")).toBe(true);
    expect(await getResume(t.local)).toBeNull();
    expect(await t.local.get(RESUME_SKIPPED_KEY)).toBeUndefined();
    expect(await t.local.get(SNOOZE_KEY)).toBeUndefined();
    expect(await createDecodedStore(t.local, () => 1).find("https://x.example/jobs/1")).toBeNull();
    expect(await t.local.get(DATA_OWNER_KEY)).toBe("u2");
    expect(await t.local.get(PENDING_DELETE_KEY)).toEqual({ u1: ["d9"] });
  });
});

describe("shared browser: sign-in after a session ended", () => {
  it("a different user does not inherit the resume, profile or tracker search", async () => {
    let me = ME;
    const t = setup({ "me:get": () => me, "auth:dev": () => ({}) });
    await seed(t);
    await t.app.init();
    expect(t.state().resume?.fileName).toBe("a.pdf");
    t.app.store.setState({ tracker: { ...t.state().tracker, q: "secret search" } });
    // session ends
    await t.app.signOut();
    expect(t.state().tracker.q).toBe("");
    me = U2;
    await t.app.signIn("b@example.com", false);
    expect(t.state().resume).toBeNull();
    expect(await getResume(t.local)).toBeNull();
    expect(t.state().resumeSkipped).toBe(false);
    expect(t.state().screen).toBe("resume"); // onboarding, not the previous user's job screen
    expect(t.state().tracker.q).toBe("");
    expect(await t.local.get(DATA_OWNER_KEY)).toBe("u2");
  });

  it("the same user signing back in keeps the resume and goes to the job screen", async () => {
    const t = setup({ "auth:dev": () => ({}) });
    await seed(t);
    await t.app.init();
    await t.app.signOut();
    await t.app.signIn("a@example.com", false);
    expect(t.state().resume?.fileName).toBe("a.pdf");
    expect(t.state().screen).toBe("job");
  });

  it("an expiry clears the tracker search text and rows", async () => {
    const t = setup({ "auth:dev": () => ({}) });
    await t.app.init();
    t.app.store.setState({
      tracker: { ...t.state().tracker, q: "secret", items: [summary()] },
    });
    await t.app.signOut();
    expect(t.state().tracker.q).toBe("");
    expect(t.state().tracker.items).toEqual([]);
  });

  it("signing back in retries that user's pending deletes at once", async () => {
    const t = setup({ "auth:dev": () => ({}), "decodes:delete": () => ({}) });
    await t.app.init();
    await t.app.signOut();
    await trackPendingDelete(t.local, "u1", "gone", true);
    await t.app.signIn("a@example.com", false);
    const sent = t.calls.filter((c) => c.type === "decodes:delete");
    expect(sent).toHaveLength(1);
    expect((sent[0] as { id: string }).id).toBe("gone");
  });

  it("a user whose id cannot be read is not signed in", async () => {
    const t = setup({
      "auth:dev": () => ({}),
      "me:get": () => {
        throw Object.assign(new Error("Could not reach tl;da."), { code: "network" });
      },
      "auth:signout": () => null,
    });
    await seed(t);
    await t.app.signIn("b@example.com", false);
    expect(t.state().auth.signedIn).toBe(false);
    expect(t.calls.some((c) => c.type === "auth:signout")).toBe(true);
  });
});
