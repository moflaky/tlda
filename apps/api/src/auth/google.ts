import { createLocalJWKSet, jwtVerify } from "jose";
import { now } from "../lib/clock";

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export function googleAuthorizeUrl(p: {
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
}): string {
  const q = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: "code",
    scope: "openid email",
    state: p.state,
    nonce: p.nonce,
    prompt: "select_account",
  });
  return `${GOOGLE_AUTH_URL}?${q}`;
}

export interface GoogleIdentity {
  sub: string;
  email: string;
}

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  fetch: typeof fetch;
}

/** Authorization code → ID token string (back channel). Throws on any failure. */
export async function exchangeGoogleCode(cfg: GoogleConfig, code: string): Promise<string> {
  const res = await cfg.fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error("google_token_failed");
  const json = (await res.json()) as { id_token?: unknown };
  if (typeof json.id_token !== "string") throw new Error("google_no_id_token");
  return json.id_token;
}

/**
 * Verifies signature (Google's JWKS, RS256), iss, aud = our client id, exp (injected clock),
 * nonce, and email_verified. Throws on any failure.
 */
export async function verifyGoogleIdToken(
  cfg: Pick<GoogleConfig, "clientId" | "fetch">,
  idToken: string,
  nonce: string,
): Promise<GoogleIdentity> {
  const res = await cfg.fetch(GOOGLE_JWKS_URL);
  if (!res.ok) throw new Error("google_jwks_failed");
  const jwks = createLocalJWKSet(await res.json());
  const { payload } = await jwtVerify(idToken, jwks, {
    algorithms: ["RS256"],
    issuer: ISSUERS,
    audience: cfg.clientId,
    requiredClaims: ["exp", "sub", "email"],
    currentDate: now(),
  });
  if (payload.nonce !== nonce) throw new Error("nonce_mismatch");
  if (payload.email_verified !== true && payload.email_verified !== "true") {
    throw new Error("email_unverified");
  }
  if (typeof payload.sub !== "string" || typeof payload.email !== "string") {
    throw new Error("bad_claims");
  }
  return { sub: payload.sub, email: payload.email.trim().toLowerCase() };
}
