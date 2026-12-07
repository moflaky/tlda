import { describe, expect, it } from "vitest";
import { answerToRequest, snoozeFollowUp, withoutSnoozed } from "../../src/state/followups";
import { filterQuery, groupRows, matchesFilter, TRACKER_FILTERS } from "../../src/state/tracker";
import { listQueryString } from "../../src/lib/messages";
import { followUp, setup, summary, JOB } from "./helpers";
import { memoryKv } from "../../src/lib/kv";

const NOW = new Date("2026-12-07T12:00:00Z");

describe("tracker filters", () => {
  it("maps each chip to its query", () => {
    expect(TRACKER_FILTERS.map((f) => [f, filterQuery(f)])).toEqual([
      ["all", {}],
      ["applied", { status: "applied" }],
      ["interviewing", { status: "interviewing" }],
      ["waiting", { status: "applied" }],
      ["saved", { status: "saved" }],
      ["ghost", { ghost: "high" }],
      ["fit", { minScore: 70 }],
    ]);
  });

  it("builds the query string, leaving out empty values", () => {
    expect(listQueryString({})).toBe("");
    expect(listQueryString({ q: " acme ", status: "applied", minScore: 0, cursor: "c1" })).toBe(
      "q=acme&status=applied&minScore=0&cursor=c1",
    );
  });

  it("Waiting keeps only applied jobs with no update for a week", () => {
    const old = summary({ status: "applied", statusUpdatedAt: "2026-11-25T00:00:00Z" });
    const fresh = summary({ status: "applied", statusUpdatedAt: "2026-12-06T00:00:00Z" });
    expect(matchesFilter("waiting", old, NOW)).toBe(true);
    expect(matchesFilter("waiting", fresh, NOW)).toBe(false);
    expect(matchesFilter("applied", fresh, NOW)).toBe(true);
  });

  it("groups 'Needs an update' first, then by day", () => {
    const items = [
      summary({ id: "a", statusUpdatedAt: "2026-12-07T09:00:00Z" }),
      summary({ id: "b", statusUpdatedAt: "2026-12-06T09:00:00Z" }),
      summary({ id: "c", statusUpdatedAt: "2026-12-06T08:00:00Z" }),
      summary({ id: "d", statusUpdatedAt: "2026-11-01T08:00:00Z" }),
    ];
    const groups = groupRows(items, new Set(["d"]), NOW);
    expect(groups.map((g) => [g.heading, g.items.map((i) => i.id)])).toEqual([
      ["Needs an update", ["d"]],
      ["Today", ["a"]],
      ["Yesterday", ["b", "c"]],
    ]);
  });
});

describe("tracker store", () => {
  const page = (ids: string[], nextCursor: string | null = null) => ({
    items: ids.map((id) => summary({ id })),
    nextCursor,
  });

  it("loads, filters, searches and pages with the right query", async () => {
    const queries: unknown[] = [];
    const t = setup({
      "decodes:list": (m) => {
        const q = (m as { query: { cursor?: string } }).query;
        queries.push(q);
        return q.cursor ? page(["c"]) : page(["a", "b"], "cur1");
      },
    });
    await t.app.init();
    await t.app.openTracker();
    expect(t.state().screen).toBe("tracker");
    expect(t.state().tracker.items.map((i) => i.id)).toEqual(["a", "b"]);
    await t.app.loadMore();
    expect(t.state().tracker.items.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(t.state().tracker.nextCursor).toBeNull();
    await t.app.loadTracker({ filter: "fit" });
    await t.app.loadTracker({ q: "acme" });
    expect(queries).toEqual([
      {},
      { cursor: "cur1" },
      { minScore: 70 },
      { minScore: 70, q: "acme" },
    ]);
  });

  it("shows loading, then empty / no results", async () => {
    const t = setup();
    await t.app.init();
    const p = t.app.loadTracker();
    expect(t.state().tracker.loading).toBe(true);
    await p;
    expect(t.state()).toMatchObject({ tracker: { loading: false, loaded: true, items: [] } });
  });

  it("surfaces a load failure inline", async () => {
    const t = setup({
      "decodes:list": () => {
        throw Object.assign(new Error("down"), { code: "service_paused" });
      },
    });
    await t.app.init();
    await t.app.loadTracker();
    expect(t.state().tracker.error).toBe("down");
    expect(t.state().tracker.loaded).toBe(true);
  });

  it("a status change on a row updates it and refreshes follow-ups", async () => {
    const t = setup({
      "decodes:list": () => page(["a"]),
      "status:set": () => summary({ id: "a", status: "interviewing" }),
    });
    await t.app.init();
    await t.app.loadTracker();
    await t.app.setItemStatus("a", "interviewing");
    expect(t.state().tracker.items[0]!.status).toBe("interviewing");
    expect(t.calls.filter((c) => c.type === "followups:get").length).toBeGreaterThan(1);
  });
});

describe("follow-up answers", () => {
  it("maps card answers to status requests (contract with the tracker API)", () => {
    expect(answerToRequest("interviewing")).toEqual({
      status: "interviewing",
      via: "followup_card",
    });
    expect(answerToRequest("rejected")).toEqual({ status: "rejected", via: "followup_card" });
    expect(answerToRequest("nothing")).toEqual({ status: "applied", via: "followup_card" });
  });

  it("answering posts the status; the card leaves after its thanks moment", async () => {
    const f = followUp();
    const t = setup({
      "followups:get": () => [f],
      "status:set": () => summary({ status: "interviewing" }),
    });
    await t.app.init();
    expect(t.state().followUps).toEqual([f]);
    await t.app.answerFollowUp(f, "interviewing");
    expect(t.calls.find((c) => c.type === "status:set")).toEqual({
      type: "status:set",
      decodeId: "d1",
      req: { status: "interviewing", via: "followup_card" },
    });
    expect(t.state().followUps).toEqual([f]); // stays for its "Thanks" moment
    t.app.followUpThanksDone("d1");
    expect(t.state().followUps).toEqual([]);
  });

  it("'Nothing yet' keeps the card until its thanks moment ends", async () => {
    const f = followUp();
    const t = setup({
      "followups:get": () => [f],
      "status:set": () => summary({ status: "applied" }),
    });
    await t.app.init();
    await t.app.answerFollowUp(f, "nothing");
    expect(t.calls.find((c) => c.type === "status:set")).toMatchObject({
      req: { status: "applied", via: "followup_card" },
    });
    expect(t.state().followUps).toHaveLength(1);
    t.app.followUpThanksDone("d1");
    expect(t.state().followUps).toEqual([]);
  });

  it("refreshes the badge after a status change (via the worker)", async () => {
    const t = setup({ "status:set": () => summary({ status: "applied" }) });
    await t.app.init();
    t.app.store.setState({
      decode: { ...(await import("../../src/state/decodeView")).emptyView(JOB, false), id: "d1" },
    });
    await t.app.setStatus("applied");
    expect(t.state().decode!.status).toBe("applied");
    expect(t.calls.some((c) => c.type === "status:set")).toBe(true);
  });

  it("snooze hides a card for 3 days", async () => {
    const kv = memoryKv();
    await snoozeFollowUp(kv, "d1", NOW);
    const list = [followUp(), followUp({ decodeId: "d2" })];
    expect(
      (await withoutSnoozed(kv, list, new Date("2026-12-09T00:00:00Z"))).map((f) => f.decodeId),
    ).toEqual(["d2"]);
    expect((await withoutSnoozed(kv, list, new Date("2026-12-11T00:00:00Z"))).length).toBe(2);
  });
});
