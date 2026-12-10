import { resumeHash, type TailorResult } from "@tlda/shared";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../src/lib/settings";
import { emptyView } from "../../src/state/decodeView";
import type { Message } from "../../src/lib/messages";
import { ME, JOB, setup, summary } from "./helpers";

const PASS_ME = {
  ...ME,
  user: { ...ME.user, plan: "pass" as const, passExpiresAt: "2027-02-05T00:00:00Z" },
  tailorUsage: { used: 2, limit: 15, period: "2026-12-07", resetsAt: "2026-12-08T00:00:00Z" },
};
const RESUME = {
  text: "Built things.",
  hash: await resumeHash("Built things."),
  fileName: null,
  updatedAt: "2026-12-07T10:00:00Z",
  title: null,
  yearsExperience: null,
  skills: [],
};
const bullets = (...rows: [string, string][]): TailorResult => ({
  kind: "bullets",
  bullets: rows.map(([original, rewritten]) => ({ original, rewritten, highlights: [] })),
});
const apiError = (code: string, resetsAt?: string) =>
  Object.assign(new Error(code), { code, resetsAt });

type Tailor = Extract<Message, { type: "tailor:run" }>;

function ready(handlers: Parameters<typeof setup>[0] = {}, over: Record<string, unknown> = {}) {
  const t = setup({ "me:get": () => PASS_ME, ...handlers });
  t.app.store.setState({
    ready: true,
    screen: "results",
    me: PASS_ME,
    resume: RESUME,
    decode: { ...emptyView(JOB, true), id: "d1", done: true },
    ...over,
  });
  const runs = () => t.calls.filter((c): c is Tailor => c.type === "tailor:run");
  return { ...t, runs };
}

describe("openTailor", () => {
  it("free users go to the Pass screen, not the tailor call", async () => {
    const t = ready({}, { me: ME });
    await t.app.openTailor();
    expect(t.state()).toMatchObject({ screen: "pass", gate: { from: "upsell" } });
    expect(t.runs()).toHaveLength(0);
  });

  it("no saved resume routes to the resume step", async () => {
    const t = ready({}, { resume: null });
    await t.app.openTailor();
    expect(t.state()).toMatchObject({ screen: "resume", resumeUi: { fromSettings: true } });
    expect(t.runs()).toHaveLength(0);
  });

  it("the example decode never tailors", async () => {
    const t = ready({}, { decode: { ...emptyView(JOB, true), id: "d1", example: true } });
    await t.app.openTailor();
    expect(t.state().screen).toBe("results");
  });

  it("asks for the saved result first: regenerate false, with the resume text and hash", async () => {
    const saved = bullets(["a", "A"]);
    const t = ready({ "tailor:run": () => saved });
    await t.app.openTailor();
    expect(t.state().screen).toBe("tailor");
    expect(t.runs()).toEqual([
      {
        type: "tailor:run",
        decodeId: "d1",
        req: {
          kind: "bullets",
          tone: "direct",
          resume: { text: RESUME.text, hash: RESUME.hash },
          regenerate: false,
        },
      },
    ]);
    expect(t.state().tailor.entries["bullets:direct"]).toMatchObject({
      result: saved,
      loading: false,
      error: null,
    });
  });

  it("re-opening the same decode keeps its results and makes no second call", async () => {
    const t = ready({ "tailor:run": () => bullets(["a", "A"]) });
    await t.app.openTailor();
    t.app.back();
    await t.app.openTailor();
    expect(t.runs()).toHaveLength(1);
  });

  it("a different decode starts clean", async () => {
    const t = ready({ "tailor:run": () => bullets(["a", "A"]) });
    await t.app.openTailor();
    t.app.store.setState({ decode: { ...emptyView(JOB, true), id: "d2" } });
    await t.app.openTailor();
    expect(t.runs().map((r) => r.decodeId)).toEqual(["d1", "d2"]);
  });
});

describe("kinds, tones and regenerate", () => {
  it("a new kind or tone loads its own entry", async () => {
    const t = ready({
      "tailor:run": (m) => {
        const k = (m as Tailor).req.kind;
        return k === "bullets"
          ? bullets(["a", "A"])
          : k === "cover_letter"
            ? { kind: "cover_letter", letter: "Dear team" }
            : { kind: "interview_qs", questions: [{ question: "Q", why: "W" }] };
      },
    });
    await t.app.openTailor();
    t.app.setTailorKind("cover_letter");
    await vi.waitFor(() =>
      expect(t.state().tailor.entries["cover_letter:direct"]?.result).toBeTruthy(),
    );
    t.app.setTailorTone("warm");
    await vi.waitFor(() =>
      expect(t.state().tailor.entries["cover_letter:warm"]?.result).toBeTruthy(),
    );
    expect(t.runs().map((r) => `${r.req.kind}:${r.req.tone}`)).toEqual([
      "bullets:direct",
      "cover_letter:direct",
      "cover_letter:warm",
    ]);
    expect(Object.keys(t.state().tailor.entries).sort()).toEqual([
      "bullets:direct",
      "cover_letter:direct",
      "cover_letter:warm",
    ]);
  });

  it("regenerate sends regenerate true and refreshes the day's tailor count", async () => {
    let n = 0;
    const t = ready({ "tailor:run": () => bullets(["a", `A${++n}`]) });
    await t.app.openTailor();
    const meCalls = () => t.calls.filter((c) => c.type === "me:get").length;
    const before = meCalls();
    await t.app.loadTailor({ regenerate: true });
    expect(t.runs()[1]!.req.regenerate).toBe(true);
    expect(t.state().tailor.entries["bullets:direct"]!.result).toEqual(bullets(["a", "A2"]));
    expect(meCalls()).toBeGreaterThan(before);
  });

  it("per-card regenerate replaces only that card", async () => {
    let call = 0;
    const t = ready({
      "tailor:run": () =>
        call++ === 0 ? bullets(["a", "A"], ["b", "B"]) : bullets(["b", "B2"], ["a", "A2"]),
    });
    await t.app.openTailor();
    await t.app.loadTailor({ regenerate: true, index: 1 });
    expect(t.state().tailor.entries["bullets:direct"]!.result).toEqual(
      bullets(["a", "A"], ["b", "B2"]),
    );
  });

  it("per-card regenerate with nothing for that card keeps the set and says so", async () => {
    let call = 0;
    const t = ready({
      "tailor:run": () => (call++ === 0 ? bullets(["a", "A"], ["b", "B"]) : bullets()),
    });
    await t.app.openTailor();
    await t.app.loadTailor({ regenerate: true, index: 0 });
    const e = t.state().tailor.entries["bullets:direct"]!;
    expect(e.result).toEqual(bullets(["a", "A"], ["b", "B"]));
    expect(e.error).toMatchObject({ kind: "failed" });
  });

  it("a regenerated cover letter drops the user's edits", async () => {
    const t = ready({
      "tailor:run": (m) => ({
        kind: "cover_letter",
        letter: (m as Tailor).req.regenerate ? "new" : "old",
      }),
    });
    await t.app.openTailor();
    t.app.setTailorKind("cover_letter");
    await vi.waitFor(() =>
      expect(t.state().tailor.entries["cover_letter:direct"]?.result).toBeTruthy(),
    );
    t.app.setLetterDraft("my edit");
    expect(t.state().tailor.drafts["cover_letter:direct"]).toBe("my edit");
    await t.app.loadTailor({ regenerate: true });
    expect(t.state().tailor.drafts).toEqual({});
  });

  it("an empty bullet list is a result, not an error", async () => {
    const t = ready({ "tailor:run": () => bullets() });
    await t.app.openTailor();
    expect(t.state().tailor.entries["bullets:direct"]).toMatchObject({
      result: { kind: "bullets", bullets: [] },
      error: null,
    });
  });
});

describe("tailor errors", () => {
  const fail = async (code: string, resetsAt?: string) => {
    const t = ready({
      "tailor:run": () => {
        throw apiError(code, resetsAt);
      },
    });
    await t.app.openTailor();
    return t;
  };

  it("plan_required goes to screen 8 with the tailoring headline", async () => {
    const t = await fail("plan_required");
    expect(t.state()).toMatchObject({ screen: "pass", gate: { headline: "tailor" } });
  });

  it("quota_exceeded stays on screen 7 with the reset time", async () => {
    const t = await fail("quota_exceeded", "2026-12-08T00:00:00Z");
    expect(t.state().screen).toBe("tailor");
    expect(t.state().tailor.entries["bullets:direct"]!.error).toEqual({
      kind: "quota",
      resetsAt: "2026-12-08T00:00:00Z",
    });
  });

  it("duplicate is a gentle busy state; Check again asks for the saved result", async () => {
    let busy = true;
    const t = ready({
      "tailor:run": () => {
        if (busy) throw apiError("duplicate");
        return bullets(["a", "A"]);
      },
    });
    await t.app.openTailor();
    expect(t.state().tailor.entries["bullets:direct"]!.error).toEqual({ kind: "busy" });
    expect(t.state().banner).toBeNull();
    busy = false;
    await t.app.loadTailor();
    expect(t.state().tailor.entries["bullets:direct"]).toMatchObject({ error: null });
    expect(t.runs().every((r) => r.req.regenerate === false)).toBe(true);
  });

  it.each([
    ["model_error", "failed"],
    ["account_flagged", "failed"],
    ["not_found", "failed"],
  ])("%s shows %s on screen 7", async (code, kind) => {
    const t = await fail(code);
    expect(t.state().screen).toBe("tailor");
    expect(t.state().tailor.entries["bullets:direct"]!.error).toMatchObject({ kind });
  });

  it("unauthorized signs out", async () => {
    const t = await fail("unauthorized");
    expect(t.state().screen).toBe("welcome");
    expect(t.state().tailor.decodeId).toBeNull();
  });

  it("a failed regenerate keeps the result that was already there", async () => {
    let n = 0;
    const t = ready({
      "tailor:run": () => {
        if (n++ === 0) return bullets(["a", "A"]);
        throw apiError("model_error");
      },
    });
    await t.app.openTailor();
    await t.app.loadTailor({ regenerate: true });
    expect(t.state().tailor.entries["bullets:direct"]).toMatchObject({
      result: bullets(["a", "A"]),
      error: { kind: "failed" },
      regenerating: null,
    });
  });
});

describe("resume errors", () => {
  it("sends a hash recomputed from the stored text, not the stored hash", async () => {
    const t = ready(
      { "tailor:run": () => bullets() },
      { resume: { ...RESUME, hash: "b".repeat(64) } },
    );
    await t.app.openTailor();
    expect(t.runs()[0]!.req.resume.hash).toBe(await resumeHash(RESUME.text));
  });

  it("400 invalid_request is a resume problem; 413 means too long", async () => {
    for (const [status, kind] of [
      [400, "resume"],
      [413, "resume_long"],
    ] as const) {
      const t = ready({
        "tailor:run": () => {
          throw Object.assign(new Error("x"), { code: "invalid_request", status });
        },
      });
      await t.app.openTailor();
      expect(t.state().tailor.entries["bullets:direct"]!.error).toEqual({ kind });
    }
  });

  it("a resume over the limit never reaches the API", async () => {
    const t = ready({}, { resume: { ...RESUME, text: "x".repeat(8001) } });
    await t.app.openTailor();
    expect(t.runs()).toHaveLength(0);
    expect(t.state().tailor.entries["bullets:direct"]!.error).toEqual({ kind: "resume_long" });
  });
});

describe("copy → Applied? toast", () => {
  it("shows the toast for a saved job and Yes records copy_toast", async () => {
    const t = ready({
      "tailor:run": () => bullets(["a", "A"]),
      "status:set": () => summary({ status: "applied" }),
    });
    await t.app.openTailor();
    t.app.tailorCopied();
    expect(t.state().tailor.toast).toBe(true);
    await t.app.confirmTailorApplied();
    expect(t.calls.find((c) => c.type === "status:set")).toMatchObject({
      decodeId: "d1",
      req: { status: "applied", via: "copy_toast" },
    });
    t.app.dismissTailorToast();
    expect(t.state().tailor.toast).toBe(false);
  });

  it("stays quiet when the job is already applied, is an example, or Settings turned it off", () => {
    const applied = ready({}, { decode: { ...emptyView(JOB, true), id: "d1", status: "applied" } });
    applied.app.tailorCopied();
    expect(applied.state().tailor.toast).toBe(false);

    const off = ready({}, { settings: { ...DEFAULT_SETTINGS, askApplied: false } });
    off.app.tailorCopied();
    expect(off.state().tailor.toast).toBe(false);

    const example = ready({}, { decode: { ...emptyView(JOB, true), id: "d1", example: true } });
    example.app.tailorCopied();
    expect(example.state().tailor.toast).toBe(false);
  });
});
