import { describe, expect, it } from "vitest";
import { emptyView } from "../../src/state/decodeView";
import { JOB, setup, summary } from "./helpers";

const fail = () => {
  throw Object.assign(new Error("Couldn't reach tl;da. Check your connection."), { code: "network" });
};
/** A handler that stays pending until `release` is called, so the optimistic state can be observed. */
function gate<T>(result: () => T) {
  let release!: () => void;
  const wait = new Promise<void>((r) => (release = r));
  return { handler: async () => (await wait, result()), release };
}
const ids = (t: ReturnType<typeof setup>) => t.state().tracker.items.map((i) => i.id);

describe("optimistic: I applied (results)", () => {
  async function open(handlers: Parameters<typeof setup>[0]) {
    const t = setup({ "decodes:list": () => ({ items: [summary({ id: "d1" })], nextCursor: null }), ...handlers });
    await t.app.init();
    await t.app.loadTracker();
    t.app.store.setState({ decode: { ...emptyView(JOB, true), id: "d1", done: true } });
    return t;
  }

  it("shows applied at once, before the server answers, then keeps the server's answer", async () => {
    const g = gate(() => summary({ id: "d1", status: "applied", statusUpdatedAt: "2026-12-07T12:00:05Z" }));
    const t = await open({ "status:set": g.handler });
    const p = t.app.setStatus("applied");
    expect(t.state().decode?.status).toBe("applied");
    expect(t.state().tracker.items[0]?.status).toBe("applied");
    g.release();
    await p;
    expect(t.state().decode).toMatchObject({ status: "applied", statusUpdatedAt: "2026-12-07T12:00:05Z" });
    expect(t.state().statusError).toBeNull();
  });

  it("rolls back and shows the error when the request fails", async () => {
    const t = await open({ "status:set": fail });
    await t.app.setStatus("applied");
    expect(t.state().decode).toMatchObject({ status: "saved", statusUpdatedAt: null });
    expect(t.state().tracker.items[0]).toMatchObject({ status: "saved", statusUpdatedAt: "2026-12-07T10:00:00Z" });
    expect(t.state().statusError).toMatch(/connection/);
  });

  it("a failed tap does not undo a newer one", async () => {
    const t = await open({ "status:set": fail });
    // A newer value lands (the server's answer to another tap) while the failing call is in flight.
    const p = t.app.setStatus("applied");
    t.app.store.setState((s) => ({ decode: { ...s.decode!, status: "interviewing", statusUpdatedAt: "2026-12-07T12:01:00Z" } }));
    await p;
    expect(t.state().decode?.status).toBe("interviewing");
  });
});

describe("optimistic: tracker row status and delete", () => {
  const two = { "decodes:list": () => ({ items: [summary({ id: "a" }), summary({ id: "b" }), summary({ id: "c" })], nextCursor: null }) };

  it("row status updates at once and rolls back on failure", async () => {
    const t = setup({ ...two, "status:set": fail });
    await t.app.init();
    await t.app.loadTracker();
    const p = t.app.setItemStatus("b", "applied");
    expect(t.state().tracker.items.find((i) => i.id === "b")?.status).toBe("applied");
    await p;
    expect(t.state().tracker.items.find((i) => i.id === "b")?.status).toBe("saved");
    expect(t.state().tracker.error).toMatch(/connection/);
  });

  it("delete removes the row before the server answers and keeps it gone on success", async () => {
    const g = gate(() => null);
    const t = setup({ ...two, "decodes:delete": g.handler });
    await t.app.init();
    await t.app.loadTracker();
    const p = t.app.deleteItem("b");
    expect(ids(t)).toEqual(["a", "c"]);
    g.release();
    await p;
    expect(ids(t)).toEqual(["a", "c"]);
    expect(t.calls.filter((c) => c.type === "decodes:delete")).toEqual([{ type: "decodes:delete", id: "b" }]);
    expect(t.state().tracker.error).toBeNull();
  });

  it("delete puts the row back in its place and says why when the request fails", async () => {
    const t = setup({ ...two, "decodes:delete": fail });
    await t.app.init();
    await t.app.loadTracker();
    await t.app.deleteItem("b");
    expect(ids(t)).toEqual(["a", "b", "c"]);
    expect(t.state().tracker.error).toMatch(/connection/);
  });

  it("a failed delete restores into a list that changed meanwhile", async () => {
    const g = gate(() => {
      throw Object.assign(new Error("nope"), { code: "network" });
    });
    const t = setup({ ...two, "decodes:delete": g.handler });
    await t.app.init();
    await t.app.loadTracker();
    const p = t.app.deleteItem("c");
    t.app.store.setState((s) => ({ tracker: { ...s.tracker, items: s.tracker.items.filter((i) => i.id !== "a") } }));
    g.release();
    await p;
    expect(ids(t)).toEqual(["b", "c"]);
  });

  it("an unknown id is ignored without a request", async () => {
    const t = setup(two);
    await t.app.init();
    await t.app.loadTracker();
    await t.app.deleteItem("zzz");
    expect(t.calls.some((c) => c.type === "decodes:delete")).toBe(false);
  });
});
