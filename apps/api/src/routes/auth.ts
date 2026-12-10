import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppBindings, UserRow } from "../env";
import { getUserById } from "../auth/middleware";
import { issueSession } from "../auth/session";
import { refreshHash } from "../auth/tokens";
import { now, nowIso } from "../lib/clock";
import { apiError } from "../lib/errors";
import { ulid } from "../lib/ids";
import { PASS } from "@tlda/shared";
import { issueAuthCode, redeemAuthCode } from "../auth/codes";
import { exchangeGoogleCode, googleAuthorizeUrl, verifyGoogleIdToken } from "../auth/google";
import { validateRedirectUri } from "../auth/redirect";
import { newNonce, signState, verifyState } from "../auth/state";
import { renderMessagePage, renderStartPage, startPageCsp } from "../auth/startPage";
import {
  SIGNUP_LIMIT_MESSAGE,
  claimSignupSlot,
  ipHash,
  releaseSignupSlot,
} from "../auth/signupLimit";
import { verifyTurnstile } from "../auth/turnstile";

const DevAuthSchema = z.object({ email: z.string().email(), pass: z.boolean().optional() });
const RefreshSchema = z.object({ refreshToken: z.string().min(1) });
const ExchangeSchema = z.object({ code: z.string().min(1).max(200) });

export interface AuthDeps {
  /** Injected for Google (token + JWKS) and Turnstile. Tests never reach the network. */
  fetch?: typeof fetch;
}

const USER_COLS = "id, email, pass_expires_at, share_outcomes, flagged, created_at";

/** Existing user by google_sub, else by email (links an earlier account). Never inserts. */
async function findGoogleUser(
  db: D1Database,
  g: { sub: string; email: string },
): Promise<UserRow | null> {
  const find = (col: "google_sub" | "email", v: string) =>
    db.prepare(`SELECT ${USER_COLS} FROM users WHERE ${col} = ?`).bind(v).first<UserRow>();
  const bySub = await find("google_sub", g.sub);
  if (bySub) return bySub;
  const byEmail = await find("email", g.email);
  if (byEmail) {
    await db
      .prepare("UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL")
      .bind(g.sub, byEmail.id)
      .run();
    return byEmail;
  }
  return null;
}

async function insertGoogleUser(
  db: D1Database,
  g: { sub: string; email: string },
  ipHashValue: string,
): Promise<{ user: UserRow; created: boolean }> {
  const at = now();
  const r = await db
    .prepare(
      `INSERT INTO users (id, google_sub, email, signup_ip_hash, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(email) DO NOTHING`,
    )
    .bind(ulid(at), g.sub, g.email, ipHashValue, at.toISOString())
    .run();
  const user = (await db
    .prepare(`SELECT ${USER_COLS} FROM users WHERE email = ?`)
    .bind(g.email)
    .first<UserRow>())!;
  return { user, created: r.meta.changes === 1 };
}

function html(
  c: Context<AppBindings>,
  body: string,
  nonce: string,
  status: 200 | 400 | 403 | 503 = 200,
) {
  return c.body(body, status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": startPageCsp(nonce),
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
}

export function authRoutes(deps: AuthDeps = {}) {
  const authRoutes = new Hono<AppBindings>();
  const doFetch: typeof fetch = deps.fetch ?? ((...a) => fetch(...a));

  authRoutes.post("/auth/dev", async (c) => {
    if (c.env.ALLOW_DEV_AUTH !== "true") return apiError(c, "not_found", "Not found", 404);
    const body = DevAuthSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return apiError(c, "invalid_request", "Invalid request", 400);
    const email = body.data.email.trim().toLowerCase();
    const at = now();
    const passExpires = body.data.pass
      ? new Date(at.getTime() + PASS.days * 86_400_000).toISOString()
      : null;
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, pass_expires_at, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET pass_expires_at = COALESCE(excluded.pass_expires_at, users.pass_expires_at)`,
    )
      .bind(ulid(at), email, passExpires, nowIso())
      .run();
    const user = (await c.env.DB.prepare(
      "SELECT id, email, pass_expires_at, share_outcomes, flagged, created_at FROM users WHERE email = ?",
    )
      .bind(email)
      .first<UserRow>())!;
    if (user.flagged === 1)
      return apiError(c, "account_flagged", "This account is restricted", 403);
    return c.json(await issueSession(c.env, user));
  });

  authRoutes.post("/auth/refresh", async (c) => {
    const body = RefreshSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return apiError(c, "invalid_request", "Invalid request", 400);
    const hash = await refreshHash(body.data.refreshToken);
    const row = await c.env.DB.prepare(
      "SELECT user_id, expires_at, used_at FROM refresh_tokens WHERE token_hash = ?",
    )
      .bind(hash)
      .first<{ user_id: string; expires_at: string; used_at: string | null }>();
    if (!row) return apiError(c, "unauthorized", "Sign in again", 401);

    const revokeAll = () =>
      c.env.DB.prepare("DELETE FROM refresh_tokens WHERE user_id = ?").bind(row.user_id).run();

    if (row.used_at) {
      await revokeAll(); // a consumed token came back: assume theft
      return apiError(c, "unauthorized", "Sign in again", 401);
    }
    if (Date.parse(row.expires_at) <= now().getTime()) {
      return apiError(c, "unauthorized", "Sign in again", 401);
    }
    // Atomic single-use claim: a concurrent second use loses and is treated as reuse.
    const claim = await c.env.DB.prepare(
      "UPDATE refresh_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL",
    )
      .bind(nowIso(), hash)
      .run();
    if (claim.meta.changes !== 1) {
      await revokeAll();
      return apiError(c, "unauthorized", "Sign in again", 401);
    }
    const user = await getUserById(c.env.DB, row.user_id);
    if (!user) return apiError(c, "unauthorized", "Sign in again", 401);
    if (user.flagged === 1)
      return apiError(c, "account_flagged", "This account is restricted", 403);
    return c.json(await issueSession(c.env, user));
  });

  const cfg = (c: Context<AppBindings>) => {
    const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = c.env;
    if (!clientId || !clientSecret || !c.env.TURNSTILE_SITE_KEY || !c.env.TURNSTILE_SECRET) {
      return null;
    }
    return { clientId, clientSecret };
  };
  const callbackUrl = (c: Context<AppBindings>) =>
    `${new URL(c.req.url).origin}/v1/auth/google/callback`;
  const back = (c: Context<AppBindings>, redirectUri: string, params: Record<string, string>) =>
    c.redirect(`${redirectUri}#${new URLSearchParams(params)}`, 302);

  // 1. The sign-in page the extension opens in launchWebAuthFlow.
  authRoutes.get("/auth/start", async (c) => {
    const nonce = newNonce();
    const redirectUri = validateRedirectUri(c.env, c.req.query("redirect_uri"));
    if (!redirectUri) return apiError(c, "invalid_request", "Invalid redirect_uri", 400);
    if (!cfg(c)) return html(c, renderMessagePage("Sign-in isn't set up yet.", nonce), nonce, 503);
    const state = await signState({ redirectUri, nonce: newNonce() }, c.env.JWT_SECRET);
    return html(c, renderStartPage({ siteKey: c.env.TURNSTILE_SITE_KEY!, state, nonce }), nonce);
  });

  // 2. Form post: Turnstile is verified server-side before anyone is sent to Google.
  authRoutes.post("/auth/start", async (c) => {
    const nonce = newNonce();
    const conf = cfg(c);
    if (!conf) return html(c, renderMessagePage("Sign-in isn't set up yet.", nonce), nonce, 503);
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const stateToken = typeof form.state === "string" ? form.state : "";
    const state = await verifyState(stateToken, c.env.JWT_SECRET);
    if (!state) {
      return html(c, renderMessagePage("This sign-in link expired.", nonce), nonce, 400);
    }
    const token = form["cf-turnstile-response"];
    const ok = await verifyTurnstile(
      doFetch,
      c.env.TURNSTILE_SECRET,
      typeof token === "string" ? token : undefined,
      c.req.header("CF-Connecting-IP"),
    );
    if (!ok) {
      return html(
        c,
        renderStartPage({
          siteKey: c.env.TURNSTILE_SITE_KEY!,
          state: stateToken,
          nonce,
          error: "We couldn't verify you're human. Try again.",
        }),
        nonce,
        403,
      );
    }
    return c.redirect(
      googleAuthorizeUrl({
        clientId: conf.clientId,
        redirectUri: callbackUrl(c),
        state: stateToken,
        nonce: state.nonce,
      }),
      302,
    );
  });

  // 3. Google sends the user back here. Everything after this point ends at the extension.
  authRoutes.get("/auth/google/callback", async (c) => {
    const nonce = newNonce();
    const state = await verifyState(c.req.query("state") ?? "", c.env.JWT_SECRET);
    if (!state) return html(c, renderMessagePage("This sign-in link expired.", nonce), nonce, 400);
    const conf = cfg(c);
    if (!conf) return back(c, state.redirectUri, { error: "not_configured" });
    const code = c.req.query("code");
    if (c.req.query("error") || !code) return back(c, state.redirectUri, { error: "cancelled" });

    let identity;
    try {
      const g = { ...conf, redirectUri: callbackUrl(c), fetch: doFetch };
      identity = await verifyGoogleIdToken(g, await exchangeGoogleCode(g, code), state.nonce);
    } catch {
      return back(c, state.redirectUri, { error: "sign_in_failed" });
    }
    let user = await findGoogleUser(c.env.DB, identity);
    if (!user) {
      // New account: check and take a sign-up slot for this network before creating anything.
      const hash = await ipHash(c.req.header("CF-Connecting-IP"), c.env.IP_HASH_SALT);
      if (!(await claimSignupSlot(c.env.DB, hash))) {
        return back(c, state.redirectUri, {
          error: "signup_limit",
          message: SIGNUP_LIMIT_MESSAGE,
        });
      }
      const res = await insertGoogleUser(c.env.DB, identity, hash);
      if (!res.created) await releaseSignupSlot(c.env.DB, hash); // lost a race to the same email
      user = res.user;
    }
    if (user.flagged === 1) return back(c, state.redirectUri, { error: "account_flagged" });
    return back(c, state.redirectUri, { code: await issueAuthCode(c.env.DB, user.id) });
  });

  // 4. The extension trades the one-time code for a session.
  authRoutes.post("/auth/exchange", async (c) => {
    const body = ExchangeSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return apiError(c, "invalid_request", "Invalid request", 400);
    const userId = await redeemAuthCode(c.env.DB, body.data.code);
    const user = userId ? await getUserById(c.env.DB, userId) : null;
    if (!user) return apiError(c, "unauthorized", "Sign in again", 401);
    if (user.flagged === 1)
      return apiError(c, "account_flagged", "This account is restricted", 403);
    return c.json(await issueSession(c.env, user));
  });

  return authRoutes;
}
