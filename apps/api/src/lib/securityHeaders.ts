/**
 * Security headers on every response. The Worker sets them on what it serves (/v1/*, the share previews);
 * apps/site/public/_headers sets the same ones on static assets, which never reach the Worker.
 * test/securityHeaders.test.ts fails if the two lists drift apart.
 *
 * The site loads nothing from another origin: scripts, styles, fonts, images and /v1 are all same-origin.
 * React `style={...}` props are set through the CSSOM, which CSP does not block, so no 'unsafe-inline'.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "content-security-policy": CONTENT_SECURITY_POLICY,
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "strict-transport-security": "max-age=31536000",
};

/** Copy of `res` with the security headers set (a fetched or cached Response may have immutable headers). */
export function withSecurityHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  return out;
}
