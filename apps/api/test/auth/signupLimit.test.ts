import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SignJWT, exportJWK, generateKeyPair, type JWK } from "jose";
import { MeResponseSchema, UpdateMeRequestSchema } from "@tlda/shared";
import { createApp } from "../../src/index";
import { now, setClock } from "../../src/lib/clock";
import { ipHash, SIGNUP_LIMIT_MESSAGE } from "../../src/auth/signupLimit";
import { buildFlagCommand, buildFlagSql, parseArgs } from "../../scripts/userFlag";
import { createTestDb, testEnv } from "../helpers/db";

const T0 = "2026-12-07T10:00:00.000Z";
const EXT = "abcdefghijklmnopabcdefghijklmnop";
const REDIRECT = `https://${EXT}.chromiumapp.org/`;
const CLIENT_ID = "client-123.apps.googleusercontent.com";
const OVER = {
  GOOGLE_CLIENT_ID: CLIENT_ID,
  GOOGLE_CLIENT_SECRET: "gsecret",
  TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  TURNSTILE_SECRET: "1x0000000000000000000000000000000AA",
  EXTENSION_ID: EXT,
};
const JSON_H = { "content-type": "application/json" };

let db: D1Database;
let dispose: () => Promise<void>;
let priv: CryptoKey;
let jwk: JWK;
let idClaims: Record<string, unknown>;

const mockFetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.includes("siteverify")) return Response.json({ success: true });
  if (url === "https://www.googleapis.com/oauth2/v3/certs")
    return Response.json({ keys: [{ ...jwk, kid: "k1", alg: "RS256", use: "sig" }] });
  if (url === "https://oauth2.googleapis.com/token") {
    const iat = Math.floor(now().getTime() / 1000);
    const idToken = await new SignJWT({
      email_verified: true,
      iss: "https://accounts.google.com",
      aud: CLIENT_ID,
      iat,
      exp: iat + 3600,
      ...idClaims,
    })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .sign(priv);
    return Response.json({ id_token: idToken, access_token: "x" });
  }
  throw new Error(`unexpected fetch ${url}`);
}) as typeof fetch;

const app = () => createApp({ auth: { fetch: mockFetch } });
const call = (path: string, init: RequestInit = {}, over = {}) =>
  app().request(`/v1${path}`, init, testEnv(db, { ...OVER, ...over }));
const count = async (sql: string) => (await db.prepare(sql).first<{ n: number }>())!.n;

/** Full sign-in through start -> Google -> callback from a given IP; returns the redirect params. */
async function signIn(n: number, ip: string) {
  const start = await call(`/auth/start?redirect_uri=${encodeURIComponent(REDIRECT)}`);
  const state = (await start.text()).match(/name="state" value="([^"]+)"/)![1]!;
  const g = await call("/auth/start", {
    method: "POST",
    body: new URLSearchParams({ state, "cf-turnstile-response": "t" }),
  });
  const nonce = new URL(g.headers.get("location")!).searchParams.get("nonce");
  idClaims = { sub: `g-${n}`, email: `u${n}@example.com`, nonce };
  const cb = await call(`/auth/google/callback?${new URLSearchParams({ state, code: "c" })}`, {
    headers: { "CF-Connecting-IP": ip },
  });
  expect(cb.status).toBe(302);
  return new URL(cb.headers.get("location")!).hash.slice(1).split("&").length
    ? new URLSearchParams(new URL(cb.headers.get("location")!).hash.slice(1))
    : new URLSearchParams();
}

async function devToken(email: string) {
  const res = await call("/auth/dev", {
    method: "POST",
    headers: JSON_H,
    body: JSON.stringify({ email }),
  });
  return ((await res.json()) as { accessToken: string }).accessToken;
}

beforeAll(async () => {
  ({ db, dispose } = createTestDb());
  const kp = await generateKeyPair("RS256", { extractable: true });
  priv = kp.privateKey;
  jwk = await exportJWK(kp.publicKey);
});
afterAll(() => dispose());
beforeEach(async () => {
  setClock(T0);
  for (const t of ["auth_codes", "refresh_tokens", "signups_ip", "users"])
    await db.prepare(`DELETE FROM ${t}`).run();
});
afterEach(() => setClock());

describe("sign-up IP limit", () => {
  it("allows 3 new accounts per network per day and refuses the 4th, creating no user", async () => {
    for (let i = 1; i <= 3; i++) expect((await signIn(i, "1.2.3.4")).get("code")).toBeTruthy();
    const refused = await signIn(4, "1.2.3.4");
    expect(refused.get("code")).toBeNull();
    expect(refused.get("error")).toBe("signup_limit");
    expect(refused.get("message")).toBe(SIGNUP_LIMIT_MESSAGE);
    expect(await count("SELECT COUNT(*) AS n FROM users")).toBe(3);
    expect(await count("SELECT count AS n FROM signups_ip")).toBe(3);
  });

  it("allows a different IP, and the same IP the next day", async () => {
    for (let i = 1; i <= 3; i++) await signIn(i, "1.2.3.4");
    expect((await signIn(4, "5.6.7.8")).get("code")).toBeTruthy();
    setClock("2026-12-08T10:00:00.000Z");
    expect((await signIn(5, "1.2.3.4")).get("code")).toBeTruthy();
  });

  it("does not count returning users", async () => {
    for (let i = 1; i <= 3; i++) await signIn(i, "1.2.3.4");
    expect((await signIn(1, "1.2.3.4")).get("code")).toBeTruthy(); // existing account signs in again
  });

  it("stores only the salted hash, never the raw IP", async () => {
    await signIn(1, "203.0.113.9");
    const expected = await ipHash("203.0.113.9", "salt");
    const u = await db.prepare("SELECT signup_ip_hash AS h FROM users").first<{ h: string }>();
    expect(u!.h).toBe(expected);
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
    const dump = JSON.stringify([
      (await db.prepare("SELECT * FROM users").all()).results,
      (await db.prepare("SELECT * FROM signups_ip").all()).results,
    ]);
    expect(dump).not.toContain("203.0.113.9");
    expect(
      (await db.prepare("SELECT ip_hash FROM signups_ip").first<{ ip_hash: string }>())!.ip_hash,
    ).toBe(expected);
  });

  it("dev auth is exempt", async () => {
    for (let i = 0; i < 5; i++) await devToken(`dev${i}@example.com`);
    expect(await count("SELECT COUNT(*) AS n FROM users")).toBe(5);
    expect(await count("SELECT COUNT(*) AS n FROM signups_ip")).toBe(0);
  });
});

describe("flagged users", () => {
  it("get 403 account_flagged on every authenticated route", async () => {
    const token = await devToken("bad@example.com");
    await db.prepare("UPDATE users SET flagged = 1 WHERE email = 'bad@example.com'").run();
    const PUBLIC = [
      /^\/v1\/health$/,
      /^\/v1\/auth\//,
      /^\/v1\/demo$/,
      /^\/v1\/billing\/(success|cancel)$/,
      /^\/v1\/webhooks\/stripe$/,
    ];
    const routes = app().routes.filter(
      (r) => r.method !== "ALL" && !PUBLIC.some((p) => p.test(r.path)),
    );
    expect(routes.length).toBeGreaterThanOrEqual(8);
    for (const r of routes) {
      const path = r.path.replace(/:\w+/g, "x");
      const res = await app().request(
        path,
        {
          method: r.method,
          headers: { ...JSON_H, authorization: `Bearer ${token}` },
          body: r.method === "GET" || r.method === "DELETE" ? undefined : "{}",
        },
        testEnv(db, OVER),
      );
      expect(res.status, `${r.method} ${r.path}`).toBe(403);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
        "account_flagged",
      );
    }
  });
});

describe("PATCH /me", () => {
  const patch = (token: string | null, body: unknown) =>
    call("/me", {
      method: "PATCH",
      headers: { ...JSON_H, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  it("requires auth", async () => {
    expect((await patch(null, { shareOutcomes: false })).status).toBe(401);
  });

  it("validates the body", async () => {
    const t = await devToken("p@example.com");
    for (const bad of [{}, { shareOutcomes: "no" }, { shareOutcomes: 0 }, "not json"]) {
      const res = await patch(t, bad);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe(
        "invalid_request",
      );
    }
    expect(UpdateMeRequestSchema.safeParse({ shareOutcomes: true }).success).toBe(true);
  });

  it("persists and returns the GET /me shape", async () => {
    const t = await devToken("p@example.com");
    const res = await patch(t, { shareOutcomes: false });
    expect(res.status).toBe(200);
    const body = MeResponseSchema.parse(await res.json());
    expect(body.user.shareOutcomes).toBe(false);
    expect(await count("SELECT share_outcomes AS n FROM users WHERE email = 'p@example.com'")).toBe(
      0,
    );
    const again = await call("/me", { headers: { authorization: `Bearer ${t}` } });
    expect(await again.json()).toEqual(body);
    const back = MeResponseSchema.parse(await (await patch(t, { shareOutcomes: true })).json());
    expect(back.user.shareOutcomes).toBe(true);
  });
});

describe("user:flag script", () => {
  it("builds escaped SQL", () => {
    expect(buildFlagSql(" Pat@Example.com ")).toBe(
      "UPDATE users SET flagged = 1 WHERE email = 'pat@example.com';",
    );
    expect(buildFlagSql("a@b.c", true)).toBe("UPDATE users SET flagged = 0 WHERE email = 'a@b.c';");
    expect(buildFlagSql("o'x@b.c")).toContain("'o''x@b.c'");
  });
  it("targets local by default and remote only with --remote", () => {
    expect(buildFlagCommand("SELECT 1", false)).toEqual([
      "wrangler",
      "d1",
      "execute",
      "tlda",
      "--local",
      "--command",
      "SELECT 1",
    ]);
    expect(buildFlagCommand("SELECT 1", true)).toContain("--remote");
    expect(parseArgs(["a@b.c", "--off", "--remote"])).toEqual({
      email: "a@b.c",
      off: true,
      remote: true,
    });
    expect(parseArgs(["a@b.c"])).toEqual({ email: "a@b.c", off: false, remote: false });
  });
});
