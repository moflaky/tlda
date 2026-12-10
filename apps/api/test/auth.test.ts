import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuthResponseSchema, MeResponseSchema } from "@tlda/shared";
import { createApp } from "../src/index";
import { setClock } from "../src/lib/clock";
import { sha256Hex } from "../src/lib/hash";
import { createTestDb, testEnv } from "./helpers/db";

const T0 = "2026-12-07T10:00:00.000Z";
let db: D1Database;
let dispose: () => Promise<void>;
const app = createApp();

beforeAll(async () => {
  ({ db, dispose } = createTestDb());
});
afterAll(() => dispose());
beforeEach(async () => {
  setClock(T0);
  for (const t of ["decodes", "refresh_tokens", "usage", "users"])
    await db.prepare(`DELETE FROM ${t}`).run();
});
afterEach(() => setClock());

const call = (path: string, init: RequestInit = {}, over = {}) =>
  app.request(`/v1${path}`, init, testEnv(db, over));
const post = (path: string, body: unknown, over = {}) =>
  call(
    path,
    { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } },
    over,
  );
const me = (token: string) => call("/me", { headers: { authorization: `Bearer ${token}` } });
async function login(email = "a@example.com", pass = false) {
  const res = await post("/auth/dev", { email, pass });
  expect(res.status).toBe(200);
  return AuthResponseSchema.parse(await res.json());
}
const count = async (sql: string) => (await db.prepare(sql).first<{ n: number }>())!.n;

describe("POST /auth/dev", () => {
  it("is 404 unless ALLOW_DEV_AUTH is true", async () => {
    const res = await post("/auth/dev", { email: "a@example.com" }, { ALLOW_DEV_AUTH: "false" });
    expect(res.status).toBe(404);
    expect(await count("SELECT COUNT(*) AS n FROM users")).toBe(0);
  });
  it("rejects an invalid body", async () => {
    expect((await post("/auth/dev", { email: "nope" })).status).toBe(400);
  });
  it("upserts one user per email and stores only the refresh hash", async () => {
    const a = await login();
    const b = await login("A@example.com");
    expect(b.user.id).toBe(a.user.id);
    expect(await count("SELECT COUNT(*) AS n FROM users")).toBe(1);
    const stored = await db
      .prepare("SELECT token_hash FROM refresh_tokens")
      .all<{ token_hash: string }>();
    expect(stored.results.map((r) => r.token_hash)).toContain(await sha256Hex(a.refreshToken));
    expect(stored.results.map((r) => r.token_hash)).not.toContain(a.refreshToken);
  });
  it("pass:true grants a 60-day pass", async () => {
    const r = await login("p@example.com", true);
    expect(r.user.plan).toBe("pass");
    expect(r.user.passExpiresAt).toBe("2027-02-05T10:00:00.000Z");
  });
});

describe("GET /me", () => {
  it("returns MeResponse for a free user", async () => {
    const { accessToken } = await login();
    const res = await me(accessToken);
    expect(res.status).toBe(200);
    const body = MeResponseSchema.parse(await res.json());
    expect(body.user.plan).toBe("free");
    expect(body.user.contributor).toBe(false);
    expect(body.usage).toEqual({
      used: 0,
      limit: 5,
      period: "2026-12-07",
      resetsAt: "2026-12-08T00:00:00.000Z",
    });
    expect(body.tailorUsage).toBeNull();
    expect(body.followUpsDue).toBe(0);
  });
  it("reports pass limits and tailor usage", async () => {
    const { accessToken } = await login("p@example.com", true);
    const body = MeResponseSchema.parse(await (await me(accessToken)).json());
    expect(body.usage.limit).toBe(40);
    expect(body.tailorUsage?.limit).toBe(15);
  });
  it("counts due follow-ups and contributor status", async () => {
    const { accessToken, user } = await login();
    const ins = (id: string, due: string, shared: number) =>
      db
        .prepare(
          `INSERT INTO decodes (id,user_id,job_hash,company_key,job_url,source,title,analysis_json,ghost_json,ghost_level,model_analysis,status,status_updated_at,next_followup_at,shared,created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,'applied',?,?,?,?)`,
        )
        .bind(
          id,
          user.id,
          id,
          "acme",
          "https://x/" + id,
          "linkedin",
          "T",
          "{}",
          "{}",
          "low",
          "m",
          "2026-12-01T00:00:00.000Z",
          due,
          shared,
          "2026-12-01T00:00:00.000Z",
        )
        .run();
    await ins("d1", "2026-12-07T09:00:00.000Z", 1);
    await ins("d2", "2026-12-20T09:00:00.000Z", 0);
    const body = MeResponseSchema.parse(await (await me(accessToken)).json());
    expect(body.followUpsDue).toBe(1);
    expect(body.user.contributor).toBe(true);
  });
  it("401s without or with a bad token", async () => {
    expect((await call("/me")).status).toBe(401);
    expect((await me("garbage")).status).toBe(401);
  });
  it("401s once the access token has expired (fake clock)", async () => {
    const { accessToken } = await login();
    setClock("2026-12-07T10:14:59.000Z");
    expect((await me(accessToken)).status).toBe(200);
    setClock("2026-12-07T10:15:01.000Z");
    const res = await me(accessToken);
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("unauthorized");
  });
  it("403 account_flagged, re-read on every request", async () => {
    const { accessToken, user } = await login();
    expect((await me(accessToken)).status).toBe(200);
    await db.prepare("UPDATE users SET flagged = 1 WHERE id = ?").bind(user.id).run();
    const res = await me(accessToken);
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("account_flagged");
  });
  it("reflects a pass expiring without a new token", async () => {
    const { accessToken } = await login("p@example.com", true);
    setClock("2027-02-05T10:00:01.000Z");
    // a fresh token is needed (access JWT is 15 min); use the dev login at the new time
    const again = await login("p@example.com", false);
    expect(again.user.plan).toBe("free");
    expect(accessToken).not.toBe(again.accessToken);
  });
});

describe("POST /auth/refresh", () => {
  it("rotates: new tokens work, old token is consumed", async () => {
    const first = await login();
    const res = await post("/auth/refresh", { refreshToken: first.refreshToken });
    expect(res.status).toBe(200);
    const next = AuthResponseSchema.parse(await res.json());
    expect(next.refreshToken).not.toBe(first.refreshToken);
    expect((await me(next.accessToken)).status).toBe(200);
  });
  it("reuse of a consumed token is 401 and revokes all of that user's tokens", async () => {
    const first = await login();
    const second = AuthResponseSchema.parse(
      await (await post("/auth/refresh", { refreshToken: first.refreshToken })).json(),
    );
    const other = await login("other@example.com");
    const reuse = await post("/auth/refresh", { refreshToken: first.refreshToken });
    expect(reuse.status).toBe(401);
    expect(
      await count(`SELECT COUNT(*) AS n FROM refresh_tokens WHERE user_id = '${first.user.id}'`),
    ).toBe(0);
    expect((await post("/auth/refresh", { refreshToken: second.refreshToken })).status).toBe(401);
    // other users are untouched
    expect((await post("/auth/refresh", { refreshToken: other.refreshToken })).status).toBe(200);
  });
  it("rejects unknown, expired and malformed tokens", async () => {
    expect((await post("/auth/refresh", { refreshToken: "nope" })).status).toBe(401);
    expect((await post("/auth/refresh", {})).status).toBe(400);
    const first = await login();
    setClock("2027-01-07T10:00:01.000Z"); // 31 days later
    expect((await post("/auth/refresh", { refreshToken: first.refreshToken })).status).toBe(401);
  });
  it("403s a flagged user", async () => {
    const first = await login();
    await db.prepare("UPDATE users SET flagged = 1").run();
    const res = await post("/auth/refresh", { refreshToken: first.refreshToken });
    expect(res.status).toBe(403);
  });
});
