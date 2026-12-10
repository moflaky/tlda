/**
 * Text normalization and hashing shared by the Worker and the extension.
 * The resume hash is computed client-side and recomputed by the server, so both
 * sides must use exactly these functions. Uses WebCrypto (Workers, Node 22+, Chrome).
 */

/** SPEC §4.1 step 2: lowercase (diacritics folded), strip punctuation, collapse whitespace. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** `ResumeInput.hash`: sha256 hex of the normalized resume text. */
export function resumeHash(text: string): Promise<string> {
  return sha256Hex(normalizeText(text));
}
