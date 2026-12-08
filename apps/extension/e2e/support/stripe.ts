/**
 * The Stripe test-mode purchase spec runs against the developer's own `wrangler dev` (default
 * http://localhost:8787, override E2E_STRIPE_API_URL) with `stripe listen` forwarding webhooks to
 * it, because Stripe can only call that one Worker. The e2e Workers (support/api.ts) have dummy
 * Stripe settings and a mock model; this one has the real test keys and, if its .dev.vars carries
 * a real provider key, a real model. So nothing here ever decodes or tailors on it.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { API_DIR, STATE_DIR } from "./paths";

export const STRIPE_API_URL = (process.env.E2E_STRIPE_API_URL ?? "http://localhost:8787").replace(
  /\/+$/,
  "",
);

const WRANGLER_JS = path.join(API_DIR, "node_modules", "wrangler", "bin", "wrangler.js");

/** The slice of ApiInstance the `launch` fixture needs, pointing at the developer's Worker. */
export class ExternalApi {
  readonly port: number;
  readonly dir = path.join(STATE_DIR, "api-stripe-external");
  constructor(readonly baseUrl: string = STRIPE_API_URL) {
    const u = new URL(baseUrl);
    this.port = Number(u.port || (u.protocol === "https:" ? 443 : 80));
  }
  get v1() {
    return `${this.baseUrl}/v1`;
  }
  output(): string {
    return "(external Worker: see the wrangler dev terminal)";
  }
}

/** Why this spec can't run here, or null. Checked before anything is created or paid. */
export async function stripeSkipReason(api: ExternalApi): Promise<string | null> {
  const url = new URL(api.baseUrl);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    return `E2E_STRIPE_API_URL must be a local wrangler dev, got ${url.hostname}`;
  }
  try {
    const res = await fetch(`${api.v1}/health`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return `wrangler dev at ${api.baseUrl} answered ${res.status} on /v1/health`;
  } catch {
    return `no wrangler dev at ${api.baseUrl} (start: pnpm --filter api dev, with Stripe test keys in .dev.vars)`;
  }
  // A POST without a signature: 400 means the webhook route is configured; 503 means no secret.
  const hook = await fetch(`${api.v1}/webhooks/stripe`, { method: "POST", body: "{}" });
  if (hook.status === 503)
    return "STRIPE_WEBHOOK_SECRET is not set on that Worker (see .dev.vars.example)";
  const dev = await fetch(`${api.v1}/auth/dev`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "probe@example.test" }),
  });
  if (!dev.ok) return "ALLOW_DEV_AUTH is off on that Worker (the e2e signs in through /auth/dev)";
  return null;
}

/** A SQL string literal: single quotes doubled. */
export const sqlString = (v: string): string => `'${v.replace(/'/g, "''")}'`;

/** One row of the Worker's local D1 (the same database `wrangler dev` serves), read with wrangler. */
export function localD1Row<T>(sql: string): T | null {
  const r = spawnSync(
    process.execPath,
    [WRANGLER_JS, "d1", "execute", "tlda", "--local", "--json", "--command", sql],
    {
      cwd: API_DIR,
      encoding: "utf8",
      env: {
        ...process.env,
        WRANGLER_SEND_METRICS: "false",
        WRANGLER_LOG_PATH: path.join(STATE_DIR, "wrangler-logs"),
        NO_COLOR: "1",
        CI: "1",
      },
    },
  );
  if (r.status !== 0) throw new Error(`wrangler d1 execute failed: ${r.stderr || r.stdout}`);
  const out = JSON.parse(r.stdout) as { results: T[] }[];
  return out[0]?.results[0] ?? null;
}
