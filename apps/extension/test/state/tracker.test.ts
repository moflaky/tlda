import { describe, expect, it } from "vitest";
import { answerToRequest, snoozeFollowUp, withoutSnoozed } from "../../src/state/followups";
import {
  countStages,
  filterQuery,
  groupRows,
  hasFilters,
  matchesFilters,
  rowDate,
  rowSignal,
  shiftCounts,
  STAGES,
  toggleExtra,
  withStage,
} from "../../src/state/tracker";
import { listQueryString } from "../../src/lib/messages";
import { followUp, setup, summary, JOB } from "./helpers";
import { memoryKv } from "../../src/lib/kv";

const NOW = new Date("2026-12-07T12:00:00Z");

describe("tracker filters", () => {
  it("maps the stage and each extra filter to its query", () => {
    expect(STAGES.map((st) => [st, filterQuery(st, [])])).toEqual([
      ["all", {}],
      ["saved", { status: "saved" }],
      ["applied", { status: "applied" }],
      ["interviewing", { status: "interviewing" }],
    ]);
    expect(filterQuery("all", ["waiting"])).toEqual({ status: "applied" });
    expect(filterQuery("all", ["ghost"])).toEqual({ ghost: "high" });
    expect(filterQuery("saved", ["fit", "ghost"])).toEqual({
      status: "saved",
      ghost: "high",
      minScore: 70,
    });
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
    expect(matchesFilters(["waiting"], old, NOW)).toBe(true);
    expect(matchesFilters(["waiting"], fresh, NOW)).toBe(false);
    expect(matchesFilters([], fresh, NOW)).toBe(true);
    expect(matchesFilters(["fit", "ghost"], fresh, NOW)).toBe(true);
  });

  it("Waiting moves the stage to Applied; another stage drops Waiting", () => {
    const none = { stage: "all", extras: [], q: "" } as const;
    const waiting = toggleExtra(none, "waiting");
    expect(waiting).toMatchObject({ stage: "applied", extras: ["waiting"] });
    expect(withStage(waiting, "applied").extras).toEqual(["waiting"]);
    expect(withStage(waiting, "saved")).toMatchObject({ stage: "saved", extras: [] });
    expect(toggleExtra(waiting, "waiting").extras).toEqual([]);
    expect(toggleExtra(toggleExtra(none, "fit"), "ghost").extras).toEqual(["fit", "ghost"]);
  });

  it("knows when anything is filtered", () => {
    expect(hasFilters({ stage: "all", extras: [], q: "  " })).toBe(false);
    expect(hasFilters({ stage: "saved", extras: [], q: "" })).toBe(true);
    expect(hasFilters({ stage: "all", extras: ["fit"], q: "" })).toBe(true);
    expect(hasFilters({ stage: "all", extras: [], q: "acme" })).toBe(true);
  });

  it("counts stages over everything, and shifts them on status change, delete and undo", () => {
    const counts = countStages([
      summary({ status: "saved" }),
      summary({ status: "applied" }),
      summary({ status: "applied" }),
      summary({ status: "offer" }),
      summary({ status: "interviewing" }),
    ]);
    expect(counts).toEqual({ all: 5, saved: 1, applied: 2, interviewing: 1 });
    expect(shiftCounts(counts, "applied", "interviewing")).toEqual({
      all: 5,
      saved: 1,
      applied: 1,
      interviewing: 2,
    });
    expect(shiftCounts(counts, "offer", null)).toEqual({ ...counts, all: 4 });
    expect(shiftCounts(counts, null, "saved")).toEqual({ ...counts, all: 6, saved: 2 });
  });

  it("each row shows at most one signal: the nudge beats ghost risk", () => {
    const high = summary({ ghostLevel: "high" });
    expect(rowSignal(high, true)).toMatchObject({ kind: "nudge", text: "Heard back?" });
    expect(rowSignal(high, false)).toMatchObject({
      kind: "ghost",
      text: "Ghost: high",
      label: "High ghost risk",
    });
    expect(rowSignal(summary({ ghostLevel: "medium" }), false)).toMatchObject({
      text: "Ghost: med",
      label: "Medium ghost risk",
    });
    expect(rowSignal(summary({ ghostLevel: "low" }), false)).toBeNull();
    expect(rowSignal(summary({ ghostLevel: "unknown" }), false)).toBeNull();
  });

  it("dates read Today or Dec 7", () => {
    expect(rowDate("2026-12-07T09:00:00Z", NOW)).toBe("Today");
    expect(rowDate("2026-12-05T09:00:00Z", NOW)).toBe("Dec 5");
    expect(rowDate("nope", NOW)).toBe("");
  });

  it("groups 'Needs an update' first, then This week, Last week and months", () => {
    const items = [
      summary({ id: "a", statusUpdatedAt: "2026-12-07T09:00:00Z" }),
      summary({ id: "b", statusUpdatedAt: "2026-12-06T09:00:00Z" }),
      summary({ id: "c", statusUpdatedAt: "2026-12-06T08:00:00Z" }),
      summary({ id: "d", statusUpdatedAt: "2026-11-01T08:00:00Z" }),
      summary({ id: "e", statusUpdatedAt: "2026-11-27T08:00:00Z" }),
      summary({ id: "f", statusUpdatedAt: "2026-11-20T08:00:00Z" }),
      summary({ id: "g", statusUpdatedAt: "2025-10-20T08:00:00Z" }),
    ];
    const groups = groupRows(items, new Set(["d"]), NOW);
    expect(groups.map((g) => [g.heading, g.items.map((i) => i.id)])).toEqual([
      ["Needs an update", ["d"]],
      ["This week", ["a", "b", "c"]],
      ["Last week", ["e"]],
      ["November", ["f"]],
      ["October 2025", ["g"]],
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
    await t.app.loadTracker({ extras: ["fit"] });
    await t.app.loadTracker({ stage: "saved", q: "acme" });
    expect(queries).toEqual([
      {}, // the list
      {}, // the pipeline counts
      { cursor: "cur1" }, // more of the list
      { cursor: "cur1" }, // more of the counts
      { minScore: 70 },
      { status: "saved", minScore: 70, q: "acme" }, // the fit filter stays on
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

describe("pipeline counts", () => {
  const items = [
    summary({ id: "a", status: "applied" }),
    summary({ id: "b", status: "applied" }),
    summary({ id: "c", status: "saved" }),
    summary({ id: "d", status: "offer" }),
  ];

  it("count the whole tracker (every page), not the filtered list", async () => {
    const t = setup({
      "decodes:list": (m) => {
        const q = (m as { query: { status?: string; cursor?: string } }).query;
        if (q.cursor) return { items: items.slice(3), nextCursor: null };
        if (q.status)
          return { items: items.filter((i) => i.status === q.status), nextCursor: null };
        return { items: items.slice(0, 3), nextCursor: "p2" };
      },
    });
    await t.app.init();
    await t.app.openTracker();
    await t.app.loadTracker({ stage: "applied" });
    expect(t.state().tracker.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(t.state().tracker.counts).toEqual({ all: 4, saved: 1, applied: 2, interviewing: 0 });
  });

  it("move on a status change, drop on delete, come back on undo", async () => {
    const t = setup({
      "decodes:list": () => ({ items, nextCursor: null }),
      "status:set": () => summary({ id: "c", status: "applied" }),
    });
    await t.app.init();
    await t.app.openTracker();
    expect(t.state().tracker.counts).toEqual({ all: 4, saved: 1, applied: 2, interviewing: 0 });
    await t.app.setItemStatus("c", "applied");
    expect(t.state().tracker.counts).toEqual({ all: 4, saved: 0, applied: 3, interviewing: 0 });
    await t.app.deleteItem("a");
    expect(t.state().tracker.counts).toEqual({ all: 3, saved: 0, applied: 2, interviewing: 0 });
    t.app.undoDelete();
    expect(t.state().tracker.counts).toEqual({ all: 4, saved: 0, applied: 3, interviewing: 0 });
  });

  it("a failed status change puts the numbers back", async () => {
    const t = setup({
      "decodes:list": () => ({ items, nextCursor: null }),
      "status:set": () => {
        throw Object.assign(new Error("down"), { code: "service_paused" });
      },
    });
    await t.app.init();
    await t.app.openTracker();
    await t.app.setItemStatus("c", "interviewing");
    expect(t.state().tracker.items.find((i) => i.id === "c")!.status).toBe("saved");
    expect(t.state().tracker.counts).toEqual({ all: 4, saved: 1, applied: 2, interviewing: 0 });
  });
});

describe("open job post", () => {
  it("opens the decode's own URL in a tab, and only http(s)", async () => {
    let url = "https://boards.greenhouse.io/acme/jobs/1";
    const t = setup({ "decodes:get": () => ({ jobUrl: url }) });
    await t.app.init();
    await t.app.openJobPost("d1");
    expect(t.opened).toEqual(["https://boards.greenhouse.io/acme/jobs/1"]);
    url = "javascript:alert(1)";
    await t.app.openJobPost("d1");
    expect(t.opened).toHaveLength(1);
  });
});
