import type { Env } from "../env";

const EXT_ID = /^[a-p]{32}$/;

/**
 * The only place a post-sign-in redirect target is accepted. It must be exactly
 * https://<EXTENSION_ID>.chromiumapp.org/ (optional path), with no credentials, port, query or
 * fragment. Without EXTENSION_ID, any well-formed extension id is accepted only when dev auth is
 * on (local unpacked builds); production must set EXTENSION_ID.
 * Returns the normalised URL or null.
 */
export function validateRedirectUri(env: Env, raw: string | undefined | null): string | null {
  if (!raw || raw.length > 300) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port || u.search || u.hash) {
    return null;
  }
  const suffix = ".chromiumapp.org";
  if (!u.hostname.endsWith(suffix)) return null;
  const id = u.hostname.slice(0, -suffix.length);
  if (!EXT_ID.test(id)) return null;
  if (env.EXTENSION_ID) {
    if (id !== env.EXTENSION_ID) return null;
  } else if (env.ALLOW_DEV_AUTH !== "true") {
    return null;
  }
  return u.toString();
}
