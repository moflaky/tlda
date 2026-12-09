import { createHash } from "node:crypto";

/** Chrome extension ID from a manifest `key` (base64 DER SubjectPublicKeyInfo). */
export function extensionIdFromKey(keyB64) {
  const der = Buffer.from(keyB64, "base64");
  const hex = createHash("sha256").update(der).digest("hex").slice(0, 32);
  return [...hex].map((c) => String.fromCharCode("a".charCodeAt(0) + parseInt(c, 16))).join("");
}
