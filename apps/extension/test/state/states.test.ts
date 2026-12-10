import { afterEach, describe, expect, it, vi } from "vitest";
import { watchConnectivity, type ConnectivityEnv } from "../../src/state/connectivity";
import { OFFLINE_COPY, SESSION_ENDED_NOTICE, UNDO_MS } from "../../src/state/store";
import {
  PENDING_DELETE_KEY,
  pendingDeletesFor,
  trackPendingDelete,
} from "../../src/state/pendingDeletes";
import { JOB, ME, meta, setup, summary } from "./helpers";

const net = () => {
  throw Object.assign(new Error("Could not reach tl;da. Check your connection."), {
    code: "network",
  });
};
const expired = () => {
  throw Object.assign(new Error("Sign in again"), { code: "unauthorized", status: 401 });
};

describe("offline", () => {
  /** A fake window + document: records listeners so cleanup can be checked. */
  function fakeEnv(online = true) {
    const handlers = new Map<string, Set<() => void>>();
    const target = {
      addEventListener: (type: string, fn: () => void) => {
        if (!handlers.has(type)) handlers.set(type, new Set());
        handlers.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: () => void) => void handlers.get(type)?.delete(fn),
    };
    const env: ConnectivityEnv & { online: boolean } = {
      online,
      isOnline: () => env.online,
      win: target,
      doc: Object.assign(target, { visibilityState: "visible" }),
    };
    const fire = (type: string) => handlers.get(type)?.forEach((fn) => fn());
    const count = () => [...handlers.values()].reduce((n, set) => n + set.size, 0);
    return { env, fire, count };
  }

  it("follows navigator.onLine and the online / offline events, then cleans up", () => {
    const t = setup();
    const { env, fire, count } = fakeEnv(false);
    const stop = watchConnectivity(t.app, env);
    expect(t.state().offline).toBe(true); // starts from navigator.onLine
    env.online = true;
    fire("online");
    expect(t.state().offline).toBe(false); // recovers on its own
    env.online = false;
    fire("offline");
    expect(t.state().offline).toBe(true);
    expect(count()).toBeGreaterThan(0);
    stop();
    expect(count()).toBe(0);
    env.online = true;
    fire("online");
    expect(t.state().offline).toBe(true); // no longer listening
  });

  it("a network failure marks the panel offline even though the browser says online; showing the panel again clears it", async () => {
    const t = setup({ "decodes:list": net });
    const { env, fire } = fakeEnv(true);
    watchConnectivity(t.app, env);
    await t.app.init();
    await t.app.loadRecent();
    expect(t.state().offline).toBe(true);
    fire("focus");
    expect(t.state().offline).toBe(false);
  });

  it("uses no timers", () => {
    vi.useFakeTimers();
    try {
      const t = setup();
      watchConnectivity(t.app, fakeEnv(true).env);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("while offline Decode does nothing; once back online it starts", async () => {
    const t = setup();
    await t.app.init();
    t.app.store.setState({ job: JOB, jobChecked: true });
    t.app.setOffline(true);
    await t.app.startDecode();
    expect(t.started).not.toHaveBeenCalled();
    expect(t.state().screen).toBe("job");
    t.app.setOffline(false);
    await t.app.startDecode();
    expect(t.started).toHaveBeenCalledOnce();
  });

  it("auto-decode waits while offline", async () => {
    const t = setup();
    await t.app.init();
    await t.app.setSetting({ autoDecode: true });
    t.app.setOffline(true);
    await t.app.setDetectedJob(JOB, 3);
    expect(t.started).not.toHaveBeenCalled();
  });

  it("a decode that fails at the network level returns to screen 4 offline, with no extra banner", async () => {
    const t = setup();
    await t.app.init();
    t.app.store.setState({ job: JOB, jobChecked: true });
    await t.app.startDecode();
    t.push({ type: "error", error: { code: "network", message: "Could not reach tl;da." } });
    expect(t.state()).toMatchObject({
      screen: "job",
      decoding: false,
      offline: true,
      banner: null,
    });
    expect(OFFLINE_COPY).toBe("You’re offline. Decodes need a connection.");
  });

  it("a successful answer from the API clears the flag; a storage-only answer does not", async () => {
    const t = setup();
    await t.app.init();
    t.app.setOffline(true);
    await t.app.loadFollowUps(); // storage-free? no: followups:get hits the API
    expect(t.state().offline).toBe(false);
    t.app.setOffline(true);
    await t.app.signOut(); // auth:signout is best-effort and local
    expect(t.state().offline).toBe(true);
  });
});

describe("session expired", () => {
  it("a refresh that failed sends the user to screen 1 with one notice", async () => {
    const t = setup({ "me:get": expired });
    await t.app.init();
    expect(t.state()).toMatchObject({
      screen: "welcome",
      notice: SESSION_ENDED_NOTICE,
      me: null,
    });
    expect(t.state().auth.signedIn).toBe(false);
  });

  it("an explicit sign out shows no notice", async () => {
    const t = setup();
    await t.app.init();
    await t.app.signOut();
    expect(t.state()).toMatchObject({ screen: "welcome", notice: null });
  });

  it("an in-flight decode ends with the sign-in screen and closes its stream, not a hang", async () => {
    const t = setup();
    await t.app.init();
    t.app.store.setState({ job: JOB, jobChecked: true });
    await t.app.startDecode();
    t.event(meta());
    t.push({ type: "error", error: { code: "unauthorized", message: "Sign in again" } });
    expect(t.state()).toMatchObject({
      screen: "welcome",
      decoding: false,
      decode: null,
      notice: SESSION_ENDED_NOTICE,
    });
    expect(t.cancel).toHaveBeenCalled();
  });

  it("another call expiring mid-decode also closes the stream", async () => {
    const t = setup({ "followups:get": expired });
    await t.app.init();
    t.app.store.setState({ job: JOB, jobChecked: true });
    await t.app.startDecode();
    await t.app.loadFollowUps();
    expect(t.state()).toMatchObject({ screen: "welcome", decoding: false });
    expect(t.cancel).toHaveBeenCalled();
    t.event(meta()); // a late event changes nothing
    expect(t.state().screen).toBe("welcome");
  });

  it("signing in again clears the notice", async () => {
    let first = true;
    const t = setup({
      "me:get": () => {
        if (first) {
          first = false;
          return expired();
        }
        return ME;
      },
      "auth:dev": () => ({}),
    });
    await t.app.init();
    expect(t.state().notice).toBe(SESSION_ENDED_NOTICE);
    t.app.store.setState({ resumeSkipped: true });
    await t.app.signIn("a@example.com", false);
    expect(t.state().notice).toBeNull();
  });
});

describe("tracker delete with undo", () => {
  const items = [summary({ id: "a" }), summary({ id: "b" }), summary({ id: "c" })];
  const list = { "decodes:list": () => ({ items, nextCursor: null }) };
  const ids = (t: ReturnType<typeof setup>) => t.state().tracker.items.map((i) => i.id);
  const deletes = (t: ReturnType<typeof setup>) =>
    t.calls.filter((c) => c.type === "decodes:delete").map((c) => (c as { id: string }).id);

  async function opened(extra: Parameters<typeof setup>[0] = {}) {
    vi.useFakeTimers();
    const t = setup({ ...list, "decodes:delete": () => null, ...extra });
    await t.app.init();
    await t.app.loadTracker();
    return t;
  }
  afterEach(() => vi.useRealTimers());

  it("removes the row at once and sends nothing until the 5 s are up", async () => {
    const t = await opened();
    await t.app.deleteItem("b");
    expect(ids(t)).toEqual(["a", "c"]);
    expect(t.state().pendingDelete?.item.id).toBe("b");
    await vi.advanceTimersByTimeAsync(UNDO_MS - 1);
    expect(deletes(t)).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(deletes(t)).toEqual(["b"]); // expiry sends exactly one DELETE
    expect(ids(t)).toEqual(["a", "c"]);
    expect(t.state().pendingDelete).toBeNull();
    expect(await t.local.get(PENDING_DELETE_KEY)).toBeUndefined();
  });

  it("Undo restores the row where it was and cancels the request entirely", async () => {
    const t = await opened();
    await t.app.deleteItem("b");
    t.app.undoDelete();
    expect(ids(t)).toEqual(["a", "b", "c"]);
    expect(t.state().pendingDelete).toBeNull();
    await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
    expect(deletes(t)).toEqual([]);
    expect(await t.local.get(PENDING_DELETE_KEY)).toBeUndefined();
  });

  it("a row that was applied (or later) gets the same undo, with no extra confirm", async () => {
    const t = setup({
      "decodes:list": () => ({
        items: [summary({ id: "a", status: "interviewing" })],
        nextCursor: null,
      }),
      "decodes:delete": () => null,
    });
    vi.useFakeTimers();
    await t.app.init();
    await t.app.loadTracker();
    await t.app.deleteItem("a");
    expect(t.state().pendingDelete?.item.status).toBe("interviewing");
    t.app.undoDelete();
    expect(ids(t)).toEqual(["a"]);
    expect(deletes(t)).toEqual([]);
  });

  it("a second delete sends the first one now and takes over the toast", async () => {
    const t = await opened();
    await t.app.deleteItem("a");
    await vi.advanceTimersByTimeAsync(2000);
    await t.app.deleteItem("c");
    await vi.advanceTimersByTimeAsync(0);
    expect(deletes(t)).toEqual(["a"]);
    expect(t.state().pendingDelete?.item.id).toBe("c");
    expect(ids(t)).toEqual(["b"]);
    // The first timer must not cut the second window short.
    await vi.advanceTimersByTimeAsync(UNDO_MS - 1);
    expect(deletes(t)).toEqual(["a"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(deletes(t)).toEqual(["a", "c"]);
  });

  it("closing the panel (flush) sends the waiting DELETE once, and the timer does not send it again", async () => {
    const t = await opened();
    await t.app.deleteItem("b");
    void t.app.flushDelete();
    await vi.advanceTimersByTimeAsync(0);
    expect(deletes(t)).toEqual(["b"]);
    await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
    expect(deletes(t)).toEqual(["b"]);
    void t.app.flushDelete(); // nothing waiting
    await vi.advanceTimersByTimeAsync(0);
    expect(deletes(t)).toEqual(["b"]);
  });

  it("a panel that closed before its message went out finishes the delete on the next open", async () => {
    const t = await opened({ "decodes:delete": net });
    await t.app.deleteItem("b");
    void t.app.flushDelete();
    await vi.advanceTimersByTimeAsync(0);
    expect(await t.local.get(PENDING_DELETE_KEY)).toEqual({ u1: ["b"] });
    // Next open, connection is back.
    const again = setup({ ...list, "decodes:delete": () => null });
    await again.local.set(PENDING_DELETE_KEY, { u1: ["b"], other: ["z"] });
    await again.app.init();
    await vi.advanceTimersByTimeAsync(0);
    expect(deletes(again)).toEqual(["b"]);
    // Only this user’s id was sent and cleared; another user’s id is untouched.
    expect(deletes(again)).not.toContain("z");
    expect(await again.local.get(PENDING_DELETE_KEY)).toEqual({ other: ["z"] });
  });

  it("a list reload during the window does not bring the row back", async () => {
    const t = await opened();
    await t.app.deleteItem("b");
    await t.app.loadTracker({ stage: "all" });
    expect(ids(t)).toEqual(["a", "c"]);
  });

  it("leaving the tracker sends the waiting DELETE (no toast over another screen)", async () => {
    const t = await opened();
    t.app.go("tracker");
    await t.app.deleteItem("b");
    t.app.go("settings");
    await vi.advanceTimersByTimeAsync(0);
    expect(deletes(t)).toEqual(["b"]);
    expect(t.state().pendingDelete).toBeNull();
  });

  it("a session that expires inside the window keeps the id on that user’s retry list", async () => {
    let dead = false;
    const t = await opened({ "followups:get": () => (dead ? expired() : []) });
    await t.app.deleteItem("b");
    dead = true;
    await t.app.loadFollowUps(); // 401 after a failed refresh
    expect(t.state().screen).toBe("welcome");
    expect(t.state().pendingDelete).toBeNull();
    await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
    expect(deletes(t)).toEqual([]); // not sent as the wrong (signed-out) user
    expect(await t.local.get(PENDING_DELETE_KEY)).toEqual({ u1: ["b"] });
  });

  it("signing out first sends the waiting DELETE", async () => {
    const t = await opened();
    await t.app.deleteItem("b");
    await t.app.signOut();
    expect(deletes(t)).toEqual(["b"]);
    expect(t.state().pendingDelete).toBeNull();
  });
});

describe("pending-delete list", () => {
  it("two overlapping writes do not clobber each other", async () => {
    const t = setup();
    await Promise.all([
      trackPendingDelete(t.local, "u1", "a", true),
      trackPendingDelete(t.local, "u1", "b", true),
      trackPendingDelete(t.local, "u2", "c", true),
      trackPendingDelete(t.local, "u1", "a", false),
    ]);
    expect(await pendingDeletesFor(t.local, "u1")).toEqual(["b"]);
    expect(await pendingDeletesFor(t.local, "u2")).toEqual(["c"]);
  });

  it("an old-format array is kept, never retried for anyone", async () => {
    const t = setup();
    await t.local.set(PENDING_DELETE_KEY, ["old"]);
    await trackPendingDelete(t.local, "u1", "a", true);
    expect(await pendingDeletesFor(t.local, "u1")).toEqual(["a"]);
    expect(await t.local.get(PENDING_DELETE_KEY)).toEqual({ "": ["old"], u1: ["a"] });
  });
});
