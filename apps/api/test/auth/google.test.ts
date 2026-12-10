import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SignJWT, exportJWK, generateKeyPair, type JWK } from "jose";
import { AuthResponseSchema } from "@tlda/shared";
import { createApp } from "../../src/index";
import { setClock } from "../../src/lib/clock";
import { sha256Hex } from "../../src/lib/hash";
import { createTestDb, testEnv } from "../helpers/db";
import { TOKENS_DARK_CSS, TOKENS_ROOT_CSS } from "../../src/auth/tokens.generated";
import { extractDark, extractRoot } from "../../scripts/gen-tokens.mjs";
import { readFileSync } from "node:fs";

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

let db: D1Database;
let dispose: () => Promise<void>;
let priv: CryptoKey;
let jwk: JWK;
let otherPriv: CryptoKey;

interface Mock {
  turnstileOk: boolean;
  idClaims: Record<string, unknown> | null; // null => token endpoint fails
  signWith: "good" | "other";
  calls: string[];
  fetch: typeof fetch;
}
let mock: Mock;

function makeMock(): Mock {
  const m: Mock = {
    turnstileOk: true,
    idClaims: null,
    signWith: "good",
    calls: [],
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      m.calls.push(url);
      if (url.includes("siteverify")) {
        const secret = new URLSearchParams(init!.body as URLSearchParams).get("secret");
        return Response.json({ success: m.turnstileOk && secret === OVER.TURNSTILE_SECRET });
      }
      if (url === "https://www.googleapis.com/oauth2/v3/certs") {
        return Response.json({ keys: [{ ...jwk, kid: "k1", alg: "RS256", use: "sig" }] });
      }
      if (url === "https://oauth2.googleapis.com/token") {
        if (!m.idClaims) return new Response("{}", { status: 400 });
        const iat = Math.floor(Date.parse(T0) / 1000);
        const claims = {
          email_verified: true,
          iss: "https://accounts.google.com",
          aud: CLIENT_ID,
          iat,
          exp: iat + 3600,
          ...m.idClaims,
        };
        const idToken = await new SignJWT(claims)
          .setProtectedHeader({ alg: "RS256", kid: "k1" })
          .sign(m.signWith === "good" ? priv : otherPriv);
        return Response.json({ id_token: idToken, access_token: "never-used" });
      }
      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch,
  };
  return m;
}

beforeAll(async () => {
  ({ db, dispose } = createTestDb());
  const kp = await generateKeyPair("RS256", { extractable: true });
  priv = kp.privateKey;
  jwk = await exportJWK(kp.publicKey);
  otherPriv = (await generateKeyPair("RS256")).privateKey;
});
afterAll(() => dispose());
beforeEach(async () => {
  setClock(T0);
  mock = makeMock();
  for (const t of ["auth_codes", "refresh_tokens", "signups_ip", "users"])
    await db.prepare(`DELETE FROM ${t}`).run();
});
afterEach(() => setClock());

const app = () => createApp({ auth: { fetch: mock.fetch } });
const call = (path: string, init: RequestInit = {}, over = {}) =>
  app().request(`/v1${path}`, init, testEnv(db, { ...OVER, ...over }));
const startUrl = (ru = REDIRECT) => `/auth/start?redirect_uri=${encodeURIComponent(ru)}`;
const postStart = (state: string, token: string | null = "tok") => {
  const f = new URLSearchParams({ state });
  if (token) f.set("cf-turnstile-response", token);
  return call("/auth/start", { method: "POST", body: f });
};
const exchange = (code: string) =>
  call("/auth/exchange", {
    method: "POST",
    body: JSON.stringify({ code }),
    headers: { "content-type": "application/json" },
  });

async function getState(): Promise<string> {
  const res = await call(startUrl());
  expect(res.status).toBe(200);
  const m = (await res.text()).match(/name="state" value="([^"]+)"/);
  return m![1]!;
}
/** start → Turnstile → Google redirect; returns Google's authorize URL. */
async function toGoogle(state?: string) {
  const res = await postStart(state ?? (await getState()));
  expect(res.status).toBe(302);
  return new URL(res.headers.get("location")!);
}
async function callback(state: string, extra: Record<string, string> = { code: "gcode" }) {
  return call(`/auth/google/callback?${new URLSearchParams({ state, ...extra })}`);
}
const loc = (res: Response) => {
  const u = new URL(res.headers.get("location")!);
  return { origin: u.origin + u.pathname, params: new URLSearchParams(u.hash.slice(1)) };
};
const count = async (sql: string) => (await db.prepare(sql).first<{ n: number }>())!.n;

async function signIn(claims: Record<string, unknown> = {}) {
  const g = await toGoogle();
  mock.idClaims = {
    sub: "g-1",
    email: "Pat@Example.com",
    nonce: g.searchParams.get("nonce"),
    ...claims,
  };
  const cb = await callback(g.searchParams.get("state")!);
  return { g, cb };
}

describe("start page", () => {
  it("renders wordmark, Turnstile widget and Google button; tokens only, strict CSP", async () => {
    const res = await call(startUrl());
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('class="cf-turnstile"');
    expect(body).toContain('data-sitekey="1x00000000000000000000AA"');
    expect(body).toContain("Continue with Google");
    expect(body).toContain('aria-label="tl;da"');
    expect(body).toContain("<h1>Sign in to");
    expect(body).toContain("Fit score");
    expect(body).toContain('data-theme="auto"');
    expect(body).toContain("prefers-color-scheme:dark");
    expect(body).toContain("We only read your email address.");
    expect(body).toContain("https://tlda.app/privacy");
    expect(body).toContain("https://tlda.app/terms");
    expect(body).toContain('viewBox="0 0 48 48"'); // the real multicolour G
    expect(body).not.toContain('class="g"'); // no yellow G circle
    // Raw hex only as custom-property definitions (token values, Google brand colours); never inline.
    const rest = body
      .replace(TOKENS_ROOT_CSS, "")
      .replace(TOKENS_DARK_CSS, "")
      .replace(/--[\w-]+:#[0-9a-fA-F]{3,8}/g, "");
    expect(rest).not.toMatch(/#[0-9a-fA-F]{3,8}\b(?![^<]*<\/title>)/);
    expect(body).not.toMatch(/\sstyle="/); // inline style attributes would be blocked by the CSP
    const csp = res.headers.get("content-security-policy")!;
    const nonce = /nonce-([^'\s]+)/.exec(csp)![1]!;
    expect(body).toContain(`<style nonce="${nonce}">`);
    expect(body.match(/<script/g)).toHaveLength(2);
    expect(body.match(new RegExp(`<script (?:id="tsjs" )?nonce="${nonce}"`, "g"))).toHaveLength(2);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'nonce-");
    expect(csp).toContain("https://challenges.cloudflare.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("handles the Turnstile script failing to load (timeout and error listener, no inline handlers)", async () => {
    const body = await (await call(startUrl())).text();
    expect(body).toContain(
      "Couldn't load the security check. Check your connection or turn off blockers for this page.",
    );
    expect(body).toContain("setTimeout(tldaLoadFailed,10000)");
    expect(body).toContain('getElementById("tsjs")');
    expect(body).toContain('addEventListener("error",tldaLoadFailed)');
    expect(body).toContain("location.reload()");
    expect(body).toContain('id="tsjs"');
    expect(body).not.toMatch(/sonerror=/);
    expect(body).toContain('id="retry"');
  });

  it("keeps the signed state in the form and posts back to /v1/auth/start", async () => {
    const body = await (await call(startUrl())).text();
    expect(body).toContain('<form id="f" method="post" action="/v1/auth/start">');
    const state = await getState();
    expect(state.split(".")).toHaveLength(3); // signed JWT, round-trips through the POST
    expect((await postStart(state)).status).toBe(302);
  });

  it("re-renders the full page with an error and a fresh widget when Turnstile fails", async () => {
    mock.turnstileOk = false;
    const res = await postStart(await getState());
    expect(res.status).toBe(403);
    const body = await res.text();
    expect(body).toContain('role="alert"');
    expect(body).toContain('class="cf-turnstile"');
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("inlined tokens match packages/ui/tokens.css", () => {
    const css = readFileSync(
      new URL("../../../../packages/ui/tokens.css", import.meta.url),
      "utf8",
    );
    expect(TOKENS_ROOT_CSS).toBe(extractRoot(css));
    expect(TOKENS_DARK_CSS).toBe(extractDark(css));
    expect(TOKENS_DARK_CSS).toContain("--tl-paper: #141518");
  });

  it("is a 503 page when Google or Turnstile is not configured", async () => {
    const res = await call(startUrl(), {}, { GOOGLE_CLIENT_ID: undefined });
    expect(res.status).toBe(503);
  });
});

describe("redirect_uri (no open redirect)", () => {
  it.each([
    ["https://evil.example/", "other host"],
    [`https://${EXT}.chromiumapp.org.evil.example/`, "suffix trick"],
    [`https://evil.example/?x=${EXT}.chromiumapp.org`, "param trick"],
    [`http://${EXT}.chromiumapp.org/`, "not https"],
    [`https://zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz.chromiumapp.org/`, "someone else's extension"],
    [`https://${EXT}.chromiumapp.org/?a=1`, "query"],
    [`https://u:p@${EXT}.chromiumapp.org/`, "credentials"],
    ["javascript:alert(1)", "scheme"],
    ["", "empty"],
  ])("rejects %s (%s)", async (ru) => {
    const res = await call(startUrl(ru));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_request");
  });

  it("rejects a missing redirect_uri", async () => {
    expect((await call("/auth/start")).status).toBe(400);
  });

  it("accepts any well-formed extension id only while dev auth is on and EXTENSION_ID is unset", async () => {
    const other = `https://${"q".repeat(0)}${"a".repeat(32)}.chromiumapp.org/`;
    expect((await call(startUrl(other), {}, { EXTENSION_ID: undefined })).status).toBe(200);
    expect(
      (await call(startUrl(other), {}, { EXTENSION_ID: undefined, ALLOW_DEV_AUTH: "false" }))
        .status,
    ).toBe(400);
  });
});

describe("happy path: start → callback → exchange", () => {
  it("signs a new user in and ends with a session", async () => {
    const { g, cb } = await signIn();
    expect(g.origin + g.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(g.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(g.searchParams.get("redirect_uri")).toBe("http://localhost/v1/auth/google/callback");
    expect(g.searchParams.get("scope")).toBe("openid email");
    expect(cb.status).toBe(302);
    const { origin, params } = loc(cb);
    expect(origin).toBe(REDIRECT);
    const code = params.get("code")!;
    expect(code).toHaveLength(64);

    // stored hashed, never raw
    const row = await db
      .prepare("SELECT code_hash, expires_at FROM auth_codes")
      .first<{ code_hash: string; expires_at: string }>();
    expect(row!.code_hash).toBe(await sha256Hex(code));
    expect(row!.code_hash).not.toBe(code);
    expect(row!.expires_at).toBe("2026-12-07T10:01:00.000Z");

    const res = await exchange(code);
    expect(res.status).toBe(200);
    const auth = AuthResponseSchema.parse(await res.json());
    expect(auth.user).toMatchObject({ email: "pat@example.com", plan: "free" });
    const u = await db.prepare("SELECT google_sub FROM users").first<{ google_sub: string }>();
    expect(u!.google_sub).toBe("g-1");
    const me = await call("/me", { headers: { authorization: `Bearer ${auth.accessToken}` } });
    expect(me.status).toBe(200);
  });

  it("signs in the same person twice without a second user", async () => {
    await signIn();
    await signIn();
    expect(await count("SELECT COUNT(*) AS n FROM users")).toBe(1);
  });

  it("links an existing dev-auth account with the same email", async () => {
    await call("/auth/dev", {
      method: "POST",
      body: JSON.stringify({ email: "pat@example.com" }),
      headers: { "content-type": "application/json" },
    });
    await signIn();
    expect(await count("SELECT COUNT(*) AS n FROM users")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM users WHERE google_sub = 'g-1'")).toBe(1);
  });

  it("a flagged user is sent back with an error, no code", async () => {
    await signIn();
    await db.prepare("UPDATE users SET flagged = 1").run();
    const { cb } = await signIn();
    expect(loc(cb).params.get("error")).toBe("account_flagged");
    expect(loc(cb).params.get("code")).toBeNull();
  });
});

describe("state", () => {
  it("rejects a tampered state at the form post and the callback", async () => {
    const state = await getState();
    const bad = state.slice(0, -3) + (state.endsWith("AAA") ? "BBB" : "AAA");
    expect((await postStart(bad)).status).toBe(400);
    expect((await callback(bad)).status).toBe(400);
    expect(mock.calls).toEqual([]); // nothing was verified or sent anywhere
  });

  it("rejects a state signed with another secret, and an access token as state", async () => {
    const state = await getState();
    const res = await app().request(
      `/v1/auth/google/callback?state=${state}&code=x`,
      {},
      testEnv(db, { ...OVER, JWT_SECRET: "another-secret-another-secret-another-0" }),
    );
    expect(res.status).toBe(400);
    const dev = (await (
      await call("/auth/dev", {
        method: "POST",
        body: JSON.stringify({ email: "a@b.co" }),
        headers: { "content-type": "application/json" },
      })
    ).json()) as { accessToken: string };
    expect((await callback(dev.accessToken)).status).toBe(400);
  });

  it("expires after 10 minutes", async () => {
    const state = await getState();
    setClock("2026-12-07T10:10:01.000Z");
    expect((await postStart(state)).status).toBe(400);
    expect((await callback(state)).status).toBe(400);
    setClock("2026-12-07T10:09:59.000Z");
    expect((await postStart(state)).status).toBe(302);
  });

  it("is single-purpose: a nonce mismatch in the ID token is refused", async () => {
    const g = await toGoogle();
    mock.idClaims = { sub: "g-1", email: "a@b.co", nonce: "someone-elses" };
    const cb = await callback(g.searchParams.get("state")!);
    expect(loc(cb).params.get("error")).toBe("sign_in_failed");
    expect(await count("SELECT COUNT(*) AS n FROM users")).toBe(0);
  });
});

describe("one-time codes", () => {
  it("expire after 60 s", async () => {
    const { cb } = await signIn();
    const code = loc(cb).params.get("code")!;
    setClock("2026-12-07T10:01:01.000Z");
    const res = await exchange(code);
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("unauthorized");
  });

  it("work once", async () => {
    const { cb } = await signIn();
    const code = loc(cb).params.get("code")!;
    expect((await exchange(code)).status).toBe(200);
    expect((await exchange(code)).status).toBe(401);
  });

  it("unknown or malformed codes are refused", async () => {
    expect((await exchange("nope")).status).toBe(401);
    expect((await call("/auth/exchange", { method: "POST", body: "{}" })).status).toBe(400);
  });
});

describe("Turnstile", () => {
  it("a failed check re-renders the page and never reaches Google", async () => {
    mock.turnstileOk = false;
    const res = await postStart(await getState());
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("couldn&#39;t verify");
    expect(res.headers.get("location")).toBeNull();
    expect(mock.calls).toEqual(["https://challenges.cloudflare.com/turnstile/v0/siteverify"]);
  });

  it("a missing token fails without calling siteverify; the always-fail secret fails", async () => {
    expect((await postStart(await getState(), null)).status).toBe(403);
    expect(mock.calls).toEqual([]);
    const failing = await call(
      "/auth/start",
      {
        method: "POST",
        body: new URLSearchParams({ state: await getState(), "cf-turnstile-response": "t" }),
      },
      { TURNSTILE_SECRET: "2x0000000000000000000000000000000AA" },
    );
    expect(failing.status).toBe(403);
  });

  it("siteverify being down fails closed", async () => {
    const down = createApp({
      auth: { fetch: (async () => new Response("x", { status: 500 })) as typeof fetch },
    });
    const state = await getState();
    const res = await down.request(
      "/v1/auth/start",
      { method: "POST", body: new URLSearchParams({ state, "cf-turnstile-response": "t" }) },
      testEnv(db, OVER),
    );
    expect(res.status).toBe(403);
  });
});

describe("Google ID token", () => {
  it("rejects a wrong audience", async () => {
    const { cb } = await signIn({ aud: "someone-elses-client" });
    expect(loc(cb).params.get("error")).toBe("sign_in_failed");
    expect(await count("SELECT COUNT(*) AS n FROM users")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM auth_codes")).toBe(0);
  });

  it("rejects an unverified email", async () => {
    const { cb } = await signIn({ email_verified: false });
    expect(loc(cb).params.get("error")).toBe("sign_in_failed");
    expect(await count("SELECT COUNT(*) AS n FROM users")).toBe(0);
  });

  it("rejects a bad signature", async () => {
    mock.signWith = "other";
    const { cb } = await signIn();
    expect(loc(cb).params.get("error")).toBe("sign_in_failed");
  });

  it("rejects the wrong issuer and an expired token", async () => {
    expect(loc((await signIn({ iss: "https://evil.example" })).cb).params.get("error")).toBe(
      "sign_in_failed",
    );
    expect(
      loc((await signIn({ exp: Math.floor(Date.parse(T0) / 1000) - 5 })).cb).params.get("error"),
    ).toBe("sign_in_failed");
  });

  it("a token-endpoint failure and a user who cancels both return to the extension with an error", async () => {
    const g = await toGoogle();
    const state = g.searchParams.get("state")!;
    mock.idClaims = null;
    expect(loc(await callback(state)).params.get("error")).toBe("sign_in_failed");
    expect(loc(await callback(state, { error: "access_denied" })).params.get("error")).toBe(
      "cancelled",
    );
  });

  it("only ever reads the identity: nothing from Google is stored besides sub and email", async () => {
    await signIn({ name: "Pat Q", picture: "https://x/p.png" });
    const cols = Object.keys((await db.prepare("SELECT * FROM users").first())!);
    expect(cols).not.toContain("name");
  });
});

describe("dev auth gate", () => {
  it("/auth/dev is still 404 unless ALLOW_DEV_AUTH is true", async () => {
    const res = await call(
      "/auth/dev",
      {
        method: "POST",
        body: JSON.stringify({ email: "a@b.co" }),
        headers: { "content-type": "application/json" },
      },
      { ALLOW_DEV_AUTH: "false" },
    );
    expect(res.status).toBe(404);
  });
});
