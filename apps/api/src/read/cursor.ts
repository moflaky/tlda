import { HttpError } from "../lib/errors";

/** Opaque keyset cursor: base64url of a JSON array holding the last row's sort key and id. */
export type CursorValue = [string, number];

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** `tag` keeps a cursor from one list working on another ("c" companies, "o" open, "x" closed). */
export function encodeCursor(tag: string, value: CursorValue): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify([tag, value[0], value[1]])));
}

export function decodeCursor(tag: string, cursor: string): CursorValue {
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(fromBase64Url(cursor)));
    if (
      Array.isArray(parsed) &&
      parsed.length === 3 &&
      parsed[0] === tag &&
      typeof parsed[1] === "string" &&
      Number.isInteger(parsed[2])
    )
      return [parsed[1], parsed[2] as number];
  } catch {
    /* fall through */
  }
  throw new HttpError("bad_request", "Invalid cursor", 400);
}
