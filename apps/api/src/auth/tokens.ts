import { SignJWT, jwtVerify } from "jose";
import { now } from "../lib/clock";
import { sha256Hex } from "../lib/hash";

export const ACCESS_TTL_SECONDS = 15 * 60;
export const REFRESH_TTL_DAYS = 30;
const DAY_MS = 86_400_000;

const key = (secret: string) => new TextEncoder().encode(secret);

export async function signAccessToken(userId: string, secret: string): Promise<string> {
  const iat = Math.floor(now().getTime() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt(iat)
    .setExpirationTime(iat + ACCESS_TTL_SECONDS)
    .sign(key(secret));
}

/** Returns the user id, or null for any invalid/expired token. Uses the injected clock. */
export async function verifyAccessToken(token: string, secret: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: ["HS256"],
      requiredClaims: ["exp", "sub"],
      currentDate: now(),
    });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export function newRefreshToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const refreshHash = (token: string) => sha256Hex(token);

export function refreshExpiry(at: Date = now()): string {
  return new Date(at.getTime() + REFRESH_TTL_DAYS * DAY_MS).toISOString();
}
