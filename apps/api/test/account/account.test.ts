import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { csvCell, toCsv } from "../../src/account/csv";
import { refreshHash } from "../../src/auth/tokens";
import { setClock } from "../../src/lib/clock";
import { createTestDb } from "../helpers/db";
import { ANALYSIS, T0, makeHarness } from "../decode/helpers";

let db: D1Database;
let dispose: () => Promise<void>;
let h: ReturnType<typeof makeHarness>;

beforeAll(() => ({ db, dispose } = createTestDb()));
afterAll(() => dispose());
beforeEach(async () => {
  setClock(T0);
  await db.exec(
    `DELETE FROM status_events; DELETE FROM tailors; DELETE FROM decodes; DELETE FROM payments;
     DELETE FROM usage; DELETE FROM rate_buckets; DELETE FROM auth_codes; DELETE FROM refresh_tokens;
     DELETE FROM users;`,
  );
  h = makeHarness(db);
});
afterEach(() => setClock());

const auth = (t: string) => ({ authorization: `Bearer ${t}` });
let seq = 0;

async function seedDecode(userId: string, title = "Engineer", company: string | null = "Acme") {
  const id = `d${++seq}`;
  await db
    .prepare(
      `INSERT INTO decodes (id, user_id, job_hash, company_key, job_url, source, title, company,
         analysis_json, ghost_json, ghost_level, model_analysis, status_updated_at, created_at)
       VALUES (?, ?, ?, 'acme', 'https://x.test/j', 'greenhouse', ?, ?, ?, '{}', 'low', 'm', ?, ?)`,
    )
    .bind(id, userId, `h${seq}`, title, company, JSON.stringify(ANALYSIS), T0, T0)
    .run();
  return id;
}

describe("DELETE /v1/me", () => {
  it("requires auth", async () => {
    expect((await h.request("/me", { method: "DELETE" })).status).toBe(401);
  });

  it("leaves no row holding the user id in ANY table (tables enumerated from the schema)", async () => {
    const a = await h.login("a@example.com");
    const b = await h.login("b@example.com");
    const uid = a.user.id;
    const other = b.user.id;

    // One row per user-linked table, for both users.
    for (const u of [uid, other]) {
      const d = await seedDecode(u);
      await db.batch([
        db
          .prepare(
            "INSERT INTO status_events (decode_id, status, via, at) VALUES (?, 'applied', 'manual', ?)",
          )
          .bind(d, T0),
        db
          .prepare(
            "INSERT INTO tailors (id, decode_id, user_id, kind, tone, output_json, model, cost_micros, created_at) VALUES (?, ?, ?, 'bullets', 'plain', '{}', 'm', 1, ?)",
          )
          .bind(`t${u}`, d, u, T0),
        db
          .prepare(
            "INSERT INTO payments (checkout_session_id, user_id, payment_intent_id, amount_cents, pass_days, status, created_at) VALUES (?, ?, ?, 1900, 60, 'paid', ?)",
          )
          .bind(`cs${u}`, u, `pi${u}`, T0),
        db
          .prepare(
            "INSERT INTO usage (user_id, kind, period, count) VALUES (?, 'decode', '2026-12-07', 1)",
          )
          .bind(u),
        db
          .prepare(
            "INSERT INTO rate_buckets (user_id, bucket, count) VALUES (?, 'm:2026-12-07T10:00', 1)",
          )
          .bind(u),
        db
          .prepare("INSERT INTO auth_codes (code_hash, user_id, expires_at) VALUES (?, ?, ?)")
          .bind(`c${u}`, u, T0),
      ]);
    }

    // Every table the schema defines.
    const tables = (
      await db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        .all<{ name: string }>()
    ).results.map((t) => t.name);
    const withUserCol: string[] = [];
    for (const t of tables) {
      const cols = (
        await db.prepare(`PRAGMA table_info(${t})`).all<{ name: string }>()
      ).results.map((c) => c.name);
      if (cols.includes("user_id")) withUserCol.push(t);
    }
    // A new table with a user_id column fails here until deleteAccount() and this list cover it.
    expect(withUserCol.sort()).toEqual(
      [
        "auth_codes",
        "decodes",
        "payments",
        "rate_buckets",
        "refresh_tokens",
        "tailors",
        "usage",
      ].sort(),
    );

    const res = await h.request("/me", { method: "DELETE", headers: auth(a.accessToken) });
    expect(res.status).toBe(204);

    for (const t of withUserCol) {
      const n = await db
        .prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`)
        .bind(uid)
        .first<{ n: number }>();
      expect(n?.n, t).toBe(0);
    }
    expect(
      (
        await db
          .prepare("SELECT COUNT(*) AS n FROM users WHERE id = ?")
          .bind(uid)
          .first<{ n: number }>()
      )?.n,
    ).toBe(0);
    expect(
      (
        await db
          .prepare(
            "SELECT COUNT(*) AS n FROM status_events WHERE decode_id NOT IN (SELECT id FROM decodes)",
          )
          .first<{ n: number }>()
      )?.n,
    ).toBe(0);

    // The other user is untouched.
    for (const t of withUserCol) {
      const n = await db
        .prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`)
        .bind(other)
        .first<{ n: number }>();
      expect(n?.n, t).toBeGreaterThan(0);
    }
  });

  it("revokes tokens: refresh and access both stop working", async () => {
    const a = await h.login("a@example.com");
    expect(
      (await h.request("/me", { method: "DELETE", headers: auth(a.accessToken) })).status,
    ).toBe(204);
    const refresh = await h.request("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken: a.refreshToken }),
      headers: { "content-type": "application/json" },
    });
    expect(refresh.status).toBe(401);
    expect((await h.request("/me", { headers: auth(a.accessToken) })).status).toBe(401);
  });
});

describe("POST /v1/auth/logout", () => {
  it("revokes that refresh token; replay is idempotent", async () => {
    const a = await h.login("a@example.com");
    const post = (body: unknown) =>
      h.request("/auth/logout", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
      });
    expect((await post({ refreshToken: a.refreshToken })).status).toBe(204);
    const n = await db
      .prepare("SELECT COUNT(*) AS n FROM refresh_tokens WHERE token_hash = ?")
      .bind(await refreshHash(a.refreshToken))
      .first<{ n: number }>();
    expect(n?.n).toBe(0);
    expect((await post({ refreshToken: a.refreshToken })).status).toBe(204);
    expect((await post({})).status).toBe(400);
    const r = await h.request("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken: a.refreshToken }),
      headers: { "content-type": "application/json" },
    });
    expect(r.status).toBe(401);
  });
});

describe("GET /v1/decodes/export.csv", () => {
  it("free plan gets plan_required (403)", async () => {
    const a = await h.login("a@example.com");
    const res = await h.request("/decodes/export.csv", { headers: auth(a.accessToken) });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("plan_required");
  });

  it("requires auth", async () => {
    expect((await h.request("/decodes/export.csv")).status).toBe(401);
  });

  it("Pass gets only their own rows, escaped and formula-safe", async () => {
    const a = await h.login("a@example.com", true);
    const b = await h.login("b@example.com");
    await seedDecode(a.user.id, '=HYPERLINK("http://evil","x"), Sr', "Acme, Inc\nLine2");
    await seedDecode(a.user.id, "@cmd", null);
    await seedDecode(b.user.id, "Other user's job");
    const res = await h.request("/decodes/export.csv", { headers: auth(a.accessToken) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const text = await res.text();
    expect(text).toContain(`"'=HYPERLINK(""http://evil"",""x""), Sr"`);
    expect(text).toContain(`"Acme, Inc\nLine2"`);
    expect(text).toContain("'@cmd");
    expect(text).not.toContain("Other user");
    expect(text.split("\r\n")[0]).toBe(
      "saved_at,title,company,job_url,status,applied_at,status_updated_at,ghost_level,score,next_followup_at",
    );
    expect(text).not.toMatch(/resume/i);
  });
});

describe("csv helpers", () => {
  it("escapes", () => {
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("\t=1")).toBe("'\t=1");
    expect(csvCell(null)).toBe("");
    expect(csvCell(42)).toBe("42");
    expect(toCsv(["a"], [["x"]])).toBe("a\r\nx\r\n");
  });
});

describe("DELETE /v1/decodes (clear history)", () => {
  const count = async (q: string, ...p: string[]) =>
    (await db
      .prepare(q)
      .bind(...p)
      .first<{ n: number }>())!.n;

  it("requires auth", async () => {
    expect((await h.request("/decodes", { method: "DELETE" })).status).toBe(401);
  });

  it("deletes only the caller's decodes, cascades, and leaves the other user and the account", async () => {
    const a = await h.login("a@example.com");
    const b = await h.login("b@example.com");
    for (const u of [a.user.id, b.user.id]) {
      for (let i = 0; i < 2; i++) {
        const d = await seedDecode(u);
        await db.batch([
          db
            .prepare(
              "INSERT INTO status_events (decode_id, status, via, at) VALUES (?, 'applied', 'manual', ?)",
            )
            .bind(d, T0),
          db
            .prepare(
              "INSERT INTO tailors (id, decode_id, user_id, kind, tone, output_json, model, cost_micros, created_at) VALUES (?, ?, ?, 'bullets', 'plain', '{}', 'm', 1, ?)",
            )
            .bind(`t${d}`, d, u, T0),
        ]);
      }
    }
    const res = await h.request("/decodes", { method: "DELETE", headers: auth(a.accessToken) });
    expect(res.status).toBe(204);
    expect(await count("SELECT COUNT(*) AS n FROM decodes WHERE user_id = ?", a.user.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM tailors WHERE user_id = ?", a.user.id)).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM decodes WHERE user_id = ?", b.user.id)).toBe(2);
    expect(await count("SELECT COUNT(*) AS n FROM tailors WHERE user_id = ?", b.user.id)).toBe(2);
    expect(await count("SELECT COUNT(*) AS n FROM status_events")).toBe(2); // only B's remain
    expect(await count("SELECT COUNT(*) AS n FROM users WHERE id = ?", a.user.id)).toBe(1);
  });

  it("is idempotent", async () => {
    const a = await h.login("a@example.com");
    for (let i = 0; i < 2; i++) {
      expect(
        (await h.request("/decodes", { method: "DELETE", headers: auth(a.accessToken) })).status,
      ).toBe(204);
    }
  });

  it("is rate limited per user per hour without touching other users", async () => {
    const a = await h.login("a@example.com");
    const b = await h.login("b@example.com");
    for (let i = 0; i < 10; i++) {
      expect(
        (await h.request("/decodes", { method: "DELETE", headers: auth(a.accessToken) })).status,
      ).toBe(204);
    }
    const res = await h.request("/decodes", { method: "DELETE", headers: auth(a.accessToken) });
    expect(res.status).toBe(429);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("rate_limited");
    expect(
      (await h.request("/decodes", { method: "DELETE", headers: auth(b.accessToken) })).status,
    ).toBe(204);
  });
});
