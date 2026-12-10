import { SignJWT, jwtVerify } from "jose";
import { now } from "../lib/clock";

export const STATE_TTL_SECONDS = 10 * 60;

// Domain-separated from the access-token key so a state token can never be used as a session.
const key = (secret: string) => new TextEncoder().encode(`oauth-state:${secret}`);

export interface OAuthState {
  /** Validated extension redirect (…chromiumapp.org). */
  redirectUri: string;
  /** Sent to Google as `nonce`, checked against the ID token. */
  nonce: string;
}

export async function signState(s: OAuthState, secret: string): Promise<string> {
  const iat = Math.floor(now().getTime() / 1000);
  return new SignJWT({ typ: "oauth_state", ru: s.redirectUri, nonce: s.nonce })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(iat)
    .setExpirationTime(iat + STATE_TTL_SECONDS)
    .sign(key(secret));
}

/** Null for a tampered, expired or wrong-purpose token. Uses the injected clock. */
export async function verifyState(token: string, secret: string): Promise<OAuthState | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: ["HS256"],
      requiredClaims: ["exp", "ru", "nonce"],
      currentDate: now(),
    });
    if (payload.typ !== "oauth_state") return null;
    if (typeof payload.ru !== "string" || typeof payload.nonce !== "string") return null;
    return { redirectUri: payload.ru, nonce: payload.nonce };
  } catch {
    return null;
  }
}

export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
