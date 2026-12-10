import { now } from "./clock";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32

/** 26-char ULID: 48-bit ms timestamp + 80 random bits. */
export function ulid(at: Date = now()): string {
  let t = at.getTime();
  let ts = "";
  for (let i = 0; i < 10; i++) {
    ts = ALPHABET[t % 32] + ts;
    t = Math.floor(t / 32);
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let rand = "";
  for (let i = 0; i < 16; i++) rand += ALPHABET[(bytes[i] ?? 0) & 31];
  return ts + rand;
}
