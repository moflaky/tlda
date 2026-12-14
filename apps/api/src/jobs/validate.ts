import { sha256Hex } from "../lib/hash";
import { normalizeJobText } from "./normalize";

/** sha256 of the normalized job text. */
export function jobHash(text: string): Promise<string> {
  return sha256Hex(normalizeJobText(text));
}
