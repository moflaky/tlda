import { normalizeJobText } from "./normalize";

const MASK = (1n << 64n) - 1n;
const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;

/** FNV-1a 64 followed by the murmur3 fmix64 finalizer so every input bit reaches every output bit. */
function hash64(text: string): bigint {
  let h = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(text)) {
    h = ((h ^ BigInt(byte)) * FNV_PRIME) & MASK;
  }
  h ^= h >> 33n;
  h = (h * 0xff51afd7ed558ccdn) & MASK;
  h ^= h >> 33n;
  h = (h * 0xc4ceb9fe1a85ec53n) & MASK;
  h ^= h >> 33n;
  return h;
}

/** 64-bit simhash of the text over 3-word shingles, as 16 lowercase hex chars. */
export function simhash64(text: string): string {
  const words = normalizeJobText(text).split(" ").filter(Boolean);
  const shingles: string[] = [];
  if (words.length === 0) {
    // nothing to hash
  } else if (words.length < 3) {
    shingles.push(words.join(" "));
  } else {
    for (let i = 0; i + 3 <= words.length; i++) shingles.push(words.slice(i, i + 3).join(" "));
  }
  const counts = new Array<number>(64).fill(0);
  for (const s of shingles) {
    const h = hash64(s);
    for (let bit = 0; bit < 64; bit++) {
      counts[bit]! += (h >> BigInt(bit)) & 1n ? 1 : -1;
    }
  }
  let out = 0n;
  for (let bit = 0; bit < 64; bit++) if (counts[bit]! > 0) out |= 1n << BigInt(bit);
  return out.toString(16).padStart(16, "0");
}

/** Number of differing bits between two 16-char hex simhashes. */
export function hamming(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}
