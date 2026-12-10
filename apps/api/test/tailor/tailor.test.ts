import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PLANS, TailorResultSchema, resumeHash, type TailorResult } from "@tlda/shared";
import { createApp } from "../../src/index";
import { setClock } from "../../src/lib/clock";
import { createTestDb, testEnv } from "../helpers/db";
import { mockAts } from "../careers/helpers";
import { RESUME_TEXT, T0, jobReq, mockModel, readEvents, resumeReq } from "../decode/helpers";
import { AuthResponseSchema } from "@tlda/shared";

let db: D1Database;
let dispose: () => Promise<void>;
beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());

const SENTINEL = "Zebra-sentinel-91";
const BULLETS: TailorResult = {
  kind: "bullets",
  bullets: [
    {
      original: "7 years building services in Go and TypeScript.",
      rewritten: "Built queue services for 7 years",
      highlights: ["queue"],
    },
    { original: "Backend engineer.", rewritten: "Cut latency by 62%", highlights: [] },
  ],
};
const LETTER: TailorResult = { kind: "cover_letter", letter: "Dear team,\n\nHello." };

function setup() {
  const base = mockModel();
  const tailorCalls: { model: string; system: string; user: string }[] = [];
  const reply = (data: unknown) =>
    new Response(
      JSON.stringify({
        content: [{ type: "text", text: JSON.stringify(data) }],
        usage: { input_tokens: 2000, output_tokens: 500 },
      }),
      { status: 200 },
    );
  const state: { next: unknown; delayMs: number } = { next: BULLETS, delayMs: 0 };
  const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { model: string; system: { text: string }[] };
    const system = body.system.map((b) => b.text).join(" ");
    if (system.includes("tailor their application")) {
      tailorCalls.push({ model: body.model, system, user: JSON.stringify(body) });
      if (state.delayMs) await new Promise((r) => setTimeout(r, state.delayMs));
      return reply(state.next);
    }
    return base.fetch(url, init);
  }) as unknown as typeof fetch;
  const app = createApp({ decode: { modelFetch: fetchFn, careersFetch: mockAts().fetch } });
  const request = (path: string, init: RequestInit = {}) =>
    app.request(`/v1${path}`, init, testEnv(db));
  const login = async (email: string, pass: boolean) =>
    AuthResponseSchema.parse(
      await (
        await request("/auth/dev", {
          method: "POST",
          body: JSON.stringify({ email, pass }),
          headers: { "content-type": "application/json" },
        })
      ).json(),
    ).accessToken;
  const post = (path: string, token: string, body: unknown) =>
    request(path, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    });
  async function decode(token: string): Promise<string> {
    const res = await post("/decode", token, { job: jobReq(), resume: await resumeReq() });
    const evs = await readEvents(res);
    const meta = evs[0]!;
    if (meta.event !== "meta") throw new Error("no meta");
    return meta.data.decodeId;
  }
  const tailor = async (token: string, id: string, over: Record<string, unknown> = {}) =>
    post(`/decodes/${id}/tailor`, token, {
      kind: "bullets",
      tone: "direct",
      resume: await resumeReq(RESUME_TEXT),
      ...over,
    });
  return { tailorCalls, state, login, decode, tailor, post, request };
}

beforeEach(async () => {
  setClock(T0);
  for (const t of [
    "tailors",
    "decodes",
    "job_cache",
    "careers_checks",
    "company_boards",
    "job_sightings",
    "jobs",
    "usage",
    "rate_buckets",
    "spend",
    "refresh_tokens",
    "users",
  ])
    await db.prepare(`DELETE FROM ${t}`).run();
});
afterEach(() => {
  setClock();
  vi.restoreAllMocks();
});

const tailorUsage = async () =>
  (await db
    .prepare("SELECT COALESCE(SUM(count),0) AS n FROM usage WHERE kind='tailor'")
    .first<{ n: number }>())!.n;
const rows = async () =>
  (await db.prepare("SELECT COUNT(*) AS n FROM tailors").first<{ n: number }>())!.n;

describe("POST /v1/decodes/:id/tailor", () => {
  it("free plan: 403 plan_required, no model call", async () => {
    const s = setup();
    const token = await s.login("free@example.com", false);
    const id = await s.decode(token);
    const res = await s.tailor(token, id);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("plan_required");
    expect(s.tailorCalls).toHaveLength(0);
    expect(await rows()).toBe(0);
  });

  it("pass: generates with the premium model, saves, charges quota once", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    const res = await s.tailor(token, id);
    expect(res.status).toBe(200);
    const body = TailorResultSchema.parse(await res.json());
    expect(body.kind).toBe("bullets");
    expect(s.tailorCalls).toHaveLength(1);
    expect(s.tailorCalls[0]!.model).toBe("claude-sonnet-5-5");
    expect(s.tailorCalls[0]!.system).toContain("Tone: direct");
    expect(await rows()).toBe(1);
    expect(await tailorUsage()).toBe(1);
    const saved = await db
      .prepare("SELECT cost_micros, model FROM tailors")
      .first<{ cost_micros: number; model: string }>();
    expect(Number.isInteger(saved!.cost_micros)).toBe(true);
    expect(saved!.cost_micros).toBeGreaterThan(0);
    expect(saved!.model).toBe("claude-sonnet-5-5");
  });

  it("drops a bullet whose number is absent from the resume", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    const res = await s.tailor(token, id);
    const body = (await res.json()) as Extract<TailorResult, { kind: "bullets" }>;
    expect(body.bullets.map((b) => b.original)).toEqual([
      "7 years building services in Go and TypeScript.",
    ]); // "62%" is invented
    const saved = await db
      .prepare("SELECT output_json FROM tailors")
      .first<{ output_json: string }>();
    expect(saved!.output_json).not.toContain("62");
  });

  it("same kind + tone within 24 h returns the saved result: no model call, no quota", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    const first = await (await s.tailor(token, id)).json();
    const again = await s.tailor(token, id);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(first);
    expect(s.tailorCalls).toHaveLength(1);
    expect(await tailorUsage()).toBe(1);
    // a different tone or kind is a different result
    s.state.next = BULLETS;
    await s.tailor(token, id, { tone: "warm" });
    s.state.next = LETTER;
    await s.tailor(token, id, { kind: "cover_letter" });
    expect(s.tailorCalls).toHaveLength(3);
  });

  it("a saved result older than 24 h is regenerated", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    await s.tailor(token, id);
    setClock(new Date(Date.parse(T0) + 24 * 3600_000 + 1000));
    const fresh = await s.login("pass@example.com", true); // the access token expired meanwhile
    expect((await s.tailor(fresh, id)).status).toBe(200);
    expect(s.tailorCalls).toHaveLength(2);
  });

  it("regenerate: true forces a model call and charges quota", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    await s.tailor(token, id);
    const res = await s.tailor(token, id, { regenerate: true });
    expect(res.status).toBe(200);
    expect(s.tailorCalls).toHaveLength(2);
    expect(await tailorUsage()).toBe(2);
    expect(await rows()).toBe(2);
  });

  it("another user's decode is 404 and makes no model call", async () => {
    const s = setup();
    const owner = await s.login("owner@example.com", true);
    const other = await s.login("other@example.com", true);
    const id = await s.decode(owner);
    const res = await s.tailor(other, id);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("not_found");
    expect((await s.tailor(owner, "nope")).status).toBe(404);
    expect(s.tailorCalls).toHaveLength(0);
  });

  it("quota: the 16th tailor is the standard 402 with resetsAt and no model call", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    const limit = PLANS.pass.tailorsPerDay;
    const uid = (await db.prepare("SELECT id FROM users").first<{ id: string }>())!.id;
    await db
      .prepare(
        "INSERT INTO usage (user_id, kind, period, count, cost_micros) VALUES (?, 'tailor', ?, ?, 0)",
      )
      .bind(uid, T0.slice(0, 10), limit - 1)
      .run();
    expect((await s.tailor(token, id)).status).toBe(200); // the 15th
    expect(await tailorUsage()).toBe(limit);
    const res = await s.tailor(token, id, { regenerate: true });
    expect(res.status).toBe(402);
    const err = ((await res.json()) as { error: { code: string; resetsAt?: string } }).error;
    expect(err.code).toBe("quota_exceeded");
    expect(err.resetsAt).toBeTruthy();
    expect(s.tailorCalls).toHaveLength(1);
    // the saved result is still readable at quota
    expect((await s.tailor(token, id)).status).toBe(200);
  });

  it("rejects a resume whose hash does not match", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    const res = await s.tailor(token, id, {
      resume: { text: RESUME_TEXT, hash: await resumeHash("something else") },
    });
    expect(res.status).toBe(400);
    expect(s.tailorCalls).toHaveLength(0);
  });

  it("rejects a malformed request", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    expect((await s.tailor(token, id, { kind: "poem" })).status).toBe(400);
  });

  it("a model returning the wrong kind is a 502 model_error, no quota, nothing saved", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    s.state.next = LETTER;
    const res = await s.tailor(token, id, { kind: "bullets" });
    expect(res.status).toBe(502);
    expect(await tailorUsage()).toBe(0);
    expect(await rows()).toBe(0);
    expect(s.tailorCalls).toHaveLength(2); // first try + the client's one retry
  });

  it("never stores or logs the resume text", async () => {
    const s = setup();
    const spies = (["log", "warn", "error", "info"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    s.state.next = { nope: true }; // also exercise the failure log path
    await s.tailor(token, id);
    s.state.next = BULLETS;
    await s.tailor(token, id, { regenerate: true });
    expect(s.tailorCalls[0]!.user).toContain(SENTINEL); // it did reach the model...
    const logged = spies.flatMap((sp) => sp.mock.calls.map((c) => JSON.stringify(c))).join("\n");
    expect(logged).toContain("tailor_failed");
    expect(logged).toContain("tailor_bullets_dropped"); // the warn path ran too
    for (const frag of ["Backend engineer", "7 years building", "Built queue services"]) {
      expect(logged).not.toContain(frag);
    }
    expect(logged).not.toContain(SENTINEL);
    expect(logged).not.toContain(RESUME_TEXT);
    for (const t of ["tailors", "decodes", "usage", "spend", "job_cache"]) {
      const all = JSON.stringify((await db.prepare(`SELECT * FROM ${t}`).all()).results);
      expect(all, t).not.toContain(SENTINEL);
    }
  });

  it("stores offsets, not resume text, for bullets; the response still carries the originals", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    s.state.next = {
      kind: "bullets",
      bullets: [
        {
          original: "7 years  building services\nin Go and TypeScript.",
          rewritten: "Built for 7 years",
          highlights: ["built"],
        },
        { original: "Backend engineer.", rewritten: "Shipped for [N] teams", highlights: [] },
      ],
    };
    const body = (await (await s.tailor(token, id)).json()) as Extract<
      TailorResult,
      { kind: "bullets" }
    >;
    expect(body.bullets.map((b) => b.original)).toEqual([
      "7 years building services in Go and TypeScript.",
      "Backend engineer.",
    ]);
    const stored = (await db
      .prepare("SELECT output_json FROM tailors")
      .first<{ output_json: string }>())!.output_json;
    for (const frag of ["Backend engineer", "7 years building", "TypeScript", SENTINEL]) {
      expect(stored).not.toContain(frag);
    }
    expect(JSON.parse(stored).bullets[0]).toMatchObject({
      start: expect.any(Number),
      end: expect.any(Number),
    });
    expect(JSON.parse(stored).bullets[0]).not.toHaveProperty("original");
  });

  it("a cache hit rebuilds the same originals from the request's resume", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    s.state.next = {
      kind: "bullets",
      bullets: [
        { original: "Backend engineer.", rewritten: "Shipped for [N] teams", highlights: [] },
      ],
    };
    const first = await (await s.tailor(token, id)).json();
    const second = await (await s.tailor(token, id)).json();
    expect(second).toEqual(first);
    expect(s.tailorCalls).toHaveLength(1);
  });

  it("drops a bullet whose original is not a verbatim excerpt of the resume", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    s.state.next = {
      kind: "bullets",
      bullets: [
        { original: "Led the Mars colony", rewritten: "Led [N] people", highlights: [] },
        { original: "Backend engineer.", rewritten: "Backend engineer", highlights: [] },
      ],
    };
    const body = (await (await s.tailor(token, id)).json()) as Extract<
      TailorResult,
      { kind: "bullets" }
    >;
    expect(body.bullets.map((b) => b.original)).toEqual(["Backend engineer."]);
    const stored = JSON.parse(
      (await db.prepare("SELECT output_json FROM tailors").first<{ output_json: string }>())!
        .output_json,
    );
    expect(stored.bullets).toHaveLength(1);
  });

  it("a concurrent regenerate is rejected 409 and generates once", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    s.state.delayMs = 50;
    const [a, b] = await Promise.all([
      s.tailor(token, id, { regenerate: true }),
      s.tailor(token, id, { regenerate: true }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(s.tailorCalls).toHaveLength(1);
    expect(await tailorUsage()).toBe(1);
    // the claim is released: a later regenerate works
    s.state.delayMs = 0;
    expect((await s.tailor(token, id, { regenerate: true })).status).toBe(200);
  });

  it("a changed resume is a cache miss: new model call, originals from the new resume", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    s.state.next = {
      kind: "bullets",
      bullets: [
        { original: "Backend engineer.", rewritten: "Shipped for [N] teams", highlights: [] },
      ],
    };
    await s.tailor(token, id);
    const other = "Backend engineer. Plumber for 9 years.";
    s.state.next = {
      kind: "bullets",
      bullets: [
        { original: "Plumber for 9 years.", rewritten: "Plumbed for 9 years", highlights: [] },
      ],
    };
    const res = await s.tailor(token, id, { resume: await resumeReq(other) });
    expect(res.status).toBe(200);
    expect(s.tailorCalls).toHaveLength(2);
    const body = (await res.json()) as Extract<TailorResult, { kind: "bullets" }>;
    expect(body.bullets).toEqual([
      { original: "Plumber for 9 years.", rewritten: "Plumbed for 9 years", highlights: [] },
    ]);
    // each resume still hits its own saved result
    expect((await s.tailor(token, id, { resume: await resumeReq(other) })).status).toBe(200);
    expect(s.tailorCalls).toHaveLength(2);
    // non-bullet kinds are keyed by resume too
    s.state.next = LETTER;
    await s.tailor(token, id, { kind: "cover_letter" });
    await s.tailor(token, id, { kind: "cover_letter", resume: await resumeReq(other) });
    expect(s.tailorCalls).toHaveLength(4);
  });

  it("a flagged user gets 403 account_flagged and no model call", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    await db.prepare("UPDATE users SET flagged = 1").run();
    const res = await s.tailor(token, id);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("account_flagged");
    expect(s.tailorCalls).toHaveLength(0);
  });

  it("spend and usage cost equal the saved tailor's cost", async () => {
    const s = setup();
    const token = await s.login("pass@example.com", true);
    const id = await s.decode(token);
    const before = await db
      .prepare("SELECT COALESCE(SUM(paid_micros),0) AS n FROM spend")
      .first<{ n: number }>();
    const beforeUsage = await db
      .prepare("SELECT COALESCE(SUM(cost_micros),0) AS n FROM usage WHERE kind='tailor'")
      .first<{ n: number }>();
    expect(beforeUsage!.n).toBe(0);
    await s.tailor(token, id);
    const t = (await db
      .prepare("SELECT cost_micros FROM tailors")
      .first<{ cost_micros: number }>())!;
    const after = await db
      .prepare("SELECT COALESCE(SUM(paid_micros),0) AS n FROM spend")
      .first<{ n: number }>();
    const usage = await db
      .prepare("SELECT cost_micros FROM usage WHERE kind='tailor'")
      .first<{ cost_micros: number }>();
    expect(t.cost_micros).toBeGreaterThan(0);
    expect(after!.n - before!.n).toBe(t.cost_micros);
    expect(usage!.cost_micros).toBe(t.cost_micros);
  });
});
