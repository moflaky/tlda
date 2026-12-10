import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  CompanyStatsSchema,
  DecodeResultSchema,
  DecodeSummarySchema,
  FollowUpSchema,
  ApiErrorSchema,
  type ApplicationStatus,
  type GhostRisk,
} from "@tlda/shared";
import { z } from "zod";
import { markNoResponse } from "../../src/careers";
import { insertDecode } from "../../src/decode/store";
import { signAccessToken } from "../../src/auth/tokens";
import { setClock } from "../../src/lib/clock";
import { createTestDb, testEnv } from "../helpers/db";
import { ANALYSIS, MATCH, T0, jobReq, makeHarness } from "../decode/helpers";

const D = 86_400_000;
const at = (ms: number) => new Date(Date.parse(T0) + ms);
let db: D1Database;
let dispose: () => Promise<void>;
let h: ReturnType<typeof makeHarness>;

beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());
beforeEach(async () => {
  setClock(T0);
  await db.exec(
    `DELETE FROM status_events; DELETE FROM decodes; DELETE FROM careers_checks; DELETE FROM job_sightings;
     DELETE FROM jobs; DELETE FROM refresh_tokens; DELETE FROM users;`,
  );
  h = makeHarness(db);
});
afterEach(() => setClock());

const ghost = (computedAt = T0, level: GhostRisk["level"] = "low"): GhostRisk => ({
  level,
  points: 0,
  signals: [],
  careers: {
    status: "found_open",
    provider: "greenhouse",
    boardUrl: "https://boards.greenhouse.io/acme",
    matchedUrl: null,
    firstSeenOpenAt: T0,
    closedAt: null,
    checkedAt: T0,
  },
  computedAt,
});

let seq = 0;
async function seedDecode(
  userId: string,
  o: {
    id?: string;
    company?: string;
    title?: string;
    status?: ApplicationStatus;
    statusUpdatedAt?: string;
    shared?: boolean;
    appliedAt?: string;
    score?: number | null;
    level?: GhostRisk["level"];
    ghostAt?: string;
    jobHash?: string;
    createdAt?: string;
  } = {},
): Promise<string> {
  seq++;
  const id = o.id ?? `01DEC${String(seq).padStart(21, "0")}`;
  const company = o.company ?? "Acme, Inc.";
  const job = { ...jobReq({ company, title: o.title ?? `Engineer ${seq}` }) };
  const created = new Date(o.createdAt ?? T0);
  await insertDecode(db, {
    id,
    userId,
    plan: "free",
    jobHash: o.jobHash ?? `hash${seq}`,
    companyKey: company
      .toLowerCase()
      .replace(/[^a-z ]/g, "")
      .replace(/ inc$/, "")
      .trim(),
    job,
    analysis: ANALYSIS,
    ghost: ghost(o.ghostAt ?? T0, o.level ?? "low"),
    resumeHash: null,
    match: o.score == null ? null : { ...MATCH, score: o.score },
    matchTier: o.score == null ? null : "cheap",
    modelAnalysis: "m",
    modelMatch: o.score == null ? null : "m",
    costMicros: 100,
    at: created,
  });
  const status = o.status ?? "saved";
  await db
    .prepare(
      "UPDATE decodes SET status = ?, status_updated_at = ?, shared = ?, applied_at = ? WHERE id = ?",
    )
    .bind(
      status,
      o.statusUpdatedAt ?? created.toISOString(),
      o.shared ? 1 : 0,
      o.appliedAt ?? (status === "saved" ? null : created.toISOString()),
      id,
    )
    .run();
  return id;
}

async function seedUser(id: string, share = 1) {
  await db
    .prepare("INSERT INTO users (id, email, share_outcomes, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, `${id}@example.test`, share, T0)
    .run();
}

type Who = { user: { id: string } };
/** Mint the token at the current (fake) clock: access tokens expire in 15 minutes. */
const authed = async (who: Who, init: RequestInit = {}) => ({
  ...init,
  headers: {
    "content-type": "application/json",
    authorization: `Bearer ${await signAccessToken(who.user.id, testEnv(db).JWT_SECRET)}`,
    ...init.headers,
  },
});
const get = async (path: string, who: Who) => h.request(path, await authed(who));
const post = async (path: string, who: Who, body: unknown) =>
  h.request(path, await authed(who, { method: "POST", body: JSON.stringify(body) }));
const setStatus = (who: Who, id: string, body: unknown) => post(`/decodes/${id}/status`, who, body);
const del = async (who: Who, id: string) =>
  h.request(`/decodes/${id}`, await authed(who, { method: "DELETE" }));
const row = <T>(sql: string, ...p: unknown[]) =>
  db
    .prepare(sql)
    .bind(...p)
    .first<T>();

describe("POST /decodes/:id/status and the follow-up schedule", () => {
  it("applied: applied_at, +7 d follow-up, mark 7, no expiry, shared from the user default", async () => {
    const a = await h.login("a@example.com");
    const id = await seedDecode(a.user.id);
    await db.prepare("UPDATE decodes SET expires_at = ? WHERE id = ?").bind(T0, id).run();
    setClock(at(D));
    const res = await setStatus(a, id, { status: "applied", via: "apply_click_toast" });
    expect(res.status).toBe(200);
    const body = DecodeSummarySchema.parse(await res.json());
    expect(body.status).toBe("applied");
    expect(body.statusUpdatedAt).toBe(at(D).toISOString());
    expect(
      await row(
        "SELECT applied_at, next_followup_at, followup_mark, expires_at, shared FROM decodes WHERE id = ?",
        id,
      ),
    ).toEqual({
      applied_at: at(D).toISOString(),
      next_followup_at: at(8 * D).toISOString(),
      followup_mark: 7,
      expires_at: null,
      shared: 1,
    });
    expect(await row("SELECT status, via FROM status_events WHERE decode_id = ?", id)).toEqual({
      status: "applied",
      via: "apply_click_toast",
    });
  });

  it("share overrides the user default; a user who turned sharing off defaults to 0", async () => {
    await seedUser("off", 0);
    const off = await h.login("off2@example.com");
    await db.prepare("UPDATE users SET share_outcomes = 0 WHERE id = ?").bind(off.user.id).run();
    const d1 = await seedDecode(off.user.id);
    const d2 = await seedDecode(off.user.id);
    await setStatus(off, d1, { status: "applied" });
    await setStatus(off, d2, { status: "applied", share: true });
    expect(
      (await row<{ shared: number }>("SELECT shared FROM decodes WHERE id = ?", d1))?.shared,
    ).toBe(0);
    expect(
      (await row<{ shared: number }>("SELECT shared FROM decodes WHERE id = ?", d2))?.shared,
    ).toBe(1);
  });

  it("schedules 7 -> 21 -> done (no_response) through the follow-up card", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id);
    await setStatus(a, id, { status: "applied" });

    const due = async () =>
      z.array(FollowUpSchema).parse(await (await get("/followups", a)).json());
    expect(await due()).toEqual([]);

    // Day 7: due. "Nothing yet" -> stays applied, next prompt at applied_at + 21 d.
    setClock(at(7 * D));
    expect(await due()).toEqual([
      { decodeId: id, title: expect.any(String), company: "Acme, Inc.", appliedAt: T0, dayMark: 7 },
    ]);
    const nothing = await setStatus(a, id, { status: "applied", via: "followup_card" });
    expect(DecodeSummarySchema.parse(await nothing.json()).status).toBe("applied");
    expect(
      await row(
        "SELECT next_followup_at, followup_mark, status_updated_at FROM decodes WHERE id = ?",
        id,
      ),
    ).toEqual({
      next_followup_at: at(21 * D).toISOString(),
      followup_mark: 21,
      status_updated_at: T0, // not bumped: the 30 d auto no_response keeps counting from the real change
    });
    expect(await due()).toEqual([]);

    // Day 21: due again with mark 21. "Nothing yet" -> no_response, schedule cleared.
    setClock(at(21 * D));
    expect((await due())[0]?.dayMark).toBe(21);
    const done = await setStatus(a, id, { status: "applied", via: "followup_card" });
    expect(DecodeSummarySchema.parse(await done.json()).status).toBe("no_response");
    expect(
      await row("SELECT next_followup_at, followup_mark FROM decodes WHERE id = ?", id),
    ).toEqual({
      next_followup_at: null,
      followup_mark: null,
    });
    expect(await due()).toEqual([]);
    const events = await db
      .prepare("SELECT status, via FROM status_events WHERE decode_id = ? ORDER BY rowid")
      .bind(id)
      .all();
    expect(events.results).toEqual([
      { status: "applied", via: "manual" },
      { status: "applied", via: "followup_card" },
      { status: "no_response", via: "followup_card" },
    ]);
  });

  it("an interview or rejection answer clears the schedule", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id);
    await setStatus(a, id, { status: "applied" });
    setClock(at(7 * D));
    await setStatus(a, id, { status: "interviewing", via: "followup_card" });
    expect(
      await row("SELECT status, next_followup_at, followup_mark FROM decodes WHERE id = ?", id),
    ).toEqual({
      status: "interviewing",
      next_followup_at: null,
      followup_mark: null,
    });
    expect(await (await get("/followups", a)).json()).toEqual([]);
  });

  it("a toast 'applied' never moves an interviewing application backwards", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id);
    await setStatus(a, id, { status: "applied" });
    setClock(at(3 * D));
    await setStatus(a, id, { status: "interviewing" });
    setClock(at(4 * D));
    await setStatus(a, id, { status: "applied", via: "apply_click_toast" });
    expect(await row("SELECT status, next_followup_at FROM decodes WHERE id = ?", id)).toEqual({
      status: "interviewing",
      next_followup_at: null,
    });
    // The user's own menu still can.
    await setStatus(a, id, { status: "applied", via: "manual" });
    expect(
      (await row<{ status: string }>("SELECT status FROM decodes WHERE id = ?", id))?.status,
    ).toBe("applied");
  });

  it("applying twice is idempotent and does not reset the schedule", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id);
    await setStatus(a, id, { status: "applied" });
    setClock(at(2 * D));
    await setStatus(a, id, { status: "applied", via: "copy_toast" });
    expect(
      await row("SELECT next_followup_at, status_updated_at FROM decodes WHERE id = ?", id),
    ).toEqual({
      next_followup_at: at(7 * D).toISOString(),
      status_updated_at: T0,
    });
    expect(
      (await row<{ n: number }>("SELECT COUNT(*) AS n FROM status_events WHERE decode_id = ?", id))
        ?.n,
    ).toBe(1);
  });

  it("auto no_response via the cron function at +30 d", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id);
    await setStatus(a, id, { status: "applied" });
    setClock(at(7 * D));
    await setStatus(a, id, { status: "applied", via: "followup_card" }); // "nothing yet" does not postpone it
    const env = testEnv(db);
    expect(await markNoResponse(env, at(29 * D))).toBe(0);
    expect(await markNoResponse(env, at(30 * D))).toBe(1);
    expect(await row("SELECT status, next_followup_at FROM decodes WHERE id = ?", id)).toEqual({
      status: "no_response",
      next_followup_at: null,
    });
    expect(
      await row("SELECT via FROM status_events WHERE decode_id = ? AND status = 'no_response'", id),
    ).toEqual({ via: "auto" });
  });

  it("rejects an invalid body with 400 and the error shape", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id);
    const res = await setStatus(a, id, { status: "ghosted" });
    expect(res.status).toBe(400);
    expect(ApiErrorSchema.parse(await res.json()).error.code).toBe("invalid_request");
  });

  it("requires auth", async () => {
    expect((await h.request("/followups")).status).toBe(401);
    expect((await h.request("/decodes")).status).toBe(401);
  });
});

describe("other users' decodes are 404", () => {
  it("get, status and delete never reveal existence", async () => {
    const a = await h.login("a@example.com");
    const b = await h.login("b@example.com");
    const id = await seedDecode(a.user.id);
    const gone = "01NOSUCHDECODE";
    for (const target of [id, gone]) {
      const r1 = await get(`/decodes/${target}`, b);
      const r2 = await setStatus(b, target, { status: "applied" });
      const r3 = await del(b, target);
      for (const r of [r1, r2, r3]) {
        expect(r.status).toBe(404);
        expect(ApiErrorSchema.parse(await r.json()).error.code).toBe("not_found");
      }
    }
    expect(await row("SELECT status FROM decodes WHERE id = ?", id)).toEqual({ status: "saved" });
    expect((await get(`/decodes/${id}`, a)).status).toBe(200);
  });
});

describe("GET /decodes", () => {
  it("summaries carry the stored analysis location (null when absent)", async () => {
    const a = await h.login("a@example.com");
    const withLoc = await seedDecode(a.user.id, { title: "Has Location" });
    const noLoc = await seedDecode(a.user.id, { title: "No Location" });
    await db
      .prepare(
        "UPDATE decodes SET analysis_json = json_set(analysis_json, '$.job.location', json('null')) WHERE id = ?",
      )
      .bind(noLoc)
      .run();
    const items = z
      .object({ items: z.array(DecodeSummarySchema) })
      .parse(await (await get("/decodes", a)).json()).items;
    expect(items.find((i) => i.id === withLoc)?.location).toBe("Remote (US)");
    expect(items.find((i) => i.id === noLoc)?.location).toBeNull();
    // Old clients' payloads (no location key) still parse.
    const { location: _l, ...legacy } = items[0]!;
    expect(DecodeSummarySchema.safeParse(legacy).success).toBe(true);
  });

  it("filters by status, ghost, minScore and q, only the user's own", async () => {
    const a = await h.login("a@example.com");
    const b = await h.login("b@example.com");
    await seedDecode(a.user.id, {
      title: "Rust Developer",
      company: "Globex",
      score: 90,
      level: "low",
    });
    await seedDecode(a.user.id, {
      title: "Go Developer",
      company: "Initech",
      score: 60,
      level: "high",
      status: "applied",
    });
    await seedDecode(a.user.id, {
      title: "100%_Remote Designer",
      company: "Acme, Inc.",
      score: null,
      level: "unknown",
    });
    await seedDecode(b.user.id, { title: "Rust Developer", score: 99 });
    const ids = async (qs: string) =>
      z
        .object({ items: z.array(DecodeSummarySchema) })
        .parse(await (await get(`/decodes${qs}`, a)).json())
        .items.map((i) => i.title);

    expect((await ids("")).sort()).toEqual([
      "100%_Remote Designer",
      "Go Developer",
      "Rust Developer",
    ]);
    expect(await ids("?status=applied")).toEqual(["Go Developer"]);
    expect(await ids("?ghost=high")).toEqual(["Go Developer"]);
    expect(await ids("?minScore=70")).toEqual(["Rust Developer"]);
    expect(await ids("?q=globex")).toEqual(["Rust Developer"]);
    expect(await ids("?q=RUST")).toEqual(["Rust Developer"]);
    expect(await ids("?q=100%25_remote")).toEqual(["100%_Remote Designer"]); // % and _ are literal
    expect(await ids("?q=%25")).toEqual(["100%_Remote Designer"]);
    expect(await ids("?status=applied&minScore=70")).toEqual([]);
    expect((await get("/decodes?status=bogus", a)).status).toBe(400);
    expect((await get("/decodes?minScore=abc", a)).status).toBe(400);
    expect((await get("/decodes?cursor=!!!", a)).status).toBe(400);
  });

  it("paginates by status_updated_at desc with a stable cursor", async () => {
    const a = await h.login();
    for (let i = 0; i < 5; i++) {
      await seedDecode(a.user.id, { title: `Job ${i}`, statusUpdatedAt: at(i * D).toISOString() });
    }
    // two rows share a timestamp: the id tiebreak must not skip or repeat
    await seedDecode(a.user.id, { title: "Tie A", statusUpdatedAt: at(2 * D).toISOString() });
    const Page = z.object({
      items: z.array(DecodeSummarySchema),
      nextCursor: z.string().nullable(),
    });
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 10; i++) {
      const res = await get(
        `/decodes?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        a,
      );
      const page = Page.parse(await res.json());
      seen.push(...page.items.map((x) => x.title));
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
    expect(seen[0]).toBe("Job 4");
    expect(seen[1]).toBe("Job 3");
    expect(seen.slice(2, 4).sort()).toEqual(["Job 2", "Tie A"]);
    expect(seen.slice(4)).toEqual(["Job 1", "Job 0"]);
  });

  it("a status change moves the row to the top", async () => {
    const a = await h.login();
    const old = await seedDecode(a.user.id, { title: "Old", statusUpdatedAt: T0 });
    await seedDecode(a.user.id, { title: "New", statusUpdatedAt: at(D).toISOString() });
    setClock(at(2 * D));
    await setStatus(a, old, { status: "applied" });
    const page = z
      .object({ items: z.array(DecodeSummarySchema) })
      .parse(await (await get("/decodes", a)).json());
    expect(page.items.map((i) => i.title)).toEqual(["Old", "New"]);
  });
});

describe("GET /decodes/:id and DELETE", () => {
  it("returns a DecodeResult without touching the ghost while it is under 24 h old", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id, { score: 82 });
    setClock(at(23 * 3_600_000));
    const res = await get(`/decodes/${id}`, a);
    const body = DecodeResultSchema.parse(await res.json());
    expect(body.ghost.computedAt).toBe(T0);
    expect(body.match?.score).toBe(82);
    expect(body.analysis.job.title).toBe(ANALYSIS.job.title);
  });

  it("recomputes ghost after 24 h and picks up a closed careers check (no model call)", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id, { jobHash: "jobclosed" });
    await db
      .prepare(
        `INSERT INTO careers_checks (job_hash, company_key, provider, board_url, status, checked_at, closed_at, first_seen_open_at)
         VALUES ('jobclosed', 'acme', 'greenhouse', 'https://boards.greenhouse.io/acme', 'closed', ?, ?, ?)`,
      )
      .bind(at(20 * 3_600_000).toISOString(), at(20 * 3_600_000).toISOString(), T0)
      .run();
    setClock(at(25 * 3_600_000));
    const body = DecodeResultSchema.parse(await (await get(`/decodes/${id}`, a)).json());
    expect(body.ghost.computedAt).toBe(at(25 * 3_600_000).toISOString());
    expect(body.ghost.careers.status).toBe("closed");
    expect(body.ghost.signals.map((s) => s.key)).toContain("closed_on_company_board");
    expect(body.ghost.level).not.toBe("low");
    expect(h.model.calls).toHaveLength(0);
    // persisted, so the list shows the new level
    expect(
      (await row<{ ghost_level: string }>("SELECT ghost_level FROM decodes WHERE id = ?", id))
        ?.ghost_level,
    ).toBe(body.ghost.level);
  });

  it("a stale high-risk ghost never makes the read fail when the refresh cannot run", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id, { level: "high", ghostAt: T0 });
    setClock(at(3 * D));
    await db.exec("ALTER TABLE job_sightings RENAME TO job_sightings_x");
    try {
      const res = await get(`/decodes/${id}`, a);
      expect(res.status).toBe(200);
      const body = DecodeResultSchema.parse(await res.json());
      expect(body.ghost.level).toBe("high");
      expect(body.ghost.computedAt).toBe(T0); // stale result and its marker served as stored
      expect(body.ghost.careers.checkedAt).toBe(T0);
    } finally {
      await db.exec("ALTER TABLE job_sightings_x RENAME TO job_sightings");
    }
    expect(h.model.calls).toHaveLength(0);
  });

  it("serves the freshly computed ghost even when saving it back fails", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id, { level: "high", ghostAt: T0 });
    setClock(at(3 * D));
    await db.exec(
      "CREATE TRIGGER no_ghost_write BEFORE UPDATE OF ghost_json ON decodes BEGIN SELECT RAISE(ABORT, 'ro'); END",
    );
    try {
      const res = await get(`/decodes/${id}`, a);
      expect(res.status).toBe(200);
      expect(DecodeResultSchema.parse(await res.json()).ghost.computedAt).toBe(
        at(3 * D).toISOString(),
      );
    } finally {
      await db.exec("DROP TRIGGER no_ghost_write");
    }
  });

  it("GET /decodes/:id never touches the quota, spend counters or the model", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id, { level: "high", ghostAt: T0 });
    setClock(at(3 * D));
    const tables = ["usage", "spend", "rate_buckets"];
    const count = async () =>
      Promise.all(
        tables.map(async (t) =>
          db
            .prepare(`SELECT COUNT(*) AS n FROM ${t}`)
            .first<{ n: number }>()
            .catch(() => ({ n: -1 })),
        ),
      );
    const before = await count();
    expect((await get(`/decodes/${id}`, a)).status).toBe(200);
    expect(await count()).toEqual(before);
    expect(h.model.calls).toHaveLength(0);
  });

  it("DELETE removes the decode (204) and its status events", async () => {
    const a = await h.login();
    const id = await seedDecode(a.user.id);
    await setStatus(a, id, { status: "applied" });
    const res = await del(a, id);
    expect(res.status).toBe(204);
    expect(await row("SELECT 1 AS x FROM decodes WHERE id = ?", id)).toBeNull();
    expect(await row("SELECT 1 AS x FROM status_events WHERE decode_id = ?", id)).toBeNull();
    expect((await get(`/decodes/${id}`, a)).status).toBe(404);
  });
});

describe("GET /companies/:key/stats", () => {
  const stats = async (who: Who, key = "acme") =>
    CompanyStatsSchema.parse(await (await get(`/companies/${key}/stats`, who)).json());

  /** n shared applied decodes at Acme from n distinct dev users. */
  async function seedCrowd(n: number, statuses: ApplicationStatus[] = []) {
    for (let i = 0; i < n; i++) {
      const uid = `crowd${i}`;
      await seedUser(uid);
      await seedDecode(uid, {
        status: statuses[i] ?? "applied",
        shared: true,
        appliedAt: at(-10 * D).toISOString(),
      });
    }
  }

  it("is null below 5 shared reports and has numbers at 5 (pass viewer)", async () => {
    const p = await h.login("pass@example.com", true);
    await seedCrowd(4);
    const below = await stats(p);
    expect(below).toMatchObject({
      companyKey: "acme",
      belowThreshold: true,
      locked: false,
      applied: 0,
      heardBack: null,
      interviews: null,
      noResponse: null,
      responseRate: null,
    });
    await seedUser("crowd4");
    await seedDecode("crowd4", {
      status: "rejected",
      shared: true,
      appliedAt: at(-1 * D).toISOString(),
    });
    const at5 = await stats(p);
    expect(at5).toMatchObject({
      belowThreshold: false,
      locked: false,
      applied: 5,
      heardBack: 1,
      interviews: 0,
      noResponse: 0,
      responseRate: 0.2,
    });
  });

  it("counts only shared, non-saved, in-window outcomes, by status", async () => {
    const p = await h.login("pass@example.com", true);
    await seedCrowd(5, ["interviewing", "offer", "rejected", "no_response", "applied"]);
    await seedUser("noshare");
    await seedDecode("noshare", {
      status: "applied",
      shared: false,
      appliedAt: at(-1 * D).toISOString(),
    });
    await seedUser("old");
    await seedDecode("old", {
      status: "applied",
      shared: true,
      appliedAt: at(-200 * D).toISOString(),
    });
    await seedUser("saver");
    await seedDecode("saver", { status: "saved", shared: true });
    expect(await stats(p)).toMatchObject({
      applied: 5,
      heardBack: 3,
      interviews: 2,
      noResponse: 1,
      responseRate: 0.6,
    });
  });

  it("is locked for a free non-contributor and unlocked after sharing one outcome", async () => {
    await seedCrowd(5);
    const f = await h.login("free@example.com");
    const locked = await stats(f);
    expect(locked).toMatchObject({
      locked: true,
      belowThreshold: false,
      applied: 0,
      heardBack: null,
      responseRate: null,
    });

    // Sharing one outcome unlocks it.
    const id = await seedDecode(f.user.id, { company: "Globex" });
    await setStatus(f, id, { status: "applied", share: true });
    expect(await stats(f)).toMatchObject({ locked: false, belowThreshold: false, applied: 5 });
  });

  it("stays locked when the free user's applied outcome was not shared", async () => {
    await seedCrowd(5);
    const f = await h.login("free@example.com");
    const id = await seedDecode(f.user.id, { company: "Globex" });
    await setStatus(f, id, { status: "applied", share: false });
    expect((await stats(f)).locked).toBe(true);
  });

  it("the stream and the endpoint agree, and the response carries no user identity", async () => {
    await seedCrowd(5);
    const p = await h.login("pass@example.com", true);
    const res = await get("/companies/Acme%2C%20Inc./stats", p);
    const text = await res.text();
    expect(text).not.toMatch(/crowd\d|example\.test|user/i);
    expect(CompanyStatsSchema.parse(JSON.parse(text)).applied).toBe(5);
  });

  it("an unknown company is below threshold, not an error", async () => {
    const p = await h.login("pass@example.com", true);
    expect(await stats(p, "nonesuch")).toMatchObject({ belowThreshold: true, applied: 0 });
  });
});
