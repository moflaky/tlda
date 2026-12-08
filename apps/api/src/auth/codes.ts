import { now } from "../lib/clock";
import { sha256Hex } from "../lib/hash";

export const AUTH_CODE_TTL_MS = 60_000;

/** New one-time code; only its hash is stored. */
export async function issueAuthCode(db: D1Database, userId: string): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const code = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  await db
    .prepare("INSERT INTO auth_codes (code_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256Hex(code), userId, new Date(now().getTime() + AUTH_CODE_TTL_MS).toISOString())
    .run();
  return code;
}

/** Atomically consumes a code. Returns the user id, or null if unknown, expired or already used. */
export async function redeemAuthCode(db: D1Database, code: string): Promise<string | null> {
  const hash = await sha256Hex(code);
  const at = now().toISOString();
  const claim = await db
    .prepare(
      "UPDATE auth_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?",
    )
    .bind(at, hash, at)
    .run();
  if (claim.meta.changes !== 1) return null;
  const row = await db
    .prepare("SELECT user_id FROM auth_codes WHERE code_hash = ?")
    .bind(hash)
    .first<{ user_id: string }>();
  return row?.user_id ?? null;
}
